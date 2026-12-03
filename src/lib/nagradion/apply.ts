// ============================================================
// Наградион · применение протокола матча к базе SCORESBOX.
//
// Философия — как у массового импорта (api/admin/import):
//  • идемпотентность по ЕСТЕСТВЕННЫМ ключам: стадион/команда —
//    по названию, персона — по ФИО (+дата рождения, если известна),
//    матч — по командам + (тур | дата) в выбранном сезоне;
//  • dryRun: все записи идут в транзакции, которая откатывается —
//    превью показывает полный план без записи;
//  • повторный импорт того же матча ОБНОВЛЯЕТ протокол: события,
//    составы и бригада перезаписываются.
//
// v1.0.64 (редактируемое превью):
//  • протокол может прийти отредактированным с клиента — перед
//    apply он строго перепроверяется (validate.ts);
//  • reopen: завершённый матч можно вернуть в работу и перезаписать
//    протокол (опция reopen: сброс + повтор, дисциплина откатывается
//    штатным resetMatch);
//  • тёзки не «просто предупреждение»: в отчёт возвращаются КАНДИДАТЫ
//    (mergeSuggestions) — панель показывает сравнение бок-о-бок и
//    кнопку Merge профилей;
//  • должности из превью: роль штаба/судьи выбирает администратор
//    (roleCode), «Президент»-подобные клубные должности по умолчанию
//    пропускаются — в матчевом протоколе международных (UEFA team
//    sheet) их нет;
//  • сквозная заявка: игрок, заявленный за ДРУГУЮ команду, помечается
//    «*» (международная конвенция протоколов: сноска-звёздочка) и
//    пишется в LineupEntry.crossFromLabel;
//  • P2002 (уникальный ключ) больше не роняет импорт 500-й: дубликаты
//    строк ловятся и превращаются в предупреждения.
// ============================================================

import { Prisma } from "@prisma/client";
import type { Prisma as PrismaTypes } from "@prisma/client";
import { db } from "@/lib/db";
import type { SessionUser } from "@/lib/auth";
import { audit, completeMatch, resetMatch } from "@/lib/engine/lifecycle";
import { REGISTRATION_ROLE_CODES } from "@/lib/registration-roles";
import {
  NAGRADION_EVENT_ICON_MAP,
  NAGRADION_REFEREE_ROLE_MAP,
  NAGRADION_STAFF_ROLE_MAP,
  type NagradionMergeCandidate,
  type NagradionMergeSuggestion,
  type NagradionProtocol,
} from "./types";
import { splitFullName } from "./parse";

type Tx = PrismaTypes.TransactionClient;

export interface NagradionApplyOptions {
  /** Создавать отсутствующие команды (по названию) */
  createMissingTeams?: boolean;
  /** Создавать отсутствующих людей (игроки/судьи/штаб) */
  createMissingPersons?: boolean;
  /** Создавать заявки сезона для игроков/штаба (полные составы на сайте) */
  createRegistrations?: boolean;
  /** Завершать матч (COMPLETED + дисциплина), если сыгран и есть главный судья */
  autoComplete?: boolean;
  /** Вернуть ЗАВЕРШЁННЫЙ матч в работу (resetMatch: сброс + откат дисциплины) и перезаписать протокол */
  reopen?: boolean;
}

export interface NagradionActionRow {
  kind: "stadium" | "team" | "person" | "registration" | "match" | "lineup" | "event" | "official";
  name: string;
  status: "created" | "updated" | "exists" | "skipped" | "error";
  message?: string;
}

export interface NagradionApplyResult {
  ok: boolean;
  dryRun: boolean;
  match: { id: string; mode: "create" | "update" } | null;
  actions: NagradionActionRow[];
  warnings: { code: string; message: string }[];
  computedScore: { home: number; away: number } | null;
  /** Тёзки для сравнения: 2+ персоны с тем же ФИО — Merge профилей в панели */
  mergeSuggestions: NagradionMergeSuggestion[];
}

