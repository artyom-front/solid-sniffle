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
//
// v1.0.65 (инцидент «Кураков Роман», матч 3917646 → 1:5 вместо 2:6):
//  • тёзка, за которого не выбран профиль, больше не «немного теряет
//    события»: в форме можно УКАЗАТЬ профиль (personPicks) — один из
//    кандидатов или «создать новый» (тёзки могут быть разными людьми,
//    Merge не обязателен);
//  • матч завершается автоматически ТОЛЬКО когда протокол записан
//    целиком: пропущено хоть одно событие или не сопоставлена строка
//    состава/штаба — матч остаётся в работе (повторная запись пройдёт
//    без «вернуть в работу»), отчёт объясняет, что именно не записалось;
//  • счёт в отчёте — по ЗАПИСАННЫМ событиям (раньше показывал счёт
//    источника, даже когда часть голов не попадала в базу).
// ============================================================

import { Prisma, type Person } from "@prisma/client";
import type { Prisma as PrismaTypes } from "@prisma/client";
import { db } from "@/lib/db";
import type { SessionUser } from "@/lib/auth";
import { audit, completeMatch, resetMatch } from "@/lib/engine/lifecycle";
import { REGISTRATION_ROLE_CODES } from "@/lib/registration-roles";
import {
  NAGRADION_EVENT_ICON_MAP,
  NAGRADION_REFEREE_ROLE_MAP,
  NAGRADION_STAFF_ROLE_MAP,
  NEW_PERSON_PICK,
  NEW_PERSON_ROLELESS,
  NEW_TEAM_PICK,
  personPickKey,
  teamPickKey,
  type NagradionMergeCandidate,
  type NagradionMergeSuggestion,
  type NagradionMatchEvent,
  type NagradionProtocol,
  type NagradionTeamMapping,
  type NagradionTeamOfficial,
} from "./types";
import { splitFullName } from "./parse";
import { caseVariants, teamSimilarity, normalizeTeamName, TEAM_SIMILARITY_THRESHOLD, TEAM_AUTO_LINK_THRESHOLD } from "@/lib/text";
import { hasRefereeCorpsRole, normalizeRoles, CUSTOM_ROLE_PREFIX } from "@/lib/roles";
import { ROLE_LABELS, REGISTRATION_ROLE_LABELS } from "@/lib/labels";
import { teamForeignLeagues } from "@/lib/services/integrity";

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
  /** Счёт по ЗАПИСАННЫМ в базу событиям — именно он появится в матче (v1.0.65) */
  computedScore: { home: number; away: number } | null;
  /** Счёт источника (шапка протокола) — для сверки с computedScore */
  sourceScore: { home: number; away: number } | null;
  /** Что не попало в базу: события без сопоставленного автора и строки составов/штаба без профиля */
  unmapped: { events: number; persons: number };
  /**
   * v1.0.86 (feedback86 №5): сколько трансферов сделано при импорте —
   * активная заявка игрока за другую команду закрыта, новая создана.
   */
  transferred: number;
  /** Тёзки для сравнения: 2+ персоны с тем же ФИО — выбор профиля или Merge в панели */
  mergeSuggestions: NagradionMergeSuggestion[];
  /**
   * v1.0.87 (feedback87): план по КОМАНДАМ — что импорт сделал (или
   * сделает в dryRun) с каждой стороной матча: точное совпадение /
   * другое написание / авто-связь / выбор админа / новая команда /
   * «нужно решение» (похожая есть, но без подтверждения человека
   * импорт не подменяет — панель показывает выбор).
   */
  teamSuggestions: { home: NagradionTeamMapping | null; away: NagradionTeamMapping | null };
  /**
   * Профили, применённые по выбору из формы (v1.0.65). Для «создать
   * профиль» — id созданной персоны: панель подставляет его в выбор, чтобы
   * повторный импорт не создавал ещё один дубль.
   */
  picked: { key: string; personId: string; name: string; created: boolean }[];
}

/** Блокирующая ошибка импорта (→ HTTP 422 с собранным отчётом) */
export class NagradionApplyError extends Error {}

/**
 * v1.0.87: команда из «серой зоны» похожести (72–85%) — без решения
 * человека импорт не подменяет команду и не создаёт дубль. Панель
 * ловит ошибку, показывает кандидатов и отправляет teamPicks.
 */
export class NagradionTeamPickRequiredError extends NagradionApplyError {
  constructor(
    message: string,
    public teamSuggestions: { home: NagradionTeamMapping | null; away: NagradionTeamMapping | null }
  ) {
    super(message);
  }
}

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
  /** optedOut — строка пропущена осознанно (флажок «создавать людей» выключен): матч это не блокирует */
  | { skipped: string; optedOut?: boolean };

/** Несопоставленная строка блокирует автозавершение, кроме осознанного пропуска (optedOut) */
const blocksCompletion = (res: Resolved): boolean =>!("skipped" in res && res.optedOut === true);

/** Уникальное нарушение ключа (P2002) — превращаем в понятное сообщение */
const isP2002 = (e: unknown): e is Prisma.PrismaClientKnownRequestError =>
  e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

const p2002Message = (e: Prisma.PrismaClientKnownRequestError): string => {
  const target = Array.isArray(e.meta?.target) ? (e.meta!.target as string[]).join(", ") : String(e.meta?.target ?? "?");
  return `запись с таким уникальным значением уже существует (${target})`;
};

/** Счёт по событиям — логика engine/lifecycle.computeScore */
export function scoreFromEvents(events: NagradionMatchEvent[]): { home: number; away: number } {
  let home = 0;
  let away = 0;
  for (const e of events) {
    const type = NAGRADION_EVENT_ICON_MAP[e.icon];
    if (type !== "GOAL" && type !== "PENALTY" && type !== "OWN_GOAL") continue;
    const own = type === "OWN_GOAL";
    if ((e.team === "home" && !own) || (e.team === "away" && own)) home++;
    else away++;
  }
  return { home, away };
}

/**
 * Персоны-кандидаты по ФИО: фамилия+имя, затем сужение по отчеству и
 * дате рождения (если есть совпадения). Общая логика для превью (fetch:
 * показать тёзок до записи) и apply.
 *
 * Регистр — по ВАРИАНТАМ написания (lib/text.ts), а не через
 * mode:"insensitive": на базе с коллацией C (см. lib/text.ts) ILIKE по
 * кириллице регистр не игнорирует, и «кураков роман» не находил
 * «Куракова Романа» — тёзки не показывались в форме.
 */
