// ============================================================
// Наградион · серверная валидация протокола, присланного с клиента
// (v1.0.64 — редактируемое превью перед импортом).
//
// Протокол больше не приходит только от парсера: админ редактирует
// его в превью, и ОТРЕДАКТИРОВАННЫЙ объект уходит в apply. Клиенту
// нельзя доверять — поэтому перед apply протокол СТРОГО
// перепроверяется и ПЕРЕСОБИРАЕТСЯ заново: каждое поле
// типизировано, каждый список ограничен, каждая строка обрезана,
// незнакомые ключи выбрасываются. На выходе — честный
// NagradionProtocol или понятная ошибка (422).
// ============================================================

import { isStaffRole } from "@/lib/registration-roles";
import { SYSTEM_ROLE_CODES, isCustomRoleCode } from "@/lib/roles";
import {
  NAGRADION_EVENT_ICON_MAP,
  NAGRADION_REFEREE_ROLE_CODES,
  NEW_PERSON_PICK,
  NEW_PERSON_ROLELESS,
  NEW_TEAM_PICK,
  personPickKey,
  teamPickKey,
  type NagradionMatchEvent,
  type NagradionPlayer,
  type NagradionProtocol,
  type NagradionReferee,
  type NagradionTeamBlock,
  type NagradionTeamOfficial,
} from "./types";

/** Лимиты: протокол — это футбольный матч, а не произвольный JSON */
const LIMITS = {
  str: 200,
  players: 40,
  officials: 12,
  events: 100,
  referees: 10,
  warnings: 50,
  minute: 130,
  stoppage: 30,
  picks: 200,
} as const;

export class NagradionValidationError extends Error {}

// function-DECLARATION (не стрелка!): только так TypeScript понимает,
// что код после вызова bad() недостижим — и сужает типы после проверок
function bad(msg: string): never {
  throw new NagradionValidationError(`Протокол не прошёл проверку: ${msg}`);
}

type Dict = Record<string, unknown>;
const asDict = (v: unknown, field: string): Dict => (isDictRaw(v) ? v : bad(`${field}: ожидается объект`));
const isDictRaw = (v: unknown): v is Dict => typeof v === "object" && v !== null && !Array.isArray(v);

function string(input: unknown, field: string, required = false): string | null {
  if (typeof input !== "string") {
    if (input == null) return required ? bad(`${field}: ожидалась строка`) : null;
    return bad(`${field}: ожидалась строка`);
  }
  const v = input.trim().slice(0, LIMITS.str);
  if (required && !v) return bad(`${field}: пустое значение`);
  return v || null;
}

function int(input: unknown, field: string, min: number, max: number, nullable = false): number | null {
  if (input == null) return nullable ? null : bad(`${field}: обязательное число`);
  const n = typeof input === "number" ? input : Number(input);
  if (!Number.isFinite(n) || Math.trunc(n) !== n) return bad(`${field}: ожидалось целое число`);
  if (n < min || n > max) return bad(`${field}: ${n} вне диапазона ${min}..${max}`);
  return n;
}

function bool(input: unknown, field: string): boolean {
  if (typeof input !== "boolean") bad(`${field}: ожидалось true/false`);
  return input === true;
}

/** ФИО: «Иванов» не годится, «Иванов Пётр» — ок; максимум 5 слов */
function fullName(input: unknown, field: string): string {
  const v = string(input, field, true)!;
  const words = v.split(/\s+/);
  if (words.length < 2) bad(`${field}: нужны фамилия и имя («${v}»)`);
  if (words.length > 5) bad(`${field}: подозрительно много слов («${v}»)`);
  return v;
}

