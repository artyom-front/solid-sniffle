// Судейский протокол (PRD §6 PWA + Epic 1/2 инварианты).
// RBAC: REFEREE — только свои матчи; LEAGUE_ADMIN / SUPER_ADMIN — любые.
// v1.0.19: бригада матча (MatchOfficial +/-), замена = одно событие
// SUBSTITUTION с двумя игроками, минуты 45+X (stoppage), участник
// события — только из протокола, безопасные поля завершённого матча
// (дата/стадион/тур/примечание) редактируются без Reset.

import { db } from "@/lib/db";
import { requireRole, HttpError } from "@/lib/auth";
import { errorResponse } from "@/lib/http";
import { validateEvent, completeMatch, resetMatch, assignWalkover, computeScore, audit, getEligiblePlayers, isRegisteredOn, deleteMatchCascade } from "@/lib/engine/lifecycle";
import { assertNotSuspended } from "@/lib/engine/discipline";
import { assertRefereeAssignmentAllowed } from "@/lib/engine/conflicts";
import { assertMatchInScope } from "@/lib/scope";
import { MATCH_OFFICIAL_ROLE_CODES, REFEREE_CONFLICT_CODES, roleName as officialRoleName, CUSTOM_ROLE_PREFIX } from "@/lib/roles";
import { isStaffRole, STAFF_ROLE_CODES } from "@/lib/registration-roles";

async function assertMatchAccess(matchId: string) {
  const user = await requireRole("REFEREE", "LEAGUE_ADMIN", "SUPER_ADMIN");
  const match = await db.match.findUnique({ where: { id: matchId }, include: { stage: true } });
  if (!match) throw new HttpError(404, "Матч не найден");
  await assertMatchInScope(user, matchId);
  if (user.role === "REFEREE") {
    if (!user.personId || match.refereeId !== user.personId) {
      throw new HttpError(403, "Судья может вводить протокол только для назначенных ему матчей");
    }
  }
  return { user, match };
}

