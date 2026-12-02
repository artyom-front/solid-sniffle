// ============================================================
// Наградион · CLI-отчёт по списку ссылок на матчи (без записи в БД).
//
// Прогон: bun scripts/nagradion/report.ts <ссылка> [<ссылка>…]
// Для каждой ссылки: скачать страницу матча через JSON-API платформы,
// разобрать и напечатать сводку — что распозналось, что нет.
// Используется для приёмки парсера на реальных матчах (12 ссылок
// первых туров) и для быстрой диагностики «почему матч не парсится».
// ============================================================

import { fetchNagradionProtocol, NagradionError } from "../../src/lib/nagradion/client";
import { parseNagradionMatch } from "../../src/lib/nagradion/parse";
import { NAGRADION_EVENT_ICON_MAP } from "../../src/lib/nagradion/types";

const urls = process.argv.slice(2);
if (urls.length === 0) {
  console.error("Использование: bun scripts/nagradion/report.ts <ссылка на матч> […]");
  process.exit(2);
}

const pad = (s: string, n: number) => s.slice(0, n).padEnd(n);
let failed = 0;

for (const url of urls) {
  const label = url.trim();
  try {
    const p = await fetchNagradionProtocol(label, parseNagradionMatch);
    const evTypes = [...new Set(p.events.map((e) => e.icon))].join(",");
    const unsupported = p.events.filter((e) => !NAGRADION_EVENT_ICON_MAP[e.icon]).length;
    const goalsBy = (side: "home" | "away") =>
      p.events.filter((e) => e.team === side && (e.icon === "goal" || e.icon === "penalty")).length +
      p.events.filter((e) => e.team !== side && e.icon === "autogoal").length;
    console.log(`\n=== ${label}`);
    console.log(
      `  ${p.tournamentName} · ${p.round ?? "?"} тур · ${p.statusRaw} · счёт ${p.score ? `${p.score.home}:${p.score.away}` : "—"} (по событиям ${goalsBy("home")}:${goalsBy("away")})`
    );
    console.log(
      `  стадион: ${p.stadium.name ?? "—"}${p.stadium.city ? ` (${p.stadium.city})` : ""} · дата: ${p.kickoff ?? "—"}`
    );
    for (const side of ["home", "away"] as const) {
      const t = p.teams[side];
      console.log(
        `  ${side === "home" ? "хозяева" : "гости"}: ${t.name}${t.city ? ` (${t.city})` : ""} — состав ${t.players.length} (старт ${t.players.filter((x) => x.bench === 0).length}, с номерами ${t.players.filter((x) => x.number != null).length}, капитан: ${t.players.some((x) => x.captain) ? "есть" : "нет"}), штаб ${t.officials.length}`
      );
    }
    console.log(`  события: ${p.events.length} (${evTypes || "—"})${unsupported ? ` · НЕПОДДЕРЖИВАЕМЫХ: ${unsupported}` : ""}`);
    console.log(`  судьи: ${p.referees.map((r) => `${r.fullName} (${r.role})`).join("; ") || "—"}`);
    if (p.warnings.length) {
      console.log(`  ПРЕДУПРЕЖДЕНИЯ (${p.warnings.length}):`);
      for (const w of p.warnings) console.log(`    ! ${w.message}`);
    }
  } catch (e) {
    failed++;
    console.log(`\n=== ${label}`);
    console.log(`  !! ${e instanceof NagradionError ? `HTTP ${e.status}: ${e.message}` : (e as Error).message}`);
  }
}

console.log(`\nИтого: ${urls.length - failed}/${urls.length} матчей распознано${failed ? `, ошибок: ${failed}` : ""}`);
process.exit(failed ? 1 : 0);