export async function findPersonCandidates(
  tx: PrismaTypes.TransactionClient,
  fullName: string,
  extra?: { birthDate?: string | null }
): Promise<Person[]> {
  const { lastName, firstName, middleName } = splitFullName(fullName);
  if (!lastName || !firstName) return [];
  let candidates = await tx.person.findMany({
    where: {
      AND: [
        { OR: caseVariants(lastName).map((v) => ({ lastName: v })) },
        { OR: caseVariants(firstName).map((v) => ({ firstName: v })) },
      ],
    },
  });
  if (middleName) {
    const strict = candidates.filter((p) => p.middleName?.toLowerCase() === middleName.toLowerCase());
    if (strict.length > 0) candidates = strict;
  }
  if (extra?.birthDate) {
    const bd = new Date(extra.birthDate);
    if (!Number.isNaN(bd.getTime())) {
      const same = candidates.filter((p) => p.birthDate?.getTime() === bd.getTime());
      if (same.length > 0) candidates = same;
    }
  }
  return candidates;
}

/** Карточки кандидатов для сравнения: команды по заявкам, роли, дата рождения, история */
/**
 * v1.0.89 (feedback89 · «специальность "не включать"»): специальность
 * штаба из должности источника. Пустая должность — пусто.
 * Возвращает код «c:<id>», имя и была ли она ДОБАВЛЕНА персоне
 * (v1.0.92: код нужен и для записи должности в протокол матча).
 */
export async function ensureStaffSpecialty(
  tx: PrismaTypes.TransactionClient,
  personId: string,
  label: string
): Promise<{ code: string; name: string; added: boolean } | null> {
  const clean = label.trim();
  if (!clean) return null;
  const dup = await tx.customRole.findFirst({
    where: { OR: caseVariants(clean).map((v) => ({ name: { equals: v, mode: "insensitive" as const } })) },
  });
  const role = dup ?? (await tx.customRole.create({ data: { name: clean } }));
  const code = CUSTOM_ROLE_PREFIX + role.id;
  const person = await tx.person.findUnique({ where: { id: personId }, select: { roles: true } });
  if (!person) return null;
  if (person.roles.includes(code)) return { code, name: role.name, added: false };
  await tx.person.update({ where: { id: personId }, data: { roles: [...person.roles, code] } });
  return { code, name: role.name, added: true };
}

/**
 * v1.0.90 → v1.0.92 (feedback92 · «протокол без штаба»): роль штаба
 * одним резолвером для превью, составов и заявок. КАЖДАЯ строка штаба
 * пишет персону в протокол матча (LineupEntry). Различие — только в
 * доп-эффекте: system — заявка сезона; custom/new — специальность на
 * карточку человека. Раньше спец-должности («Президент», старые
 * c:-«Начальник команды») в протокол не писались вовсе — штаб матча
 * получался пустым.
 */
export type ResolvedStaffRole =
  | { kind: "system"; code: string }
  | { kind: "custom"; code: string }
  | { kind: "new"; label: string }
  | { kind: "none" };

export async function resolveStaffRole(
  tx: PrismaTypes.TransactionClient,
  off: NagradionTeamOfficial
): Promise<ResolvedStaffRole> {
  const label = off.role.trim();
  if (off.roleCode !== undefined) {
    if (off.roleCode === "") return { kind: "none" };
    if (off.roleCode === "new") return { kind: "new", label };
    if (off.roleCode.startsWith(CUSTOM_ROLE_PREFIX)) return { kind: "custom", code: off.roleCode };
    if (REGISTRATION_ROLE_CODES.includes(off.roleCode)) return { kind: "system", code: off.roleCode };
    return { kind: "none" };
  }
  const auto = NAGRADION_STAFF_ROLE_MAP[label.toLowerCase()];
  if (auto) return { kind: "system", code: auto };
  if (label) {
    const dup = await tx.customRole.findFirst({
      where: { OR: caseVariants(label).map((v) => ({ name: { equals: v, mode: "insensitive" as const } })) },
    });
    if (dup) return { kind: "custom", code: CUSTOM_ROLE_PREFIX + dup.id };
    return { kind: "new", label };
  }
  return { kind: "none" };
}

/** Прикрепить существующую специальность «c:<id>» персоне (без дубля) */
async function attachCustomSpecialty(
  tx: PrismaTypes.TransactionClient,
  personId: string,
  code: string
): Promise<{ code: string; name: string; added: boolean } | null> {
  const role = await tx.customRole.findFirst({ where: { id: code.slice(CUSTOM_ROLE_PREFIX.length) } });
  if (!role) return null;
  const person = await tx.person.findUnique({ where: { id: personId }, select: { roles: true } });
  if (!person) return null;
  if (person.roles.includes(code)) return { code, name: role.name, added: false };
  await tx.person.update({ where: { id: personId }, data: { roles: [...person.roles, code] } });
  return { code, name: role.name, added: true };
}

async function candidateBriefs(  tx: PrismaTypes.TransactionClient,
  persons: Person[],
  protocol?: NagradionProtocol
): Promise<NagradionMergeCandidate[]> {
  const briefs: NagradionMergeCandidate[] = [];
  for (const p of persons.slice(0, 5)) {
    const [regs, events, lineups] = await Promise.all([
      tx.registration.findMany({ where: { personId: p.id }, include: { team: { select: { name: true } } }, orderBy: { startDate: "desc" }, take: 3 }),
      tx.matchEvent.count({ where: { personId: p.id } }),
      tx.lineupEntry.count({ where: { personId: p.id } }),
    ]);
    briefs.push({
      id: p.id,
      name: `${p.lastName} ${p.firstName} ${p.middleName ?? ""}`.trim(),
      teams: regs.map((x) => x.team.name),
      roles: p.roles,
      birthDate: p.birthDate ? p.birthDate.toISOString().slice(0, 10) : null,
      // v1.0.91 (feedback91): когда профиль заведён — различение тёзок
      // без даты рождения и истории («дата рождения не указана · истории
      // нет» × 2 в селекте ничего не говорит)
      createdAt: p.createdAt.toISOString().slice(0, 10),
      events,
      lineups,
      // v1.0.85 (feedback85 №1б): что ДАННЫЙ импорт сделает с профилем —
      // панель показывает «В этом импорте» прямо в карточке
      will: protocol ? personWillInProtocol(p, protocol, p.roles) : undefined,
    });
  }
  return briefs;
}

/**
 * v1.0.85 (feedback85 №1б): план по персоне в ДАННОМ протоколе — все
 * строки, где фигурирует её ФИО (состав/штаб/судьи/события), заявка,
 * которая будет создана, и роль, которая будет дописана. Служит одной
 * цели: админ видит, КТО существует, а кто будет создан с нуля, и где
 * этот человек заявлен и в какой роли — до нажатия «Импортировать».
 */
