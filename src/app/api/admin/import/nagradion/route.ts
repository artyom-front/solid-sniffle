// ============================================================
// Импорт протокола матча с Наградиона (v1.0.64 — редактируемое
// превью, два режима).
//
// POST { mode: "fetch", url, seasonId }
//   → { ok, protocol } — скачать и разобрать протокол: панель
//     открывает РЕДАКТИРУЕМУЮ форму (шапка/составы/номера/капитаны/
//     должности/события/судьи), правки — на клиенте, записи нет.
//
// POST { mode: "apply", protocol, seasonId, dryRun, reopen, …options }
//   → { ok, result } — применить ОТРЕДАКТИРОВАННЫЙ протокол. Протокол
//     пришёл с клиента, поэтому перед записью он СТРОГО
//     перепроверяется (validate.ts). dryRun=true — полный план без
//     записи; reopen=true — завершённый матч вернуть в работу и
//     перезаписать протокол (дисциплина откатывается и пересчитывается).
//
// Доступ: LEAGUE_ADMIN (в своей лиге) и SUPER_ADMIN.
// ============================================================

import { requireRole, HttpError } from "@/lib/auth";
import { errorResponse } from "@/lib/http";
import { assertSeasonInScope } from "@/lib/scope";
import { fetchNagradionProtocol, NagradionError } from "@/lib/nagradion/client";
import { parseNagradionMatch } from "@/lib/nagradion/parse";
import { validateNagradionProtocol, NagradionValidationError } from "@/lib/nagradion/validate";
import { applyNagradionProtocol, NagradionApplyError, NagradionTeamPickRequiredError, suggestNagradionMerges, nagradionPersonPreview, type NagradionApplyOptions } from "@/lib/nagradion/apply";

export async function POST(req: Request) {
  try {
    const user = await requireRole("LEAGUE_ADMIN", "SUPER_ADMIN");
    const body = await req.json();
    const mode = body.mode === "apply" ? "apply" : "fetch";
    const seasonId = typeof body.seasonId === "string" ? body.seasonId : "";
    if (!seasonId) throw new HttpError(422, "Выберите сезон (или «Товарищеские матчи»)");

    const isFriendly = seasonId === "friendly";
    if (!isFriendly) await assertSeasonInScope(user, seasonId);

    // ---------- Режим fetch: ссылка → редактируемый протокол ----------
    if (mode === "fetch") {
      const url = typeof body.url === "string" ? body.url : "";
      if (!url.trim()) throw new HttpError(422, "Вставьте ссылку на матч Наградиона");
      const protocol = await fetchNagradionProtocol(url, parseNagradionMatch);
      // v1.0.65: тёзки видны СРАЗУ в форме — профиль выбирают до записи,
      // а не после того, как матч завершился без голов тёзки
      const suggestions = await suggestNagradionMerges(protocol);
      // v1.0.89 (feedback89): превью персонала — панель подсвечивает
      // зелёным тех, кто будет создан с нуля (в т.ч. специальности штаба)
      const persons = await nagradionPersonPreview(protocol);
      return Response.json({ ok: true, protocol, suggestions, persons });
    }

    // ---------- Режим apply: отредактированный протокол → база ----------
    if (body.protocol == null || typeof body.protocol !== "object") {
      throw new HttpError(422, "Протокол не передан — сначала загрузите матч по ссылке");
    }
    const url = typeof (body.protocol as { url?: unknown }).url === "string" ? (body.protocol as { url: string }).url : "";
    if (!url.trim()) throw new HttpError(422, "В протоколе нет ссылки-источника");
    const dryRun = body.dryRun !== false;
    const options: NagradionApplyOptions = {
      createMissingTeams: body.createMissingTeams !== false,
      createMissingPersons: body.createMissingPersons !== false,
      createRegistrations: body.createRegistrations !== false,
      autoComplete: body.autoComplete !== false,
      reopen: body.reopen === true,
    };
    // протокол пришёл с клиента — СТРОГО перепроверяем и пересобираем
    const protocol = validateNagradionProtocol(body.protocol, url);
    const result = await applyNagradionProtocol(protocol, { user, seasonId }, options, dryRun);
    if (!result.ok) {
      return Response.json(
        {
          ok: false,
          error:
            result.warnings.find((w) => w.code === "REOPEN_REQUIRED" || w.code === "BLOCKED" || w.code === "TEAM_PICK_REQUIRED")?.message ??
            "Импорт невозможен",
          result,
          // v1.0.87: серая зона команд — план маппинга и в теле ошибки,
          // чтобы панель открыла блок выбора без повторного dryRun
          teamSuggestions: result.teamSuggestions,
        },
        { status: 422 }
      );
    }
    return Response.json({ ok: true, result });
  } catch (e) {
    if (e instanceof NagradionValidationError) {
      return Response.json({ ok: false, error: e.message }, { status: 422 });
    }
    if (e instanceof NagradionTeamPickRequiredError) {
      // v1.0.87: серая зона похожести команд — панель сразу показывает
      // блок маппинга с кандидатами, не требуя повторного dryRun
      return Response.json({ ok: false, error: e.message, teamSuggestions: e.teamSuggestions }, { status: 422 });
    }
    if (e instanceof NagradionError || e instanceof NagradionApplyError) {
      return Response.json({ ok: false, error: e.message }, { status: 422 });
    }
    return errorResponse(e);
  }
}

export const dynamic = "force-dynamic";
