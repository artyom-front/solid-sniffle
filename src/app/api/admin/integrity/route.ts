// ============================================================
// Целостность данных сезона (v1.0.88, feedback88): чужие команды
// и чужие матчи в выбранной лиге.
//
// GET  ?seasonId=…  → отчёт: doubleRegistrations (команда заявлена
//   здесь и в другой лиге) + foreignMatches (матч с командой без
//   заявки здесь, но заявленной в другой лиге).
// POST { action: "removeTeamFromSeason", teamId, seasonId }
//   → снять активные заявки команды с сезона (команда уходит из
//   таблицы лиги). Отказ 409, если у команды есть матчи в сезоне.
//
// Доступ: LEAGUE_ADMIN (в своей лиге) и SUPER_ADMIN — как у заявок.
// ============================================================

import { requireRole, HttpError } from "@/lib/auth";
import { errorResponse } from "@/lib/http";
import { assertSeasonInScope } from "@/lib/scope";
import { seasonIntegrity, removeTeamFromSeason } from "@/lib/services/integrity";

export async function GET(req: Request) {
  try {
    const user = await requireRole("LEAGUE_ADMIN", "SUPER_ADMIN");
    const { searchParams } = new URL(req.url);
    const seasonId = searchParams.get("seasonId");
    if (!seasonId) throw new HttpError(422, "Укажите seasonId");
    await assertSeasonInScope(user, seasonId);
    return Response.json(await seasonIntegrity(seasonId));
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireRole("LEAGUE_ADMIN", "SUPER_ADMIN");
    const { action, teamId, seasonId } = await req.json();
    if (action !== "removeTeamFromSeason" || !teamId || !seasonId) {
      throw new HttpError(422, "Неизвестное действие или не указаны команда и сезон");
    }
    await assertSeasonInScope(user, seasonId);
    return Response.json(await removeTeamFromSeason(teamId, seasonId, user));
  } catch (e) {
    return errorResponse(e);
  }
}

export const dynamic = "force-dynamic";
