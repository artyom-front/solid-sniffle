// ============================================================
// Профили: матч (детально), команда, игрок/судья.
// Используется и API-роутами, и SSR-страницами.
// ============================================================

import { db } from "@/lib/db";
import { HttpError } from "@/lib/http";
import { displayTeamName } from "@/lib/text";
import { toMatchDTO, seasonStandings } from "@/lib/queries";
import { seasonPlayerStats, refereeStats, type PlayerStatRow } from "@/lib/engine/stats";
import { buildSignalsContext, matchSignals, computeStreak, plural, type Streak } from "@/lib/engine/signals";
import { CUSTOM_ROLE_PREFIX } from "@/lib/roles";
import { REGISTRATION_ROLE_LABELS } from "@/lib/labels";
import { isMatchPlayerRow } from "@/lib/match-participation";

/** Порог «разгрома» для превью: 10+ мячей в одном матче */
const ROUT_THRESHOLD = 10;

interface TeamInsight {
  last5: { scored: number; conceded: number; matches: number } | null;
  /** текущие серии «в каждом матче»: сколько ПОДРЯД матчей с ≥1 забитым /
   *  пропущенным (показ — от 10+, фидбек 2026-10-06) */
  streaks: { scored: number; conceded: number } | null;
  /** самое крупное взятие ворот — если 10+, это факт для превью */
  rout: { goals: number; opponent: string; date: string; score: string } | null;
  /** самое крупное поражение — если пропустила 10+ */
  collapse: { goals: number; opponent: string; date: string; score: string } | null;
}

/** Инсайты команды для превью матча: голы в последних 5 матчах,
 *  разгромы и провалы за всю историю (все сезоны). */
async function teamInsights(teamId: string): Promise<TeamInsight> {
  const ms = await db.match.findMany({
    where: { status: "COMPLETED", OR: [{ homeTeamId: teamId }, { awayTeamId: teamId }] },
    include: {
      homeTeam: { select: { id: true, name: true } },
      awayTeam: { select: { id: true, name: true } },
    },
    orderBy: { kickoff: "desc" },
  });
  let scored = 0, conceded = 0;
  let rout: TeamInsight["rout"] = null;
  let collapse: TeamInsight["collapse"] = null;
  // текущие серии «в каждом матче»: считаем от свежего матча назад,
  // пока команда забивает (scored) / пропускает (conceded)
  let scoredStreak = 0, concededStreak = 0;
  let scoredRun = true, concededRun = true;
  ms.forEach((m, i) => {
    const isHome = m.homeTeamId === teamId;
    const my = (isHome ? m.homeScore : m.awayScore) ?? 0;
    const opp = (isHome ? m.awayScore : m.homeScore) ?? 0;
    const oppName = displayTeamName(isHome ? m.awayTeam.name : m.homeTeam.name);
    if (i < 5) { scored += my; conceded += opp; }
    if (scoredRun && my > 0) scoredStreak++; else scoredRun = false;
    if (concededRun && opp > 0) concededStreak++; else concededRun = false;
    if (my >= ROUT_THRESHOLD && (!rout || my > rout.goals)) {
      rout = { goals: my, opponent: oppName, date: m.kickoff.toISOString(), score: `${my}:${opp}` };
    }
    if (opp >= ROUT_THRESHOLD && (!collapse || opp > collapse.goals)) {
      collapse = { goals: opp, opponent: oppName, date: m.kickoff.toISOString(), score: `${my}:${opp}` };
    }
  });
  return {
    last5: ms.length > 0 ? { scored, conceded, matches: Math.min(5, ms.length) } : null,
    streaks: ms.length > 0 ? { scored: scoredStreak, conceded: concededStreak } : null,
    rout,
    collapse,
  };
}

// ============================================================
// Детальная карточка матча
// ============================================================

