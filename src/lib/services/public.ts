// ============================================================
// Сервис-слой публичных данных: ЕДИНЫЙ источник для API-роутов
// и SSR-страниц (App Router). Ответы имеют ту же форму, что и
// прежние route-хендлеры, — клиентский код не меняется.
// ============================================================

import { db } from "@/lib/db";
import { HttpError } from "@/lib/http";
import { displayTeamName } from "@/lib/text";
import { toMatchDTO, seasonStandings, loadSeasonData } from "@/lib/queries";
import { seasonPlayerStats, refereeStats } from "@/lib/engine/stats";
import { buildSignalsContext, matchSignals, computeStreak, plural, type MatchSignals } from "@/lib/engine/signals";
import { DEFAULT_FORMAT_LINKS, FORMAT_CODE_RE } from "@/lib/labels";
import { cache } from "react";

/** Порог «разгрома» для превью: 10+ мячей в одном матче */
export const ROUT_THRESHOLD = 10;

/** Пустой контекст сигналов — для товарищеских матчей (без турнирной статистики) */
const emptySignalsContext: Parameters<typeof matchSignals>[1] = {
  standings: [],
  matches: [],
  topScorers: new Map(),
  suspended: new Map(),
  newCoaches: new Map(),
};

// ============================================================
// Обзор портала
// ============================================================

/** Обзор портала (v1.0.81: react cache — на запрос главной уходит ОДИН
 *  дедуплицированный запрос в БД вместо двух: generateMetadata и рендер
 *  обе вызывали getOverview независимо). */
export const getOverview = cache(async () => {
  const [leagues, formatLinks] = await Promise.all([
    db.league.findMany({
      include: { seasons: { orderBy: { startDate: "desc" } } },
      orderBy: { createdAt: "asc" },
    }),
    db.formatLink.findMany({ where: { isVisible: true }, orderBy: { sortOrder: "asc" } }),
  ]);

  const [persons, teams, matches, goals, events, activeSuspensions, clubs, referees] = await Promise.all([
    db.person.count(),
    db.team.count(),
    db.match.count(),
    db.matchEvent.count({ where: { type: { in: ["GOAL", "PENALTY"] } } }),
    db.matchEvent.count(),
    db.suspension.count({ where: { isActive: true } }),
    db.club.count(),
    db.person.count({ where: { isReferee: true } }),
  ]);

  return {
    // виды футбола для меню сайта: управляются админом (v1.0.29);
    // пусто в БД (без сида) — откат к базовой четвёрке
    formats:
      formatLinks.length > 0
        ? formatLinks.map((f) => ({ code: f.code, label: f.label, sortOrder: f.sortOrder }))
        : DEFAULT_FORMAT_LINKS.map((f, i) => ({ ...f, sortOrder: (i + 1) * 10 })),
    leagues: leagues.map((l) => ({
      id: l.id,
      name: l.name,
      shortName: l.shortName,
      format: l.format,
      isPinned: l.isPinned,
      priority: l.priority,
      yellowCardLimit: l.yellowCardLimit,
      redCardBanMatches: l.redCardBanMatches,
      walkoverScore: l.walkoverScore,
      transferWindowEnd: l.transferWindowEnd?.toISOString() ?? null,
      seasons: l.seasons.map((s) => ({
        id: s.id,
        name: s.name,
        startDate: s.startDate.toISOString(),
        isCurrent: s.isCurrent,
      })),
    })),
    stats: { persons, teams, matches, goals, events, activeSuspensions, clubs, referees },
  };
});

export const getBanners = cache(async () => {
  const now = new Date();
  const banners = await db.banner.findMany({
    where: {
      isActive: true,
      OR: [{ startsAt: null }, { startsAt: { lte: now } }],
      AND: { OR: [{ endsAt: null }, { endsAt: { gte: now } }] },
    },
    orderBy: [{ priority: "asc" }, { createdAt: "desc" }],
  });
  return {
    banners: banners.map((b) => ({
      id: b.id, placement: b.placement, title: b.title,
      imageUrl: b.imageUrl, linkUrl: b.linkUrl, text: b.text,
      imageFit: b.imageFit, imagePos: b.imagePos,
      markSize: b.markSize, markOpacity: b.markOpacity,
    })),
  };
});