/** Данные для редактора протокола: доступные игроки с флагами + текущие события/составы/бригада */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const user = await requireRole("REFEREE", "LEAGUE_ADMIN", "SUPER_ADMIN");
    const match = await db.match.findUnique({
      where: { id },
      include: {
        homeTeam: true, awayTeam: true, referee: true, stadium: true,
        stage: { include: { season: { include: { league: true } } } },
        officials: { include: { person: true } },
      },
    });
    if (!match) throw new HttpError(404, "Матч не найден");
    // SECURITY (v1.0.42, BOLA/IDOR): GET протокола тоже под скоупом лиги —
    // раньше проверялся только REFEREE, и админ лиги A читал протокол матча
    // лиги B, зная ID (POST/PUT/DELETE при этом были защищены).
    await assertMatchInScope(user, id);
    if (user.role === "REFEREE" && (!user.personId || match.refereeId !== user.personId)) {
      throw new HttpError(403, "Этот матч не назначен вам");
    }

    const [home, away, events, lineups] = await Promise.all([
      getEligiblePlayers(id, match.homeTeamId),
      getEligiblePlayers(id, match.awayTeamId),
      db.matchEvent.findMany({
        where: { matchId: id },
        include: { person: true, assistPerson: true },
        orderBy: [{ minute: "asc" }, { stoppage: { sort: "asc", nulls: "first" } }, { createdAt: "asc" }],
      }),
      db.lineupEntry.findMany({ where: { matchId: id } }),
    ]);

    // кандидаты в бригаду: весь судейский корпус (после v1.0.34 isReferee
    // = любая принадлежность корпусу; hasSome ловит легаси-должности) + врач
    const officialRoleCodes = [...MATCH_OFFICIAL_ROLE_CODES];
    const referees = await db.person.findMany({
      where: { OR: [{ isReferee: true }, { roles: { hasSome: officialRoleCodes } }] },
      orderBy: [{ lastName: "asc" }],
    });

    return Response.json({
      match: {
        id: match.id,
        round: match.round,
        kickoff: match.kickoff.toISOString(),
        status: match.status,
        walkoverType: match.walkoverType,
        homeScore: match.homeScore,
        awayScore: match.awayScore,
        note: match.note,
        isFriendly: match.isFriendly,
        // v1.0.66: карточка матча — стадион и «важный матч» для формы
        // редактирования («Изменить матч» в редакторе протокола)
        isImportant: match.isImportant,
        stadium: match.stadium ? { id: match.stadium.id, name: match.stadium.name } : null,
        protocolUrl: match.protocolUrl,
        protocolFileName: match.protocolFileName,
        homeTeam: { id: match.homeTeam.id, name: match.homeTeam.name },
        awayTeam: { id: match.awayTeam.id, name: match.awayTeam.name },
        referee: match.referee ? { id: match.referee.id, name: `${match.referee.lastName} ${match.referee.firstName}` } : null,
        season: match.stage ? { id: match.stage.season.id, name: match.stage.season.name } : null,
        league: match.stage
          ? { id: match.stage.season.league.id, name: match.stage.season.league.name, walkoverScore: match.stage.season.league.walkoverScore, format: match.stage.season.league.format }
          : { id: "", name: "Товарищеские матчи", walkoverScore: 3, format: "FRIENDLY" },
      },
      eligible: { home, away },
      events: events.map((e) => ({
        id: e.id, minute: e.minute, stoppage: e.stoppage, type: e.type, teamId: e.teamId,
        person: { id: e.person.id, name: `${e.person.lastName} ${e.person.firstName}` },
        assist: e.assistPerson ? { id: e.assistPerson.id, name: `${e.assistPerson.lastName} ${e.assistPerson.firstName}` } : null,
      })),
      lineup: lineups.map((l) => ({ teamId: l.teamId, personId: l.personId, isStarter: l.isStarter, isCaptain: l.isCaptain, number: l.number, staffRole: l.staffRole })),
      officials: match.officials.map((o) => ({
        id: o.id, role: o.role,
        person: { id: o.person.id, name: `${o.person.lastName} ${o.person.firstName}` },
      })),
      referees: referees.map((r) => ({ id: r.id, name: `${r.lastName} ${r.firstName} ${r.middleName ?? ""}`.trim() })),
    });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const { user, match } = await assertMatchAccess(id);
    const body = await req.json();
    const action = body.action as string;

    switch (action) {
      // ---------- Добавление события протокола ----------
      case "event": {
        const { minute, stoppage, type, personId, teamId, assistPersonId } = body;
        if (!(Number(minute) >= 1 && Number(minute) <= 120)) {
          throw new HttpError(422, "Минута должна быть от 1 до 120");
        }
        if (stoppage !== undefined && stoppage !== null && stoppage !== "") {
          if (!(Number(stoppage) >= 1 && Number(stoppage) <= 15)) {
            throw new HttpError(422, "Добавленное время — от +1 до +15");
          }
        }
        const validTypes = [
          "GOAL", "PENALTY", "OWN_GOAL", "YELLOW_CARD", "RED_CARD",
          "SUBSTITUTION",
          "VAR_GOAL_CONFIRM", "VAR_GOAL_CANCEL", "VAR_PENALTY",
        ];
        if (!validTypes.includes(type)) throw new HttpError(422, "Неизвестный тип события");
        if (!personId || !teamId) throw new HttpError(422, "Укажите игрока и команду");

        // Замена = ОДНО событие с двумя игроками: personId — вышедший,
        // assistPersonId — ушедший. Оба обязательны.
        if (type === "SUBSTITUTION" && !assistPersonId) {
          throw new HttpError(422, "Для замены укажите оба игрока: кто выходит и кто уходит");
        }
        if (type === "SUBSTITUTION" && assistPersonId === personId) {
          throw new HttpError(422, "Вышедший и ушедший игрок не могут совпадать");
        }

        // Инварианты Epic 1 + Epic 3. v1.0.44 (аудит №11): замена теперь
        // идёт через общий validateEvent — ОБА участника (вышедший personId
        // и ушедший assistPersonId) проверяются: состав подан → обязаны быть
        // в LineupEntry (запасной/поле); состава нет → заявка на дату матча +
        // не дисквалифицирован. Раньше входящий проверялся только на бан —
        // прямым API можно было «выпустить» произвольного Person.
        // v1.0.52: передаём ТИП события — validateEvent применяет правила
        // состояния матча (замена: вход — только запасной, выход — только
        // с поля; прочие события — только игроки на поле).
        await validateEvent(id, personId, teamId, assistPersonId ?? null, type);

        const event = await db.matchEvent.create({
          data: {
            matchId: id, minute: Number(minute),
            stoppage: stoppage ? Number(stoppage) : null,
            type, personId, teamId, assistPersonId: assistPersonId ?? null,
          },
        });

        // match → LIVE, счёт пересчитывается сразу (в проде — событие в очереди)
        const score = await computeScore(id);
        if (match.status === "SCHEDULED") {
          await db.match.update({ where: { id }, data: { status: "LIVE", homeScore: score.home, awayScore: score.away } });
        } else if (match.status === "LIVE") {
          await db.match.update({ where: { id }, data: { homeScore: score.home, awayScore: score.away } });
        }

        await audit(user, "MatchEvent", event.id, "CREATE", null, { matchId: id, minute, stoppage: stoppage ?? null, type, personId, teamId, assistPersonId: assistPersonId ?? null });
        return Response.json({ ok: true, event, score });
      }

      // ---------- Удаление события ----------
      case "deleteEvent": {
        const { eventId } = body;
        const event = await db.matchEvent.findUnique({ where: { id: eventId } });
        if (!event || event.matchId !== id) throw new HttpError(404, "Событие не найдено");
        if (match.status === "COMPLETED") throw new HttpError(409, "Матч завершён — сначала верните его в работу");
        await db.matchEvent.delete({ where: { id: eventId } });
        const score = await computeScore(id);
        if (match.status !== "SCHEDULED") {
          await db.match.update({ where: { id }, data: { homeScore: score.home, awayScore: score.away } });
        }
        await audit(user, "MatchEvent", eventId, "DELETE", event, null);
        return Response.json({ ok: true, score });
      }

      // ---------- Заявка состава (инвариант: дисквалифицированные запрещены) ----------
      case "lineup": {
        const { teamId, personIds, starters, numbers, captainId } = body as {
          teamId: string; personIds: string[]; starters?: string[];
          // v1.0.28: номера на матч — [{ personId, number }] (у любителей
          // заявка на сезон без номеров, номер живёт в протоколе матча)
          numbers?: { personId: string; number: number | null }[];
          // v1.0.34: капитан — один на команду в ЭТОМ матче (в протоколе,
          // меняется от матча к матче). Игрок из состава, не штаб.
          captainId?: string | null;
          // v1.0.55 (feedback55 №4): должности в штабе НА МАТЧ —
          // [{ personId, role }]. Роль можно назначить и ИГРОКУ состава
          // (играющий помощник тренера, начальник команды-игрок);
          // для заявки-штаба — переопределение роли на этот матч.
          staffRoles?: { personId: string; role: string | null }[];
        };
        if (teamId !== match.homeTeamId && teamId !== match.awayTeamId) throw new HttpError(422, "Команда не участвует в матче");
        if (match.status === "COMPLETED" || match.status === "WALKOVER") throw new HttpError(409, "Матч уже завершён");
        // стартовые ≤ протокола; не указано — все стартовые (легаси-поведение)
        const starterSet = new Set(Array.isArray(starters) ? starters.filter((s) => personIds.includes(s)) : personIds);

        // v1.0.24 (аудит Task 27 🟠-3): дедупликация personIds. У LineupEntry
        // @@unique(matchId, personId) — дубль в списке раньше ронял
        // createMany (P2002) ПОСЛЕ deleteMany, т.е. состав матча терялся.
        const uniqueIds = [...new Set(personIds)];
        if (uniqueIds.length === 0) throw new HttpError(422, "Пустой состав");

        // роли заявки: штаб (не PLAYER) не бывает стартовым и без номера;
        // номера — только игрокам, дубли в одной команде запрещены
        const eligible = await getEligiblePlayers(id, teamId);
        const isStaff = new Set(eligible.filter((p) => p.regRole !== "PLAYER").map((p) => p.personId));
        const nameOf = new Map(eligible.map((p) => [p.personId, p.name]));

        // v1.0.55 (feedback55 №4) · валидация должностей штаба матча: код из
        // единого списка lib/registration-roles.ts (STAFF_ROLE_CODES, без
        // PLAYER) ИЛИ специальность каталога «c:<id>» (v1.0.92, feedback92:
        // импорт Наградиона пишет специальности в протокол матча — ручной
        // редактор должен сохранять их, а не отклонять); должность — только
        // участнику протокола; null/"" — сброс
        const staffRoleMap = new Map<string, string>();
        if (Array.isArray((body as { staffRoles?: unknown }).staffRoles)) {
          const customIds = new Set((await db.customRole.findMany({ select: { id: true } })).map((c) => c.id));
          for (const row of (body as { staffRoles: { personId?: unknown; role?: unknown }[] }).staffRoles) {
            if (!row || typeof row.personId !== "string") continue;
            if (row.role === null || row.role === undefined || row.role === "") continue;
            if (typeof row.role !== "string") {
              throw new HttpError(422, `Должность в штабе «${String(row.role)}» не распознана. Допустимо: ${STAFF_ROLE_CODES.join(", ")} или специальность из каталога (${CUSTOM_ROLE_PREFIX}<id>)`);
            }
            const role = row.role.trim();
            const isCustom = role.startsWith(CUSTOM_ROLE_PREFIX) && customIds.has(role.slice(CUSTOM_ROLE_PREFIX.length));
            if (!isStaffRole(role) && !isCustom) {
              throw new HttpError(422, `Должность в штабе «${role}» не распознана. Допустимо: ${STAFF_ROLE_CODES.join(", ")} или специальность из каталога (${CUSTOM_ROLE_PREFIX}<id>)`);
            }
            if (!uniqueIds.includes(row.personId)) {
              throw new HttpError(422, `Штаб: ${nameOf.get(row.personId) ?? row.personId} не в составе этого матча`);
            }
            staffRoleMap.set(row.personId, role);
          }
        }

        if (match.stage) {
          for (const personId of uniqueIds) {
            const reg = await isRegisteredOn(personId, teamId, match.stage.seasonId, match.kickoff);
            if (!reg) {
              // v1.0.46: заявка есть, но началась ПОЗЖЕ матча — объясняем,
              // как чинить (раньше — сухое «не заявлен», без причины)
              const lateReg = eligible.find((p) => p.personId === personId && !p.registrationOk);
              if (lateReg) {
                throw new HttpError(409, `${lateReg.name}: заявка началась ${new Date(lateReg.registrationStart ?? "").toLocaleDateString("ru-RU")} — позже матча. Нажмите «Подать состав» ещё раз и подтвердите перенос даты заявки на дату матча, либо правьте дату в карточке команды`);
              }
              throw new HttpError(409, `${nameOf.get(personId) ?? "Игрок"} не заявлен за эту команду на дату матча (Registration)`);
            }
            await assertNotSuspended(personId, match.stage.seasonId); // бросит 409 с деталями
          }
        }

        const numberMap = new Map<string, number>();
        if (Array.isArray(numbers)) {
          const seen = new Map<number, string[]>(); // номер → имена игроков
          for (const row of numbers) {
            if (!row || typeof row.personId !== "string" || !uniqueIds.includes(row.personId)) continue;
            if (row.number === null || row.number === undefined || (row.number as unknown) === "") continue;
            const num = Number(row.number);
            if (!Number.isInteger(num) || num < 1 || num > 99) {
              throw new HttpError(422, `Номер игрока ${nameOf.get(row.personId) ?? row.personId}: ${num} — допустимо 1–99`);
            }
            if (isStaff.has(row.personId)) continue; // штабу номера не назначаются
            numberMap.set(row.personId, num);
            const names = seen.get(num) ?? [];
            names.push(nameOf.get(row.personId) ?? "игрок");
            seen.set(num, names);
          }
          const dup = [...seen.entries()].find(([, names]) => names.length > 1);
          if (dup) {
            throw new HttpError(422, `Одинаковые номера в одной команде запрещены: №${dup[0]} у ${dup[1].join(", ")}`);
          }
        }
        for (const pid of starterSet) {
          if (isStaff.has(pid)) starterSet.delete(pid); // тренер не выходит с первых минут
        }
        // v1.0.34 · капитан: из состава, игрок (не штаб), один на команду
        const captain = captainId ? String(captainId) : null;
        if (captain) {
          if (!uniqueIds.includes(captain)) {
            throw new HttpError(422, "Капитан должен быть в составе этой команды");
          }
          if (isStaff.has(captain)) {
            throw new HttpError(422, "Капитан — игрок, а не представитель штаба");
          }
        }

        const old = await db.lineupEntry.findMany({ where: { matchId: id, teamId } });
        // v1.0.24 (аудит Task 27 🟠-3): удаление старого состава и запись
        // нового — ЕДИНОЙ транзакцией: при любой ошибке rollback возвращает
        // прежний состав, а не оставляет матч без него.
        await db.$transaction([
          db.lineupEntry.deleteMany({ where: { matchId: id, teamId } }),
          db.lineupEntry.createMany({
            data: uniqueIds.map((personId) => ({
              matchId: id, teamId, personId, isStarter: starterSet.has(personId),
              isCaptain: captain === personId,
              // v1.0.28: только номера, введённые при заполнении протокола —
              // автоматическая нумерация «по порядку списка» убрана
              number: numberMap.get(personId) ?? null,
              // v1.0.55: должность в штабе на этот матч (игроку — «играющий
              // сотрудник», заявке-штабу — переопределение на матч)
              staffRole: staffRoleMap.get(personId) ?? null,
            })),
          }),
        ]);
        await audit(user, "Lineup", `${id}:${teamId}`, "UPDATE",
          old.map((l) => ({ personId: l.personId, isStarter: l.isStarter, isCaptain: l.isCaptain, number: l.number, staffRole: l.staffRole })),
          uniqueIds.map((p) => ({ personId: p, isStarter: starterSet.has(p), isCaptain: captain === p, number: numberMap.get(p) ?? null, staffRole: staffRoleMap.get(p) ?? null })));
        return Response.json({ ok: true, starters: starterSet.size, bench: uniqueIds.length - starterSet.size, numbered: numberMap.size });
      }

      // ---------- Файл протокола (скан/PDF) ----------
      case "protocol": {
        const { protocolUrl, protocolFileName } = body as { protocolUrl?: string; protocolFileName?: string };
        if (protocolUrl && !/^\/api\/media\/[a-z0-9]+$/i.test(protocolUrl)) {
          throw new HttpError(422, "Некорректная ссылка на файл");
        }
        const oldValue = { protocolUrl: match.protocolUrl, protocolFileName: match.protocolFileName };
        await db.match.update({
          where: { id },
          data: { protocolUrl: protocolUrl || null, protocolFileName: protocolFileName || null },
        });
        await audit(user, "Match", id, "UPDATE", oldValue, { protocolUrl: protocolUrl || null, protocolFileName: protocolFileName || null });
        return Response.json({ ok: true });
      }

      // ---------- Назначение главного судьи ----------
      case "referee": {
        const { refereeId } = body;
        // v1.0.34: кандидат — ЛЮБОЙ представитель судейского корпуса
        // (карточка REFEREE либо легаси-должность): «Матренин-инспектор»
        // может быть главным судьёй — должность назначается в матче
        const ref = await db.person.findFirst({
          where: { id: refereeId, OR: [{ isReferee: true }, { roles: { hasSome: REFEREE_CONFLICT_CODES } }] },
        });
        if (!ref) throw new HttpError(422, "Указанный судья не найден (нужна принадлежность судейскому корпусу)");
        // «Судья ≠ игрок»: не назначать судёй игрока этого сезона и
        // заявленных за команды-участницы (товарищеские — без сезона)
        await assertRefereeAssignmentAllowed(db, refereeId, match.stage?.seasonId ?? null, [match.homeTeamId, match.awayTeamId]);
        // главный судья не может быть сам себе помощником: другие роли
        // этого человека в бригаде матча снимаются автоматически
        await db.matchOfficial.deleteMany({ where: { matchId: id, personId: refereeId, NOT: { role: "REFEREE" } } });
        await db.$transaction([
          db.match.update({ where: { id }, data: { refereeId } }),
          db.matchOfficial.upsert({
            where: { matchId_personId_role: { matchId: id, personId: refereeId, role: "REFEREE" } },
            create: { matchId: id, personId: refereeId, role: "REFEREE" },
            update: {},
          }),
        ]);
        await audit(user, "Match", id, "UPDATE", { refereeId: match.refereeId }, { refereeId });
        return Response.json({ ok: true });
      }

      // ---------- Бригада матча: добавить официальное лицо ----------
      case "official": {
        const { role, personId } = body as { role: string; personId: string };
        if (!MATCH_OFFICIAL_ROLE_CODES.has(role)) throw new HttpError(422, "Неизвестная роль бригады");
        if (role === "REFEREE") throw new HttpError(422, "Главный судья назначается отдельным действием");
        if (!personId) throw new HttpError(422, "Укажите персону");
        const person = await db.person.findUnique({ where: { id: personId } });
        if (!person) throw new HttpError(404, "Персона не найдена");

        const exists = await db.matchOfficial.findUnique({
          where: { matchId_personId_role: { matchId: id, personId, role } },
        });
        if (exists) throw new HttpError(409, `${officialRoleName(role)} уже назначен`);
        // одна роль на персону: например, главный судья не может быть
        // одновременно помощником в этом же матче
        const anyRole = await db.matchOfficial.findFirst({ where: { matchId: id, personId } });
        const isMatchReferee = match.refereeId === personId;
        if (anyRole || isMatchReferee) {
          throw new HttpError(
            409,
            `Этот человек уже в бригаде матча (${officialRoleName(anyRole?.role ?? "REFEREE")}) — одна роль на персону`
          );
        }

        // Нейтральность: конфликт интересов с командами-участницами
        await assertRefereeAssignmentAllowed(db, personId, match.stage?.seasonId ?? null, [match.homeTeamId, match.awayTeamId], role);

        const official = await db.matchOfficial.create({ data: { matchId: id, personId, role } });
        await audit(user, "MatchOfficial", official.id, "CREATE", null, { matchId: id, personId, role });
        return Response.json({ ok: true, official });
      }

      // ---------- Бригада матча: убрать официальное лицо ----------
      case "officialRemove": {
        const { officialId } = body as { officialId: string };
        const official = await db.matchOfficial.findUnique({ where: { id: officialId } });
        if (!official || official.matchId !== id) throw new HttpError(404, "Официальное лицо не найдено");
        await db.matchOfficial.delete({ where: { id: officialId } });
        await audit(user, "MatchOfficial", officialId, "DELETE", official, null);
        return Response.json({ ok: true });
      }

      // ---------- Завершение ----------
      case "complete": {
        const score = await completeMatch(id, user);
        return Response.json({ ok: true, score });
      }

      // ---------- Техническое поражение (Epic 2) ----------
      case "walkover": {
        const { walkoverType, note } = body;
        if (!["HOME", "AWAY", "BOTH"].includes(walkoverType)) throw new HttpError(422, "Неверный тип техпоражения");
        await assignWalkover(id, walkoverType, user, note);
        return Response.json({ ok: true });
      }

      // ---------- Reopen (только супер-админ) ----------
      case "reset": {
        if (user.role !== "SUPER_ADMIN") throw new HttpError(403, "Только супер-администратор может вернуть матч в работу");
        await resetMatch(id, user);
        return Response.json({ ok: true });
      }

      default:
        throw new HttpError(422, "Неизвестное действие");
    }
  } catch (e) {
    return errorResponse(e);
  }
}