/** События, составы, судья, оценки, таблица сезона, H2H (в формате лиги), кто пропускает, сигналы, инсайты */
export async function getMatchDetail(id: string) {
  const match = await db.match.findUnique({
    where: { id },
    include: {
      homeTeam: { include: { club: true } },
      awayTeam: { include: { club: true } },
      stadium: true,
      referee: true,
      officials: { include: { person: true } },
      stage: { include: { season: { include: { league: true } } } },
      events: {
        include: { person: true, assistPerson: true, team: true },
        orderBy: [{ minute: "asc" }, { stoppage: { sort: "asc", nulls: "first" } }],
      },
      lineups: { include: { person: true, team: true } },
      ratings: { include: { author: true } },
    },
  });
  if (!match) throw new HttpError(404, "Матч не найден");

  // Товарищеский матч: без сезона → без таблиц/H2H/сигналов
  const isFriendly = !match.stage;
  const seasonId = match.stage?.seasonId ?? null;
  const league = match.stage?.season.league ?? { id: "", name: "Товарищеский матч", walkoverScore: 3, yellowCardLimit: 99, format: "FRIENDLY" };

  // Роли заявки (PLAYER/COACH/…): для группировки состава на карточке —
  // «Стартовые / Запасные / Штаб». Товарищеский матч — активная заявка
  // на дату матча (сезона нет); турнирный — заявка сезона.
  const regRoleMap = new Map<string, string>();
  const roleRegs = await db.registration.findMany({
    where: seasonId
      ? { teamId: { in: [match.homeTeamId, match.awayTeamId] }, seasonId }
      : {
          teamId: { in: [match.homeTeamId, match.awayTeamId] },
          startDate: { lte: match.kickoff },
          OR: [{ endDate: null }, { endDate: { gte: match.kickoff } }],
        },
    orderBy: { startDate: "desc" },
    select: { teamId: true, personId: true, role: true },
  });
  for (const r of roleRegs) {
    const key = `${r.teamId}:${r.personId}`;
    if (!regRoleMap.has(key)) regRoleMap.set(key, r.role);
  }

  // ---------- Таблица сезона (обе команды подсвечиваются на клиенте) ----------
  const standings = seasonId ? await seasonStandings(seasonId) : [];

  // ---------- Личные встречи (H2H): только в этом же формате футбола ----------
  // одна пара команд может встречаться и в 11×11, и в футзале — сравнивать
  // «глухого с футзалистом» некорректно, поэтому фильтруем по формату лиги.
  const h2hMatches = !isFriendly ? await db.match.findMany({
    where: {
      status: { in: ["COMPLETED", "WALKOVER"] },
      kickoff: { lt: new Date() },
      stage: { season: { league: { format: league.format } } },
      OR: [
        { homeTeamId: match.homeTeamId, awayTeamId: match.awayTeamId },
        { homeTeamId: match.awayTeamId, awayTeamId: match.homeTeamId },
      ],
    },
    include: {
      homeTeam: true, awayTeam: true,
      stage: { include: { season: { include: { league: true } } } },
    },
    orderBy: { kickoff: "desc" },
    take: 10,
  }) : [];
  let h2hHomeWins = 0, h2hDraws = 0, h2hAwayWins = 0;
  for (const m of h2hMatches) {
    const homeIsCurrentHome = m.homeTeamId === match.homeTeamId;
    const h2hWalkoverScore = m.stage?.season.league.walkoverScore ?? 3;
    const reg = m.status === "WALKOVER" && m.walkoverType
      ? m.walkoverType === "BOTH"
        ? { h: 0, a: 0 }
        : m.walkoverType === "HOME"
          ? { h: 0, a: h2hWalkoverScore }
          : { h: h2hWalkoverScore, a: 0 }
      : { h: m.homeScore ?? 0, a: m.awayScore ?? 0 };
    if (reg.h > reg.a) {
      if (homeIsCurrentHome) h2hHomeWins++;
      else h2hAwayWins++;
    } else if (reg.h < reg.a) {
      if (homeIsCurrentHome) h2hAwayWins++;
      else h2hHomeWins++;
    } else h2hDraws++;
  }

  // ---------- Кто пропускает матч (актуально до и во время игры) ----------
  const missing: {
    teamId: string;
    entries: { personId: string; name: string; kind: "SUSPENSION" | "AT_RISK"; detail: string }[];
  }[] = [];
  if (seasonId && (match.status === "SCHEDULED" || match.status === "POSTPONED" || match.status === "LIVE")) {
    const teams = [
      { id: match.homeTeamId, name: displayTeamName(match.homeTeam.name) },
      { id: match.awayTeamId, name: displayTeamName(match.awayTeam.name) },
    ];
    // активные дисквалификации заявленных игроков
    const suspensions = await db.suspension.findMany({
      where: {
        seasonId,
        isActive: true,
        person: { registrations: { some: { seasonId, OR: [{ endDate: null }, { endDate: { gte: new Date() } }] } } },
      },
      include: { person: true },
    });
    // игрок «в шаге» от дисквалификации по ЖК
    const statRows = await seasonPlayerStats(seasonId);
    for (const t of teams) {
      const entries: { personId: string; name: string; kind: "SUSPENSION" | "AT_RISK"; detail: string }[] = [];
      for (const s of suspensions) {
        const reg = await db.registration.findFirst({
          where: { personId: s.personId, teamId: t.id, seasonId },
        });
        if (!reg) continue;
        const left = s.isLifetime ? "бессрочно" : `${s.matchesTotal - s.matchesServed} ${plural(s.matchesTotal - s.matchesServed, "матч", "матча", "матчей")}`;
        entries.push({
          personId: s.personId,
          name: `${s.person.lastName} ${s.person.firstName}`,
          kind: "SUSPENSION",
          detail: s.source === "MANUAL" ? `дисквалификация КДК · пропустит ${left}` : s.source === "AUTO_RED" ? `красная карточка · пропустит ${left}` : `накопление ЖК · пропустит ${left}`,
        });
      }
      for (const row of statRows) {
        if (row.teamId !== t.id) continue;
        if (row.yellowCards === league.yellowCardLimit - 1 && row.yellowCards > 0) {
          entries.push({
            personId: row.personId,
            name: row.name,
            kind: "AT_RISK",
            detail: `${row.yellowCards} ЖК — ещё одна жёлтая, и игрок пропустит следующий матч`,
          });
        }
      }
      if (entries.length) missing.push({ teamId: t.id, entries });
    }
  }

  // ---------- Сигналы и сводка по командам (форма, серия, бомбардир) ----------
  const sigCtx = seasonId ? await buildSignalsContext(seasonId) : null;
  const signals = sigCtx
    ? matchSignals(
        { id: match.id, round: match.round, homeTeamId: match.homeTeamId, awayTeamId: match.awayTeamId, homeName: displayTeamName(match.homeTeam.name), awayName: displayTeamName(match.awayTeam.name), isImportant: match.isImportant },
        sigCtx,
        standings
      )
    : null;

  // ---------- Инсайты команд для вкладки «Превью» ----------
  const insights = {
    home: await teamInsights(match.homeTeamId),
    away: await teamInsights(match.awayTeamId),
  };

  // v1.0.92 (feedback92): имена специальностей каталога — для подписи
  // должностей штаба в протоколе матча (импорт Наградиона с v1.0.92
  // пишет в LineupEntry.staffRole и коды специальностей «c:<id>»)
  const customRoleNames = new Map(
    (await db.customRole.findMany({ select: { id: true, name: true } })).map((r) => [r.id, r.name]),
  );

  return {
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
      protocolUrl: match.protocolUrl,
      protocolFileName: match.protocolFileName,
      regulationScore: league.walkoverScore,
      // city: населённый пункт команды (герой карточки: подпись под названием
      // вместо «хозяева/гости»); у команды без города — город клуба;
      // logoUrl: эмблема команды, при отсутствии — логотип клуба
      homeTeam: { id: match.homeTeam.id, name: displayTeamName(match.homeTeam.name), clubName: match.homeTeam.club?.name ?? null, city: match.homeTeam.city ?? match.homeTeam.club?.city ?? null, logoUrl: match.homeTeam.logoUrl ?? match.homeTeam.club?.logoUrl ?? null },
      awayTeam: { id: match.awayTeam.id, name: displayTeamName(match.awayTeam.name), clubName: match.awayTeam.club?.name ?? null, city: match.awayTeam.city ?? match.awayTeam.club?.city ?? null, logoUrl: match.awayTeam.logoUrl ?? match.awayTeam.club?.logoUrl ?? null },
      stadium: match.stadium ? { id: match.stadium.id, name: match.stadium.name, city: match.stadium.city } : null,
      referee: match.referee ? { id: match.referee.id, name: `${match.referee.lastName} ${match.referee.firstName} ${match.referee.middleName ?? ""}`.trim(), photoUrl: match.referee.photoUrl } : null,
      season: match.stage ? { id: match.stage.season.id, name: match.stage.season.name } : null,
      league: { id: league.id, name: league.name, walkoverScore: league.walkoverScore, yellowCardLimit: league.yellowCardLimit, format: league.format },
      events: match.events.map((e) => ({
        id: e.id,
        minute: e.minute,
        stoppage: e.stoppage,
        type: e.type,
        person: { id: e.person.id, name: `${e.person.lastName} ${e.person.firstName}` },
        assist: e.assistPerson ? { id: e.assistPerson.id, name: `${e.assistPerson.lastName} ${e.assistPerson.firstName}` } : null,
        teamId: e.teamId,
      })),
      officials: match.officials.map((o) => ({
        id: o.id,
        role: o.role,
        person: { id: o.person.id, name: `${o.person.lastName} ${o.person.firstName}` },
      })),
      lineups: match.lineups.map((l) => {
        // v1.0.93: персона штаба БЕЗ заявки (специальность «c:<id>» из
        // импорта) — regRole=null, чтобы не попадать в «Запасные»; строка
        // с игроком без заявки (легаси) остаётся PLAYER.
        const regRole = regRoleMap.get(`${l.teamId}:${l.personId}`) ?? (l.staffRole ? null : "PLAYER");
        return {
          id: l.id,
          teamId: l.teamId,
          person: { id: l.person.id, name: `${l.person.lastName} ${l.person.firstName}`, position: l.person.position, photoUrl: l.person.photoUrl },
          isStarter: l.isStarter,
          isCaptain: l.isCaptain,
          number: l.number,
          regRole,
          // v1.0.94 (feedback94 · матчевый лист): классификацию «игрок этого
          // матча» считает ЕДИНАЯ функция isMatchPlayerRow — сезонная заявка
          // (regRole) даёт ПРАВО играть, но не факт участия. Представитель
          // с должностью и без номера — только штаб, даже при PLAYER-заявке;
          // «играющий сотрудник» (номер + должность) — и состав, и штаб.
          isMatchPlayer: isMatchPlayerRow({ isStarter: l.isStarter, number: l.number, staffRole: l.staffRole, regRole }),
          // v1.0.55 (feedback55 №4): должность в штабе НА МАТЧ. У заявки-штаба —
          // переопределение, у игрока — «играющий сотрудник»: числится и в
          // составе, и в штабе. Публичные «Составы»: штаб = regRole != PLAYER
          // ИЛИ staffRole; подпись роли — staffRole ?? regRole.
          staffRole: l.staffRole ?? null,
          // v1.0.92: готовая подпись должности-специальности каталога
          // («Президент» вместо сырого «c:<id>»); null — системный код
          staffRoleLabel:
            l.staffRole && l.staffRole.startsWith(CUSTOM_ROLE_PREFIX)
              ? customRoleNames.get(l.staffRole.slice(CUSTOM_ROLE_PREFIX.length)) ?? l.staffRole
              : null,
          // v1.0.64 (Наградион): сквозная заявка — игрок заявлен за ДРУГУЮ
          // команду; отображается меткой «*» со сноской (международная конвенция)
          crossFromLabel: l.crossFromLabel ?? null,
        };
      }),
      ratings: match.ratings.map((r) => ({
        id: r.id,
        rating: r.rating,
        comment: r.comment,
        createdAt: r.createdAt.toISOString(),
        // анонимность автора (PRD §4)
        authorRole: r.author.role,
      })),
    },
    standings,
    h2h: {
      list: h2hMatches.map((m) => ({
        id: m.id,
        kickoff: m.kickoff.toISOString(),
        status: m.status,
        walkoverType: m.walkoverType,
        homeTeam: { id: m.homeTeam.id, name: displayTeamName(m.homeTeam.name), logoUrl: m.homeTeam.logoUrl ?? null },
        awayTeam: { id: m.awayTeam.id, name: displayTeamName(m.awayTeam.name), logoUrl: m.awayTeam.logoUrl ?? null },
        homeScore: m.homeScore,
        awayScore: m.awayScore,
        regulationScore: m.stage?.season.league.walkoverScore ?? 3,
        season: m.stage ? { name: m.stage.season.name, league: m.stage.season.league.name } : { name: "—", league: "Товарищеский матч" },
      })),
      summary: { homeWins: h2hHomeWins, draws: h2hDraws, awayWins: h2hAwayWins },
    },
    missing,
    signals,
    insights,
  };
}