// ============================================================
// Стат-карточки правой колонки (v1.0.29)
// ============================================================

/** Активные стат-карточки для правой колонки сайта (SSR — без мигания).
 *  Карточки рендерятся боксом фиксированной высоты — анти-CLS. */
export async function getStatBlocks() {
  const blocks = await db.statBlock.findMany({
    where: { isActive: true },
    orderBy: [{ priority: "asc" }, { createdAt: "desc" }],
  });
  return {
    statBlocks: blocks.map((b) => ({
      id: b.id, title: b.title, text: b.text, value: b.value,
      imageUrl: b.imageUrl, linkUrl: b.linkUrl,
      imageFit: b.imageFit, imagePos: b.imagePos,
    })),
  };
}

// ============================================================
// Виды футбола (меню сайта, v1.0.29)
// ============================================================

/** Видимые виды футбола (админка: FormatLink), по порядку сортировки.
 *  Пусто в БД — откат к базовой четвёрке. Одна форма для SSR и API.
 *  v1.0.81: react cache — generateMetadata и рендер главной вызывают
 *  дважды за запрос; дедупликация экономит один лишний запрос к БД. */
export const getFormatLinks = cache(async () => {
  const links = await db.formatLink.findMany({ where: { isVisible: true }, orderBy: { sortOrder: "asc" } });
  const formats =
    links.length > 0
      ? links.map((f) => ({ code: f.code, label: f.label, sortOrder: f.sortOrder }))
      : DEFAULT_FORMAT_LINKS.map((f, i) => ({ ...f, sortOrder: (i + 1) * 10 }));
  return { formats };
});

// ============================================================
// Livescore-лента по дате (МСК) и формату
// ============================================================

export async function getMatchesDay(date: string, format: string) {
  // формат — валидный код (совпадает с League.format); «all» — без фильтра.
  // Раньше был хардкод-белый список F11/F8/F6/FUTSAL — новые форматы из
  // админки (v1.0.29) через него не проходили и молча включали ВСЕ лиги.
  const wantFormat = format !== "all" && FORMAT_CODE_RE.test(format);
  const leagues = await db.league.findMany({
    where: wantFormat ? { format } : {},
    include: { seasons: { where: { isCurrent: true }, take: 1 } },
    orderBy: [{ priority: "asc" }, { createdAt: "asc" }],
  });

  // границы МСК-дня в UTC
  let start: Date | null = null;
  let end: Date | null = null;
  if (date !== "all") {
    const day = date === "today" ? new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10) : date;
    const [y, mo, d] = day.split("-").map(Number);
    start = new Date(Date.UTC(y, mo - 1, d) - 3 * 3600 * 1000);
    end = new Date(Date.UTC(y, mo - 1, d + 1) - 3 * 3600 * 1000);
  }

  const result: {
    league: { id: string; name: string; shortName: string | null; format: string; isPinned: boolean; walkoverScore: number };
    season: { id: string; name: string };
    matches: (ReturnType<typeof toMatchDTO> & { signals: MatchSignals })[];
  }[] = [];
  for (const league of leagues) {
    const season = league.seasons[0];
    if (!season) continue;
    const matches = await db.match.findMany({
      where: {
        stage: { seasonId: season.id },
        ...(start && end ? { kickoff: { gte: start, lt: end } } : {}),
      },
      include: {
        homeTeam: { include: { club: true } },
        awayTeam: { include: { club: true } },
        stadium: true,
        referee: true,
      },
      orderBy: { kickoff: "asc" },
    });
    if (matches.length === 0) continue;

    // сигналы турнира: считаются по всему сезону (стрики — полная история)
    const standings = await seasonStandings(season.id);
    const ctx = await buildSignalsContext(season.id);

    result.push({
      league: {
        id: league.id, name: league.name, shortName: league.shortName, format: league.format,
        isPinned: league.isPinned, walkoverScore: league.walkoverScore,
      },
      season: { id: season.id, name: season.name },
      matches: matches.map((m) => ({
        ...toMatchDTO(m, league.walkoverScore),
        signals: matchSignals(
          { id: m.id, round: m.round, homeTeamId: m.homeTeamId, awayTeamId: m.awayTeamId, homeName: m.homeTeam.name, awayName: m.awayTeam.name, isImportant: m.isImportant },
          ctx,
          standings
        ),
      })),
    });
  }

  // ---------- Товарищеские матчи этого дня (вне лиг/сезонов) ----------
  if (start && end) {
    const friendlies = await db.match.findMany({
      where: { isFriendly: true, kickoff: { gte: start, lt: end } },
      include: {
        homeTeam: { include: { club: true } },
        awayTeam: { include: { club: true } },
        stadium: true,
        referee: true,
      },
      orderBy: { kickoff: "asc" },
    });
    if (friendlies.length > 0) {
      result.push({
        league: { id: "friendly", name: "Товарищеские матчи", shortName: "Товарищеские", format: "FRIENDLY", isPinned: false, walkoverScore: 3 },
        season: { id: "", name: "" },
        matches: friendlies.map((m) => ({
          ...toMatchDTO(m, 3),
          signals: matchSignals(
            { id: m.id, round: m.round, homeTeamId: m.homeTeamId, awayTeamId: m.awayTeamId, homeName: m.homeTeam.name, awayName: m.awayTeam.name, isImportant: m.isImportant },
            emptySignalsContext,
            []
          ),
        })),
      });
    }
  }

  return { date: date === "all" ? null : (start ? start.toISOString() : null), leagues: result };
}

