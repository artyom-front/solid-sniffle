// scripts/nagradion/seed-conflict.ts — сид для приёмки v1.0.67: конфликт
// ролей у тёзок (кейс «Мингалеев» из feedback67): один профиль — судья,
// другой — клубный (штаб). Панель импорта должна ПРЕДУПРЕЖДАТЬ и не
// предлагать слияние.
//   bun scripts/nagradion/seed-conflict.ts           — создать 2 профиля
//   bun scripts/nagradion/seed-conflict.ts --cleanup  — удалить
import { db } from "@/lib/db";

const LAST = "Лабутин";
const FIRST = "Антон";

if (process.argv.includes("--cleanup")) {
  for (const p of await db.person.findMany({ where: { lastName: LAST, firstName: FIRST } })) {
    const used =
      (await db.registration.count({ where: { personId: p.id } })) +
      (await db.matchEvent.count({ where: { OR: [{ personId: p.id }, { assistPersonId: p.id }] } })) +
      (await db.lineupEntry.count({ where: { personId: p.id } })) +
      (await db.matchOfficial.count({ where: { personId: p.id } })) +
      (await db.match.count({ where: { refereeId: p.id } })) +
      (await db.user.count({ where: { personId: p.id } }));
    if (used === 0) await db.person.delete({ where: { id: p.id } }).catch(() => {});
  }
  const left = await db.person.count({ where: { lastName: LAST, firstName: FIRST } });
  console.log(`профили «${LAST} ${FIRST}» удалены (осталось: ${left})`);
} else {
  const count = await db.person.count({ where: { lastName: LAST, firstName: FIRST } });
  if (count < 2) {
    await db.person.create({ data: { lastName: LAST, firstName: FIRST, roles: ["REFEREE"], isReferee: true } });
    await db.person.create({ data: { lastName: LAST, firstName: FIRST, roles: ["COACH"] } });
  }
  console.log(`профили «${LAST} ${FIRST}»: ${await db.person.count({ where: { lastName: LAST, firstName: FIRST } })} (судья + тренер)`);
}
await db.$disconnect();
