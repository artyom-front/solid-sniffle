// ============================================================
// scripts/nagradion/seed-namesakes.ts — тестовые данные для ручной/браузерной
// проверки блока «Тёзки» панели импорта Наградиона (v1.0.65) на локальной базе.
//
//   bun scripts/nagradion/seed-namesakes.ts            — создать лигу «REPRO Наградион: тёзки и Merge», сезон и два профиля «Кураков Роман»
//   bun scripts/nagradion/seed-namesakes.ts --cleanup  — удалить тестовую лигу и профили без связей
//
// Только локальная песочница (демо-база): имена метятся префиксом «REPRO».
// ============================================================

import { db } from "@/lib/db";

const LEAGUE = "REPRO Наградион: тёзки и Merge";

if (process.argv.includes("--cleanup")) {
  await cleanup();
  console.log("тестовая лига и профили удалены");
} else {
  const existing = await db.league.findFirst({ where: { name: LEAGUE }, include: { seasons: true } });
  let seasonId = existing?.seasons[0]?.id;
  if (!existing) {
    const league = await db.league.create({ data: { name: LEAGUE, format: "F11" } });
    const season = await db.season.create({ data: { leagueId: league.id, name: "Сезон repro", startDate: new Date("2026-03-01") } });
    seasonId = season.id;
  }
  const count = await db.person.count({ where: { lastName: "Кураков", firstName: "Роман" } });
  if (count < 2) {
    await db.person.create({ data: { lastName: "Кураков", firstName: "Роман", middleName: "Владимирович", birthDate: new Date("1993-06-02"), roles: ["PLAYER"] } });
    await db.person.create({ data: { lastName: "Кураков", firstName: "Роман", roles: ["PLAYER"] } });
  }
  console.log(`лига «${LEAGUE}» · сезон ${seasonId} · профилей «Кураков Роман»: ${await db.person.count({ where: { lastName: "Кураков", firstName: "Роман" } })}`);
}
await db.$disconnect();

async function cleanup() {
  const leagues = await db.league.findMany({ where: { name: LEAGUE }, include: { seasons: { include: { stages: { include: { matches: true } } } } } });
  for (const l of leagues) {
    for (const s of l.seasons) {
      for (const st of s.stages) {
        for (const m of st.matches) {
          await db.$transaction([
            db.matchEvent.deleteMany({ where: { matchId: m.id } }),
            db.lineupEntry.deleteMany({ where: { matchId: m.id } }),
            db.matchOfficial.deleteMany({ where: { matchId: m.id } }),
            db.refereeRating.deleteMany({ where: { matchId: m.id } }),
            db.match.delete({ where: { id: m.id } }),
          ]);
        }
      }
      await db.suspension.deleteMany({ where: { seasonId: s.id } });
      await db.registration.deleteMany({ where: { seasonId: s.id } });
      await db.stage.deleteMany({ where: { seasonId: s.id } });
      await db.season.delete({ where: { id: s.id } });
    }
    await db.league.delete({ where: { id: l.id } });
  }
  // персоны/команды, созданные импортом в тестовой лиге, — без связей
  for (const p of await db.person.findMany({ where: { lastName: "Кураков" } })) {
    const used =
      (await db.registration.count({ where: { personId: p.id } })) +
      (await db.matchEvent.count({ where: { OR: [{ personId: p.id }, { assistPersonId: p.id }] } })) +
      (await db.lineupEntry.count({ where: { personId: p.id } })) +
      (await db.matchOfficial.count({ where: { personId: p.id } })) +
      (await db.match.count({ where: { refereeId: p.id } }));
    if (used === 0) await db.person.delete({ where: { id: p.id } }).catch(() => {});
  }
}