function player(input: unknown, i: number): NagradionPlayer {
  const d = asDict(input, `игрок #${i + 1}`);
  const name = fullName(d.name, `игрок #${i + 1} · имя`);
  const bench = int(d.bench, `игрок ${name} · bench`, 0, 1) === 1 ? 1 : 0;
  const cross = isDictRaw(d.crossRegistration)
    ? {
        sourceTeam: fullName(d.crossRegistration.sourceTeam, `игрок ${name} · команда сквозной заявки`)!,
        sourceTournament: string(d.crossRegistration.sourceTournament, `игрок ${name} · турнир сквозной заявки`, true)!,
      }
    : null;
  return {
    name,
    number: int(d.number, `игрок ${name} · номер`, 1, 99, true),
    captain: bool(d.captain, `игрок ${name} · капитан`),
    goalkeeper: bool(d.goalkeeper, `игрок ${name} · вратарь`),
    bench,
    crossRegistration: cross,
    lineupEvents: [],
  };
}

function official(input: unknown, i: number): NagradionTeamOfficial {
  const d = asDict(input, `представитель штаба #${i + 1}`);
  const o: NagradionTeamOfficial = {
    fullName: fullName(d.fullName, `штаб #${i + 1} · имя`),
    role: string(d.role, `штаб #${i + 1} · должность`, true)!,
  };
  // v1.0.90: roleCode — "" (не включать) | системная роль | существующая
  // специальность «c:<id>» | «new» (создать из должности автоматически)
  if (d.roleCode != null) {
    const rc = d.roleCode;
    if (typeof rc !== "string" || (rc !== "" && rc !== "new" && !isCustomRoleCode(rc) && !isStaffRole(rc))) {
      bad(`штаб ${o.fullName}: неизвестная роль «${String(rc)}»`);
    }
    o.roleCode = rc;
  }
  return o;
}

function referee(input: unknown, i: number): NagradionReferee {
  const d = asDict(input, `судья #${i + 1}`);
  const r: NagradionReferee = {
    role: string(d.role, `судья #${i + 1} · должность`, true)!,
    fullName: fullName(d.fullName, `судья #${i + 1} · имя`),
    city: string(d.city, `судья ${i + 1} · город`) ?? undefined,
    category: string(d.category, `судья ${i + 1} · категория`) ?? undefined,
    birthDate: string(d.birthDate, `судья ${i + 1} · дата рождения`) ?? null,
  };
  if (r.birthDate && Number.isNaN(new Date(r.birthDate).getTime())) r.birthDate = null;
  if (d.roleCode != null) {
    const rc = d.roleCode;
    if (typeof rc !== "string" || (rc !== "" && !(NAGRADION_REFEREE_ROLE_CODES as readonly string[]).includes(rc))) {
      bad(`судья ${r.fullName}: неизвестная роль «${String(rc)}»`);
    }
    r.roleCode = rc;
  }
  return r;
}

function event(input: unknown, i: number): NagradionMatchEvent | null {
  const d = asDict(input, `событие #${i + 1}`);
  const icon = string(d.icon, `событие #${i + 1} · тип`, true)!;
  if (!NAGRADION_EVENT_ICON_MAP[icon]) return null; // неизвестный тип — тихо выбрасываем (парсер уже предупредил)
  const team = d.team === "home" || d.team === "away" ? d.team : null;
  if (!team) bad(`событие #${i + 1}: команда должна быть home/away`);
  const ref = (v: unknown, f: string) => {
    if (!isDictRaw(v)) return null;
    const name = string(v.name, f, true);
    return name ? { name, number: int(v.number, `${f} · номер`, 1, 99, true) } : null;
  };
  const subIn = ref(d.subIn, `событие #${i + 1} · вышедший`);
  const subOut = ref(d.subOut, `событие #${i + 1} · ушедший`);
  const author = ref(d.author, `событие #${i + 1} · автор`);
  const ev: NagradionMatchEvent = {
    icon,
    team,
    minute: int(d.minute, `событие #${i + 1} · минута`, 0, LIMITS.minute) ?? 0,
    stoppage: int(d.stoppage, `событие #${i + 1} · добавленная минута`, 0, LIMITS.stoppage, true),
    ...(author ? { author } : {}),
    ...(subIn ? { subIn } : {}),
    ...(subOut ? { subOut } : {}),
  };
  // замена без пары участников — бессмысленна для протокола
  if (icon === "substitution" && (!ev.subIn || !ev.subOut)) return null;
  return ev;
}

