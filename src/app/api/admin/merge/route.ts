// Epic 4: Гигиена данных — слияние профилей (Merge Persons) и команд
// v1.0.42: merge — СТРОГО SUPER_ADMIN (превью-поиск тоже; матрица ADMIN-GUIDE §1).
// (Merge Teams / «правопреемник», v1.0.19).
// Транзакционное перепривязывание всех связей с сущностью A на сущность B,
// удаление дубля и запись в AuditLog.
//
// Merge команд решает сценарий «команда пересоздана под другим именем»:
// новая команда становится правопреемником — ей передаются ВСЯ история
// (матчи, заявки, события протоколов), старая удаляется.

import { Prisma } from "@prisma/client";
import { normalizeRoles } from "@/lib/roles";
import { db } from "@/lib/db";
import { requireRole, HttpError, type SessionUser } from "@/lib/auth";
import { errorResponse } from "@/lib/http";
import { audit } from "@/lib/engine/lifecycle";
import { caseVariants, normalizeTeamName, teamSimilarity } from "@/lib/text";

/** Поиск кандидатов на слияние (для превью): персоны или команды */
export async function GET(req: Request) {
  try {
    await requireRole("SUPER_ADMIN");
    const { searchParams } = new URL(req.url);
    const type = searchParams.get("type") ?? "person";

    if (type === "team") {
      // v1.0.49 · поиск на сервере: раньше take 500 + JS-фильтр — команды
      // «за пределами пятисотки» не находились. Регистронезависимо —
      // по вариантам (грабля locale-C, см. lib/text.ts).
      const teamVariants = caseVariants(searchParams.get("q")?.trim() ?? "");
      const teams = await db.team.findMany({
        where: teamVariants.length
          ? { OR: teamVariants.flatMap((v) => [
              { name: { contains: v, mode: "insensitive" as const } },
              { club: { name: { contains: v, mode: "insensitive" as const } } },
            ]) }
          : {},
        include: {
          club: { select: { name: true } },
          _count: { select: { homeMatches: true, awayMatches: true, registrations: true, events: true } },
        },
        take: 500,
        orderBy: { name: "asc" },
      });
      return Response.json({
        teams: teams.map((t) => ({
          id: t.id,
          name: t.name,
          clubName: t.club?.name ?? null,
          links: {
            matches: t._count.homeMatches + t._count.awayMatches,
            registrations: t._count.registrations,
            events: t._count.events,
          },
        })),
      });
    }

    if (type === "team-duplicates") {
      // v1.0.87 (feedback87 · «ФК Рубин» задублировался): сканер дублей
      // команд. Две группы:
      //  • exact — один и тот же нормализованный ключ («ФК «Рубин-
      //    Ядринмолоко»» и «ФК Рубин-Ядринмолоко») — почти наверняка
      //    дубль, сливаем смело;
      //  • similar — похожесть 72%+ при РАЗНЫХ ключах («ФК Рубин» ↔
      //    «ФК Рубин-Ядринмолоко»): может быть и дубль, и «Рубин-2» —
      //    решает человек, показываем как «проверьте руками».
      const teams = await db.team.findMany({
        include: { club: { select: { name: true } } },
        orderBy: { name: "asc" },
      });
      const brief = (t: (typeof teams)[number]) => ({
        id: t.id,
        name: t.name,
        city: t.city,
        clubName: t.club?.name ?? null,
        links: {
          matches: 0 as number, // посчитаем ниже одним проходом
          registrations: 0 as number,
          events: 0 as number,
        },
      });
      const [homes, aways, regs, evts] = await Promise.all([
        db.match.groupBy({ by: ["homeTeamId"], _count: { _all: true } }),
        db.match.groupBy({ by: ["awayTeamId"], _count: { _all: true } }),
        db.registration.groupBy({ by: ["teamId"], _count: { _all: true } }),
        db.matchEvent.groupBy({ by: ["teamId"], _count: { _all: true } }),
      ]);
      const countOf = (rows: Record<string, unknown>[], field: string, key: string) =>
        rows
          .filter((r) => (r as Record<string, string | null>)[field] === key)
          .reduce((acc, r) => acc + (r as { _count: { _all: number } })._count._all, 0);
      const linksOf = (t: (typeof teams)[number]) => ({
        matches:
          countOf(homes as Record<string, unknown>[], "homeTeamId", t.id) +
          countOf(aways as Record<string, unknown>[], "awayTeamId", t.id),
        registrations: countOf(regs as Record<string, unknown>[], "teamId", t.id),
        events: countOf(evts as Record<string, unknown>[], "teamId", t.id),
      });

      const exact = new Map<string, typeof teams>();
      for (const t of teams) {
        const k = normalizeTeamName(t.name);
        if (!k) continue;
        const cur = exact.get(k);
        if (!cur) exact.set(k, [t]);
        else cur.push(t);
      }
      const duplicates: {
        kind: "exact" | "similar";
        score: number;
        a: ReturnType<typeof brief>;
        b: ReturnType<typeof brief>;
      }[] = [];
      for (const group of exact.values()) {
        for (let i = 1; i < group.length; i++) {
          duplicates.push({
            kind: "exact",
            score: 1,
            a: { ...brief(group[0]), links: linksOf(group[0]) },
            b: { ...brief(group[i]), links: linksOf(group[i]) },
          });
        }
      }
      // похожесть: только если команд не слишком много (n², каждая — LCS)
      if (teams.length <= 1200) {
        for (let i = 0; i < teams.length; i++) {
          for (let j = i + 1; j < teams.length; j++) {
            const ka = normalizeTeamName(teams[i].name);
            const kb = normalizeTeamName(teams[j].name);
            if (!ka || !kb || ka === kb) continue; // уже в exact
            const score = teamSimilarity(teams[i].name, teams[j].name);
            if (score >= 0.72) {
              duplicates.push({
                kind: "similar",
                score: Math.round(score * 100) / 100,
                a: { ...brief(teams[i]), links: linksOf(teams[i]) },
                b: { ...brief(teams[j]), links: linksOf(teams[j]) },
              });
            }
          }
        }
      }
      // exact — важнее похожих; внутри — по убыванию похожести
      duplicates.sort((x, y) => (x.kind === y.kind ? y.score - x.score : x.kind === "exact" ? -1 : 1));
      return Response.json({ duplicates: duplicates.slice(0, 100), total: duplicates.length });
    }

    // v1.0.49 · поиск на сервере (по вариантам регистра — грабля locale-C):
    // раньше take 500 + JS-фильтр — при росте базы дубли «за пределами
    // пятисотки» переставали находиться, а merge — ровно тот инструмент,
    // которым владелец чистит разрешённые дубли (Task 56).
    const personVariants = caseVariants(searchParams.get("q")?.trim() ?? "");
    const persons = await db.person.findMany({
      where: personVariants.length
        ? { OR: personVariants.flatMap((v) => [
            { lastName: { contains: v, mode: "insensitive" as const } },
            { firstName: { contains: v, mode: "insensitive" as const } },
            { middleName: { contains: v, mode: "insensitive" as const } },
          ]) }
        : {},
      include: {
        registrations: { include: { team: true } },
        events: { select: { id: true } },
        suspensions: { select: { id: true } },
        refereedMatches: { select: { id: true } },
      },
      take: 500,
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    });

    return Response.json({
      persons: persons.map((p) => ({
        id: p.id,
        name: `${p.lastName} ${p.firstName} ${p.middleName ?? ""}`.trim(),
        position: p.position,
        isReferee: p.isReferee,
        links: {
          registrations: p.registrations.length,
          events: p.events.length,
          suspensions: p.suspensions.length,
          refereedMatches: p.refereedMatches.length,
          teams: [...new Set(p.registrations.map((r) => r.team.name))],
        },
      })),
    });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireRole("SUPER_ADMIN");
    const body = await req.json();
    const { fromId, toId, type } = body;
    if (!fromId || !toId) throw new HttpError(422, "Укажите объединяемые сущности");
    if (fromId === toId) throw new HttpError(422, "Нельзя объединить сущность с самой собой");

    return type === "team"
      ? await mergeTeams(fromId, toId, user)
      : await mergePersons(fromId, toId, user);
  } catch (e) {
    return errorResponse(e);
  }
}

