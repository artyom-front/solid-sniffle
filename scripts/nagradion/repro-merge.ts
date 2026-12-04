// ============================================================
// scripts/nagradion/repro-merge.ts — воспроизведение инцидента v1.0.64
// (тёзка → импорт → Merge → повторный импорт) и приёмка исправления
// v1.0.65 на локальной базе.
//
// Прогон (нужен работающий dev-сервер :3000; учётка демо-админа из
// prisma/seed.ts передаётся через переменные окружения):
//   REPRO_EMAIL=… REPRO_PASSWORD=… bun scripts/nagradion/repro-merge.ts --mode=merge|pick|new [--conflicts] [--keep]
//
//   --mode=merge  (по умолчанию) тёзки не выбраны → матч остаётся в работе
//                 1:5 → Merge профилей → повторный импорт без возврата → 2:6
//   --mode=pick   выбрать профиль прямо в форме (personPicks) → 2:6 без Merge
//   --mode=new    «другой человек — создать профиль» → третий профиль, 2:6
//   --mode=optout флажок «создавать команды/людей» ВЫКЛ: новые люди пропускаются
//                 осознанно и матч не блокируют (блокируют только тёзки);
//                 с выбранным профилем Куракова матч завершается по его событиям
//   --conflicts   создать «трудные» пересечения профилей (общий матч в
//                 составах, одна должность в матче, закрытая+активная
//                 заявки в одной команде сезона) — пути конфликтов Merge
//   --keep        не удалять тестовую лигу/сезон после прогона
//
// Сценарий: в базе два профиля «Кураков Роман» → импорт матча 3917646
// (у Куракова гол 51′ и автогол 82′; счёт источника 2:6).
// ============================================================

import { db } from "@/lib/db";
import { NEW_PERSON_PICK, personPickKey } from "@/lib/nagradion/types";

const BASE = process.env.API_URL ?? "http://localhost:3000";
const EMAIL = process.env.REPRO_EMAIL ?? "";
const PASSWORD = process.env.REPRO_PASSWORD ?? "";
const MATCH_URL = "https://rfs21.nagradion.ru/tournament45510/match/3917646";
const WHO = "Кураков Роман";
const args = new Set(process.argv.slice(2));
const modeArg = [...args].find((a) => a.startsWith("--mode="))?.slice(7) ?? "merge";
const mode = modeArg === "pick" || modeArg === "new" || modeArg === "optout" ? modeArg : "merge";
const withConflicts = args.has("--conflicts");
const keep = args.has("--keep");

/** стадион, связанный импортом с тестовым матчем (удаляется при cleanup,
 * если остался без матчей; сид-арены не трогаем — сверяем город) */
let linkedStadiumId: string | null = null;

let failures = 0;
/** судьи матча, созданные для режима optout (удаляются при cleanup) */
const createdReferees: string[] = [];
/** момент старта прогона: им созданные импортом персоны/команды убирает cleanup */
const startedAt = new Date();
function check(label: string, ok: boolean, detail = "") {
  if (!ok) failures++;
  console.log(`${ok ? "  ok  " : "  FAIL"} ${label}${detail ? ` — ${detail}` : ""}`);
}