export const dynamic = "force-dynamic";

// ---------- Редактирование матча ----------
// v1.0.19: завершённый матч можно редактировать по БЕЗОПАСНЫМ полям —
// дата/время, стадион, тур, примечание, бригада (протокол не затрагивается).
// Команды и статус по-прежнему только до завершения (статус COMPLETED
// управляется протоколом: complete / reset).
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireRole("LEAGUE_ADMIN", "SUPER_ADMIN");
    const { id } = await ctx.params;
    await assertMatchInScope(user, id);
    const match = await db.match.findUnique({ where: { id }, include: { _count: { select: { events: true, lineups: true } }, stage: { select: { seasonId: true } } } });
    if (!match) throw new HttpError(404, "Матч не найден");
    const isFinished = match.status === "COMPLETED" || match.status === "WALKOVER";
    const body = await req.json();
    const data: Record<string, unknown> = {};

    if (body.kickoff !== undefined) {
      const d = new Date(String(body.kickoff));
      if (Number.isNaN(d.getTime())) throw new HttpError(422, "Некорректная дата начала");
      data.kickoff = d;
    }
    if (body.round !== undefined) data.round = body.round ? Number(body.round) : null;
    // v1.0.54: «Важный матч» — пометка администратора (правится всегда,
    // в т.ч. у завершённого: это презентационный флаг, не результат)
    if (body.isImportant !== undefined) data.isImportant = !!body.isImportant;
    if (body.stadiumId !== undefined) {
      if (body.stadiumId) {
        const st = await db.stadium.findUnique({ where: { id: body.stadiumId } });
        if (!st) throw new HttpError(404, "Стадион не найден");
      }
      data.stadiumId = body.stadiumId || null;
    }
    if (body.refereeId !== undefined) {
      if (body.refereeId) {
        const ref = await db.person.findFirst({
          where: { id: body.refereeId, OR: [{ isReferee: true }, { roles: { hasSome: REFEREE_CONFLICT_CODES } }] },
        });
        if (!ref) throw new HttpError(422, "Указанный судья не найден (нужна принадлежность судейскому корпусу)");
        // «Судья ≠ игрок» в этом чемпионате+сезоне и запрет судить свою команду
        await assertRefereeAssignmentAllowed(db, body.refereeId, match.stage?.seasonId ?? null, [match.homeTeamId, match.awayTeamId]);
      }
      data.refereeId = body.refereeId || null;
    }
    if (body.note !== undefined) data.note = body.note || null;
    if (body.status !== undefined) {
      if (isFinished) {
        throw new HttpError(409, `Статус «${match.status === "COMPLETED" ? "Завершён" : "Техпоражение"}» управляется протоколом: верните матч в работу (Reset) на вкладке «Завершение»`);
      }
      if (!["SCHEDULED", "POSTPONED"].includes(body.status)) throw new HttpError(422, "Статус: SCHEDULED или POSTPONED (LIVE/COMPLETED управляются протоколом)");
      data.status = body.status;
    }
    if (body.homeTeamId !== undefined || body.awayTeamId !== undefined) {
      if (match._count.events > 0 || match._count.lineups > 0) {
        throw new HttpError(409, "Нельзя менять команды: у матча уже есть события или составы");
      }
      const homeId = body.homeTeamId ?? match.homeTeamId;
      const awayId = body.awayTeamId ?? match.awayTeamId;
      if (homeId === awayId) throw new HttpError(422, "Команды должны различаться");
      const [home, away] = await Promise.all([
        db.team.findUnique({ where: { id: homeId } }),
        db.team.findUnique({ where: { id: awayId } }),
      ]);
      if (!home || !away) throw new HttpError(404, "Одна из команд не найдена");
      if (body.homeTeamId !== undefined) data.homeTeamId = homeId;
      if (body.awayTeamId !== undefined) data.awayTeamId = awayId;
    }

    const updated = await db.match.update({ where: { id }, data });

    // ---------- Бригада матча (полная синхронизация массивом) ----------
    if (Array.isArray(body.officials)) {
      const desired = (body.officials as { role: string; personId: string }[]).filter(
        (o) => o && MATCH_OFFICIAL_ROLE_CODES.has(o.role) && o.personId
      );
      // дубликаты пар роль+персона — ошибка
      const seen = new Set<string>();
      for (const o of desired) {
        const key = `${o.role}:${o.personId}`;
        if (seen.has(key)) throw new HttpError(422, "Дубликат в бригаде: одна и та же персона в одной роли");
        seen.add(key);
      }
      // ОДНА роль на персону в матче: главный судья не может быть сам себе
      // помощником (фидбек v1.0.20) — персона встречается в бригаде ровно
      // один раз, в какой бы роли её ни вносили.
      const byPerson = new Map<string, string>();
      for (const o of desired) {
        const prevRole = byPerson.get(o.personId);
        if (prevRole) {
          throw new HttpError(
            422,
            `Персона уже в бригаде в роли «${officialRoleName(prevRole)}» — один человек не может занимать две роли в одном матче`
          );
        }
        byPerson.set(o.personId, o.role);
      }
      const current = await db.matchOfficial.findMany({ where: { matchId: id } });

      // главный судья — отдельно (синхронизация refereeId)
      const desiredReferee = desired.find((o) => o.role === "REFEREE");
      if (desiredReferee && desiredReferee.personId !== match.refereeId) {
        const ref = await db.person.findFirst({
          where: { id: desiredReferee.personId, OR: [{ isReferee: true }, { roles: { hasSome: REFEREE_CONFLICT_CODES } }] },
        });
        if (!ref) throw new HttpError(422, "Указанный главный судья не найден (нужна принадлежность судейскому корпусу)");
        await assertRefereeAssignmentAllowed(db, desiredReferee.personId, match.stage?.seasonId ?? null, [match.homeTeamId, match.awayTeamId]);
        await db.match.update({ where: { id }, data: { refereeId: desiredReferee.personId } });
      }
      if (!desiredReferee && match.refereeId && body.refereeId === undefined) {
        // главный судья убран из бригады — снять и с матча
        await db.match.update({ where: { id }, data: { refereeId: null } });
      }

      // добавляем новые назначения (кроме REFEREE — уже обработан)
      for (const o of desired) {
        if (o.role === "REFEREE") {
          await db.matchOfficial.upsert({
            where: { matchId_personId_role: { matchId: id, personId: o.personId, role: "REFEREE" } },
            create: { matchId: id, personId: o.personId, role: "REFEREE" },
            update: {},
          });
          continue;
        }
        const exists = current.some((c) => c.role === o.role && c.personId === o.personId);
        if (!exists) {
          const person = await db.person.findUnique({ where: { id: o.personId } });
          if (!person) throw new HttpError(404, `Персона для роли «${officialRoleName(o.role)}» не найдена`);
          await assertRefereeAssignmentAllowed(db, o.personId, match.stage?.seasonId ?? null, [match.homeTeamId, match.awayTeamId], o.role);
          await db.matchOfficial.create({ data: { matchId: id, personId: o.personId, role: o.role } });
        }
      }
      // удаляем снятые назначения
      for (const c of current) {
        const still = desired.some((o) => o.role === c.role && o.personId === c.personId);
        if (!still) await db.matchOfficial.delete({ where: { id: c.id } });
      }
      await audit(user, "Match", id, "UPDATE", { officials: current.map((c) => ({ role: c.role, personId: c.personId })) }, { officials: desired });
    }

    await audit(user, "Match", id, "UPDATE", match, updated);
    return Response.json({ ok: true, match: updated });
  } catch (e) {
    return errorResponse(e);
  }
}

// ---------- Удаление матча (v1.0.32: ПОЛНЫЙ каскад — любой матч) ----------
// Раньше 409 «сначала очистите протокол» завел пользователя в тупик
// (инструмента очистки не существовало). Теперь: матч с протоколом
// удаляется так же свободно — с явным предупреждением в UI о том, что
// именно уйдёт (события/составы/бригада/оценки/дисциплина) и что
// останется (игроки/команды/судьи/стадионы/заявки).
export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireRole("LEAGUE_ADMIN", "SUPER_ADMIN");
    const { id } = await ctx.params;
    await assertMatchInScope(user, id);
    const report = await deleteMatchCascade(id, user);
    return Response.json({ ok: true, removed: report });
  } catch (e) {
    return errorResponse(e);
  }
}
