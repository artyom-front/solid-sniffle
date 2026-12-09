// feedback73: проверка стороны автоголов в существующих данных.
// JOIN в sql.ts не работает ($queryRawUnsafe с JOIN падает) — делаем
// два простых запроса и джойним в JS.
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
const events = await db.matchEvent.findMany({
  where: { type: "OWN_GOAL" },
  include: { person: true },
  take: 10,
});
const matchIds = [...new Set(events.map((e) => e.matchId))];
const matches = await db.match.findMany({ where: { id: { in: matchIds } } });
const byId = new Map(matches.map((m) => [m.id, m]));
const teams = await db.team.findMany({ select: { id: true, name: true } });
const teamById = new Map(teams.map((t) => [t.id, t.name]));

console.log(`автоголов в базе: ${events.length}`);
for (const e of events) {
  const m = byId.get(e.matchId);
  if (!m) continue;
  const side = e.teamId === m.homeTeamId ? "home" : "away";
  const playerTeam = teamById.get(e.teamId) ?? "?";
  const fullName = [e.person.lastName, e.person.firstName].filter(Boolean).join(" ");
  console.log(`${e.minute}' ${fullName}: событие за [${playerTeam}] (${side})`);
}
await db.$disconnect();