function personWillInProtocol(
  p: Person,
  protocol: NagradionProtocol,
  existingRoles: string[]
): NonNullable<NagradionMergeCandidate["will"]> {
  const key = personPickKey(`${p.lastName} ${p.firstName} ${p.middleName ?? ""}`.trim());
  const appearances: string[] = [];
  const eventNotes: string[] = [];
  let registration: { team: string; role: string } | null = null;
  let roleAdded: string | null = null;
  const EVENT_LABELS: Record<string, string> = {
    goal: "гол", penalty: "пенальти", autogoal: "автогол",
    yellow: "жёлтая карточка", yellowred: "2-я ЖК → удаление", red: "красная карточка",
    substitution: "замена",
  };
  for (const side of ["home", "away"] as const) {
    const team = protocol.teams[side];
    const sideLabel = side === "home" ? "хозяева" : "гости";
    for (const pl of team.players) {
      if (personPickKey(pl.name) !== key) continue;
      appearances.push(
        `состав (${sideLabel}, ${team.name}): игрок${pl.number ? ` №${pl.number}` : ""}${pl.bench === 0 ? ", старт" : ", запас"}${pl.captain ? ", капитан" : ""}${pl.goalkeeper ? ", вратарь" : ""}`
      );
      registration = { team: team.name, role: "PLAYER" };
    }
    for (const off of team.officials) {
      if (personPickKey(off.fullName) !== key) continue;
      // v1.0.92: КАЖДАЯ строка штаба — в протокол; системная роль —
      // дополнительно заявка, специальность — карточка персоны
      const sys =
        off.roleCode !== undefined
          ? off.roleCode && REGISTRATION_ROLE_CODES.includes(off.roleCode)
            ? off.roleCode
            : null
          : (NAGRADION_STAFF_ROLE_MAP[off.role.trim().toLowerCase()] ?? null);
      appearances.push(
        `штаб (${team.name}): ${off.role.trim() || "без должности"}${sys ? ` → ${REGISTRATION_ROLE_LABELS[sys] ?? sys}` : off.roleCode === "" ? " — не включён(а)" : " — в протокол и на карточку (без заявки)"}`
      );
      if (sys) registration = { team: team.name, role: sys };
    }
  }
  for (const e of protocol.events) {
    const label = EVENT_LABELS[e.icon] ?? e.icon;
    if (e.author && personPickKey(e.author.name) === key) eventNotes.push(`${e.minute}′ ${label}`);
    if (e.subIn && personPickKey(e.subIn.name) === key) eventNotes.push(`${e.minute}′ замена: вышел`);
    if (e.subOut && personPickKey(e.subOut.name) === key) eventNotes.push(`${e.minute}′ замена: ушёл`);
  }
  for (const ref of protocol.referees) {
    if (personPickKey(ref.fullName) !== key) continue;
    const roleCode =
      ref.roleCode !== undefined
        ? ref.roleCode || null
        : (NAGRADION_REFEREE_ROLE_MAP[ref.role.trim().toLowerCase()] ?? null);
    appearances.push(`судейская бригада: ${ref.role}${roleCode ? ` (${roleCode})` : " — не включён(а)"}`);
    if (roleCode === "REFEREE" && !hasRefereeCorpsRole(existingRoles)) roleAdded = "REFEREE";
  }
  return {
    appearances,
    eventNotes,
    registration,
    ...(roleAdded ? { roleAdded } : {}),
  };
}

/**
 * Тёзки протокола ДО записи (режим fetch): для каждого ФИО из составов,
 * штаба и судей — 2+ персоны в базе. Панель показывает их сразу в форме:
 * выбрать профиль в строке либо объединить (Merge).
 */
export async function suggestNagradionMerges(protocol: NagradionProtocol): Promise<NagradionMergeSuggestion[]> {
  // ключ — нормализованное ФИО, значение — имя в исходном написании (для показа)
  const names = new Map<string, { name: string; birthDate?: string | null }>();
  const add = (name: string | undefined, birthDate?: string | null) => {
    if (name) names.set(personPickKey(name), { name, birthDate });
  };
  for (const side of ["home", "away"] as const) {
    for (const p of protocol.teams[side].players) add(p.name);
    for (const o of protocol.teams[side].officials) add(o.fullName);
  }
  for (const e of protocol.events) {
    add(e.subIn?.name);
    add(e.subOut?.name);
    add(e.author?.name);
  }
  for (const ref of protocol.referees) add(ref.fullName, ref.birthDate);
  // читаем в одной транзакции: превью не должно видеть «полу-импорт»
  return db.$transaction(async (tx) => {
    const out: NagradionMergeSuggestion[] = [];
    for (const { name, birthDate } of names.values()) {
      // ищем по имени В ИСХОДНОМ написании (как apply); ключ — только для группировки
      const candidates = await findPersonCandidates(tx, name, { birthDate });
      if (candidates.length < 2) continue;
      out.push({ who: name, candidates: await candidateBriefs(tx, candidates, protocol) });
    }
    return out;
  });
}

export interface NagradionPersonPreview {
  who: string;
  key: string;
  /** new — будет создан с нуля; exact — найден один; multi — тёзки (выбор профиля в панели) */
  status: "new" | "exact" | "multi";
  personId: string | null;
  /** специальности персоны в базе (имена) */
  roleNames: string[];
  /** v1.0.90: существующая специальность «c:<id>» из каталога, совпадающая
   *  с должностью источника, — панель предвыбирает её в селекте роли */
  specialtyCode: string | null;
  /** специальность, которая БУДЕТ создана этим импортом (нет в каталоге) */
  newSpecialty: string | null;
}

/**
 * v1.0.89–v1.0.90 (feedback89/90): превью персонала протокола ДО записи.
 * Панель: «ФИО — Роль» — зелёным создаётся с нуля, обычным —
 * существующее; для штаба — предвыбор специальности из каталога
 * (specialtyCode) или зелёное создание новой (newSpecialty).
 */
