// scripts/nagradion/dump-protocol.ts — сохранить разобранный протокол
// Наградиона в JSON (диагностика/приёмка, без записи в БД).
//   bun scripts/nagradion/dump-protocol.ts <ссылка> <out.json> [--events]
import { writeFileSync } from "node:fs";
import { fetchNagradionProtocol } from "../../src/lib/nagradion/client";
import { parseNagradionMatch } from "../../src/lib/nagradion/parse";
import { NAGRADION_EVENT_ICON_MAP } from "../../src/lib/nagradion/types";

const [url, out, ...flags] = process.argv.slice(2);
if (!url || !out) {
  console.error("Usage: bun scripts/nagradion/dump-protocol.ts <ссылка> <out.json> [--events]");
  process.exit(2);
}
const p = await fetchNagradionProtocol(url.trim(), parseNagradionMatch);
writeFileSync(out, JSON.stringify(p, null, 1));
console.log(`saved ${out}: ${p.teams.home.name} — ${p.teams.away.name}, счёт ${p.score?.home}:${p.score?.away}, событий ${p.events.length}`);
if (flags.includes("--events")) {
  const type = (icon: string) => NAGRADION_EVENT_ICON_MAP[icon as keyof typeof NAGRADION_EVENT_ICON_MAP] ?? `?(${icon})`;
  for (const e of p.events) {
    console.log(
      `${String(e.minute).padStart(3)}' ${type(e.icon).padEnd(13)} ${(e.team === "home" ? "home" : "away").padEnd(5)} ${e.author?.name ?? ""}${e.subIn ? ` IN ${e.subIn.name}` : ""}${e.subOut ? ` OUT ${e.subOut.name}` : ""}`
    );
  }
  for (const side of ["home", "away"] as const) {
    console.log(`--- ${side}: ${p.teams[side].name}`);
    for (const pl of p.teams[side].players) {
      console.log(`  #${pl.number ?? "-"} ${pl.name}${pl.captain ? " (K)" : ""}${pl.goalkeeper ? " (GK)" : ""}${pl.bench === 0 ? "" : " (запас)"}${pl.crossRegistration ? ` * из заявки ${pl.crossRegistration.sourceTeam}` : ""}`);
    }
  }
}