let cookie = "";
async function call(path: string, body?: unknown) {
  const res = await fetch(BASE + path, {
    method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const sc = res.headers.get("set-cookie");
  if (sc) cookie = sc.split(";")[0];
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

const hr = (t: string) => console.log(`\n=== ${t} ===`);
type Warn = { code: string; message: string };
const showWarnings = (r: { warnings?: Warn[] } | undefined) =>
  console.log("warnings:", (r?.warnings ?? []).map((w) => `[${w.code}] ${w.message}`));
const applyBody = (protocol: unknown, seasonId: string, extra: Record<string, unknown> = {}) => ({
  mode: "apply",
  protocol,
  seasonId,
  dryRun: false,
  createMissingTeams: true,
  createMissingPersons: true,
  createRegistrations: true,
  autoComplete: true,
  ...extra,
});

// ---------- 0. логин ----------
if (!EMAIL || !PASSWORD) {
  console.error("укажите REPRO_EMAIL и REPRO_PASSWORD (демо-админ из prisma/seed.ts, только локальная песочница)");
  process.exit(2);
}
const login = await call("/api/auth/login", { email: EMAIL, password: PASSWORD });
if (login.status !== 200) {
  console.error("логин не удался:", login.status, login.json);
  process.exit(1);
}

// ---------- 1. чистая тестовая лига/сезон ----------
const leagueName = "REPRO Наградион: тёзки и Merge";
await cleanup(leagueName);
const league = await db.league.create({ data: { name: leagueName, format: "F11" } });
const season = await db.season.create({ data: { leagueId: league.id, name: "Сезон repro", startDate: new Date("2026-03-01") } });
const seasonId = season.id;

// два профиля-тёзки (как в базе пользователя после массового импорта)
const A = await db.person.create({ data: { lastName: "Кураков", firstName: "Роман", middleName: "Владимирович", birthDate: new Date("1993-06-02"), roles: ["PLAYER"] } });
const B = await db.person.create({ data: { lastName: "Кураков", firstName: "Роман", roles: ["PLAYER"] } });
const cheb = await db.team.create({ data: { name: "ФК Чебоксары", city: "Чебоксары" } });
const rival = await db.team.create({ data: { name: "REPRO Соперник", city: "Чебоксары" } });
// A — активная заявка, B — закрытая (историческая)
await db.registration.create({ data: { personId: A.id, teamId: cheb.id, seasonId, startDate: new Date("2026-03-01"), role: "PLAYER", number: 27 } });
await db.registration.create({ data: { personId: B.id, teamId: rival.id, seasonId, startDate: new Date("2026-03-01"), endDate: new Date("2026-04-01"), role: "PLAYER", status: "ENDED" } });

// более ранние матчи: у каждого профиля своя история (голы, составы)
const ref = await db.person.create({ data: { lastName: "Судейский", firstName: "Тест", roles: ["REFEREE"], isReferee: true } });
const stage = await db.stage.create({ data: { seasonId, name: "Регулярный чемпионат", type: "ROUND_ROBIN" } });
let round = 0;
const earlier = async (status: "COMPLETED" | "SCHEDULED", lineup: string[], scorers: string[], officials: string[] = []) => {
  round++;
  const m = await db.match.create({ data: { stageId: stage.id, round, kickoff: new Date(Date.now() - (20 - round) * 86_400_000), homeTeamId: cheb.id, awayTeamId: rival.id, status, refereeId: ref.id } });
  for (const p of lineup) await db.lineupEntry.create({ data: { matchId: m.id, teamId: cheb.id, personId: p, isStarter: true } });
  for (const s of scorers) await db.matchEvent.create({ data: { matchId: m.id, minute: 10, type: "GOAL", personId: s, teamId: cheb.id } });
  for (const o of officials) await db.matchOfficial.create({ data: { matchId: m.id, personId: o, role: "DELEGATE" } });
  return m.id;
};
await earlier("COMPLETED", [A.id], [A.id]);
await earlier("COMPLETED", [B.id], [B.id]);
if (withConflicts) {
  await earlier("SCHEDULED", [A.id, B.id], [], [A.id, B.id]); // оба в одном составе и в одной должности
  // закрытая заявка B в той же команде/сезоне, где у A активная
  await db.registration.create({ data: { personId: B.id, teamId: cheb.id, seasonId, startDate: new Date("2025-09-01"), endDate: new Date("2025-10-01"), role: "PLAYER", status: "ENDED" } });
}
console.log(`тестовая лига ${league.id} · сезон ${seasonId} · профили A=${A.id} B=${B.id} · mode=${mode} conflicts=${withConflicts}`);

// ---------- 2. fetch: тёзки видны ДО записи ----------
hr("2. fetch");
const fetchRes = await call("/api/admin/import/nagradion", { mode: "fetch", url: MATCH_URL, seasonId });
const protocol = fetchRes.json.protocol;
console.log("fetch:", fetchRes.status, fetchRes.json.ok, fetchRes.json.error ?? "", "protocol?", !!protocol);
const fetchSuggestions: { who: string; candidates: { id: string; name: string; birthDate?: string | null; events?: number; lineups?: number; teams: string[] }[] }[] = fetchRes.json.suggestions ?? [];
console.log("suggestions:", JSON.stringify(fetchSuggestions.map((s) => ({ who: s.who, n: s.candidates.length, c: s.candidates.map((x) => `${x.id.slice(-6)}:${x.birthDate}:${x.teams.join("/")}:${x.events ?? 0}ev`) }))));
const kuGroup = fetchSuggestions.find((s) => personPickKey(s.who) === personPickKey(WHO));
check("fetch отдаёт тёзку «Кураков Роман» с 2 профилями", !!kuGroup && kuGroup.candidates.length === 2, `groups=${fetchSuggestions.length}`);
check("в карточках — дата рождения/история (различают людей)", !!kuGroup && kuGroup.candidates.some((c) => c.birthDate === "1993-06-02" && (c.events ?? 0) >= 1));

// ---------- 3. apply #1: без выбора профиля ----------
hr("3. apply #1 (без выбора профиля)");
const step3Extra = mode === "optout" ? { createMissingPersons: false } : {};
const apply1 = await call("/api/admin/import/nagradion", applyBody(protocol, seasonId, step3Extra));
const r1 = apply1.json.result;
console.log("apply #1:", apply1.status, "ok=", r1?.ok, "| error:", apply1.json.error ?? "");
showWarnings(r1);
console.log("unmapped:", JSON.stringify(r1?.unmapped), "computedScore:", JSON.stringify(r1?.computedScore), "sourceScore:", JSON.stringify(r1?.sourceScore));
const matchId: string | undefined = r1?.match?.id;
await printMatch(matchId);
let m1: { status: string; homeScore: number | null; awayScore: number | null } | null = matchId ? await db.match.findUnique({ where: { id: matchId } }) : null;
// при выключенном создании людей главный судья не создан → матч и так не закрывается (штатное правило), NOT_COMPLETED не нужен
const step1Completed = mode === "optout"
  ? apply1.status === 200 && !!r1?.ok && m1?.status === "SCHEDULED"
  : apply1.status === 200 && !!r1?.ok && (r1?.warnings ?? []).some((w: Warn) => w.code === "NOT_COMPLETED") && m1?.status === "SCHEDULED";
check("протокол записан, но матч НЕ завершён автоматич. (NOT_COMPLETED)", step1Completed, `status=${m1?.status}`);
// при выключенном создании людей не записано ни одного события; иначе — все, кроме двух Куракова
const wantH = mode === "optout" ? 0 : 1;
const wantA = mode === "optout" ? 0 : 5;
check(`счёт в отчёте — по записанным событиям (${wantH}:${wantA}), источник 2:6`, r1?.computedScore?.home === wantH && r1.computedScore.away === wantA && r1?.sourceScore?.home === 2 && r1.sourceScore.away === 6, `computed=${JSON.stringify(r1?.computedScore)}`);
check("предупреждение EVENTS_NOT_WRITTEN: 2 события Куракова не записаны (осознанные пропуски не в счёт)", (r1?.warnings ?? []).some((w: Warn) => w.code === "EVENTS_NOT_WRITTEN" && w.message.includes(": 2 ")) && r1?.unmapped?.events === 2, `unmapped=${JSON.stringify(r1?.unmapped)}`);
if (mode === "optout") check("тёзка — единственная блокирующая строка (остальные пропуски осознанные)", r1?.unmapped?.persons === 1, `persons=${r1?.unmapped?.persons}`);

// ---------- 4. разрешение тёзки ----------
let finalProtocol: unknown = protocol; // то, что панель отправит при повторном импорте
if (mode === "pick" || mode === "new") {
  const pick = mode === "pick" ? A.id : NEW_PERSON_PICK;
  hr(`4. apply #2 с выбором профиля в форме (${mode === "pick" ? "профиль A" : "другой человек — создать профиль"})`);
  const withPick = { ...protocol, personPicks: { [personPickKey(WHO)]: pick } };
  const apply2 = await call("/api/admin/import/nagradion", applyBody(withPick, seasonId));
  const r2 = apply2.json.result;
  console.log("apply #2:", apply2.status, "ok=", r2?.ok, "| error:", apply2.json.error ?? "");
  showWarnings(r2);
  console.log("picked:", JSON.stringify(r2?.picked ?? null));
  await printMatch(matchId);
  const m2 = await db.match.findUnique({ where: { id: matchId! } });
  check("матч завершён 2:6 без возврата в работу", apply2.status === 200 && m2?.status === "COMPLETED" && m2.homeScore === 2 && m2.awayScore === 6, `status=${m2?.status} счёт=${m2?.homeScore}:${m2?.awayScore}`);
  // v1.0.66: стадион пишется с ГОРОДОМ из протокола («Олимпийский»,
  // Чебоксары) — одноимённая арена в другом городе больше не подменяется
  const st = m2?.stadiumId ? await db.stadium.findUnique({ where: { id: m2.stadiumId } }) : null;
  check(
    "стадион записан из протокола («Олимпийский», Чебоксары)",
    !!st && st.name === "Олимпийский" && st.city === "Чебоксары",
    `стадион=${st ? `${st.name} (${st.city ?? "без города"})` : "не записан"}`,
  );
  if (st && st.city === "Чебоксары") linkedStadiumId = st.id;
  check("нет предупреждений о несопоставленных строках", !(r2?.warnings ?? []).some((w: Warn) => ["NOT_COMPLETED", "EVENTS_NOT_WRITTEN", "PERSON_NOT_MAPPED"].includes(w.code)));
  const kuEvents = await db.matchEvent.findMany({ where: { matchId, person: { lastName: "Кураков" } }, include: { person: true } });
  check("гол 51′ и автогол 82′ записаны на «Куракова»", kuEvents.length === 2 && kuEvents.some((e) => e.type === "GOAL" && e.minute === 51) && kuEvents.some((e) => e.type === "OWN_GOAL" && e.minute === 82), kuEvents.map((e) => `${e.minute}${e.type}`).join(","));
  if (mode === "pick") {
    check("события — на выбранный профиль A", kuEvents.every((e) => e.personId === A.id));
    check("сервер вернул применённый выбор (picked)", r2?.picked?.length === 1 && r2.picked[0].personId === A.id && r2.picked[0].created === false);
    finalProtocol = withPick;
  }
  if (mode === "new") {
    const created = await db.person.count({ where: { lastName: "Кураков", firstName: "Роман" } });
    check("создан третий профиль «Кураков Роман»", created === 3, `профилей=${created}`);
    check("события — на новый профиль", kuEvents.every((e) => e.personId !== A.id && e.personId !== B.id));
    // панель подставляет id созданного профиля вместо «создать» (иначе повтор создаст ещё один дубль)
    const newId = r2?.picked?.find((p) => p.created)?.personId;
    check("сервер вернул id созданного профиля (picked.created)", !!newId && kuEvents.every((e) => e.personId === newId));
    finalProtocol = { ...withPick, personPicks: { [personPickKey(WHO)]: newId ?? NEW_PERSON_PICK } };
  }
  const kuLineup = await db.lineupEntry.count({ where: { matchId, person: { lastName: "Кураков" } } });
  check("Кураков — в составе матча", kuLineup === 1, `строк=${kuLineup}`);
} else if (mode === "optout") {
  // судьи матча должны существовать в базе: без главного судьи матч не
  // завершается автоматич. (штатное правило), а создание людей выключено
  for (const ref of protocol.referees) {
    const [lastName, firstName] = ref.fullName.trim().split(/\s+/);
    if (!lastName || !firstName) continue;
    const exists = await db.person.count({ where: { lastName, firstName } });
    if (exists === 0) {
      const created = await db.person.create({ data: { lastName, firstName, roles: ["REFEREE"], isReferee: true } });
      createdReferees.push(created.id);
    }
  }
  hr("4. apply #2: «создавать людей» ВЫКЛ + выбранный профиль A");
  const withPick = { ...protocol, personPicks: { [personPickKey(WHO)]: A.id } };
  const apply2 = await call("/api/admin/import/nagradion", { ...applyBody(withPick, seasonId), createMissingPersons: false });
  const r2 = apply2.json.result;
  console.log("apply #2:", apply2.status, "ok=", r2?.ok, "| error:", apply2.json.error ?? "");
  showWarnings(r2);
  await printMatch(matchId);
  const m2 = await db.match.findUnique({ where: { id: matchId! } });
  check("осознанный пропуск новых людей НЕ блокирует завершение (нет NOT_COMPLETED)", apply2.status === 200 && !(r2?.warnings ?? []).some((w: Warn) => w.code === "NOT_COMPLETED") && m2?.status === "COMPLETED", `status=${m2?.status}`);
  const st = m2?.stadiumId ? await db.stadium.findUnique({ where: { id: m2.stadiumId } }) : null;
  check("стадион записан из протокола («Олимпийский», Чебоксары)", !!st && st.name === "Олимпийский" && st.city === "Чебоксары", `стадион=${st ? `${st.name} (${st.city ?? "без города"})` : "не записан"}`);
  if (st && st.city === "Чебоксары") linkedStadiumId = st.id;
  check("пропущенные строки перечислены предупреждением (не молча)", (r2?.warnings ?? []).filter((w: Warn) => w.code === "PERSON_NOT_MAPPED" && w.message.includes("создание отключено")).length > 0);
  // единственные записанные события — Куракова: гол 51′ (гости) и автогол 82′ (в пользу хозяев)
  check("счёт — только по записанным событиям (1:1)", m2?.homeScore === 1 && m2.awayScore === 1 && r2?.computedScore?.home === 1 && r2.computedScore.away === 1, `счёт=${m2?.homeScore}:${m2?.awayScore}`);
  const createdPersons = await db.person.count({ where: { id: { notIn: [A.id, B.id] }, createdAt: { gte: new Date(Date.now() - 60_000) }, roles: { has: "PLAYER" } } });
  check("новые профили игроков не создавались", createdPersons === 0, `создано=${createdPersons}`);
  finalProtocol = withPick;
} else {
  // ---------- 4. Merge A → B (как кнопка «Слить в другой профиль») ----------
  hr("4. merge A → B");
  const merge1 = await call("/api/admin/merge", { fromId: A.id, toId: B.id, type: "person" });
  console.log("merge #1:", merge1.status, JSON.stringify(merge1.json));
  check("merge прошёл (в т.ч. при пересечениях)", merge1.status === 200 && merge1.json.ok === true, JSON.stringify(merge1.json.transferred ?? merge1.json));
  hr("4b. merge повторно (двойное нажатие / повтор после успеха)");
  const merge2 = await call("/api/admin/merge", { fromId: A.id, toId: B.id, type: "person" });
  console.log("merge #2:", merge2.status, JSON.stringify(merge2.json));
  check("повторный merge — «уже объединено», не 404", merge2.status === 200 && merge2.json.alreadyMerged === true);
  const left = await db.person.count({ where: { lastName: "Кураков", firstName: "Роман" } });
  check("в базе остался один профиль «Кураков Роман»", left === 1, `профилей=${left}`);
  const history = await db.matchEvent.count({ where: { personId: B.id } });
  check("история дубля передана правопреемнику", history === 2, `событий у B=${history}`);

  // ---------- 5. повторный импорт: матч в работе — возврат не нужен ----------
  hr("5. apply #2 (после merge, без возврата в работу)");
  const apply2 = await call("/api/admin/import/nagradion", applyBody(protocol, seasonId));
  const r2 = apply2.json.result;
  console.log("apply #2:", apply2.status, "ok=", r2?.ok, "| error:", apply2.json.error ?? "");
  showWarnings(r2);
  await printMatch(matchId);
  const m2 = await db.match.findUnique({ where: { id: matchId! } });
  check("матч завершён 2:6 без возврата в работу", apply2.status === 200 && m2?.status === "COMPLETED" && m2.homeScore === 2 && m2.awayScore === 6, `status=${m2?.status} счёт=${m2?.homeScore}:${m2?.awayScore}`);
  const st = m2?.stadiumId ? await db.stadium.findUnique({ where: { id: m2.stadiumId } }) : null;
  check("стадион записан из протокола («Олимпийский», Чебоксары)", !!st && st.name === "Олимпийский" && st.city === "Чебоксары", `стадион=${st ? `${st.name} (${st.city ?? "без города"})` : "не записан"}`);
  if (st && st.city === "Чебоксары") linkedStadiumId = st.id;
  const kuEvents = await db.matchEvent.findMany({ where: { matchId, personId: B.id } });
  check("гол 51′ и автогол 82′ — на оставшийся профиль", kuEvents.length === 2 && kuEvents.some((e) => e.type === "GOAL" && e.minute === 51) && kuEvents.some((e) => e.type === "OWN_GOAL" && e.minute === 82));
}

// ---------- 6. завершённый матч: повтор без возврата заблокирован, с возвратом — ок ----------
hr("6. повторный импорт завершённого матча");
const step6Extra = mode === "optout" ? { createMissingPersons: false } : {};
const blocked = await call("/api/admin/import/nagradion", applyBody(finalProtocol, seasonId, step6Extra));
console.log("без reopen:", blocked.status, blocked.json.error ?? "");
check("повтор без возврата — REOPEN_REQUIRED (422)", blocked.status === 422 && (blocked.json.result?.warnings ?? []).some((w: Warn) => w.code === "REOPEN_REQUIRED"));
const reopened = await call("/api/admin/import/nagradion", applyBody(finalProtocol, seasonId, { ...step6Extra, reopen: true }));
console.log("с reopen:", reopened.status, "ok=", reopened.json.result?.ok);
showWarnings(reopened.json.result);
await printMatch(matchId);
const m3 = await db.match.findUnique({ where: { id: matchId! } });
const expectH = mode === "optout" ? 1 : 2; // при выключенном создании людей записаны только события Куракова
const expectA = mode === "optout" ? 1 : 6;
check(`после возврата и повторной записи — ${expectH}:${expectA}, COMPLETED`, reopened.status === 200 && m3?.status === "COMPLETED" && m3.homeScore === expectH && m3.awayScore === expectA, `status=${m3?.status} счёт=${m3?.homeScore}:${m3?.awayScore}`);
if (mode === "new") {
  const after = await db.person.count({ where: { lastName: "Кураков", firstName: "Роман" } });
  check("повторный импорт не создал четвёртый профиль (идемпотентно)", after === 3, `профилей=${after}`);
}

if (!keep) {
  await cleanup(leagueName);
  console.log("\nтестовая лига удалена (--keep, чтобы оставить)");
}
await db.$disconnect();
console.log(`\nИТОГ: ${failures === 0 ? "всё прошло" : `ошибок: ${failures}`}`);
process.exit(failures === 0 ? 0 : 1);

// ---------- утилиты ----------
async function printMatch(matchId?: string) {
  if (!matchId) return console.log("матч не создан");
  const m = await db.match.findUnique({ where: { id: matchId }, include: { events: { include: { person: true } }, lineups: true } });
  if (!m) return console.log("матч не найден");
  console.log(`матч ${m.id}: status=${m.status} счёт=${m.homeScore}:${m.awayScore} событий=${m.events.length} в составах=${m.lineups.length}`);
  for (const e of m.events.filter((e) => ["GOAL", "PENALTY", "OWN_GOAL"].includes(e.type))) {
    console.log(`  ${e.minute}′ ${e.type} ${e.person.lastName} ${e.person.firstName}`);
  }
}

async function cleanup(name: string) {
  const leagues = await db.league.findMany({ where: { name }, include: { seasons: { include: { stages: { include: { matches: true } } } } } });
  for (const l of leagues) {
    for (const s of l.seasons) {
      // кто и что создал импорт в этом сезоне (персоны/команды) — собрать ДО удаления связей
      const matchIds = s.stages.flatMap((st) => st.matches.map((m) => m.id));
      const importedPersonIds = new Set<string>();
      const importedTeamIds = new Set<string>();
      for (const x of await db.registration.findMany({ where: { seasonId: s.id }, select: { personId: true, teamId: true } })) {
        importedPersonIds.add(x.personId);
        importedTeamIds.add(x.teamId);
      }
      for (const x of await db.lineupEntry.findMany({ where: { matchId: { in: matchIds } }, select: { personId: true, teamId: true } })) {
        importedPersonIds.add(x.personId);
        importedTeamIds.add(x.teamId);
      }
      for (const x of await db.matchEvent.findMany({ where: { matchId: { in: matchIds } }, select: { personId: true, assistPersonId: true, teamId: true } })) {
        importedPersonIds.add(x.personId);
        if (x.assistPersonId) importedPersonIds.add(x.assistPersonId);
        importedTeamIds.add(x.teamId);
      }
      for (const x of await db.matchOfficial.findMany({ where: { matchId: { in: matchIds } }, select: { personId: true } })) importedPersonIds.add(x.personId);
      for (const m of await db.match.findMany({ where: { id: { in: matchIds } }, select: { homeTeamId: true, awayTeamId: true, refereeId: true } })) {
        importedTeamIds.add(m.homeTeamId);
        importedTeamIds.add(m.awayTeamId);
        if (m.refereeId) importedPersonIds.add(m.refereeId);
      }
      for (const st of s.stages) {
        for (const m of st.matches) {
          await db.$transaction([
            db.matchEvent.deleteMany({ where: { matchId: m.id } }),
            db.lineupEntry.deleteMany({ where: { matchId: m.id } }),
            db.matchOfficial.deleteMany({ where: { matchId: m.id } }),
            db.refereeRating.deleteMany({ where: { matchId: m.id } }),
            db.match.delete({ where: { id: m.id } }),
          ]);
        }
      }
      await db.suspension.deleteMany({ where: { seasonId: s.id } });
      await db.registration.deleteMany({ where: { seasonId: s.id } });
      await db.stage.deleteMany({ where: { seasonId: s.id } });
      await db.season.delete({ where: { id: s.id } });
      // созданные импортом персоны/команды (после старта прогона) без других связей
      for (const id of importedPersonIds) await deletePersonIfOrphan(id, startedAt);
      for (const id of importedTeamIds) await deleteTeamIfOrphan(id, startedAt);
    }
    await db.league.delete({ where: { id: l.id } });
  }
  // тестовые персоны/команды без связей
  for (const p of await db.person.findMany({ where: { OR: [{ lastName: "Кураков" }, { lastName: "Судейский" }] } })) {
    const used =
      (await db.registration.count({ where: { personId: p.id } })) +
      (await db.matchEvent.count({ where: { OR: [{ personId: p.id }, { assistPersonId: p.id }] } })) +
      (await db.lineupEntry.count({ where: { personId: p.id } })) +
      (await db.matchOfficial.count({ where: { personId: p.id } })) +
      (await db.match.count({ where: { refereeId: p.id } })) +
      (await db.user.count({ where: { personId: p.id } }));
    if (used === 0) await db.person.delete({ where: { id: p.id } }).catch(() => {});
  }
  for (const t of await db.team.findMany({ where: { name: { in: ["ФК Чебоксары", "REPRO Соперник"] } } })) {
    const used = (await db.match.count({ where: { OR: [{ homeTeamId: t.id }, { awayTeamId: t.id }] } })) + (await db.registration.count({ where: { teamId: t.id } }));
    if (used === 0) await db.team.delete({ where: { id: t.id } }).catch(() => {});
  }
  for (const id of createdReferees.splice(0)) await deletePersonIfOrphan(id, startedAt);
  // v1.0.66: созданный импортом стадион («Олимпийский», Чебоксары) —
  // удаляем, если после удаления тестовых матчей остался без матчей;
  // сид-арену (Новочебоксарск) защищает проверка города
  if (linkedStadiumId) {
    const s = await db.stadium.findUnique({ where: { id: linkedStadiumId } });
    const used = await db.match.count({ where: { stadiumId: linkedStadiumId } });
    if (s && used === 0 && s.city === "Чебоксары") await db.stadium.delete({ where: { id: s.id } }).catch(() => {});
  }
}

/** удалить персону, если она создана после `since` и осталась без связей */
async function deletePersonIfOrphan(id: string, since: Date) {
  const p = await db.person.findUnique({ where: { id } });
  if (!p || p.createdAt < since) return;
  const used =
    (await db.registration.count({ where: { personId: id } })) +
    (await db.matchEvent.count({ where: { OR: [{ personId: id }, { assistPersonId: id }] } })) +
    (await db.lineupEntry.count({ where: { personId: id } })) +
    (await db.matchOfficial.count({ where: { personId: id } })) +
    (await db.match.count({ where: { refereeId: id } })) +
    (await db.user.count({ where: { personId: id } }));
  if (used === 0) await db.person.delete({ where: { id } }).catch(() => {});
}

/** удалить команду, оставшуюся без связей (у Team нет createdAt — ориентир только связи) */
async function deleteTeamIfOrphan(id: string, _since: Date) {
  const used = (await db.match.count({ where: { OR: [{ homeTeamId: id }, { awayTeamId: id }] } })) + (await db.registration.count({ where: { teamId: id } }));
  if (used === 0) await db.team.delete({ where: { id } }).catch(() => {});
}
