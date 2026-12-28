import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
const M = "cmvfbns4l00a1mn01mio12tnu";
const rows = await db.lineupEntry.findMany({
  where: { matchId: M },
  include: { person: true },
  orderBy: [{ teamId: "asc" }, { isStarter: "desc" }],
});
for (const r of rows) {
  const p = r.person;
  const nm = `${p.lastName} ${p.firstName}`.trim();
  if (/Егоров|Кадушкин|Федоров|Орлов/.test(nm)) {
    const regs = await db.registration.findMany({
      where: { personId: p.id, season: { matches: { some: { id: M } } } },
      select: { role: true, number: true, status: true, teamId: true },
    });
    console.log(JSON.stringify({
      name: nm, teamId: r.teamId.slice(-6), isStarter: r.isStarter,
      number: r.number, staffRole: r.staffRole, LEid: r.id.slice(-6),
      personRoles: p.roles, position: p.position,
      regs: regs.map(x => ({ role: x.role, number: x.number, team: x.teamId.slice(-6) })),
    }, null, 1));
  }
}
await db.$disconnect();
