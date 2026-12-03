// ============================================================
// Наградион · разбор JSON страницы матча (api /pages/match/{id})
// в NagradionProtocol.
//
// Вёрстку НЕ трогаем: страница Наградиона собирается из виджетов
// (positions.top/main/aside/bottom, компонент + data), поэтому
// ищем компоненты ПО ИМЕНИ, а не по индексам — платформа может
// переставлять блоки местами и добавлять новые.
// ============================================================

import type {
  NagradionMatchEvent,
  NagradionPlayer,
  NagradionProtocol,
  NagradionReferee,
  NagradionTeamBlock,
  NagradionTeamOfficial,
} from "./types";
import { NAGRADION_EVENT_ICON_MAP } from "./types";

// ---------- маленькие утилиты ----------
type Dict = Record<string, unknown>;
const isDict = (v: unknown): v is Dict => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const num = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const n = Number(v.trim().replace(",", "."));
    if (Number.isFinite(n)) return n;
  }
  return null;
};
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** «78′» / «45+3′» → { minute: 78, stoppage: null } / { minute: 45, stoppage: 3 } */
export function parseMinute(raw: unknown): { minute: number; stoppage: number | null } {
  const text = typeof raw === "number" ? String(raw) : typeof raw === "string" ? raw : "";
  const m = text.match(/^(\d{1,3})(?:\s*\+\s*(\d{1,2}))?/);
  if (!m) return { minute: 0, stoppage: null };
  return { minute: Number(m[1]), stoppage: m[2] ? Number(m[2]) : null };
}

/** «Борцов Кирилл» → lastName=Борцов, firstName=Кирилл; «Крюков Юрий Алексеевич» → + middleName */
export function splitFullName(fullName: string): { lastName: string; firstName: string; middleName: string | null } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  return {
    lastName: parts[0] ?? "",
    firstName: parts[1] ?? "",
    middleName: parts[2] ?? null,
  };
}

// ---------- поиск виджетов на странице ----------
interface Widget {
  component?: string;
  data?: unknown;
}

function allWidgets(json: unknown): Widget[] {
  if (!isDict(json)) return [];
  const positions = isDict(json.positions) ? json.positions : {};
  const out: Widget[] = [];
  for (const blocks of Object.values(positions)) {
    for (const b of arr(blocks)) {
      if (isDict(b)) out.push(b as Widget);
    }
  }
  return out;
}

function findWidget(json: unknown, component: string): Widget | null {
  return allWidgets(json).find((w) => w.component === component) ?? null;
}

/** UxTabsSimple: [{ id, name, components: [{ component, data }] }] */
function findTabData(json: unknown, tabName: string): unknown {
  const tabs = allWidgets(json)
    .filter((w) => w.component === "UxTabsSimple")
    .flatMap((w) => arr(w.data));
  for (const tab of tabs) {
    if (!isDict(tab) || tab.name !== tabName) continue;
    for (const comp of arr(tab.components)) {
      if (isDict(comp)) return comp.data;
    }
  }
  return null;
}

// ---------- блоки данных ----------
function personFromDict(d: Dict): { name: string; number?: number | null; captain?: boolean; goalkeeper?: boolean; playerId?: number; memberId?: number } | null {
  const name = str(d.name) ?? str(d.fullName);
  if (!name) return null;
  return {
    name,
    number: num(d.number),
    captain: d.captain === true,
    goalkeeper: d.goalkeeper === true,
    playerId: num(d.playerId) ?? undefined,
    memberId: num(d.memberId) ?? undefined,
  };
}

/**
 * Сквозная заявка: labels[].tooltip = «Из заявки ФК Чебоксары, ПЕНАЛЬТИ.РФ -
 * Первенство ЧР» — игрок заявлен за ДРУГУЮ команду (на Наградионе это метка
 * «ф»). В SCORESBOX отображаем международной меткой «*» со сноской.
 */
function crossRegistrationFromDict(pRaw: Dict): NagradionPlayer["crossRegistration"] {
  for (const lRaw of arr(pRaw.labels)) {
    if (!isDict(lRaw)) continue;
    const tooltip = str(lRaw.tooltip);
    if (!tooltip?.startsWith("Из заявки")) continue;
    const rest = tooltip.replace(/^Из заявки\s*/, "");
    const comma = rest.indexOf(",");
    if (comma <= 0) continue;
    return {
      sourceTeam: rest.slice(0, comma).trim(),
      sourceTournament: rest.slice(comma + 1).trim(),
    };
  }
  return null;
}