export async function nagradionPersonPreview(protocol: NagradionProtocol): Promise<NagradionPersonPreview[]> {
  const names = new Map<string, string>();
  const add = (name: string | undefined) => {
    if (name) names.set(personPickKey(name), name);
  };
  for (const side of ["home", "away"] as const) {
    for (const p of protocol.teams[side].players) add(p.name);
    for (const o of protocol.teams[side].officials) add(o.fullName);
  }
  for (const e of protocol.events) {
    add(e.subIn?.name);
    add(e.subOut?.name);
    add(e.author?.name);
  }
  for (const ref of protocol.referees) add(ref.fullName);
  // должность штаба без системной роли → специальность (предвыбор/создание)
  const specialtyByKey = new Map<string, string>();
  for (const side of ["home", "away"] as const) {
    for (const off of protocol.teams[side].officials) {
      const sys =
        off.roleCode !== undefined
          ? off.roleCode && REGISTRATION_ROLE_CODES.includes(off.roleCode)
            ? off.roleCode
            : null
          : (NAGRADION_STAFF_ROLE_MAP[off.role.trim().toLowerCase()] ?? null);
      if (!sys && off.role.trim() && off.fullName) {
        specialtyByKey.set(personPickKey(off.fullName), off.role.trim());
      }
    }
  }
  return db.$transaction(async (tx) => {
    const customs = await tx.customRole.findMany();
    const out: NagradionPersonPreview[] = [];
    for (const [key, who] of names) {
      const candidates = await findPersonCandidates(tx, who, {});
      const specialty = specialtyByKey.get(key) ?? null;
      const match = specialty
        ? customs.find((c) => caseVariants(c.name).some((v) => v.toLowerCase() === specialty.toLowerCase()))
        : undefined;
      const specialtyCode = match ? CUSTOM_ROLE_PREFIX + match.id : null;
      const newSpecialty = specialty && !match ? specialty : null;
      const roleNames =
        candidates.length === 1
          ? candidates[0].roles
              .map((code) => {
                if (code.startsWith(CUSTOM_ROLE_PREFIX)) return customs.find((c) => CUSTOM_ROLE_PREFIX + c.id === code)?.name ?? code;
                return ROLE_LABELS[code] ?? REGISTRATION_ROLE_LABELS[code] ?? code;
              })
              .filter(Boolean)
          : [];
      out.push({
        who,
        key,
        status: candidates.length === 0 ? "new" : candidates.length === 1 ? "exact" : "multi",
        personId: candidates.length === 1 ? candidates[0].id : null,
        roleNames,
        specialtyCode,
        newSpecialty,
      });
    }
    return out;
  });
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
    sourceScore: protocol.score ? { home: protocol.score.home, away: protocol.score.away } : null,
    unmapped: { events: 0, persons: 0 },
    transferred: 0,
    mergeSuggestions: [],
    picked: [],
    teamSuggestions: { home: null, away: null },
  };
  const warn = (code: string, message: string) => {
    if (!r.warnings.some((w) => w.code === code && w.message === message)) r.warnings.push({ code, message });
  };
  const suggestMerge = (who: string, candidates: NagradionMergeCandidate[]) => {
    if (!candidates.length) return;
    const key = personPickKey(who);
    if (!r.mergeSuggestions.some((s) => personPickKey(s.who) === key)) r.mergeSuggestions.push({ who, candidates });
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
        // v1.0.66 (feedback66): стадион ищется по вариантам регистра (на
        // коллации C insensitive-поиск кириллицы не работает) и УЧИТЫВАЕТ
        // ГОРОД: «Олимпийский» (Чебоксары) ≠ «Олимпийский»
        // (Новочебоксарск) — одноимённый стадион в другом городе больше
        // не подменяет настоящий (инцидент: матч получил арену из сида).
        // Пустой город у найденного стадиона дописывается из протокола.
        let stadiumId: string | null = null;
        if (protocol.stadium.name) {
          const cityNorm = (s?: string | null) =>
            (s ?? "").trim().toLowerCase().replace(/^г\.\s*/, "").replace(/\s+/g, " ");
          const protoCity = cityNorm(protocol.stadium.city);
          const found = await tx.stadium.findMany({
            where: { OR: caseVariants(protocol.stadium.name).map((v) => ({ name: v })) },
          });
          const sameCity = protoCity ? found.find((s) => cityNorm(s.city) === protoCity) : undefined;
          const noCity = protoCity ? found.find((s) => !s.city || !s.city.trim()) : undefined;
          if (sameCity) {
            stadiumId = sameCity.id;
            r.actions.push({ kind: "stadium", name: sameCity.name, status: "exists" });
          } else if (noCity) {
            await tx.stadium.update({
              where: { id: noCity.id },
              data: { city: protocol.stadium.city ?? null },
            });
            stadiumId = noCity.id;
            r.actions.push({ kind: "stadium", name: noCity.name, status: "updated", message: "дописан город из протокола" });
          } else if (found[0]) {
            // одноимённый стадион есть, но город ДРУГОЙ — это другая арена:
            // создаём свой, чужой не трогаем (город совпадёт с протоколом)
            const created = await tx.stadium.create({
              data: {
                name: protocol.stadium.name,
                city: protocol.stadium.city ?? null,
                address: protocol.stadium.address ?? null,
              },
            });
            stadiumId = created.id;
            r.actions.push({
              kind: "stadium",
              name: created.name,
              status: "created",
              message: `в базе уже есть «${found[0].name}» (${found[0].city ?? "без города"}) — это другая арена`,
            });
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
        // v1.0.87 (feedback87 · «ФК Рубин» задублировался): мэтчинг команд
        // в ТРИ ступени, дубль не создаётся молча:
        //  1) точное совпадение названия (варианты регистра — как раньше);
        //  2) точное совпадение по НОРМАЛИЗОВАННОМУ ключу (normalizeTeamName):
        //     «ФК «Рубин-Ядринмолоко»» (Наградион) = «ФК Рубин-Ядринмолоко»
        //     (база) — кавычки/дефисы/«ё» больше не рождают дубль;
        //  3) нечёткое: ≥ 0.85 — авто-связь с предупреждением;
        //     0.72–0.85 — «серая зона», метрика не отличает «Рубин» от
        //     «Рубин-2»: решает ЧЕЛОВЕК в превью (teamPicks), без выбора
        //     импорт останавливается с понятной ошибкой (dryRun — план
        //     «будет создана новая» + список похожих).
        const teamMapping: { home: NagradionTeamMapping | null; away: NagradionTeamMapping | null } = { home: null, away: null };
        const ensureTeam = async (name: string, city: string | undefined, side: "home" | "away"): Promise<string> => {
          const mapping: NagradionTeamMapping = { incoming: name, resolved: "created", candidates: [] };
          teamMapping[side] = mapping;
          const finish = (id: string, status: "created" | "updated" | "exists", message?: string) => {
            r.actions.push({ kind: "team", name, status, message });
            return id;
          };
          // 1) точное совпадение по написанию (варианты регистра; на
          // коллации C insensitive не работает для кириллицы — v1.0.66)
          const found = await tx.team.findMany({
            where: { OR: caseVariants(name).map((v) => ({ name: v })) },
          });
          if (found.length > 1) {
            const sameCity = city ? found.find((t) => t.city?.toLowerCase() === city.toLowerCase()) : undefined;
            const pick = sameCity ?? found[0];
            warn("TEAM_NAME_AMBIGUOUS", `Команда «${name}»: в базе ${found.length} однофамильцев — взят первый совпадающий по городу`);
            mapping.resolved = "exact";
            mapping.teamId = pick.id;
            mapping.teamName = pick.name;
            return finish(pick.id, "exists", `однофамильцев: ${found.length}`);
          }
          if (found.length === 1) {
            mapping.resolved = "exact";
            mapping.teamId = found[0].id;
            mapping.teamName = found[0].name;
            if (city && !found[0].city) {
              await tx.team.update({ where: { id: found[0].id }, data: { city } });
              r.actions.push({ kind: "team", name: found[0].name, status: "updated", message: "дописан город" });
            } else {
              r.actions.push({ kind: "team", name: found[0].name, status: "exists" });
            }
            return found[0].id;
          }
          // 2) все команды одним запросом: карта нормализованных ключей +
          //    fuzzy-кандидаты (для серой зоны и превью)
          const allTeams = await tx.team.findMany({ select: { id: true, name: true, city: true } });
          const key = teamPickKey(name);
          const byKey = new Map<string, { id: string; name: string; city: string | null }>();
          for (const t of allTeams) {
            const k = teamPickKey(t.name);
            if (!byKey.has(k)) byKey.set(k, t);
          }
          const variant = key ? byKey.get(key) : undefined;
          if (variant) {
            warn(
              "TEAM_NAME_VARIANT_MATCHED",
              `Команда «${name}»: в базе есть «${variant.name}» — то же название в другом написании. Матч привязан к существующей команде, дубль не создан`
            );
            mapping.resolved = "variant";
            mapping.teamId = variant.id;
            mapping.teamName = variant.name;
            if (city && !variant.city) await tx.team.update({ where: { id: variant.id }, data: { city } });
            return finish(variant.id, "exists", `другое написание «${variant.name}» — дубль не создан`);
          }
          const scored = allTeams
            .map((t) => ({ t, score: teamSimilarity(name, t.name) }))
            .filter((s) => s.score >= TEAM_SIMILARITY_THRESHOLD)
            .sort((a, b) => b.score - a.score)
            .slice(0, 5);
          mapping.candidates = scored.map(({ t, score }) => ({ id: t.id, name: t.name, city: t.city, score: Math.round(score * 100) / 100 }));
          const best = scored[0];
          // 3а) выбор администратора из превью — высший приоритет
          const pick = key ? protocol.teamPicks?.[key] : undefined;
          if (pick === NEW_TEAM_PICK) {
            if (!o.createMissingTeams) {
              throw new NagradionApplyError(`Команда «${name}» не найдена — включите создание команд или выберите существующую в превью`);
            }
            const created = await tx.team.create({ data: { name, city: city ?? null } });
            return finish(created.id, "created", "по выбору в превью — новая команда");
          }
          if (pick) {
            const t = allTeams.find((x) => x.id === pick);
            if (t) {
              mapping.resolved = "picked";
              mapping.teamId = t.id;
              mapping.teamName = t.name;
              if (city && !t.city) await tx.team.update({ where: { id: t.id }, data: { city } });
              return finish(t.id, "exists", "по выбору в превью");
            }
          }
          // 3б) авто-связь только при ВЫСОКОЙ уверенности (≥ 0.85)
          if (best && best.score >= TEAM_AUTO_LINK_THRESHOLD) {
            warn(
              "TEAM_FUZZY_MATCHED",
              `Команда «${name}» в базе не найдена точно — сопоставлена с похожей «${best.t.name}» (${Math.round(best.score * 100)}% совпадения). Если это ДРУГАЯ команда — переименуйте строку в форме и повторите импорт`
            );
            mapping.resolved = "auto";
            mapping.teamId = best.t.id;
            mapping.teamName = best.t.name;
            mapping.score = Math.round(best.score * 100) / 100;
            if (city) {
              const cur = await tx.team.findUnique({ where: { id: best.t.id }, select: { city: true } });
              if (!cur?.city) await tx.team.update({ where: { id: best.t.id }, data: { city } });
            }
            r.actions.push({ kind: "team", name: best.t.name, status: "exists", message: `нечёткое совпадение ${Math.round(best.score * 100)}% (вместо «${name}»)` });
            return best.t.id;
          }
          // 3в) серая зона 0.72–0.85: без решения человека не подменяем.
          if (best && best.score >= TEAM_SIMILARITY_THRESHOLD) {
            mapping.resolved = "review";
            const pct = Math.round(best.score * 100);
            if (dryRun) {
              // превью: план «будет создана новая» + кандидаты в отчёт
              if (!o.createMissingTeams) {
                throw new NagradionApplyError(`Команда «${name}» не найдена точно — включите создание команд или выберите существующую в превью`);
              }
              warn(
                "TEAM_REVIEW_REQUIRED",
                `Команда «${name}» похожа на «${best.t.name}» (${pct}%) — уверенности для автосвязи мало. Ниже в превью выберите: связать с существующей или создать новую; без выбора будет создана новая «${name}»`
              );
              const created = await tx.team.create({ data: { name, city: city ?? null } });
              return finish(created.id, "created", `превью: похожа на «${best.t.name}» (${pct}%) — сверьте маппинг ниже`);
            }
            throw new NagradionTeamPickRequiredError(
              `Команда «${name}» похожа на «${best.t.name}» (${pct}%), но совпадения недостаточно для автоматической привязки. В превью импорта выберите: «связать с существующей командой» или «создать новую», затем повторите импорт`,
              teamMapping
            );
          }
          // 3г) непохожа ни на что — новая команда
          if (!o.createMissingTeams) {
            throw new NagradionApplyError(`Команда «${name}» не найдена — включите создание команд или заведите её вручную`);
          }
          const created = await tx.team.create({ data: { name, city: city ?? null } });
          return finish(created.id, "created");
        };
        const homeTeamId = await ensureTeam(protocol.teams.home.name, protocol.teams.home.city, "home");
        const awayTeamId = await ensureTeam(protocol.teams.away.name, protocol.teams.away.city, "away");
        // обе стороны не могут быть одной командой — иначе таблица лиги
        // и статистика ломаются (дубль «Рубин»×«Рубин-Ядринмолоко»)
        if (homeTeamId === awayTeamId) {
          throw new NagradionApplyError(
            `Хозяева и гости сопоставлены ОДНОЙ команде («${protocol.teams.home.name}» и «${protocol.teams.away.name}» → «${teamMapping.home?.teamName ?? "?"}»). Проверьте маппинг команд в превью`
          );
        }
        // v1.0.87: план по командам — панель рендерит блок маппинга
        r.teamSuggestions = teamMapping;

        // v1.0.88 (feedback88 · «лишние матчи и команды»): защита области
        // данных лиги. Матч с командой, которая в этом сезоне НЕ играет
        // (нет заявок и других матчей), но активна в ДРУГОЙ лиге — почти
        // всегда это импорт не в тот сезон. Кубок+чемпионат легитимен,
        // поэтому предупреждение в отчёте, а не блок.
        if (ctx.seasonId !== "friendly") {
          for (const [tid, nm] of [[homeTeamId, protocol.teams.home.name], [awayTeamId, protocol.teams.away.name]] as const) {
            const playedHere = await tx.match.count({
              where: { stage: { seasonId: ctx.seasonId }, OR: [{ homeTeamId: tid }, { awayTeamId: tid }] },
            });
            if (playedHere > 0) continue;
            const regHere = await tx.registration.count({
              where: { teamId: tid, seasonId: ctx.seasonId, OR: [{ endDate: null }, { endDate: { gte: new Date() } }] },
            });
            if (regHere > 0) continue;
            const foreign = await teamForeignLeagues(tid, ctx.seasonId);
            if (foreign.length > 0) {
              warn(
                "TEAM_FOREIGN_LEAGUE",
                `Команда «${nm}» не заявлена в этом сезоне, но активна в ${foreign.map((l) => `«${l.leagueName}» (${l.seasonName})`).join(", ")} — проверьте, что выбран ПРАВИЛЬНЫЙ сезон для импорта`
              );
            }
          }
        }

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
          const candidates = await findPersonCandidates(tx, fullName, { birthDate: extra?.birthDate });
          // v1.0.85 (feedback85 №3): явная роль из формы (игрок с должностью,
          // судья, штаб) либо «без ролей» — молчаливого дефолта PLAYER больше
          // нет: никого не упускаем, человек без роли тоже записывается
          const pickedRole = protocol.personRoleCodes?.[personPickKey(fullName)];
          const defaultRoles = (): string[] => {
            if (pickedRole && pickedRole !== NEW_PERSON_ROLELESS && !hasRefereeCorpsRole([pickedRole])) {
              return normalizeRoles([pickedRole, ...(kind === "player" ? ["PLAYER"] : [])]);
            }
            if (pickedRole && hasRefereeCorpsRole([pickedRole])) return [pickedRole];
            if (pickedRole === NEW_PERSON_ROLELESS) return [];
            // v1.0.90: штаб без системной роли («Президент» и т.п.) создаётся
            // БЕЗ ролей — специальность добавит резолвер роли штаба следом
            return kind === "referee" ? ["REFEREE"] : kind === "staff" && extra?.roleCode ? [extra.roleCode] : kind === "staff" ? [] : ["PLAYER"];
          };
          const createPerson = async (): Promise<Resolved> => {
            if (!o.createMissingPersons) return { skipped: `«${fullName}» нет в базе — создание отключено`, optedOut: true };
            try {
              const roles = defaultRoles();
              const created = await tx.person.create({
                data: {
                  lastName,
                  firstName,
                  middleName,
                  roles,
                  isReferee: hasRefereeCorpsRole(roles),
                  ...(kind === "player" && extra?.goalkeeper ? { position: "GK" } : {}),
                },
              });
              r.actions.push({
                kind: "person",
                name: fullName,
                status: "created",
                message:
                  kind === "player" ? `игрок${roles.length ? ` (${roles.join(", ")})` : " (без роли)"}` :
                  kind === "referee" ? `судья (${roles.join(", ")})` :
                  `штаб${roles.length ? ` (${roles.join(", ")})` : " (без роли)"}`,
              });
              return { personId: created.id };
            } catch (e) {
              if (isP2002(e)) return { skipped: `«${fullName}»: ${p2002Message(e)}` };
              throw e;
            }
          };
          let res: Resolved;
          if (candidates.length > 1) {
            // тёзки: отдаём кандидатов в отчёт (панель показывает сравнение
            // бок-о-бок); v1.0.65 — сначала выбор администратора из формы
            const briefs = await candidateBriefs(tx, candidates, protocol);
            const pick = protocol.personPicks?.[personPickKey(fullName)];
            const rememberPick = (personId: string, created: boolean) => {
              if (!r.picked.some((x) => x.key === personPickKey(fullName))) {
                r.picked.push({ key: personPickKey(fullName), personId, name: fullName, created });
              }
            };
            if (pick === NEW_PERSON_PICK) {
              // админ решил: это ДРУГОЙ человек, тёзки — не дубль
              res = await createPerson();
              if ("personId" in res) rememberPick(res.personId, true);
            } else if (pick && briefs.some((b) => b.id === pick)) {
              r.actions.push({ kind: "person", name: fullName, status: "exists", message: "профиль выбран в форме" });
              rememberPick(pick, false);
              res = { personId: pick };
            } else {
              if (pick) warn("PERSON_PICK_INVALID", `«${fullName}»: выбранный в форме профиль больше не среди тёзок — выбор проигнорирован`);
              suggestMerge(fullName, briefs);
              res = { ambiguous: briefs };
            }
          } else if (candidates.length === 1) {
            const p = candidates[0];
            // судья без роли REFEREE — дописываем роль (иначе не назначить в матч)
            if (kind === "referee" && !p.isReferee && !p.roles.includes("REFEREE")) {
              await tx.person.update({
                where: { id: p.id },
                data: { roles: [...p.roles, "REFEREE"], isReferee: true },
              });
              r.actions.push({ kind: "person", name: fullName, status: "updated", message: "добавлена роль REFEREE" });
            } else if (p.roles.length === 0 && pickedRole && pickedRole !== NEW_PERSON_ROLELESS) {
              // v1.0.85 (feedback85 №3): существующий профиль БЕЗ ролей —
              // дописываем роль из формы, чтобы «Кадушкин без роли»
              // не оставался безымянной сущностью в базе
              const addRoles = normalizeRoles([pickedRole, ...(kind === "player" && pickedRole !== "PLAYER" && !hasRefereeCorpsRole([pickedRole]) ? ["PLAYER"] : [])]);
              if (addRoles.length > 0) {
                await tx.person.update({
                  where: { id: p.id },
                  data: { roles: addRoles, isReferee: hasRefereeCorpsRole(addRoles) },
                });
                r.actions.push({ kind: "person", name: fullName, status: "updated", message: `профиль был без ролей — дописана роль ${addRoles.join(", ")}` });
              } else {
                r.actions.push({ kind: "person", name: fullName, status: "exists", message: "без ролей (роль не указана в форме)" });
              }
            } else {
              r.actions.push({ kind: "person", name: fullName, status: "exists", message: p.roles.length === 0 ? "в базе без ролей — роль можно дописать в форме (роль для строки)" : undefined });
            }
            res = { personId: p.id };
          } else {
            res = await createPerson();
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
                  ? `«${p.name}» — в базе ${res.ambiguous.length} профилей с таким ФИО: выберите нужный в форме (или объедините их, если это один человек)`
                  : "skipped" in res
                    ? res.skipped
                    : "не сопоставлен";
              warn("PERSON_NOT_MAPPED", `${team.name}: ${why}`);
              if (blocksCompletion(res)) r.unmapped.persons++;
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
              // метка «*» со сноской «Из заявки {команда}». v1.0.68
              // (feedback68): название внешнего турнира-источника
              // (ПЕНАЛЬТИ.РФ и пр.) НЕ записываем — сторонний сайт
              crossFromLabel: p.crossRegistration
                ? `Из заявки ${p.crossRegistration.sourceTeam}`
                : null,
            });
            resolvedPlayersByTeam[side].push({ personId, player: p });
          }
          for (const off of team.officials) {
            // v1.0.92 (feedback92 · «протокол без штаба»): КАЖДАЯ строка
            // штаба пишется в протокол матча (LineupEntry) — Наградион
            // перечисляет этих людей в штабе матча, значит они должны быть
            // в штабе и здесь. Доп-эффект по виду роли: системная — заявка
            // сезона; специальность (существующая или созданная) — карточка
            // персоны. «Не включать» — персона без строки протокола.
            const sr = await resolveStaffRole(tx, off);
            const res = await resolvePerson(`${side}:staff:${off.fullName}`, off.fullName, "staff", sr.kind === "system" ? { roleCode: sr.code } : undefined);
            const personId = pid(res);
            if (!personId) {
              warn("PERSON_NOT_MAPPED", `${team.name}: ${off.role.trim() ? `должность «${off.role}»` : "штаб"} — ${off.fullName} не сопоставлен${"ambiguous" in res ? " (тёзки — выберите профиль в форме или объедините их)" : ""}`);
              if (blocksCompletion(res)) r.unmapped.persons++;
              continue;
            }
            if (sr.kind === "none") continue; // «не включать»
            let staffCode: string | null = null;
            if (sr.kind === "system") {
              staffCode = sr.code;
            } else {
              const spec = sr.kind === "custom"
                ? await attachCustomSpecialty(tx, personId, sr.code)
                : await ensureStaffSpecialty(tx, personId, sr.label);
              if (spec) {
                staffCode = spec.code;
                r.actions.push({
                  kind: "person",
                  name: off.fullName,
                  status: spec.added ? "created" : "exists",
                  message: `специальность «${spec.name}»${spec.added ? (sr.kind === "new" ? " — создана" : " — добавлена") : " уже есть"}`,
                });
              }
            }
            if (!staffCode) continue;
            // «играющий сотрудник» (игрок состава с должностью): должность
            // дописывается в его строку состава, второй строки не создаём
            const existing = seen.has(personId) ? entries.find((e) => e.personId === personId) : undefined;
            if (existing) {
              if (!existing.staffRole) existing.staffRole = staffCode;
            } else {
              seen.add(personId);
              entries.push({ matchId, teamId, personId, isStarter: false, isCaptain: false, number: null, staffRole: staffCode });
            }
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
            const ensureRegistration = async (personId: string, roleCode: string, number: number | null, who: string) => {
              const has = await tx.registration.findFirst({
                where: { personId, teamId, seasonId: ctx.seasonId, OR: [{ endDate: null }, { endDate: { gte: kickoffForReg } }] },
              });
              if (has) return false;
              // v1.0.90 (feedback90): инвариант «судья не может быть игроком
              // или официальным представителем команд в одном чемпионате».
              // Судейский корпус — свойство КАРТОЧКИ персоны; заявку в сезон
              // не создаём, предупреждение в отчёт.
              const personCard = await tx.person.findUnique({ where: { id: personId }, select: { roles: true } });
              if (personCard && hasRefereeCorpsRole(personCard.roles)) {
                warn(
                  "REFEREE_CONFLICT",
                  `«${who}»: судья не может быть заявлен(а) ${roleCode === "PLAYER" ? "игроком" : "представителем команды"} в чемпионате — заявка не создана`
                );
                return false;
              }
              // v1.0.86 (feedback86 №5): ТРАНСФЕР. У игрока есть активная
              // заявка за ДРУГУЮ команду этого сезона — значит, он перешёл:
              // старую закрываем днём ПЕРЕД матчем (последний день в старой
              // команде), новую открываем днём матча. Дата взята из даты
              // матча — «до или после игры» решается одним днём: играл за
              // новую команду в этом матче → с этого матча числится в ней.
              // Предупреждение не молчит: в отчёт идёт TRANSFER.
              const activeElsewhere = await tx.registration.findFirst({
                where: {
                  personId,
                  seasonId: ctx.seasonId,
                  teamId: { not: teamId },
                  status: "ACTIVE",
                  OR: [{ endDate: null }, { endDate: { gte: kickoffForReg } }],
                },
                include: { team: { select: { name: true } } },
              });
              if (activeElsewhere) {
                let moveDate = new Date(kickoffForReg);
                moveDate.setDate(moveDate.getDate() - 1);
                if (moveDate < activeElsewhere.startDate) moveDate = activeElsewhere.startDate;
                await tx.registration.update({
                  where: { id: activeElsewhere.id },
                  data: { endDate: moveDate, status: "ENDED" },
                });
                warn(
                  "TRANSFER",
                  `«${who}»: заявка за «${activeElsewhere.team.name}» закрыта ${moveDate.toISOString().slice(0, 10)} — игрок заявлен за «${team.name}» с ${kickoffForReg.toISOString().slice(0, 10)} (трансфер по матчу)`
                );
                r.transferred++;
              }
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
            // v1.0.94 (feedback94 · матчевый лист): системные роли штаба —
            // персона, числящаяся в «запасных» Наградиона БЕЗ номера И во
            // вкладке «Штаб» с должностью, — сотрудник, а не игрок: заявку
            // создаём с ролью ДОЛЖНОСТИ. Номер = маркер игрока матчевого листа
            // (как в официальном протоколе игрок вносится с номером);
            // с номером — как раньше, PLAYER («играющий сотрудник»).
            const staffSysRole = new Map<string, string>();
            for (const off of team.officials) {
              const sr = await resolveStaffRole(tx, off);
              if (sr.kind !== "system") continue;
              const res = await resolvePerson(`${side}:staff:${off.fullName}`, off.fullName, "staff", { roleCode: sr.code });
              const personId = pid(res);
              if (personId) staffSysRole.set(personId, sr.code);
            }
            for (const { personId, player } of resolvedPlayersByTeam[side]) {
              const offRole = staffSysRole.get(personId);
              const asStaff = offRole != null && player.number == null && player.bench !== 0;
              if (await ensureRegistration(personId, asStaff ? offRole! : "PLAYER", player.number ?? null, player.name)) createdRegs++;
            }
            // штаб из вкладки «Составы» — заявки только с системной ролью
            // (v1.0.90: специальности — на карточку, заявки не создают)
            for (const off of team.officials) {
              const sr = await resolveStaffRole(tx, off);
              if (sr.kind !== "system") continue;
              const res = await resolvePerson(`${side}:staff:${off.fullName}`, off.fullName, "staff", { roleCode: sr.code });
              const personId = pid(res);
              if (!personId) continue;
              if (await ensureRegistration(personId, sr.code, null, off.fullName)) createdRegs++;
            }
            if (createdRegs > 0) {
              r.actions.push({ kind: "registration", name: team.name, status: "created", message: `${createdRegs} активных заявок` });
            }
          }
        }

        // ---------- 8. События ----------
        let eventsWritten = 0;
        const writtenEvents: NagradionMatchEvent[] = [];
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
              if ((inRes && blocksCompletion(inRes)) || (outRes && blocksCompletion(outRes))) r.unmapped.events++;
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
            r.unmapped.events++;
            continue;
          }
          const res = await resolvePerson(`${e.team}:player:${author}`, author, "player");
          const personId = pid(res);
          if (!personId) {
            warn("EVENT_SKIPPED", `${e.minute}′ ${e.icon} (${teamName}): «${author}» не сопоставлен`);
            if (blocksCompletion(res)) r.unmapped.events++;
            continue;
          }
          await tx.matchEvent.create({
            data: { matchId, minute: e.minute, stoppage: e.stoppage ?? null, type, personId, teamId, assistPersonId: null },
          });
          eventsWritten++;
          writtenEvents.push(e);
        }
        // счёт, который реально получит матч — только по ЗАПИСАННЫМ событиям
        r.computedScore = scoreFromEvents(writtenEvents);
        const protocolScore = scoreFromEvents(protocol.events);
        if (protocol.score && (protocolScore.home !== protocol.score.home || protocolScore.away !== protocol.score.away)) {
          warn(
            "SCORE_MISMATCH",
            `Счёт источника ${protocol.score.home}:${protocol.score.away}, по событиям протокола ${protocolScore.home}:${protocolScore.away} — проверьте события в форме`
          );
        }
        if (r.unmapped.events > 0) {
          warn(
            "EVENTS_NOT_WRITTEN",
            `Не записано событий: ${r.unmapped.events} (автор не сопоставлен) — по записанным событиям счёт ${r.computedScore.home}:${r.computedScore.away}` +
              (protocol.score ? ` вместо ${protocol.score.home}:${protocol.score.away}` : "")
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
            const why =
              "ambiguous" in res
                ? `в базе ${res.ambiguous.length} тёзок — выберите профиль в форме или объедините их`
                : "skipped" in res
                  ? res.skipped
                  : "не сопоставлен";
            warn("REFEREE_NOT_MAPPED", `«${ref.fullName}» (${ref.role}) — ${why}`);
            if (blocksCompletion(res)) r.unmapped.persons++;
            continue;
          }
          // v1.0.90 (feedback90): обратная сторона инварианта — заявленный
          // в ЭТОМ чемпионате игрок/представитель не записывается судьёй
          if (!isFriendly) {
            const clubReg = await tx.registration.findFirst({
              where: {
                personId,
                seasonId: ctx.seasonId as string,
                OR: [{ endDate: null }, { endDate: { gte: new Date() } }],
              },
              include: { team: { select: { name: true } } },
            });
            if (clubReg) {
              warn(
                "REFEREE_CONFLICT",
                `«${ref.fullName}» заявлен(а) за «${clubReg.team.name}» в этом чемпионате — судья не может быть игроком/представителем, в бригаду не записан(а)`
              );
              r.unmapped.persons++;
              continue;
            }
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

        // завершение — ПОСЛЕ коммита (completeMatch ведёт свою транзакцию + дисциплина).
        // v1.0.65: только при ЦЕЛОМ протоколе. Пропущенное событие — неверный счёт
        // матча (инцидент 3917646: 1:5 вместо 2:6), несопоставленная строка —
        // неполный состав. Такой матч остаётся в работе: повторный импорт после
        // выбора профиля проходит обычным путём, без «вернуть в работу».
        const incomplete = r.unmapped.events > 0 || r.unmapped.persons > 0;
        const wouldComplete = o.autoComplete && protocol.status === "ended" && !!mainRefereeId;
        if (!dryRun && wouldComplete && !incomplete) pendingFinish = true;
        if (!dryRun && wouldComplete && incomplete) {
          const parts = [
            ...(r.unmapped.events > 0 ? [`событий не записано: ${r.unmapped.events} (автор не сопоставлен)`] : []),
            ...(r.unmapped.persons > 0 ? [`строк состава/штаба/судей без профиля: ${r.unmapped.persons}`] : []),
          ];
          warn(
            "NOT_COMPLETED",
            `Матч не завершён автоматически — протокол записан не целиком: ${parts.join(", ")}. ` +
              "Сопоставьте профили тёзок в форме (или объедините их) и повторите импорт — матч остаётся в работе"
          );
        }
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
    if (e instanceof NagradionTeamPickRequiredError) {
      // v1.0.87: серая зона команд — ошибка ДО возвращается с планом
      // маппинга: панель сразу рендерит блок выбора (связать/создать)
      r.ok = false;
      r.warnings.push({ code: "TEAM_PICK_REQUIRED", message: e.message });
      r.teamSuggestions = e.teamSuggestions;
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
