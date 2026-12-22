// ============================================================
// Целостность данных сезона (v1.0.88, feedback88).
//
// Инцидент: «ФК Чебоксары-2» из Первенства ЧР оказалась в таблице
// Чемпионата ЧР — у неё была активная ЗАЯВКА в чужом сезоне (таблица
// берёт команды из заявок ∪ матчей, см. seasonStandings). Заявка
// попала туда руками/импортом в неправильном контексте лиги.
//
// Золотой стандарт защиты данных — не молчать и не запрещать всё
// подряд, а НАХОДИТЬ аномалии и показывать их с действием:
//  • «заявлена в двух лигах» — команда активна здесь И в сезоне
//    другой лиги (для клуба-многовалентности это возможно, но
//    почти всегда — ошибка контекста, как в инциденте);
//  • v1.0.89: «заявка здесь, игра — в другой лиге» (misplacedTeams)
//    и «заявка есть, а команда не играет» (idleTeams) — расклады,
//    которые v1.0.88 пропускал на проде («замечаний нет»);
//  • «матч с чужой командой» — в сезоне есть матч команды, у которой
//    здесь нет ни одной активной заявки, но есть активные заявки
//    в другой лиге (импорт не в тот сезон / ручной матч).
// Действие: снять заявку команды с сезона (когда матчей нет) —
// команда исчезает из таблицы; с матчем — разбираться по карточке.
// ============================================================

import { db } from "@/lib/db";
import { HttpError } from "@/lib/http";
import { audit } from "@/lib/engine/lifecycle";
import type { SessionUser } from "@/lib/auth";

const now = () => new Date();
/** Активная заявка: не закрыта датой (или дата закрытия в будущем) */
const ACTIVE_REG = () => [{ endDate: null }, { endDate: { gte: now() } }];

/** Другая лига команды: активные заявки в сезонах ДРУГИХ лиг,
 *  сгруппированные по лигам. [] — команда «живёт» только здесь. */
export async function teamForeignLeagues(teamId: string, seasonId: string) {
  const season = await db.season.findUnique({ where: { id: seasonId }, select: { leagueId: true } });
  if (!season) throw new HttpError(404, "Сезон не найден");
  const regs = await db.registration.findMany({
    where: { teamId, OR: ACTIVE_REG(), season: { leagueId: { not: season.leagueId } } },
    include: { season: { include: { league: { select: { id: true, name: true, shortName: true } } } } },
  });
  const byLeague = new Map<string, { leagueId: string; leagueName: string; seasonName: string; activeRegs: number }>();
  for (const r of regs) {
    const key = r.season.league.id;
    const cur = byLeague.get(key);
    if (cur) cur.activeRegs++;
    else byLeague.set(key, {
      leagueId: r.season.league.id,
      leagueName: r.season.league.shortName ?? r.season.league.name,
      seasonName: r.season.name,
      activeRegs: 1,
    });
  }
  return [...byLeague.values()];
}

export interface IntegrityReport {
  season: { id: string; name: string; leagueId: string; leagueName: string };
  /** сыгранных матчей в сезоне — контекст для idleTeams */
  playedMatches: number;
  /** Команды с активной заявкой здесь И в сезоне другой лиги */
  doubleRegistrations: {
    teamId: string;
    teamName: string;
    clubName: string | null;
    activeRegsHere: number;
    matchesHere: number;
    otherLeagues: { leagueId: string; leagueName: string; seasonName: string; activeRegs: number }[];
  }[];
  /** v1.0.89 (feedback89): заявки здесь, а ИГРАЕТ команда в другой
   *  лиге — заявки попали в чужой сезон (инцидент «ФК Чебоксары-2»
   *  на проде: сканер v1.0.88 в этом раскладе отвечал «замечаний нет»,
   *  потому что во второй лиге у команды МАТЧИ, а не заявки). */
  misplacedTeams: {
    teamId: string;
    teamName: string;
    clubName: string | null;
    activeRegsHere: number;
    otherLeagues: { leagueId: string; leagueName: string; seasonName: string; matches: number }[];
  }[];
  /** v1.0.89: заявка есть, матчей здесь НЕТ, сезон уже идёт (есть
   *  сыгранные матчи у других) — вероятно, заявка не в той лиге.
   *  Информационный уровень: в начале сезона все команды такие. */
  idleTeams: {
    teamId: string;
    teamName: string;
    clubName: string | null;
    activeRegsHere: number;
  }[];
  /** Матчи сезона, где сторона играет без заявки здесь, но заявлена в другой лиге */
  foreignMatches: {
    matchId: string;
    round: number | null;
    kickoff: string;
    homeTeamName: string;
    awayTeamName: string;
    /** стороны матча — «чужие» команды (без заявки здесь, с заявкой в другой лиге) */
    foreignTeams: { teamId: string; teamName: string; otherLeagueName: string }[];
  }[];
}