function teamBlock(input: unknown, side: "home" | "away"): NagradionTeamBlock {
  const d = asDict(input, `команда ${side}`);
  const playersRaw = Array.isArray(d.players) ? d.players : [];
  if (playersRaw.length > LIMITS.players) bad(`команда ${side}: игроков больше ${LIMITS.players}`);
  const officialsRaw = Array.isArray(d.officials) ? d.officials : [];
  if (officialsRaw.length > LIMITS.officials) bad(`команда ${side}: штаб больше ${LIMITS.officials} чел.`);
  return {
    name: string(d.name, `команда ${side} · название`, true)!,
    city: string(d.city, `команда ${side} · город`) ?? undefined,
    kit: [],
    players: playersRaw.map(player),
    officials: officialsRaw.map(official),
  };
}

/**
 * Выбор профилей тёзок (v1.0.65): ключ — ФИО из протокола, значение —
 * id существующей персоны либо NEW_PERSON_PICK. Ключи, чьего ФИО в
 * протоколе больше нет (строку переименовали/удалили), отбрасываются
 * молча; кривое значение — ошибка: админ должен знать, что выбор не применился.
 */
function personPicks(raw: unknown, knownKeys: Set<string>): Record<string, string> {
  if (raw == null) return {};
  if (!isDictRaw(raw)) bad("выбор профилей тёзок: ожидается объект");
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw).slice(0, LIMITS.picks)) {
    const key = personPickKey(k);
    if (!knownKeys.has(key)) continue;
    if (typeof v !== "string") bad(`выбор профиля для «${k}»: ожидалась строка`);
    const val = v.trim();
    if (val === NEW_PERSON_PICK) out[key] = val;
    else if (/^[A-Za-z0-9_-]{1,64}$/.test(val)) out[key] = val;
    else bad(`выбор профиля для «${k}»: неизвестное значение`);
  }
  return out;
}

/**
 * v1.0.85 (feedback85 №3): явная роль для создаваемой персоны /
 * дописываемая профилю без ролей. Значение — код роли из каталога
 * либо NEW_PERSON_ROLELESS («создать/оставить без ролей»). Кривой
 * код — ошибка: клиенту не доверяем.
 */
function personRoleCodes(raw: unknown, knownKeys: Set<string>): Record<string, string> {
  if (raw == null) return {};
  if (!isDictRaw(raw)) bad("роли для персон: ожидается объект");
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw).slice(0, LIMITS.picks)) {
    const key = personPickKey(k);
    if (!knownKeys.has(key)) continue;
    if (typeof v !== "string") bad(`роль для «${k}»: ожидалась строка`);
    const val = v.trim();
    if (val === NEW_PERSON_ROLELESS) out[key] = val;
    else if (SYSTEM_ROLE_CODES.has(val)) out[key] = val;
    else bad(`роль для «${k}»: неизвестный код «${val}»`);
  }
  return out;
}

/**
 * v1.0.87 (feedback87): выбор команды из превью (серая зона похожести).
 * Ключ — нормализованное название команды протокола (teamPickKey),
 * значение — id существующей команды либо NEW_TEAM_PICK («создать
 * новую»). Как и personPicks: ключ без команды в протоколе отбрасывается
 * молча, кривое значение — ошибка.
 */
function teamPicks(raw: unknown, knownKeys: Set<string>): Record<string, string> {
  if (raw == null) return {};
  if (!isDictRaw(raw)) bad("выбор команд: ожидается объект");
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw).slice(0, LIMITS.picks)) {
    const key = teamPickKey(k);
    if (!key || !knownKeys.has(key)) continue;
    if (typeof v !== "string") bad(`выбор команды для «${k}»: ожидалась строка`);
    const val = v.trim();
    if (val === NEW_TEAM_PICK) out[key] = val;
    else if (/^[A-Za-z0-9_-]{1,64}$/.test(val)) out[key] = val;
    else bad(`выбор команды для «${k}»: неизвестное значение`);
  }
  return out;
}