// ============================================================
// Календарь матчей сезона
// ============================================================

export async function getSeasonMatches(seasonId: string) {
  const { season, matches } = await loadSeasonData(seasonId);
  return {
    season: {
      id: season.id,
      name: season.name,
      league: { id: season.league.id, name: season.league.name, walkoverScore: season.league.walkoverScore },
    },
    matches: matches.map((m) => toMatchDTO(m, season.league.walkoverScore)),
  };
}

// ============================================================
// Турнирная таблица
// ============================================================

export async function getStandings(seasonId: string) {
  const [standings, data] = await Promise.all([seasonStandings(seasonId), loadSeasonData(seasonId)]);
  return {
    season: {
      id: data.season.id,
      name: data.season.name,
      league: { id: data.season.league.id, name: data.season.league.name, format: data.season.league.format, walkoverScore: data.season.league.walkoverScore },
    },
    stage: data.stages[0] ? { id: data.stages[0].id, name: data.stages[0].name, tieBreakers: data.stages[0].tieBreakers } : null,
    standings,
  };
}

// ============================================================
// Бомбардиры / ассистенты / вратари / fair play
// ============================================================

export async function getScorers(seasonId: string) {
  const stats = await seasonPlayerStats(seasonId);
  const scorers = [...stats].sort((a, b) => b.goals - a.goals || b.assists - a.assists || a.name.localeCompare(b.name, "ru")).filter((s) => s.goals > 0);
  const assisters = [...stats].sort((a, b) => b.assists - a.assists || b.goals - a.goals || a.name.localeCompare(b.name, "ru")).filter((s) => s.assists > 0);
  const goalkeepers = [...stats].filter((s) => s.position === "GK").sort((a, b) => b.cleanSheets - a.cleanSheets || a.name.localeCompare(b.name, "ru"));
  const fairPlay = [...stats].sort((a, b) => b.yellowCards - a.yellowCards || b.redCards - a.redCards || a.name.localeCompare(b.name, "ru")).filter((s) => s.yellowCards > 0 || s.redCards > 0);
  return { scorers: scorers.slice(0, 30), assisters: assisters.slice(0, 30), goalkeepers, fairPlay: fairPlay.slice(0, 30) };
}

// ============================================================
// Дисквалификации сезона
// ============================================================