// ============================================================
// Профиль команды
// ============================================================

export async function getTeamProfile(id: string) {
  const team = await db.team.findUnique({ where: { id }, include: { club: true } });
  if (!team) throw new HttpError(404, "Команда не найдена");

  // все заявки команды (по всем сезонам), свежие сезоны первыми
  const regs = await db.registration.findMany({
    where: { teamId: id },
    include: { person: true, season: { include: { league: true } } },
    orderBy: { startDate: "desc" },
  });

  const seasonsMap = new Map<string, { season: { id: string; name: string; league: { id: string; name: string; format: string } }; players: { id: string; name: string; photoUrl: string | null; position: string | null; number: number | null; endDate: string | null }[]; coaches: { id: string; name: string; photoUrl: string | null; endDate: string | null; startDate: string }[]; staff: { id: string; name: string; photoUrl: string | null; role: string; endDate: string | null }[] }>();
  for (const r of regs) {
    if (!seasonsMap.has(r.seasonId)) {
      seasonsMap.set(r.seasonId, {
        season: { id: r.season.id, name: r.season.name, league: { id: r.season.league.id, name: r.season.league.name, format: r.season.league.format } },
        players: [], coaches: [], staff: [],
      });
    }
    const entry = seasonsMap.get(r.seasonId)!;
    const name = `${r.person.lastName} ${r.person.firstName}`;
    if (r.role === "COACH") entry.coaches.push({ id: r.personId, name, photoUrl: r.person.photoUrl, endDate: r.endDate?.toISOString() ?? null, startDate: r.startDate.toISOString() });
    // v1.0.93 (feedback93): в СОСТАВ команды (игроки) идут только PLAYER.
    // Раньше представители/врачи/начальники падали в players — на странице
    // команды они всплывали группой «Без позиции». Персонал штаба —
    // отдельная группа с должностью (Flashscore: staff ≠ squad players)
    else if (r.role === "PLAYER") entry.players.push({ id: r.personId, name, photoUrl: r.person.photoUrl, position: r.person.position, number: r.number, endDate: r.endDate?.toISOString() ?? null });
    else entry.staff.push({ id: r.personId, name, photoUrl: r.person.photoUrl, role: REGISTRATION_ROLE_LABELS[r.role] ?? r.role, endDate: r.endDate?.toISOString() ?? null });
  }
  for (const entry of seasonsMap.values()) {
    entry.players.sort((a, b) => (a.number ?? 99) - (b.number ?? 99) || a.name.localeCompare(b.name, "ru"));
  }

  // матчи команды по всем текущим сезонам
  const teamMatches = await db.match.findMany({
    where: { OR: [{ homeTeamId: id }, { awayTeamId: id }], stage: { season: { isCurrent: true } } },
    include: {
      homeTeam: { include: { club: true } },
      awayTeam: { include: { club: true } },
      stadium: true,
      referee: true,
      stage: { include: { season: { include: { league: true } } } },
    },
    orderBy: { kickoff: "desc" },
  });

  // позиция в таблице текущего сезона каждой лиги + сигналы сезона
  const standings: {
    season: { id: string; name: string; league: { id: string; name: string; format: string } };
    position: number;
    points: number;
    games: number;
    wins: number;
    draws: number;
    losses: number;
    goalsFor: number;
    goalsAgainst: number;
    form: string[];
    streak: Streak | null;
    topScorer: { personId: string; name: string; goals: number; out?: boolean } | null;
    newCoach: { name: string } | null;
  }[] = [];
  const monthAgo = new Date(Date.now() - 30 * 86400000);
  for (const [seasonId, entry] of seasonsMap) {
    if (!entry.season) continue;
    const rows = await seasonStandings(seasonId);
    const row = rows.find((r) => r.teamId === id);
    if (!row) continue;

    const ctx = await buildSignalsContext(seasonId);
    const streak = computeStreak(ctx.matches, id);
    const topScorer = ctx.topScorers.get(id) ?? null;
    const topScorerOut = !!topScorer && ctx.suspended.has(topScorer.personId);
    const currentCoach = entry.coaches.find((c) => !c.endDate) ?? null;
    const coachChanged = currentCoach ? new Date(currentCoach.startDate) >= monthAgo : false;
    const newCoachName = coachChanged ? currentCoach!.name : null;

    standings.push({
      season: entry.season,
      position: row.position, points: row.points, games: row.games,
      wins: row.wins, draws: row.draws, losses: row.losses,
      goalsFor: row.goalsFor, goalsAgainst: row.goalsAgainst, form: row.form ?? [],
      streak, topScorer: topScorerOut ? { ...topScorer!, out: true } : topScorer,
      newCoach: newCoachName ? { name: newCoachName } : null,
    });
  }

  return {
    team: {
      id: team.id, name: displayTeamName(team.name), city: team.city, logoUrl: team.logoUrl ?? team.club?.logoUrl ?? null,
      club: team.club ? { id: team.club.id, name: team.club.name, city: team.club.city, description: team.club.description } : null,
    },
    seasons: [...seasonsMap.values()],
    standings,
    matches: teamMatches.map((m) => {
      const lg = m.stage?.season.league;
      return {
        ...toMatchDTO(m, lg?.walkoverScore ?? 3),
        league: lg ? { id: lg.id, name: lg.name, format: lg.format } : { id: "friendly", name: "Товарищеские матчи", format: "FRIENDLY" },
      };
    }),
  };
}

