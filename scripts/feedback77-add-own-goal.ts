// feedback77: вставить тестовый OWN_GOAL (игрок хозяев, 30') в матч
// для браузерной приёмки стороны рендера, и вывести контекст.
// Запуск: bun scripts/feedback77-add-own-goal.ts add|clean
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
const MATCH_ID = "cmxhczwzd00r1l3zb0r43gtns";
const EV_ID = "test-own-goal-77";

async function main() {
  const mode = process.argv[2] ?? "add";
  if (mode === "clean") {
    await db.matchEvent.deleteMany({ where: { id: EV_ID } });
    console.log("cleaned:", EV_ID);
    return;
  }
  const match = await db.match.findUnique({ where: { id: MATCH_ID } });
  if (!match) throw new Error("match not found");
  // игрок хозяев, у которого уже есть событие (точно в составе)
  const any = await db.matchEvent.findFirst({
    where: { matchId: MATCH_ID, teamId: match.homeTeamId },
  });
  if (!any) throw new Error("no home player with events");
  const dup = await db.matchEvent.findUnique({ where: { id: EV_ID } });
  if (dup) {
    console.log("already exists:", EV_ID);
    return;
  }
  await db.matchEvent.create({
    data: {
      id: EV_ID, matchId: MATCH_ID, personId: any.personId,
      teamId: match.homeTeamId, minute: 30, type: "OWN_GOAL",
    },
  });
  const person = await db.person.findUnique({ where: { id: any.personId } });
  console.log(
    `added OWN_GOAL: ${person?.lastName} (команда хозяев ${match.homeTeamId})`,
    `match home=${match.homeTeamId} away=${match.awayTeamId}`
  );
}

main().finally(() => db.$disconnect());
