// Milestone 3 + 5: аналитика игроков и судей.
// Инвариант Epic 2: голы/карточки WO-матчей НЕ учитываются в личной статистике
// (WHERE match.walkover_type IS NULL — здесь: status = 'COMPLETED').

import { db } from "@/lib/db";
import { displayTeamName } from "@/lib/text";
import { isMatchPlayerRow } from "@/lib/match-participation";

export interface PlayerStatRow {
  personId: string;
  name: string;
  teamName: string;
  teamId: string;
  position: string | null;
  /** фото персоны (Media) — для аватаров в виджетах статистики */
  photoUrl: string | null;
  /** эмблема команды (Media) — для гербов рядом с командой в профиле игрока */
  logoUrl: string | null;
  games: number;
  goals: number;
  penalties: number;
  ownGoals: number;
  assists: number;
  yellowCards: number;
  redCards: number;
  cleanSheets: number;
}

/**
 * Полная статистика игроков сезона. Только COMPLETED-матчи:
 * события технических поражений исключены полностью.
 */
export async function seasonPlayerStats(seasonId: string): Promise<PlayerStatRow[]> {
  const events = await db.matchEvent.findMany({
    where: {
      match: { status: "COMPLETED", stage: { seasonId } }, // ← фильтр WO
    },
    include: { person: true, team: true },
  });

  const lineups = await db.lineupEntry.findMany({
    where: { match: { status: "COMPLETED", stage: { seasonId } } },
    include: { person: true, team: true },
  });

  // v1.0.94 (feedback94 · матчевый лист): роли заявок сезона — для
  // классификации участия (isMatchPlayerRow). Заявка PLAYER даёт ПРАВО
  // играть, но НЕ факт участия: представитель штаба в протоколе
  // (должность, без номера, не старт) — не игрок матча и в статистику
  // «сыгранных» не попадает (кейс Локомотив: Егоров/Кадушкин/Федоров).
  const roleRegs = await db.registration.findMany({
    where: { seasonId },
    orderBy: { startDate: "desc" },
    select: { teamId: true, personId: true, role: true },
  });
  const regRoleMap = new Map<string, string>();
  for (const r of roleRegs) {
    const key = `${r.teamId}:${r.personId}`;
    if (!regRoleMap.has(key)) regRoleMap.set(key, r.role);
  }

  const map = new Map<string, PlayerStatRow>();
  const get = (personId: string, teamId: string, name: string, teamName: string, position: string | null, photoUrl: string | null = null, logoUrl: string | null = null) => {
    let row = map.get(personId);
    if (!row) {
      row = {
        personId, name, teamName, teamId, position, photoUrl, logoUrl,
        games: 0, goals: 0, penalties: 0, ownGoals: 0, assists: 0,
        yellowCards: 0, redCards: 0, cleanSheets: 0,
      };
      map.set(personId, row);
    }
    return row;
  };

  // v1.0.54 (feedback54 №3): assistPersonId живёт не только у голов —
  // у SUBSTITUTION это УШЕДШИЙ игрок (схема: одна строка на замену).
  // Ассист — ТОЛЬКО передача под гол: GOAL/PENALTY с assistPersonId.
  // Иначе замена давала игроку фантомный «ассист» за выход/уход с поля.
  const ASSIST_TYPES = new Set(["GOAL", "PENALTY"]);
  const isAssistPass = (e: { type: string; assistPersonId: string | null }) =>
    !!e.assistPersonId && ASSIST_TYPES.has(e.type);

  // участие (по заявкам на матчи и по событиям)
  const playedMatches = new Map<string, Set<string>>();
  for (const l of lineups) {
    // v1.0.94: строка матчевого листа, не являющаяся игроком матча
    // (штаб без номера и без старта) — НЕ участие, в статистику не идёт
    const regRole = regRoleMap.get(`${l.teamId}:${l.personId}`) ?? (l.staffRole ? null : "PLAYER");
    if (!isMatchPlayerRow({ isStarter: l.isStarter, number: l.number, staffRole: l.staffRole, regRole })) continue;
    get(l.personId, l.teamId, `${l.person.lastName} ${l.person.firstName}`, displayTeamName(l.team.name), l.person.position, l.person.photoUrl, l.team.logoUrl);
    if (!playedMatches.has(l.personId)) playedMatches.set(l.personId, new Set());
    playedMatches.get(l.personId)!.add(l.matchId);
  }
  for (const e of events) {
    get(e.personId, e.teamId, `${e.person.lastName} ${e.person.firstName}`, displayTeamName(e.team.name), e.person.position, e.person.photoUrl, e.team.logoUrl);
    if (!playedMatches.has(e.personId)) playedMatches.set(e.personId, new Set());
    playedMatches.get(e.personId)!.add(e.matchId);
    // в статы-карту ассистент попадает только если это настоящий ассист
    // (гол с передачей) — замены туда больше не протекают
    if (isAssistPass(e)) {
      get(e.assistPersonId!, e.teamId, "", displayTeamName(e.team.name), null);
    }
  }

  for (const e of events) {
    const row = map.get(e.personId);
    if (row) {
      if (e.type === "GOAL") row.goals++;
      if (e.type === "PENALTY") { row.goals++; row.penalties++; }
      if (e.type === "OWN_GOAL") row.ownGoals++;
      if (e.type === "YELLOW_CARD") row.yellowCards++;
      if (e.type === "RED_CARD") row.redCards++;
    }
    if (isAssistPass(e)) {
      const a = map.get(e.assistPersonId!);
      if (a) a.assists++;
    }
  }

  for (const [personId, row] of map) {
    row.games = playedMatches.get(personId)?.size ?? 0;
    // имена для ассистентов, не попавших в заявки
    if (!row.name) {
      const p = await db.person.findUnique({ where: { id: personId } });
      row.name = p ? `${p.lastName} ${p.firstName}` : "—";
      row.photoUrl = p?.photoUrl ?? null;
    }
  }

  // «Сухие» матчи вратарей: команда не пропустила в сыгранном матче, вратарь в заявке
  const matches = await db.match.findMany({
    where: { status: "COMPLETED", stage: { seasonId } },
    include: { lineups: { include: { person: true } } },
  });
  for (const m of matches) {
    const concededHome = m.awayScore ?? 0;
    const concededAway = m.homeScore ?? 0;
    for (const l of m.lineups) {
      if (l.person.position !== "GK") continue;
      const row = map.get(l.personId);
      if (!row) continue;
      const isHome = l.teamId === m.homeTeamId;
      const conceded = isHome ? concededHome : concededAway;
      if (conceded === 0) row.cleanSheets++;
    }
  }

  return [...map.values()];
}