/** Блокирующая ошибка импорта (→ HTTP 422 с собранным отчётом) */
export class NagradionApplyError extends Error {}

/** Матч завершён: панель предлагает «вернуть в работу и повторить импорт» */
export class NagradionReopenRequiredError extends NagradionApplyError {}

/** Сигнал отката dryRun: транзакция не коммитится, отчёт уже собран */
class DryRunRollback {
  result: NagradionApplyResult;
  constructor(result: NagradionApplyResult) {
    this.result = result;
  }
}

type Resolved =
  | { personId: string }
  | { ambiguous: NagradionMergeCandidate[] }
  | { skipped: string };

/** Уникальное нарушение ключа (P2002) — превращаем в понятное сообщение */
const isP2002 = (e: unknown): e is Prisma.PrismaClientKnownRequestError =>
  e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

const p2002Message = (e: Prisma.PrismaClientKnownRequestError): string => {
  const target = Array.isArray(e.meta?.target) ? (e.meta!.target as string[]).join(", ") : String(e.meta?.target ?? "?");
  return `запись с таким уникальным значением уже существует (${target})`;
};

/** Счёт по событиям — логика engine/lifecycle.computeScore */
function scoreFromEvents(protocol: NagradionProtocol): { home: number; away: number } {
  let home = 0;
  let away = 0;
  for (const e of protocol.events) {
    const type = NAGRADION_EVENT_ICON_MAP[e.icon];
    if (type !== "GOAL" && type !== "PENALTY" && type !== "OWN_GOAL") continue;
    const own = type === "OWN_GOAL";
    if ((e.team === "home" && !own) || (e.team === "away" && own)) home++;
    else away++;
  }
  return { home, away };
}

export async function applyNagradionProtocol(
  protocol: NagradionProtocol,
  ctx: { user: SessionUser; seasonId: string | "friendly" },
  opts: NagradionApplyOptions = {},
  dryRun = false
): Promise<NagradionApplyResult> {
  const o = {
    createMissingTeams: true,
    createMissingPersons: true,
    createRegistrations: true,
    autoComplete: true,
    reopen: false,
    ...opts,
  };
  const r: NagradionApplyResult = {
    ok: false,
    dryRun,
    match: null,
    actions: [],
    warnings: [...protocol.warnings],
    computedScore: null,
    mergeSuggestions: [],
  };
  const warn = (code: string, message: string) => {
    if (!r.warnings.some((w) => w.code === code && w.message === message)) r.warnings.push({ code, message });
  };
  const suggestMerge = (who: string, candidates: NagradionMergeCandidate[]) => {
    if (!candidates.length) return;
    if (!r.mergeSuggestions.some((s) => s.who === who)) r.mergeSuggestions.push({ who, candidates });
  };

  // reopen: транзакция может потребовать вернуть матч в работу (сброс +
  // откат дисциплины — resetMatch ведёт СВОЮ транзакцию). Поэтому первый
  // проход бросает ReopenRequired, мы сбрасываем матч и повторяем ЦЕЛИКОМ.
  for (let attempt = 0; ; attempt++) {
    try {
      return await runApply(protocol, ctx, o, dryRun, r, warn, suggestMerge);
    } catch (e) {
      if (e instanceof ReopenRequired && attempt === 0 && !dryRun) {
        r.actions.length = 0; // первый проход откатился — его план недействителен
        // сброс завершённого матча (откат дисциплины + статус SCHEDULED)
        await resetMatch(e.matchId, ctx.user);
        r.actions.push({ kind: "match", name: e.matchId, status: "updated", message: "возвращён в работу (дисциплина откатывается)" });
        continue; // повтор: матч уже SCHEDULED → путь update
      }
      throw e;
    }
  }
}

/** Внутренний сигнал: матч завершён, нужен resetMatch снаружи транзакции */
class ReopenRequired extends Error {
  constructor(public matchId: string) {
    super("reopen required");
  }
}