export async function getSuspensions(seasonId: string) {
  const suspensions = await db.suspension.findMany({
    where: { seasonId },
    include: {
      person: { include: { registrations: { where: { seasonId }, include: { team: true } } } },
      season: { include: { league: true } },
    },
    orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
  });

  return {
    suspensions: suspensions.map((s) => {
      const reg = s.person.registrations[0];
      return {
        id: s.id,
        person: { id: s.person.id, name: `${s.person.lastName} ${s.person.firstName}`, photoUrl: s.person.photoUrl },
        team: reg ? { id: reg.team.id, name: displayTeamName(reg.team.name), logoUrl: reg.team.logoUrl ?? null } : null,
        league: { name: s.season.league.name },
        source: s.source,
        reason: s.reason,
        matchesTotal: s.matchesTotal,
        matchesServed: s.matchesServed,
        isLifetime: s.isLifetime,
        isActive: s.isActive,
        createdAt: s.createdAt.toISOString(),
      };
    }),
  };
}

// ============================================================
// Судьи
// ============================================================

/** Судьи: фото персоны (Media) — для аватара в списке */
export async function getReferees(seasonId?: string) {
  const referees = await refereeStats(seasonId);
  const photos = await db.person.findMany({ where: { isReferee: true }, select: { id: true, photoUrl: true } });
  const photoMap = new Map(photos.map((p) => [p.id, p.photoUrl]));
  return { referees: referees.map((r) => ({ ...r, photoUrl: photoMap.get(r.personId) ?? null })) };
}

// ============================================================
// Команды сезона
// ============================================================

export async function getSeasonTeams(seasonId: string) {
  const regs = await db.registration.findMany({
    where: { seasonId },
    include: { person: true, team: { include: { club: true } } },
  });

  const teamsMap = new Map<string, {
    id: string; name: string; clubName: string | null; city: string | null; logoUrl: string | null;
    players: { id: string; name: string; photoUrl: string | null; position: string | null; number: number | null; endDate: string | null }[];
  }>();

  for (const r of regs) {
    if (!teamsMap.has(r.teamId)) {
      teamsMap.set(r.teamId, {
        id: r.team.id,
        name: displayTeamName(r.team.name),
        clubName: r.team.club?.name ?? null,
        city: r.team.club?.city ?? null,
        logoUrl: r.team.logoUrl ?? r.team.club?.logoUrl ?? null,
        players: [],
      });
    }
    teamsMap.get(r.teamId)!.players.push({
      id: r.personId,
      name: `${r.person.lastName} ${r.person.firstName}`,
      photoUrl: r.person.photoUrl,
      position: r.person.position,
      number: r.number,
      endDate: r.endDate?.toISOString() ?? null,
    });
  }

  const teams = [...teamsMap.values()].map((t) => ({
    ...t,
    players: t.players.sort((a, b) => (a.number ?? 99) - (b.number ?? 99) || a.name.localeCompare(b.name, "ru")),
  }));

  return { teams };
}

// ============================================================
// Профиль стадиона
// ============================================================

export async function getStadiumProfile(id: string) {
  const stadium = await db.stadium.findUnique({ where: { id } });
  if (!stadium) throw new HttpError(404, "Стадион не найден");

  const matches = await db.match.findMany({
    where: { stadiumId: id },
    include: {
      homeTeam: { include: { club: true } },
      awayTeam: { include: { club: true } },
      stadium: true,
      referee: true,
      stage: { include: { season: { include: { league: true } } } },
    },
    orderBy: { kickoff: "desc" },
    take: 60,
  });

  const played = matches.filter((m) => m.status === "COMPLETED" || m.status === "WALKOVER");
  const goals = played.reduce((sum, m) => sum + (m.homeScore ?? 0) + (m.awayScore ?? 0), 0);

  // товарищеские матчи (без этапа) — регламентный счёт 3:0 по умолчанию
  const leagueOf = (m: (typeof matches)[number]) =>
    m.stage?.season.league ?? { id: "friendly", name: "Товарищеские матчи", format: "FRIENDLY", walkoverScore: 3 };

  return {
    stadium: { id: stadium.id, name: stadium.name, city: stadium.city, address: stadium.address, capacity: stadium.capacity, photoUrl: stadium.photoUrl },
    stats: { hosted: played.length, goals, avgGoals: played.length ? +(goals / played.length).toFixed(1) : 0 },
    matches: matches.map((m) => {
      const lg = leagueOf(m);
      return {
        ...toMatchDTO(m, lg.walkoverScore),
        league: { id: lg.id, name: lg.name, format: lg.format },
      };
    }),
  };
}