function teamBlockFromDict(d: Dict, side: "home" | "away"): NagradionTeamBlock | null {
  const t = isDict(d[side]) ? (d[side] as Dict) : null;
  if (!t) return null;
  const name = str(t.name);
  if (!name) return null;

  const players: NagradionPlayer[] = [];
  for (const blockRaw of arr(t.lineup)) {
    const block = isDict(blockRaw) ? blockRaw : {};
    for (const pRaw of arr(block.players)) {
      if (!isDict(pRaw)) continue;
      const person = personFromDict(pRaw);
      const fullName = str(pRaw.fullName) ?? person?.name;
      if (!fullName) continue;
      players.push({
        name: fullName,
        playerId: num(pRaw.playerId) ?? person?.playerId,
        memberId: num(pRaw.memberId) ?? person?.memberId,
        number: num(pRaw.number),
        captain: pRaw.captain === true,
        goalkeeper: pRaw.goalkeeper === true,
        bench: pRaw.bench === 1 || str(block.type) === "dropdown" ? 1 : 0,
        crossRegistration: crossRegistrationFromDict(pRaw),
        lineupEvents: arr(pRaw.events)
          .filter(isDict)
          .map((e) => ({ type: str(e.type) ?? "", minute: str(e.minute) ?? "" })),
      });
    }
  }

  const officials: NagradionTeamOfficial[] = [];
  for (const oRaw of arr(t.officials)) {
    if (!isDict(oRaw)) continue;
    const fullName = str(oRaw.fullName);
    const role = str(oRaw.role);
    if (!fullName || !role) continue;
    officials.push({ fullName, role, officialId: num(oRaw.officialId) ?? undefined });
  }

  return {
    externalId: num(t.id) ?? undefined,
    clubId: num(t.clubId) ?? undefined,
    name,
    city: str(t.city) ?? undefined,
    logoSrc: str(t.logoSrc) ?? undefined,
    kit: arr(t.colors)
      .filter(isDict)
      .map((c) => ({ title: str(c.title) ?? "", value: str(c.value) ?? "" })),
    players,
    officials,
  };
}

function refereeFromDict(r: Dict): NagradionReferee | null {
  const role = str(r.role);
  const request = isDict(r.request) ? (r.request as Dict) : {};
  const profile = isDict(request.profile) ? (request.profile as Dict) : {};
  const fullName = str(profile.fullName) ?? str(request.fullName) ?? str(profile.surname);
  if (!role || !fullName) return null;
  return {
    role,
    fullName,
    city: str(request.city) ?? undefined,
    category: str(request.category) ?? undefined,
    age: num(request.age),
    birthDate: str(profile.birthDate) ?? str(request.birthDate),
  };
}

function eventFromDict(e: Dict): NagradionMatchEvent | null {
  const icon = str(e.icon) ?? "";
  const team = e.team === "home" || e.team === "away" ? e.team : null;
  if (!icon || !team) return null;
  const { minute, stoppage } = parseMinute(e.minute);
  const sub = isDict(e.substitution) ? (e.substitution as Dict) : null;
  const subIn = sub && isDict(sub.in) ? personFromDict(sub.in as Dict) : null;
  const subOut = sub && isDict(sub.out) ? personFromDict(sub.out as Dict) : null;
  return {
    icon,
    team,
    minute,
    stoppage,
    author: (isDict(e.author) ? personFromDict(e.author as Dict) : null) ?? undefined,
    subIn: subIn ?? undefined,
    subOut: subOut ?? undefined,
    scores: isDict(e.scores)
      ? { home: num((e.scores as Dict).home) ?? 0, away: num((e.scores as Dict).away) ?? 0 }
      : null,
    text: str(e.text) ?? undefined,
  };
}

