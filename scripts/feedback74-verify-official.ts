// feedback74 приёмка: тестовая бригадная роль (ассистент) для проверки
// asOfficials в профиле судьи. Вставляем MatchOfficial для судьи
// Григорьева Н. (главный матчей у него нет — ассистентская запись
// станет единственной статистикой), затем читаем API профиля.
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
const REF = "cmxfw0qcs00qdp9yq39w09mo6"; // Григорьев Николай (судья)
const MATCH = "cmxfw0qhn00r1p9yqvrvc9956"; // завершённый матч

// не дублируем, если запись уже есть
const exists = await db.matchOfficial.findFirst({ where: { matchId: MATCH, personId: REF, role: "ASSISTANT_REFEREE" } });
if (!exists) {
  await db.matchOfficial.create({ data: { matchId: MATCH, personId: REF, role: "ASSISTANT_REFEREE" } });
  console.log("создана запись: ассистент в матче", MATCH);
} else {
  console.log("запись уже есть");
}
const prof = await fetch(`http://localhost:3000/api/public/players/${REF}`).then((r) => r.json());
const rf = prof.player.referee;
console.log("referee:", JSON.stringify({
  matches: rf?.matches,
  yellowTotal: rf?.yellowTotal,
  redTotal: rf?.redTotal,
  penaltyTotal: rf?.penaltyTotal,
  asOfficials: rf?.asOfficials,
}, null, 1));
await db.$disconnect();
