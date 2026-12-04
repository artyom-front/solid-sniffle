// scripts/nagradion/purge-leftovers.ts — разовая чистка песочницы после
// репро-прогона с --keep (feedback66): персоны/команды, созданные импортом,
// остаются без связей, когда следующий прогон чистит только СВОЁ (после
// своего startedAt). Удаляем ТОЛЬКО:
//  • персоны, созданные после `since` (аргумент, ISO) и оставшиеся без
//    ВСЯКИХ связей — сид-персоны не трогаются (они созданы давно);
//  • команды-импорты протокола без матчей и заявок;
//  • стадион «Олимпийский» (Чебоксары) без матчей.
// Использование: bun scripts/nagradion/purge-leftovers.ts 2026-12-04T12:00:00Z
import { db } from "@/lib/db";

const sinceArg = process.argv[2];
if (!sinceArg) {
  console.error("Usage: bun scripts/nagradion/purge-leftovers.ts <ISO-дата-откуда>");
  process.exit(2);
}
const since = new Date(sinceArg);
if (Number.isNaN(since.getTime())) {
  console.error("Некорректная дата:", sinceArg);
  process.exit(2);
}

let removed = 0;

// 1. персоны после `since` без связей
const persons = await db.person.findMany({ where: { createdAt: { gte: since } }, select: { id: true } });
for (const p of persons) {
  const used =
    (await db.registration.count({ where: { personId: p.id } })) +
    (await db.matchEvent.count({ where: { OR: [{ personId: p.id }, { assistPersonId: p.id }] } })) +
    (await db.lineupEntry.count({ where: { personId: p.id } })) +
    (await db.matchOfficial.count({ where: { personId: p.id } })) +
    (await db.match.count({ where: { refereeId: p.id } })) +
    (await db.user.count({ where: { personId: p.id } }));
  if (used === 0) {
    await db.person.delete({ where: { id: p.id } }).catch(() => {});
    removed++;
  }
}
console.log(`персоны-остатки удалены: ${removed}`);

// 2. команды протокола без матчей/заявок (сид-«ФК Чебоксары» защищён связями)
let teamsRemoved = 0;
for (const t of await db.team.findMany({ where: { name: { in: ["СШ по футболу-2009", "ФК Чебоксары", "REPRO Соперник"] } } })) {
  const used =
    (await db.match.count({ where: { OR: [{ homeTeamId: t.id }, { awayTeamId: t.id }] } })) +
    (await db.registration.count({ where: { teamId: t.id } }));
  if (used === 0) {
    await db.team.delete({ where: { id: t.id } }).catch(() => {});
    teamsRemoved++;
  }
}
console.log(`команды-остатки удалены: ${teamsRemoved}`);

// 3. стадион импорта без матчей (только город из протокола — сид не трогаем)
let stadiumsRemoved = 0;
for (const s of await db.stadium.findMany({ where: { name: "Олимпийский", city: "Чебоксары" } })) {
  if ((await db.match.count({ where: { stadiumId: s.id } })) === 0) {
    await db.stadium.delete({ where: { id: s.id } }).catch(() => {});
    stadiumsRemoved++;
  }
}
console.log(`стадионы-остатки удалены: ${stadiumsRemoved}`);

const total = await db.person.count();
console.log(`итого персон в базе: ${total} (сид: 289)`);
const reproLeague = await db.league.count({ where: { name: { startsWith: "REPRO" } } });
console.log(`REPRO-лиг: ${reproLeague}`);
process.exit(0);
