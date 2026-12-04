// scripts/nagradion/check-orphans.ts — диагностика: персоны без ВСЯКИХ
// связей (заявки/события/составы/бригада/матчи/пользователи) и их имена.
// Цель: убедиться, что «лишние» персоны песочницы — это участники
// протокола Наградиона, оставшиеся от прошлых репро-прогонов.
import { db } from "@/lib/db";

const persons = await db.person.findMany({ select: { id: true, firstName: true, lastName: true, middleName: true, createdAt: true, isReferee: true, roles: true } });
let orphans: { id: string; name: string; createdAt: Date; isReferee: boolean; roles: string[] }[] = [];
for (const p of persons) {
  const used =
    (await db.registration.count({ where: { personId: p.id } })) +
    (await db.matchEvent.count({ where: { OR: [{ personId: p.id }, { assistPersonId: p.id }] } })) +
    (await db.lineupEntry.count({ where: { personId: p.id } })) +
    (await db.matchOfficial.count({ where: { personId: p.id } })) +
    (await db.match.count({ where: { refereeId: p.id } })) +
    (await db.user.count({ where: { personId: p.id } }));
  if (used === 0) orphans.push({ id: p.id, name: `${p.lastName} ${p.firstName}${p.middleName ? ` ${p.middleName}` : ""}`, createdAt: p.createdAt, isReferee: p.isReferee, roles: p.roles });
}
console.log(`всего персон: ${persons.length}; без связей: ${orphans.length}`);
const byDay = new Map<string, number>();
for (const o of orphans) {
  const day = o.createdAt.toISOString().slice(0, 10);
  byDay.set(day, (byDay.get(day) ?? 0) + 1);
}
console.log("по датам создания:", JSON.stringify([...byDay.entries()]));
for (const o of orphans.slice(0, 60)) {
  console.log(`  ${o.createdAt.toISOString().slice(0, 16)}  ${o.name}${o.isReferee ? "  [судья]" : ""}${o.roles.length ? `  roles=${o.roles.join(",")}` : ""}`);
}
process.exit(0);