// ---------- главный разбор ----------
export function parseNagradionMatch(json: unknown, url: string): NagradionProtocol {
  if (!isDict(json)) throw new Error("Наградион вернул пустой ответ");

  // Шапка матча: инфо, стадион, команды, счёт
  const header = findWidget(json, "TourMatchHeader");
  const hdr = isDict(header?.data) ? (header!.data as Dict) : null;
  if (!hdr) throw new Error("На странице матча нет блока шапки (TourMatchHeader) — возможно, матч не существует");
  const info = isDict(hdr.info) ? (hdr.info as Dict) : {};
  const stadiumDict = isDict(hdr.stadium) ? (hdr.stadium as Dict) : {};
  const teamsDict = isDict(hdr.teams) ? (hdr.teams as Dict) : {};

  const home = teamBlockFromDict(teamsDict, "home");
  const away = teamBlockFromDict(teamsDict, "away");
  if (!home || !away) throw new Error("В шапке матча нет обеих команд — проверьте ссылку");

  const warnings: NagradionProtocol["warnings"] = [];
  const warn = (code: string, message: string) => {
    if (!warnings.some((w) => w.code === code && w.message === message)) warnings.push({ code, message });
  };

  // Счёт: score[] с type="main"
  let score: { home: number; away: number } | null = null;
  let scoreMatchId: number | null = null;
  for (const sRaw of arr(hdr.score)) {
    const s = isDict(sRaw) ? sRaw : {};
    if (str(s.type) !== "main") continue;
    const values = isDict(s.values) ? (s.values as Dict) : {};
    const h = num(values.home);
    const a = num(values.away);
    if (h !== null && a !== null) score = { home: h, away: a };
    scoreMatchId = num(s.id) ?? scoreMatchId;
  }

  // Составы + события: вкладки по имени
  const participantsRaw = findTabData(json, "Составы");
  const eventsRaw = findTabData(json, "События матча");
  const participants = isDict(participantsRaw) ? participantsRaw : {};
  if (!participantsRaw) warn("NO_LINEUPS", "Вкладка «Составы» не найдена — составы и штаб не импортируются");
  if (!eventsRaw) warn("NO_EVENTS_TAB", "Вкладка «События матча» не найдена — события не импортируются");

  const pTeams = isDict(participants.teams) ? (participants.teams as Dict) : {};
  const pHome = teamBlockFromDict(pTeams, "home") ?? home;
  const pAway = teamBlockFromDict(pTeams, "away") ?? away;
  // составы берём из вкладки (там bench/номера/капитан), метаданные — из шапки
  const homeTeam: NagradionTeamBlock = { ...pHome, ...home, players: pHome.players, officials: pHome.officials };
  const awayTeam: NagradionTeamBlock = { ...pAway, ...away, players: pAway.players, officials: pAway.officials };

  const evDict = isDict(eventsRaw) ? eventsRaw : {};
  const events: NagradionMatchEvent[] = arr(evDict.events)
    .filter(isDict)
    .map(eventFromDict)
    .filter((e): e is NagradionMatchEvent => e !== null);

  // Судьи: сайдбар «Матч обслуживают»
  const staff = findWidget(json, "SidebarMatchStaff");
  const staffData = isDict(staff?.data) ? (staff!.data as Dict) : {};
  const referees: NagradionReferee[] = arr(staffData.referees)
    .filter(isDict)
    .map(refereeFromDict)
    .filter((r): r is NagradionReferee => r !== null);

  const statusRaw = str(info.status) ?? "";
  const ended = statusRaw.toLowerCase() === "end" || statusRaw.toLowerCase() === "завершен";

  // Перекрёстные проверки (показываются в превью импорта)
  const goalsBy = (side: "home" | "away") =>
    events.filter(
      (e) => e.team === side && (e.icon === "goal" || e.icon === "penalty")
    ).length +
    events.filter((e) => e.team !== side && e.icon === "autogoal").length;
  if (score) {
    const gh = goalsBy("home");
    const ga = goalsBy("away");
    if (events.length > 0 && (gh !== score.home || ga !== score.away)) {
      warn("SCORE_MISMATCH", `Счёт источника ${score.home}:${score.away}, по событиям ${gh}:${ga} — проверьте протокол`);
    }
  } else if (ended) {
    warn("NO_SCORE", "Матч сыгран, но счёт источника не прочитан");
  }
  if (ended && events.length === 0) warn("NO_EVENTS", "Матч сыгран, вкладка событий пуста");
  for (const [side, team] of [["home", homeTeam], ["away", awayTeam]] as const) {
    const starters = team.players.filter((p) => p.bench === 0).length;
    if (participantsRaw && starters > 0 && starters < 7) {
      warn("LINEUP_SMALL", `${team.name}: только ${starters} игроков в основном составе`);
    }
    if (participantsRaw && team.players.length === 0) {
      warn("LINEUP_EMPTY", `${team.name} (${side}): состав не заполнен на источнике`);
    }
  }
  if (ended && !referees.some((r) => r.role.toLowerCase().includes("главный"))) {
    warn("NO_MAIN_REFEREE", "Главный судья не указан — матч не завершится автоматически (назначьте вручную)");
  }
  for (const e of events) {
    if (!NAGRADION_EVENT_ICON_MAP[e.icon]) {
      warn("EVENT_TYPE_UNKNOWN", `Событие «${e.icon}» (${e.minute}′) не поддерживается — будет пропущено`);
    }
  }

  // «1 тур» → round=1
  const stage = str(info.stage) ?? "";
  const roundMatch = stage.match(/(\d+)/);

  return {
    matchId: scoreMatchId ?? 0,
    url,
    fetchedAt: new Date().toISOString(),
    tournamentName: str(info.tournamentName) ?? "",
    round: roundMatch ? Number(roundMatch[1]) : null,
    kickoff: str(info.date),
    status: ended ? "ended" : "other",
    statusRaw: statusRaw || "неизвестно",
    spectators: num(info.spectators),
    lighting: str(info.lighting),
    score,
    stadium: {
      name: str(stadiumDict.name),
      city: str(stadiumDict.city),
      address: str(stadiumDict.location),
    },
    teams: { home: homeTeam, away: awayTeam },
    events,
    referees,
    warnings,
  };
}
