// ============================================================
// Импорт протокола матча с Наградиона по ссылке.
//
// POST { url, seasonId | "friendly", dryRun, options }
//   dryRun=true  → полное превью без записи (транзакция откатывается)
//   dryRun=false → запись + автозавершение сыгранного матча
//
// Доступ: LEAGUE_ADMIN (в своей лиге) и SUPER_ADMIN.
// Одна ссылка на матч несёт всё: шапку, составы (старт+запас, номера,
// капитан, штаб), события (голы/пенальти/автоголы/карточки/замены),
// судейскую бригаду, стадион, тур и дату.
// ============================================================

import { requireRole, HttpError } from "@/lib/auth";
import { errorResponse } from "@/lib/http";
import { assertSeasonInScope } from "@/lib/scope";
import { fetchNagradionProtocol, NagradionError } from "@/lib/nagradion/client";
import { parseNagradionMatch } from "@/lib/nagradion/parse";
import { applyNagradionProtocol, NagradionApplyError, type NagradionApplyOptions } from "@/lib/nagradion/apply";

export async function POST(req: Request) {
  try {
    const user = await requireRole("LEAGUE_ADMIN", "SUPER_ADMIN");
    const body = await req.json();
    const url = typeof body.url === "string" ? body.url : "";
    const seasonId = typeof body.seasonId === "string" ? body.seasonId : "";
    const dryRun = body.dryRun !== false;
    const options: NagradionApplyOptions = {
      createMissingTeams: body.createMissingTeams !== false,
      createMissingPersons: body.createMissingPersons !== false,
      createRegistrations: body.createRegistrations !== false,
      autoComplete: body.autoComplete !== false,
    };
    if (!url.trim()) throw new HttpError(422, "Вставьте ссылку на матч Наградиона");
    if (!seasonId) throw new HttpError(422, "Выберите сезон (или «Товарищеские матчи»)");

    const isFriendly = seasonId === "friendly";
    if (!isFriendly) await assertSeasonInScope(user, seasonId);

    const protocol = await fetchNagradionProtocol(url, parseNagradionMatch);
    const result = await applyNagradionProtocol(protocol, { user, seasonId }, options, dryRun);
    if (!result.ok) {
      return Response.json(
        { ok: false, error: result.warnings.find((w) => w.code === "BLOCKED")?.message ?? "Импорт невозможен", result },
        { status: 422 }
      );
    }
    return Response.json({
      ok: true,
      protocol: {
        matchId: protocol.matchId,
        tournamentName: protocol.tournamentName,
        round: protocol.round,
        kickoff: protocol.kickoff,
        score: protocol.score,
        status: protocol.statusRaw,
        stadium: protocol.stadium,
        home: { name: protocol.teams.home.name, players: protocol.teams.home.players.length, officials: protocol.teams.home.officials.length },
        away: { name: protocol.teams.away.name, players: protocol.teams.away.players.length, officials: protocol.teams.away.officials.length },
        events: protocol.events.length,
        referees: protocol.referees.map((r) => `${r.role}: ${r.fullName}`),
      },
      result,
    });
  } catch (e) {
    if (e instanceof NagradionError || e instanceof NagradionApplyError) {
      return Response.json({ ok: false, error: e.message }, { status: 422 });
    }
    return errorResponse(e);
  }
}

export const dynamic = "force-dynamic";