export interface RefereeStatRow {
  personId: string;
  name: string;
  matches: number;
  yellowAvg: number;
  redAvg: number;
  penaltyAvg: number;
  avgRating: number | null;
  ratingsCount: number;
}

/** Статистика судей: средние ЖК/КК/пенальти и рейтинг команд (Milestone 5) */
export async function refereeStats(seasonId?: string): Promise<RefereeStatRow[]> {
  const referees = await db.person.findMany({ where: { isReferee: true } });
  const matchWhere = seasonId
    ? { refereeId: { not: null }, status: "COMPLETED", stage: { seasonId } }
    : { refereeId: { not: null }, status: "COMPLETED" };
  const matches = await db.match.findMany({
    where: matchWhere,
    include: { events: true, ratings: true },
  });

  const rows: RefereeStatRow[] = [];
  for (const ref of referees) {
    const own = matches.filter((m) => m.refereeId === ref.id);
    const events = own.flatMap((m) => m.events);
    const yellows = events.filter((e) => e.type === "YELLOW_CARD").length;
    const reds = events.filter((e) => e.type === "RED_CARD").length;
    const penalties = events.filter((e) => e.type === "PENALTY").length;
    const ratings = own.flatMap((m) => m.ratings.map((r) => r.rating));
    rows.push({
      personId: ref.id,
      name: `${ref.lastName} ${ref.firstName} ${ref.middleName ?? ""}`.trim(),
      matches: own.length,
      yellowAvg: own.length ? +(yellows / own.length).toFixed(1) : 0,
      redAvg: own.length ? +(reds / own.length).toFixed(2) : 0,
      penaltyAvg: own.length ? +(penalties / own.length).toFixed(2) : 0,
      avgRating: ratings.length ? +(ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(1) : null,
      ratingsCount: ratings.length,
    });
  }
  return rows.sort((a, b) => b.matches - a.matches);
}