/** Отчёт о целостности сезона: чужие заявки и чужие матчи */
export async function seasonIntegrity(seasonId: string): Promise<IntegrityReport> {
  const season = await db.season.findUnique({ where: { id: seasonId }, include: { league: true } });
  if (!season) throw new HttpError(404, "Сезон не найден");

  const matches = await db.match.findMany({
    where: { stage: { seasonId } },
    include: {
      homeTeam: { select: { id: true, name: true } },
      awayTeam: { select: { id: true, name: true } },
    },
    orderBy: [{ round: "asc" }, { kickoff: "asc" }],
  });
  const matchesByTeam = new Map<string, number>();
  for (const m of matches) {
    matchesByTeam.set(m.homeTeamId, (matchesByTeam.get(m.homeTeamId) ?? 0) + 1);
    matchesByTeam.set(m.awayTeamId, (matchesByTeam.get(m.awayTeamId) ?? 0) + 1);
  }

  // активные заявки этого сезона — по командам
  const regs = await db.registration.findMany({
    where: { seasonId, OR: ACTIVE_REG() },
    include: { team: { include: { club: { select: { name: true } } } } },
  });
  const teamsHere = new Map<string, { teamId: string; teamName: string; clubName: string | null; activeRegsHere: number }>();
  for (const r of regs) {
    const cur = teamsHere.get(r.teamId);
    if (cur) cur.activeRegsHere++;
    else teamsHere.set(r.teamId, {
      teamId: r.teamId,
      teamName: r.team.name,
      clubName: r.team.club?.name ?? null,
      activeRegsHere: 1,
    });
  }

  // 1) двойные заявки: команда активна здесь и в другой лиге
  const doubleRegistrations: IntegrityReport["doubleRegistrations"] = [];
  for (const t of teamsHere.values()) {
    const other = await teamForeignLeagues(t.teamId, seasonId);
    if (other.length > 0) {
      doubleRegistrations.push({ ...t, matchesHere: matchesByTeam.get(t.teamId) ?? 0, otherLeagues: other });
    }
  }

  // 1б) v1.0.89: заявки здесь, а матчи команды — в ДРУГИХ лигах.
  // Команда, играющая и здесь, и в кубке — легитимна (участвует в
  // обоих); находка только когда здесь НИ ОДНОГО матча.
  const teamIds = [...teamsHere.keys()];
  const foreignMatchesByTeam = teamIds.length
    ? await db.match.findMany({
        where: {
          OR: [{ homeTeamId: { in: teamIds } }, { awayTeamId: { in: teamIds } }],
          stage: { season: { leagueId: { not: season.leagueId } } },
        },
        include: { stage: { include: { season: { include: { league: true } } } } },
      })
    : [];
  const playsElsewhere = new Map<string, Map<string, { leagueId: string; leagueName: string; seasonName: string; matches: number }>>();
  for (const m of foreignMatchesByTeam) {
    // where stage: { season: … } гарантирует непустой stage — TS не знает
    const stageSeason = m.stage!;
    for (const tid of [m.homeTeamId, m.awayTeamId]) {
      if (!teamsHere.has(tid)) continue;
      const byLeague = playsElsewhere.get(tid) ?? new Map();
      const key = stageSeason.season.league.id;
      const cur = byLeague.get(key);
      if (cur) cur.matches++;
      else byLeague.set(key, {
        leagueId: stageSeason.season.league.id,
        leagueName: stageSeason.season.league.shortName ?? stageSeason.season.league.name,
        seasonName: stageSeason.season.name,
        matches: 1,
      });
      playsElsewhere.set(tid, byLeague);
    }
  }
  const misplacedTeams: IntegrityReport["misplacedTeams"] = [];
  const idleTeams: IntegrityReport["idleTeams"] = [];
  const playedMatches = matches.filter((m) => m.status === "COMPLETED").length;
  for (const t of teamsHere.values()) {
    const matchesHere = matchesByTeam.get(t.teamId) ?? 0;
    if (matchesHere > 0) continue;
    // where stage: { season: { leagueId: { not } } } гарантирует непустой stage
    const elsewhere = playsElsewhere.get(t.teamId);
    if (elsewhere && elsewhere.size > 0) {
      misplacedTeams.push({ ...t, otherLeagues: [...elsewhere.values()] });
    } else if (playedMatches > 0) {
      idleTeams.push(t);
    }
  }

  // 2) чужие матчи: сторона матча без заявки здесь, но заявленная в другой лиге
  const foreignChecked = new Map<string, { teamId: string; teamName: string; otherLeagueName: string } | null>();
  const foreignTeamsOf = async (teamId: string, teamName: string) => {
    if (!foreignChecked.has(teamId)) {
      if (teamsHere.has(teamId)) foreignChecked.set(teamId, null); // заявлена здесь — не чужая
      else {
        const other = await teamForeignLeagues(teamId, seasonId);
        foreignChecked.set(teamId, other.length ? { teamId, teamName, otherLeagueName: other[0].leagueName } : null);
      }
    }
    return foreignChecked.get(teamId) ?? null;
  };
  const foreignMatches: IntegrityReport["foreignMatches"] = [];
  for (const m of matches) {
    const foreign = (await Promise.all([foreignTeamsOf(m.homeTeamId, m.homeTeam.name), foreignTeamsOf(m.awayTeamId, m.awayTeam.name)])).filter(
      (x): x is NonNullable<typeof x> => !!x
    );
    if (foreign.length > 0) {
      foreignMatches.push({
        matchId: m.id,
        round: m.round,
        kickoff: m.kickoff.toISOString(),
        homeTeamName: m.homeTeam.name,
        awayTeamName: m.awayTeam.name,
        foreignTeams: foreign,
      });
    }
  }

  return {
    season: { id: season.id, name: season.name, leagueId: season.leagueId, leagueName: season.league.shortName ?? season.league.name },
    playedMatches,
    doubleRegistrations,
    misplacedTeams,
    idleTeams,
    foreignMatches,
  };
}