async function runApply(
  protocol: NagradionProtocol,
  ctx: { user: SessionUser; seasonId: string | "friendly" },
  o: Required<NagradionApplyOptions>,
  dryRun: boolean,
  r: NagradionApplyResult,
  warn: (code: string, message: string) => void,
  suggestMerge: (who: string, candidates: NagradionMergeCandidate[]) => void
): Promise<NagradionApplyResult> {
  let pendingFinish = false;
  try {
    await db.$transaction(
      async (tx) => {
        // ---------- 1. Сезон / этап ----------
        let stageId: string | null = null;
        let seasonStart: Date | null = null;
        const isFriendly = ctx.seasonId === "friendly";
        if (!isFriendly) {
          const season = await tx.season.findUnique({ where: { id: ctx.seasonId } });
          if (!season) throw new NagradionApplyError("Сезон не найден — выберите сезон в панели импорта");
          seasonStart = season.startDate;
          const stages = await tx.stage.findMany({ where: { seasonId: season.id }, orderBy: { name: "asc" } });
          stageId =
            stages[0]?.id ??
            (
              await tx.stage.create({
                data: { seasonId: season.id, name: "Регулярный чемпионат", type: "ROUND_ROBIN" },
              })
            ).id;
        }

        // ---------- 2. Стадион ----------
        let stadiumId: string | null = null;
        if (protocol.stadium.name) {
          const found = await tx.stadium.findMany({
            where: { name: { equals: protocol.stadium.name, mode: "insensitive" } },
          });
          const sameCity = found.find(
            (s) => protocol.stadium.city && s.city?.toLowerCase() === protocol.stadium.city!.toLowerCase()
          );
          if (sameCity) {
            stadiumId = sameCity.id;
            r.actions.push({ kind: "stadium", name: sameCity.name, status: "exists" });
          } else if (found[0]) {
            stadiumId = found[0].id;
            warn("STADIAM_CITY_DIFF", `Стадион «${found[0].name}» найден без города «${protocol.stadium.city}» — используется существующий`);
            r.actions.push({ kind: "stadium", name: found[0].name, status: "exists", message: "город отличается" });
          } else {
            const created = await tx.stadium.create({
              data: {
                name: protocol.stadium.name,
                city: protocol.stadium.city ?? null,
                address: protocol.stadium.address ?? null,
              },
            });
            stadiumId = created.id;
            r.actions.push({ kind: "stadium", name: created.name, status: "created" });
          }
        }

        // ---------- 3. Команды ----------
        const ensureTeam = async (name: string, city?: string): Promise<string> => {
          const found = await tx.team.findMany({ where: { name: { equals: name, mode: "insensitive" } } });
          if (found.length > 1) {
            const sameCity = city ? found.find((t) => t.city?.toLowerCase() === city.toLowerCase()) : undefined;
            const pick = sameCity ?? found[0];
            warn("TEAM_NAME_AMBIGUOUS", `Команда «${name}»: в базе ${found.length} однофамильцев — взят первый совпадающий по городу`);
            r.actions.push({ kind: "team", name: pick.name, status: "exists", message: `однофамильцев: ${found.length}` });
            return pick.id;
          }
          if (found.length === 1) {
            if (city && !found[0].city) {
              await tx.team.update({ where: { id: found[0].id }, data: { city } });
              r.actions.push({ kind: "team", name: found[0].name, status: "updated", message: "дописан город" });
            } else {
              r.actions.push({ kind: "team", name: found[0].name, status: "exists" });
            }
            return found[0].id;
          }
          if (!o.createMissingTeams) {
            throw new NagradionApplyError(`Команда «${name}» не найдена — включите создание команд или заведите её вручную`);
          }
          const created = await tx.team.create({ data: { name, city: city ?? null } });
          r.actions.push({ kind: "team", name: created.name, status: "created" });
          return created.id;
        };
        const homeTeamId = await ensureTeam(protocol.teams.home.name, protocol.teams.home.city);
        const awayTeamId = await ensureTeam(protocol.teams.away.name, protocol.teams.away.city);

        // ---------- 4. Матч: найти по командам + (тур | дата ±36ч) ----------
        let kickoff = protocol.kickoff ? new Date(protocol.kickoff) : null;
        if (kickoff && Number.isNaN(kickoff.getTime())) {
          kickoff = null;
          warn("DATE_UNPARSED", `Дата источника «${protocol.kickoff}» не распознана`);
        }
        const candidates = await tx.match.findMany({
          where: isFriendly ? { isFriendly: true } : { stage: { seasonId: ctx.seasonId } },
        });
        const samePair = candidates.filter(
          (m) =>
            m.homeTeamId === homeTeamId &&
            m.awayTeamId === awayTeamId &&
            (m.round != null && protocol.round != null
              ? m.round === protocol.round
              : !!(kickoff && m.kickoff && Math.abs(m.kickoff.getTime() - kickoff.getTime()) < 36 * 3600 * 1000))
        );
        if (samePair.length > 1) {
          throw new NagradionApplyError(
            `В сезоне уже ${samePair.length} матчей «${protocol.teams.home.name} — ${protocol.teams.away.name}» (тур ${protocol.round}): удалите дубль и повторите импорт`
          );
        }
        let matchId: string;
        let mode: "create" | "update";
        const existing = samePair[0];
        if (existing) {
          if (existing.status === "COMPLETED" || existing.status === "WALKOVER") {
            // v1.0.64: вернуть в работу может сам импорт (опция reopen) —
            // сброс и откат дисциплины делает resetMatch снаружи транзакции
            if (o.reopen && !dryRun) throw new ReopenRequired(existing.id);
            throw new NagradionReopenRequiredError(
              `Матч «${protocol.teams.home.name} — ${protocol.teams.away.name}» уже завершён (${existing.status}) — нажмите «Вернуть матч в работу и повторить импорт»: протокол перезапишется, дисциплина пересчитается`
            );
          }
          mode = "update";
          matchId = existing.id;
          await tx.match.update({
            where: { id: matchId },
            data: {
              ...(kickoff ? { kickoff } : {}),
              ...(protocol.round != null ? { round: protocol.round } : {}),
              ...(stadiumId ? { stadiumId } : {}),
            },
          });
          // протокол перезаписывается целиком (события/составы/бригада)
          await tx.matchEvent.deleteMany({ where: { matchId } });
          await tx.lineupEntry.deleteMany({ where: { matchId } });
          await tx.matchOfficial.deleteMany({ where: { matchId } });
          await tx.match.update({ where: { id: matchId }, data: { refereeId: null } });
          r.actions.push({ kind: "match", name: matchId, status: "updated", message: "протокол перезаписан" });
        } else {
          if (!kickoff) throw new NagradionApplyError("На источнике нет даты матча — создайте матч вручную, затем повторите импорт");
          mode = "create";
          const created = await tx.match.create({
            data: {
              isFriendly,
              stageId,
              round: protocol.round,
              kickoff: kickoff!,
              homeTeamId,
              awayTeamId,
              stadiumId,
              status: "SCHEDULED",
            },
          });
          matchId = created.id;
          r.actions.push({ kind: "match", name: matchId, status: "created", message: `тур ${protocol.round ?? "—"}` });
        }
        r.match = { id: matchId, mode };

        // ---------- 5. Персоны ----------
        const personCache = new Map<string, Resolved>();
        const resolvePerson = async (
          key: string,
          fullName: string,
          kind: "player" | "referee" | "staff",
          extra?: { birthDate?: string | null; roleCode?: string; goalkeeper?: boolean }
        ): Promise<Resolved> => {
          const cached = personCache.get(key);
          if (cached) return cached;
          const { lastName, firstName, middleName } = splitFullName(fullName);
          if (!lastName || !firstName) {
            const res: Resolved = { skipped: `ФИО «${fullName}» не распознано` };
            personCache.set(key, res);
            return res;
          }
          let candidates = await tx.person.findMany({
            where: {
              AND: [
                { lastName: { equals: lastName, mode: "insensitive" } },
                { firstName: { equals: firstName, mode: "insensitive" } },
              ],
            },
          });
          if (middleName) {
            const strict = candidates.filter(
              (p) => p.middleName?.toLowerCase() === middleName.toLowerCase()
            );
            if (strict.length > 0) candidates = strict;
          }
          if (extra?.birthDate) {
            const bd = new Date(extra.birthDate);
            if (!Number.isNaN(bd.getTime())) {
              const same = candidates.filter((p) => p.birthDate?.getTime() === bd.getTime());
              if (same.length > 0) candidates = same;
            }
          }
          let res: Resolved;
          if (candidates.length > 1) {
            // v1.0.64: тёзки — не «просто предупреждение»: отдаём кандидатов
            // в отчёт (панель показывает сравнение бок-о-бок + Merge)
            const briefs: NagradionMergeCandidate[] = [];
            for (const p of candidates.slice(0, 5)) {
              const regs = await tx.registration.findMany({
                where: { personId: p.id },
                include: { team: { select: { name: true } } },
                orderBy: { startDate: "desc" },
                take: 3,
              });
              briefs.push({
                id: p.id,
                name: `${p.lastName} ${p.firstName} ${p.middleName ?? ""}`.trim(),
                teams: regs.map((x) => x.team.name),
                roles: p.roles,
              });
            }
            suggestMerge(fullName, briefs);
            res = { ambiguous: briefs };
          } else if (candidates.length === 1) {
            const p = candidates[0];
            // судья без роли REFEREE — дописываем роль (иначе не назначить в матч)
            if (kind === "referee" && !p.isReferee && !p.roles.includes("REFEREE")) {
              await tx.person.update({
                where: { id: p.id },
                data: { roles: [...p.roles, "REFEREE"], isReferee: true },
              });
              r.actions.push({ kind: "person", name: fullName, status: "updated", message: "добавлена роль REFEREE" });
            } else {
              r.actions.push({ kind: "person", name: fullName, status: "exists" });
            }
            res = { personId: p.id };
          } else if (!o.createMissingPersons) {
            res = { skipped: `«${fullName}» нет в базе — создание отключено` };
          } else {
            try {
              const created = await tx.person.create({
                data: {
                  lastName,
                  firstName,
                  middleName,
                  roles: kind === "referee" ? ["REFEREE"] : kind === "staff" && extra?.roleCode ? [extra.roleCode] : ["PLAYER"],
                  isReferee: kind === "referee",
                  ...(kind === "player" && extra?.goalkeeper ? { position: "GK" } : {}),
                },
              });
              r.actions.push({ kind: "person", name: fullName, status: "created", message: kind === "player" ? "игрок" : kind === "referee" ? "судья" : "штаб" });
              res = { personId: created.id };
            } catch (e) {
              if (isP2002(e)) res = { skipped: `«${fullName}»: ${p2002Message(e)}` };
              else throw e;
            }
          }
          personCache.set(key, res);
          return res;
        };
        const pid = (res: Resolved): string | null => ("personId" in res ? res.personId : null);

        // ---------- 6. Составы + штаб ----------
        const teamIds = { home: homeTeamId, away: awayTeamId };
        const resolvedPlayersByTeam: Record<"home" | "away", { personId: string; player: (typeof protocol.teams.home.players)[number] }[]> = { home: [], away: [] };
        // v1.0.64: seen — на ВЕСЬ матч, не на команду: одна персона не может
        // числиться в двух составах одного матча (LineupEntry @@unique([matchId,
        // personId]) — раньше это роняло импорт «уникальное значение уже существует»,
        // например сквозной игрок, попавший в оба протокола на источнике)
        const seen = new Set<string>();
        for (const side of ["home", "away"] as const) {
          const team = protocol.teams[side];
          const teamId = teamIds[side];
          const entries: Prisma.LineupEntryCreateManyInput[] = [];
          const numbers = new Map<number, string>();
          let starters = 0;
          for (const p of team.players) {
            const res = await resolvePerson(`${side}:player:${p.name}`, p.name, "player", { goalkeeper: p.goalkeeper });
            const personId = pid(res);
            if (!personId) {
              const why =
                "ambiguous" in res
                  ? `«${p.name}» — несколько тёзок в базе, объедините профили (Merge) и повторите`
                  : "skipped" in res
                    ? res.skipped
                    : "не сопоставлен";
              warn("PERSON_NOT_MAPPED", `${team.name}: ${why}`);
              continue;
            }
            if (seen.has(personId)) {
              warn("CROSS_TEAM_DUPLICATE", `${team.name}: ${p.name} уже записан в этот матч другой строкой — дубль пропущен`);
              continue;
            }
            seen.add(personId);
            let number: number | null = p.number ?? null;
            if (number !== null) {
              if (numbers.has(number)) {
                warn("DUPLICATE_NUMBER", `${team.name}: номер ${number} у ${p.name} и ${numbers.get(number)} — у первого`);
                number = null;
              } else {
                numbers.set(number, p.name);
              }
            }
            if (p.bench === 0) starters++;
            entries.push({
              matchId,
              teamId,
              personId,
              isStarter: p.bench === 0,
              isCaptain: p.captain,
              number,
              // v1.0.64: сквозная заявка (на Наградионе «ф») — международная
              // метка «*» со сноской: «Из заявки {команда} · {турнир}»
              crossFromLabel: p.crossRegistration
                ? `Из заявки ${p.crossRegistration.sourceTeam} · ${p.crossRegistration.sourceTournament}`
                : null,
            });
            resolvedPlayersByTeam[side].push({ personId, player: p });
          }
          for (const off of team.officials) {
            // v1.0.64: роль выбрал администратор в превью (roleCode) или
            // автомаппинг по названию; "" — осознанный пропуск (клубные
            // должности — «Президент» и т.п. — в матчевом протоколе нет)
            const roleCode =
              off.roleCode !== undefined
                ? off.roleCode || null
                : (NAGRADION_STAFF_ROLE_MAP[off.role.trim().toLowerCase()] ?? null);
            if (!roleCode) {
              if (off.roleCode === undefined) {
                warn("STAFF_ROLE_UNKNOWN", `${team.name}: должность «${off.role}» (${off.fullName}) не поддерживается — пропущена`);
              } else {
                r.actions.push({ kind: "lineup", name: `${team.name} · ${off.role}`, status: "skipped", message: `${off.fullName} — должность исключена в превью` });
              }
              continue;
            }
            const res = await resolvePerson(`${side}:staff:${off.fullName}`, off.fullName, "staff", { roleCode });
            const personId = pid(res);
            if (!personId) {
              warn("PERSON_NOT_MAPPED", `${team.name}: должность «${off.role}» — ${off.fullName} не сопоставлен${"ambiguous" in res ? " (тёзки — Merge)" : ""}`);
              continue;
            }
            if (seen.has(personId)) continue; // играющий сотрудник уже в составе
            seen.add(personId);
            entries.push({ matchId, teamId, personId, isStarter: false, isCaptain: false, number: null, staffRole: roleCode });
          }
          if (entries.length > 0) await tx.lineupEntry.createMany({ data: entries });
          r.actions.push({
            kind: "lineup",
            name: team.name,
            status: "updated",
            message: `${entries.length} чел. (стартовых: ${starters}, с номерами: ${numbers.size})`,
          });

          // ---------- 7. Заявки сезона ----------
          if (!isFriendly && o.createRegistrations) {
            let createdRegs = 0;
            const kickoffForReg = kickoff ?? seasonStart ?? new Date();
            const ensureRegistration = async (personId: string, roleCode: string, number: number | null) => {
              const has = await tx.registration.findFirst({
                where: { personId, teamId, seasonId: ctx.seasonId, OR: [{ endDate: null }, { endDate: { gte: kickoffForReg } }] },
              });
              if (has) return false;
              try {
                await tx.registration.create({
                  data: { personId, teamId, seasonId: ctx.seasonId, startDate: kickoffForReg, role: roleCode, status: "ACTIVE", number },
                });
                return true;
              } catch (e) {
                if (isP2002(e)) {
                  // гонка/параллельный импорт: активная заявка уже создана
                  warn("REGISTRATION_EXISTS", `${team.name}: заявка на ${roleCode} уже существует — пропущена`);
                  return false;
                }
                throw e;
              }
            };
            for (const { personId, player } of resolvedPlayersByTeam[side]) {
              if (await ensureRegistration(personId, "PLAYER", player.number ?? null)) createdRegs++;
            }
            // штаб из вкладки «Составы» — заявки с ролью должности
            for (const off of team.officials) {
              const roleCode =
                off.roleCode !== undefined
                  ? off.roleCode || null
                  : (NAGRADION_STAFF_ROLE_MAP[off.role.trim().toLowerCase()] ?? null);
              if (!roleCode || !REGISTRATION_ROLE_CODES.includes(roleCode)) continue;
              const res = await resolvePerson(`${side}:staff:${off.fullName}`, off.fullName, "staff", { roleCode });
              const personId = pid(res);
              if (!personId) continue;
              if (await ensureRegistration(personId, roleCode, null)) createdRegs++;
            }
            if (createdRegs > 0) {
              r.actions.push({ kind: "registration", name: team.name, status: "created", message: `${createdRegs} активных заявок` });
            }
          }
        }

        // ---------- 8. События ----------
        let eventsWritten = 0;
        for (const e of protocol.events) {
          const type = NAGRADION_EVENT_ICON_MAP[e.icon];
          const teamId = e.team === "home" ? homeTeamId : awayTeamId;
          const teamName = e.team === "home" ? protocol.teams.home.name : protocol.teams.away.name;
          if (!type) continue; // предупреждение уже добавил парсер
          if (type === "SUBSTITUTION") {
            const inName = e.subIn?.name;
            const outName = e.subOut?.name;
            const inRes = inName ? await resolvePerson(`${e.team}:player:${inName}`, inName, "player") : null;
            const outRes = outName ? await resolvePerson(`${e.team}:player:${outName}`, outName, "player") : null;
            const inId = inRes ? pid(inRes) : null;
            const outId = outRes ? pid(outRes) : null;
            if (!inId || !outId) {
              warn("EVENT_SKIPPED", `${e.minute}′ замена (${teamName}): ${inName ?? "?"} → ${outName ?? "?"} — игрок не сопоставлен`);
              continue;
            }
            await tx.matchEvent.create({
              data: { matchId, minute: e.minute, stoppage: e.stoppage ?? null, type, personId: inId, teamId, assistPersonId: outId },
            });
            eventsWritten++;
            continue;
          }
          const author = e.author?.name;
          if (!author) {
            warn("EVENT_SKIPPED", `${e.minute}′ ${e.icon}: нет автора события`);
            continue;
          }
          const res = await resolvePerson(`${e.team}:player:${author}`, author, "player");
          const personId = pid(res);
          if (!personId) {
            warn("EVENT_SKIPPED", `${e.minute}′ ${e.icon} (${teamName}): «${author}» не сопоставлен`);
            continue;
          }
          await tx.matchEvent.create({
            data: { matchId, minute: e.minute, stoppage: e.stoppage ?? null, type, personId, teamId, assistPersonId: null },
          });
          eventsWritten++;
        }
        r.computedScore = scoreFromEvents(protocol);
        if (protocol.score && (r.computedScore.home !== protocol.score.home || r.computedScore.away !== protocol.score.away)) {
          warn(
            "SCORE_MISMATCH",
            `Счёт источника ${protocol.score.home}:${protocol.score.away}, по событиям ${r.computedScore.home}:${r.computedScore.away} — проверьте протокол после импорта`
          );
        }
        if (eventsWritten > 0) {
          r.actions.push({ kind: "event", name: `${protocol.teams.home.name} — ${protocol.teams.away.name}`, status: "updated", message: `${eventsWritten} событий` });
        }

        // ---------- 9. Судейская бригада ----------
        let mainRefereeId: string | null = null;
        for (const ref of protocol.referees) {
          const roleCode =
            ref.roleCode !== undefined
              ? ref.roleCode || null
              : (NAGRADION_REFEREE_ROLE_MAP[ref.role.trim().toLowerCase()] ?? null);
          if (!roleCode) {
            if (ref.roleCode === undefined) {
              warn("REFEREE_ROLE_UNKNOWN", `Должность «${ref.role}» (${ref.fullName}) не поддерживается — пропущена`);
            } else {
              r.actions.push({ kind: "official", name: `${ref.role}`, status: "skipped", message: `${ref.fullName} — исключён(а) в превью` });
            }
            continue;
          }
          const res = await resolvePerson(`referee:${ref.fullName}`, ref.fullName, "referee", { birthDate: ref.birthDate });
          const personId = pid(res);
          if (!personId) {
            warn("REFEREE_NOT_MAPPED", `«${ref.fullName}» (${ref.role}) — несколько тёзок, назначьте вручную или объедините (Merge)`);
            continue;
          }
          try {
            await tx.matchOfficial.create({ data: { matchId, personId, role: roleCode } });
            r.actions.push({ kind: "official", name: ref.fullName, status: "created", message: ref.role });
          } catch (e) {
            if (isP2002(e)) {
              warn("OFFICIAL_EXISTS", `«${ref.fullName}» (${ref.role}) уже записан в этот матч с той же ролью — пропущена`);
              continue;
            }
            throw e;
          }
          if (roleCode === "REFEREE") mainRefereeId = personId;
        }
        if (mainRefereeId) await tx.match.update({ where: { id: matchId }, data: { refereeId: mainRefereeId } });

        // ---------- 10. Аудит ----------
        if (!dryRun) {
          await audit(ctx.user, "Match", matchId, "IMPORT", { source: protocol.url }, { mode, events: eventsWritten, dryRun });
        }

        // завершение — ПОСЛЕ коммита (completeMatch ведёт свою транзакцию + дисциплина)
        if (!dryRun && o.autoComplete && protocol.status === "ended" && mainRefereeId) pendingFinish = true;
        if (dryRun) throw new DryRunRollback(r);
      },
      { timeout: 60_000 }
    );
  } catch (e) {
    if (e instanceof DryRunRollback) {
      e.result.ok = true;
      return e.result;
    }
    if (e instanceof NagradionReopenRequiredError) {
      // панель показывает кнопку «Вернуть матч в работу и повторить импорт»
      r.ok = false;
      r.warnings.push({ code: "REOPEN_REQUIRED", message: e.message });
      return r;
    }
    if (e instanceof NagradionApplyError) {
      r.ok = false;
      r.warnings.push({ code: "BLOCKED", message: e.message });
      return r;
    }
    // P2002 (уникальный ключ) больше не отдаётся наружу сырой 500-й:
    // превращаем в понятный блокирующий отчёт с названием ключа
    if (isP2002(e)) {
      r.ok = false;
      r.warnings.push({ code: "BLOCKED", message: `Дубликат записи: ${p2002Message(e)} — проверьте протокол и повторите импорт` });
      return r;
    }
    throw e;
  }

  // ---------- 11. Завершение матча (вне транзакции импорта) ----------
  if (pendingFinish && r.match) {
    try {
      const score = await completeMatch(r.match.id, ctx.user);
      r.actions.push({ kind: "match", name: r.match.id, status: "updated", message: `COMPLETED ${score.home}:${score.away}` });
    } catch (e) {
      r.warnings.push({ code: "AUTO_COMPLETE_FAILED", message: `Матч не завершён автоматически: ${(e as Error).message}` });
    }
  }
  r.ok = true;
  return r;
}