/**
 * Перепроверить и пересобрать протокол, присланный клиентом (после
 * редактирования в превью). Бросает NagradionValidationError с понятным
 * текстом; на выходе — безопасный NagradionProtocol.
 */
export function validateNagradionProtocol(input: unknown, url: string): NagradionProtocol {
  const d = asDict(input, "протокол");
  const stadium = asDict(d.stadium, "стадион");
  const teams = asDict(d.teams, "команды");

  const scoreDict = isDictRaw(d.score) ? d.score : null;
  const score = scoreDict
    ? {
        home: int(scoreDict.home, "счёт · хозяева", 0, 99) ?? 0,
        away: int(scoreDict.away, "счёт · гости", 0, 99) ?? 0,
      }
    : null;

  const kickoff = string(d.kickoff, "дата матча");
  const eventsRaw = Array.isArray(d.events) ? d.events : [];
  if (eventsRaw.length > LIMITS.events) bad(`событий больше ${LIMITS.events}`);
  const refereesRaw = Array.isArray(d.referees) ? d.referees : [];
  if (refereesRaw.length > LIMITS.referees) bad(`судей больше ${LIMITS.referees}`);

  const warningsRaw = Array.isArray(d.warnings) ? d.warnings : [];
  const warnings = warningsRaw
    .slice(0, LIMITS.warnings)
    .filter(isDictRaw)
    .map((w) => ({
      code: string(w.code, "предупреждение · код") ?? "INFO",
      message: string(w.message, "предупреждение · текст") ?? "",
    }))
    .filter((w) => w.message);

  const home = teamBlock(teams.home, "home");
  const away = teamBlock(teams.away, "away");
  const events = eventsRaw.map(event).filter((e): e is NagradionMatchEvent => e !== null);
  const referees = refereesRaw.map(referee);

  // все ФИО протокола — допустимые ключи выбора профилей тёзок
  const names = new Set<string>();
  const addName = (n: string | undefined | null) => {
    if (n) names.add(personPickKey(n));
  };
  for (const t of [home, away]) {
    for (const p of t.players) addName(p.name);
    for (const o of t.officials) addName(o.fullName);
  }
  for (const e of events) {
    addName(e.author?.name);
    addName(e.subIn?.name);
    addName(e.subOut?.name);
  }
  for (const r of referees) addName(r.fullName);
  const picks = personPicks(d.personPicks, names);
  const roleCodes = personRoleCodes(d.personRoleCodes, names);
  // v1.0.87: допустимые ключи выбора команд — обе стороны протокола
  const teamKeys = new Set([teamPickKey(home.name), teamPickKey(away.name)].filter(Boolean));
  const tPicks = teamPicks(d.teamPicks, teamKeys);

  return {
    matchId: int(d.matchId, "id матча", 0, 100_000_000) ?? 0,
    url,
    fetchedAt: new Date().toISOString(),
    tournamentName: string(d.tournamentName, "турнир") ?? "",
    round: int(d.round, "тур", 1, 60, true),
    kickoff: kickoff && !Number.isNaN(new Date(kickoff).getTime()) ? kickoff : null,
    status: d.status === "ended" ? "ended" : "other",
    statusRaw: string(d.statusRaw, "статус источника") ?? "other",
    spectators: int(d.spectators, "зрители", 0, 1_000_000, true),
    lighting: string(d.lighting, "освещение") ?? null,
    score,
    stadium: {
      name: string(stadium.name, "стадион · название"),
      city: string(stadium.city, "стадион · город"),
      address: string(stadium.address, "стадион · адрес"),
    },
    teams: { home, away },
    events,
    referees,
    warnings,
    ...(Object.keys(picks).length > 0 ? { personPicks: picks } : {}),
    ...(Object.keys(roleCodes).length > 0 ? { personRoleCodes: roleCodes } : {}),
    ...(Object.keys(tPicks).length > 0 ? { teamPicks: tPicks } : {}),
  };
}