/**
 * Снять команду с сезона: удалить её активные заявки (команда уходит
 * из таблицы — матчей у неё здесь нет по условию). Сначала проверяем
 * матчи: пока есть хоть один, удаление заявок ничего не изменит
 * (таблица берёт команды и из матчей) — отказ с объяснением.
 */
export async function removeTeamFromSeason(teamId: string, seasonId: string, user: SessionUser) {
  const team = await db.team.findUnique({ where: { id: teamId }, select: { name: true } });
  if (!team) throw new HttpError(404, "Команда не найдена — возможно, её уже слили с другой");
  const matchesHere = await db.match.count({ where: { stage: { seasonId }, OR: [{ homeTeamId: teamId }, { awayTeamId: teamId }] } });
  if (matchesHere > 0) {
    throw new HttpError(
      409,
      `У команды «${team.name}» ${matchesHere} матч(а/ей) в этом сезоне — снять только заявку недостаточно: команда останется в таблице из-за матчей. Сначала перенесите или удалите эти матчи (раздел «Матчи»), затем повторите`
    );
  }
  const active = await db.registration.findMany({
    where: { teamId, seasonId, OR: ACTIVE_REG() },
    select: { id: true },
  });
  if (active.length === 0) throw new HttpError(422, `У команды «${team.name}» нет активных заявок в этом сезоне`);
  await db.registration.deleteMany({ where: { id: { in: active.map((r) => r.id) } } });
  await audit(user, "Registration", teamId, "DELETE", null, {
    action: "INTEGRITY_REMOVE_TEAM",
    note: `целостность лиги: снято заявок — ${active.length}`,
    seasonId,
  });
  return { removed: active.length, teamName: team.name };
}
