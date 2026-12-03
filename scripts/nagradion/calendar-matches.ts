// scripts/nagradion/calendar-matches.ts — список матчей из JSON-календаря
// Наградиона (диагностика/поиск матча).
//   bun scripts/nagradion/calendar-matches.ts <calendar.json> [подстрока]
import { readFileSync } from "node:fs";

const [file, needle = ""] = process.argv.slice(2);
if (!file) {
  console.error("Usage: bun scripts/nagradion/calendar-matches.ts <calendar.json> [подстрока]");
  process.exit(2);
}
const data = JSON.parse(readFileSync(file, "utf8"));

interface CalMatch {
  route?: string;
  id?: number;
  date?: string;
  kickoff?: string;
  score?: { home?: number | string; away?: number | string };
  scoreHome?: number | string;
  scoreAway?: number | string;
  status?: string;
  teams: { home: { name?: string }; away: { name?: string } };
}

const found: CalMatch[] = [];
const walk = (o: unknown) => {
  if (!o || typeof o !== "object") return;
  const m = o as CalMatch;
  if (m.teams?.home && m.teams?.away && (m.route || m.id)) found.push(m);
  for (const v of Object.values(o)) walk(v);
};
walk(data);

const title = (() => {
  let t = "";
  const w = (o: unknown) => {
    if (o && typeof o === "object" && !t) {
      if (typeof (o as { title?: unknown }).title === "string" && (o as { component?: unknown }).component) t = (o as { title: string }).title;
      for (const v of Object.values(o)) w(v);
    }
  };
  w(data);
  return t;
})();

console.log(`calendar: ${title || "?"} · matches: ${found.length}`);
for (const m of found) {
  const line = `${m.route ?? m.id} | ${m.teams.home.name} — ${m.teams.away.name} | ${m.scoreHome ?? m.score?.home ?? ""}:${m.scoreAway ?? m.score?.away ?? ""} | ${m.date ?? m.kickoff ?? ""} | ${m.status ?? ""}`;
  if (!needle || line.includes(needle)) console.log(line);
}