export const dynamic = "force-dynamic";

// ============================================================
// Merge персон (эпик 4)
//
// v1.0.65 (инцидент импорта 3917646): Merge — один из двух выходов из
// «тёзок», поэтому он обязан проходить повторно и на пересекающихся
// профилях:
//  • идемпотентность: повторный Merge уже объединённого профиля (двойное
//    нажатие, вторая вкладка) отвечает «уже объединено», а не 404;
//  • конфликты уникальных ключей разрешаются, а не роняют транзакцию:
//    одна и та же роль в матче (MatchOfficial) и оценка судье от того же
//    автора (RefereeRating) — дубль удаляется, остальное перепривязывается.
// ============================================================
const MERGE_ZERO_STATS = () => ({
  events: 0, assists: 0, registrations: 0, suspensions: 0,
  lineups: 0, ratings: 0, officialRoles: 0, refereed: 0, users: 0,
});

async function mergePersons(fromId: string, toId: string, user: SessionUser) {
  const from = await db.person.findUnique({ where: { id: fromId } });
  const to = await db.person.findUnique({ where: { id: toId } });
  if (!to) throw new HttpError(404, "Профиль-правопреемник не найден — возможно, его уже объединили с другим");
  // уже объединён ранее: желаемое состояние достигнуто, это не ошибка
  if (!from) {
    return Response.json({ ok: true, alreadyMerged: true, transferred: MERGE_ZERO_STATS() });
  }

  const stats = MERGE_ZERO_STATS();

  try {
    await db.$transaction(async (tx) => {
      // 1. События протоколов
      stats.events = await tx.matchEvent.count({ where: { personId: fromId } });
      await tx.matchEvent.updateMany({ where: { personId: fromId }, data: { personId: toId } });

      // 2. Ассисты
      stats.assists = await tx.matchEvent.count({ where: { assistPersonId: fromId } });
      await tx.matchEvent.updateMany({ where: { assistPersonId: fromId }, data: { assistPersonId: toId } });

      // 3. Заявки: конфликт — только АКТИВНАЯ заявка того же (сезон+команда)
      // у правопреемника (v1.0.23: закрытые исторические заявки могут дублироваться)
      const regs = await tx.registration.findMany({ where: { personId: fromId } });
      stats.registrations = regs.length;
      for (const r of regs) {
        const conflict = await tx.registration.findFirst({
          where: { personId: toId, teamId: r.teamId, seasonId: r.seasonId, endDate: null },
        });
        if (conflict) {
          await tx.registration.delete({ where: { id: r.id } });
        } else {
          await tx.registration.update({ where: { id: r.id }, data: { personId: toId } });
        }
      }

      // 4. Дисквалификации
      stats.suspensions = await tx.suspension.count({ where: { personId: fromId } });
      await tx.suspension.updateMany({ where: { personId: fromId }, data: { personId: toId } });

      // 5. Заявки на матчи: при конфликте (тот же матч) — удаляем дубль
      const lineups = await tx.lineupEntry.findMany({ where: { personId: fromId } });
      stats.lineups = lineups.length;
      for (const l of lineups) {
        const conflict = await tx.lineupEntry.findUnique({
          where: { matchId_personId: { matchId: l.matchId, personId: toId } },
        });
        if (conflict) {
          await tx.lineupEntry.delete({ where: { id: l.id } });
        } else {
          await tx.lineupEntry.update({ where: { id: l.id }, data: { personId: toId } });
        }
      }

      // 6. Оценки судьям (полученные): уникальны (матч, автор) — дубль от
      // того же автора в том же матче удаляем, остальное перепривязываем
      const ratings = await tx.refereeRating.findMany({ where: { refereeId: fromId } });
      stats.ratings = ratings.length;
      for (const rt of ratings) {
        const conflict = await tx.refereeRating.findUnique({
          where: { matchId_authorUserId: { matchId: rt.matchId, authorUserId: rt.authorUserId } },
        });
        if (conflict) {
          await tx.refereeRating.delete({ where: { id: rt.id } });
        } else {
          await tx.refereeRating.update({ where: { id: rt.id }, data: { refereeId: toId } });
        }
      }

      // 7. Назначения в судейскую бригаду (главный судья + бригада матча).
      // Роль в матче уникальна (матч, человек, роль): дубль роли удаляем
      const refd = await tx.match.findMany({ where: { refereeId: fromId } });
      stats.refereed = refd.length;
      await tx.match.updateMany({ where: { refereeId: fromId }, data: { refereeId: toId } });
      const officials = await tx.matchOfficial.findMany({ where: { personId: fromId } });
      stats.officialRoles = officials.length;
      for (const off of officials) {
        const conflict = await tx.matchOfficial.findUnique({
          where: { matchId_personId_role: { matchId: off.matchId, personId: toId, role: off.role } },
        });
        if (conflict) {
          await tx.matchOfficial.delete({ where: { id: off.id } });
        } else {
          await tx.matchOfficial.update({ where: { id: off.id }, data: { personId: toId } });
        }
      }

      // 8. Пользователи
      stats.users = await tx.user.count({ where: { personId: fromId } });
      await tx.user.updateMany({ where: { personId: fromId }, data: { personId: toId } });

      // 9. Роли объединяются (v1.0.34: объединение массивов + нормализация
      //    корпуса), флаг судьи и позиция наследуются
      const mergedRoles = normalizeRoles([...to.roles, ...from.roles]);
      await tx.person.update({
        where: { id: toId },
        data: {
          roles: mergedRoles,
          isReferee: to.isReferee || from.isReferee,
          position: to.position ?? from.position,
          birthDate: to.birthDate ?? from.birthDate,
        },
      });

      // 10. Удаляем дубликат
      await tx.person.delete({ where: { id: fromId } });
    });
  } catch (e) {
    // все известные пересечения обработаны выше; остаточный конфликт ключа
    // — не «сырая» 409-я, а объяснение: данные не изменены
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      const target = Array.isArray(e.meta?.target) ? (e.meta!.target as string[]).join(", ") : String(e.meta?.target ?? "?");
      throw new HttpError(
        409,
        `Профили пересекаются в записи с уникальным ключом (${target}) — объединение отменено, данные не изменены. ` +
          "Объедините эти записи вручную или обратитесь в поддержку, приложив ссылки на оба профиля."
      );
    }
    throw e;
  }

  await audit(user, "Person", toId, "MERGE",
    { deleted: { id: from.id, name: `${from.lastName} ${from.firstName}` } },
    { target: { id: to.id, name: `${to.lastName} ${to.firstName}` }, transferred: stats }
  );

  return Response.json({ ok: true, transferred: stats });
}