// ============================================================
// Профиль игрока / судьи / тренера
// ============================================================

export async function getPlayerProfile(id: string) {
  const person = await db.person.findUnique({
    where: { id },
    include: {
      registrations: { include: { team: { include: { club: true } }, season: { include: { league: true } } }, orderBy: { startDate: "desc" } },
      suspensions: { include: { season: { include: { league: true } } }, orderBy: { createdAt: "desc" } },
    },
  });
  if (!person) throw new HttpError(404, "Игрок не найден");

  const seasonIds = [...new Set(person.registrations.map((r) => r.seasonId))];
  const statsBySeason: {
    season: { id: string; name: string; league: string };
    team: { id: string; name: string; logoUrl: string | null };
    stats: PlayerStatRow;
  }[] = [];
  for (const seasonId of seasonIds) {
    const stats = (await seasonPlayerStats(seasonId)).find((s) => s.personId === id);
    const season = person.registrations.find((r) => r.seasonId === seasonId)!.season;
    if (stats) statsBySeason.push({
      season: { id: season.id, name: season.name, league: season.league.name },
      team: { id: stats.teamId, name: stats.teamName, logoUrl: stats.logoUrl ?? null },
      stats,
    });
  }

  // v1.0.54 (feedback54 №3): у SUBSTITUTION assistPersonId — УШЕДШИЙ игрок,
  // это НЕ ассист. «Ассист» в профиле — только передача под гол.
  const events = await db.matchEvent.findMany({
    where: { OR: [{ personId: id }, { assistPersonId: id }] },
    include: { match: { include: { homeTeam: true, awayTeam: true, stage: { include: { season: true } } } } },
    orderBy: { minute: "asc" },
    take: 50,
  });

  // ---------- Тренерская карьера (отдельно от игровой и судейской) ----------
  // Главный тренер = заявка Registration.role=COACH. Считаем матчи команды
  // за период заявки: В-Н-П, мячи, очки. Играющая карьера и судейская
  // карьера считаются НЕЗАВИСИМО — «каши» нет (инвариант «судья ≠ игрок»).
  interface CoachSeasonRow {
    season: { id: string; name: string; league: string };
    team: { id: string; name: string };
    matches: number;
    wins: number;
    draws: number;
    losses: number;
    goalsFor: number;
    goalsAgainst: number;
    points: number;
    startDate: string;
    endDate: string | null;
  }
  const coachSeasons: CoachSeasonRow[] = [];
  const coachRegs = person.registrations.filter((r) => r.role === "COACH");
  for (const reg of coachRegs) {
    const teamMatches = await db.match.findMany({
      where: {
        stage: { seasonId: reg.seasonId },
        status: "COMPLETED",
        kickoff: { gte: reg.startDate, ...(reg.endDate ? { lte: reg.endDate } : {}) },
        OR: [{ homeTeamId: reg.teamId }, { awayTeamId: reg.teamId }],
      },
    });
    let wins = 0, draws = 0, losses = 0, goalsFor = 0, goalsAgainst = 0;
    for (const m of teamMatches) {
      const isHome = m.homeTeamId === reg.teamId;
      const my = (isHome ? m.homeScore : m.awayScore) ?? 0;
      const opp = (isHome ? m.awayScore : m.homeScore) ?? 0;
      goalsFor += my;
      goalsAgainst += opp;
      if (my > opp) wins++;
      else if (my < opp) losses++;
      else draws++;
    }
    coachSeasons.push({
      season: { id: reg.season.id, name: reg.season.name, league: reg.season.league.name },
      team: { id: reg.team.id, name: displayTeamName(reg.team.name) },
      matches: teamMatches.length,
      wins, draws, losses, goalsFor, goalsAgainst,
      points: wins * 3 + draws,
      startDate: reg.startDate.toISOString(),
      endDate: reg.endDate?.toISOString() ?? null,
    });
  }
  const coachTotals = coachSeasons.reduce(
    (a, s) => ({
      matches: a.matches + s.matches,
      wins: a.wins + s.wins,
      draws: a.draws + s.draws,
      losses: a.losses + s.losses,
      goalsFor: a.goalsFor + s.goalsFor,
      goalsAgainst: a.goalsAgainst + s.goalsAgainst,
    }),
    { matches: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0 }
  );

  // Судейская карьера (PRD §4: человек может быть игроком И судьёй).
  // v1.0.74 (feedback74): (а) абсолютные ЖК/КК/пен за все матчи главным;
  // (б) asOfficials — матчи в КАЖДОЙ роли бригады (помощник, резервный,
  // VAR, AVAR, инспектор, делегат, врач) из MatchOfficial: раньше матчи
  // ассистентом не попадали в статистику вовсе — «отсудил ассистентом,
  // а статистики нет».
  let referee: {
    matches: number; yellowAvg: number; redAvg: number; penaltyAvg: number;
    yellowTotal: number; redTotal: number; penaltyTotal: number;
    avgRating: number | null; ratingsCount: number; debut: string | null;
    byLeague: { league: string; matches: number; yellowAvg: number; redAvg: number; avgRating: number | null }[];
    matchList: { id: string; kickoff: string; home: string; away: string; status: string; league: string; homeScore: number | null; awayScore: number | null }[];
    asOfficials: { role: string; matches: number }[];
  } | null = null;
  if (person.isReferee) {
    const refRow = (await refereeStats()).find((r) => r.personId === id) ?? null;
    const refMatches = await db.match.findMany({
      where: { refereeId: id },
      include: { homeTeam: true, awayTeam: true, events: true, ratings: true, stage: { include: { season: { include: { league: true } } } } },
      orderBy: { kickoff: "desc" },
    });
    // v1.0.74: бригадные роли — все записи MatchOfficial этого человека,
    // сгруппированные по роли (не только «главный»)
    const officialRows = await db.matchOfficial.findMany({
      where: { personId: id },
      select: { role: true, match: { select: { status: true } } },
    });
    const roleOrder = ["REFEREE", "ASSISTANT_REFEREE", "FOURTH_OFFICIAL", "VAR", "AVAR", "INSPECTOR", "DELEGATE", "DOCTOR"];
    const asOfficialsMap = new Map<string, number>();
    for (const o of officialRows) {
      if (o.match.status !== "COMPLETED" && o.match.status !== "WALKOVER") continue;
      asOfficialsMap.set(o.role, (asOfficialsMap.get(o.role) ?? 0) + 1);
    }
    const asOfficials = [...asOfficialsMap.entries()]
      .sort((a, b) => roleOrder.indexOf(a[0]) - roleOrder.indexOf(b[0]) || b[1] - a[1])
      .map(([role, matches]) => ({ role, matches }));
    // разбивка по лигам: полная история, а не только последние 30
    const byLeagueMap = new Map<string, { league: string; matches: number; yellows: number; reds: number; ratings: number[] }>();
    for (const m of refMatches) {
      if (m.status !== "COMPLETED") continue;
      const key = m.stage?.season.league.name ?? "Товарищеские матчи";
      if (!byLeagueMap.has(key)) byLeagueMap.set(key, { league: key, matches: 0, yellows: 0, reds: 0, ratings: [] });
      const v = byLeagueMap.get(key)!;
      v.matches++;
      v.yellows += m.events.filter((e) => e.type === "YELLOW_CARD").length;
      v.reds += m.events.filter((e) => e.type === "RED_CARD").length;
      v.ratings.push(...m.ratings.map((r) => r.rating));
    }
    const debuts = refMatches.length ? refMatches[refMatches.length - 1].kickoff.toISOString() : null;
    // v1.0.74: абсолютные ЖК/КК/пен за все завершённые матчи главным
    const completedAsMain = refMatches.filter((m) => m.status === "COMPLETED");
    const yellowTotal = completedAsMain.reduce((a, m) => a + m.events.filter((e) => e.type === "YELLOW_CARD").length, 0);
    const redTotal = completedAsMain.reduce((a, m) => a + m.events.filter((e) => e.type === "RED_CARD").length, 0);
    const penaltyTotal = completedAsMain.reduce((a, m) => a + m.events.filter((e) => e.type === "PENALTY").length, 0);
    referee = {
      matches: refRow?.matches ?? 0,
      yellowAvg: refRow?.yellowAvg ?? 0,
      redAvg: refRow?.redAvg ?? 0,
      penaltyAvg: refRow?.penaltyAvg ?? 0,
      yellowTotal,
      redTotal,
      penaltyTotal,
      avgRating: refRow?.avgRating ?? null,
      ratingsCount: refRow?.ratingsCount ?? 0,
      debut: debuts,
      byLeague: [...byLeagueMap.values()].map((v) => ({
        league: v.league,
        matches: v.matches,
        yellowAvg: v.matches ? +(v.yellows / v.matches).toFixed(1) : 0,
        redAvg: v.matches ? +(v.reds / v.matches).toFixed(2) : 0,
        avgRating: v.ratings.length ? +(v.ratings.reduce((a, b) => a + b, 0) / v.ratings.length).toFixed(1) : null,
      })),
      matchList: refMatches.slice(0, 30).map((m) => ({
        id: m.id, kickoff: m.kickoff.toISOString(),
        home: displayTeamName(m.homeTeam.name), away: displayTeamName(m.awayTeam.name), status: m.status,
        league: m.stage?.season.league.name ?? "Товарищеские матчи",
        homeScore: m.homeScore, awayScore: m.awayScore,
      })),
      asOfficials,
    };
  }

  return {
    player: {
      id: person.id,
      name: `${person.lastName} ${person.firstName} ${person.middleName ?? ""}`.trim(),
      birthDate: person.birthDate?.toISOString() ?? null,
      position: person.position,
      gender: person.gender,
      roles: person.roles,
      photoUrl: person.photoUrl,
      isReferee: person.isReferee,
      referee,
      coach: {
        seasons: coachSeasons,
        totals: coachTotals,
      },
      registrations: person.registrations.map((r) => ({
        team: { id: r.team.id, name: displayTeamName(r.team.name), clubName: r.team.club?.name ?? null, logoUrl: r.team.logoUrl ?? r.team.club?.logoUrl ?? null },
        season: { id: r.season.id, name: r.season.name, league: r.season.league.name },
        startDate: r.startDate.toISOString(),
        endDate: r.endDate?.toISOString() ?? null,
        number: r.number,
        role: r.role,
      })),
      suspensions: person.suspensions.map((s) => ({
        league: s.season.league.name,
        source: s.source,
        reason: s.reason,
        matchesTotal: s.matchesTotal,
        matchesServed: s.matchesServed,
        isLifetime: s.isLifetime,
        isActive: s.isActive,
        createdAt: s.createdAt.toISOString(),
      })),
      statsBySeason,
      events: events.map((e) => ({
        id: e.id,
        type: e.type,
        minute: e.minute,
        stoppage: e.stoppage,
        isAssist: e.assistPersonId === id && (e.type === "GOAL" || e.type === "PENALTY"),
        match: {
          id: e.match.id,
          home: displayTeamName(e.match.homeTeam.name),
          away: displayTeamName(e.match.awayTeam.name),
          status: e.match.status,
          kickoff: e.match.kickoff.toISOString(),
        },
      })),
    },
  };
}
