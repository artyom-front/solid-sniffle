process.env.DATABASE_URL = "postgresql://postgres:postgres@127.0.0.1:5432/scoresbox?schema=public&connection_limit=1";
const { PrismaClient } = await import("@prisma/client");
const db = new PrismaClient();
console.log("lineup entries:", await db.lineupEntry.count());
const rows = await db.lineupEntry.findMany({
  where: { matchId: "cmvfbns4l00a1mn01mio12tnu" },
  select: { teamId: true, isStarter: true, number: true, staffRole: true, personId: true },
});
console.log("match rows:", rows.length);
await db.$disconnect();