// ============================================================
// Merge команд — «правопреемник» (v1.0.19)
// ============================================================
async function mergeTeams(fromId: string, toId: string, user: SessionUser) {
  const from = await db.team.findUnique({ where: { id: fromId } });
  const to = await db.team.findUnique({ where: { id: toId } });
  if (!from || !to) throw new HttpError(404, "Одна из команд не найдена");

  // Команды не могли играть друг против друга — иначе после слияния
  // получим матч «правопреемник против самого себя».
  const headToHead = await db.match.count({
    where: {
      OR: [
        { homeTeamId: fromId, awayTeamId: toId },
        { homeTeamId: toId, awayTeamId: fromId },
      ],
    },
  });
  if (headToHead > 0) {
    throw new HttpError(
      409,
      `Команды сыграли друг с другом ${headToHead} матчей — после объединения получился бы матч «${to.name} против ${to.name}». ` +
        "Такие команды объединять нельзя: переименуйте старую команду или оставьте обе в истории."
    );
  }

  const stats = { matches: 0, registrations: 0, events: 0, lineups: 0 };

  await db.$transaction(async (tx) => {
    // 1. Матчи: обе стороны (хозяева/гости) → команда-правопреемник
    const home = await tx.match.updateMany({ where: { homeTeamId: fromId }, data: { homeTeamId: toId } });
    const away = await tx.match.updateMany({ where: { awayTeamId: fromId }, data: { awayTeamId: toId } });
    stats.matches = home.count + away.count;

    // 2. События протоколов
    const evs = await tx.matchEvent.updateMany({ where: { teamId: fromId }, data: { teamId: toId } });
    stats.events = evs.count;

    // 3. Заявки: конфликт — только АКТИВНАЯ заявка того же человека у
    // правопреемника (v1.0.23: закрытые исторические заявки могут дублироваться)
    const regs = await tx.registration.findMany({ where: { teamId: fromId } });
    stats.registrations = regs.length;
    for (const r of regs) {
      const conflict = await tx.registration.findFirst({
        where: { personId: r.personId, teamId: toId, seasonId: r.seasonId, endDate: null },
      });
      if (conflict) {
        await tx.registration.delete({ where: { id: r.id } });
      } else {
        await tx.registration.update({ where: { id: r.id }, data: { teamId: toId } });
      }
    }

    // 4. Составы: при конфликте (тот же человек в том же матче) — удаляем дубль
    const lineups = await tx.lineupEntry.findMany({ where: { teamId: fromId } });
    for (const l of lineups) {
      const conflict = await tx.lineupEntry.findUnique({
        where: { matchId_personId: { matchId: l.matchId, personId: l.personId } },
      });
      if (conflict) {
        await tx.lineupEntry.delete({ where: { id: l.id } });
      } else {
        await tx.lineupEntry.update({ where: { id: l.id }, data: { teamId: toId } });
      }
    }
    stats.lineups = lineups.length;

    // 5. Удаляем старую команду
    await tx.team.delete({ where: { id: fromId } });
  });

  await audit(user, "Team", toId, "MERGE",
    { deleted: { id: from.id, name: from.name } },
    { target: { id: to.id, name: to.name }, transferred: stats, note: "правопреемник: история передана новой команде" }
  );

  return Response.json({ ok: true, transferred: stats });
}
