// Смоук v1.0.86: живой прогон по dev-серверу — страницы, API, health.
// Фичи feedback86: fuzzy-команды и трансферы покрыты юнит-тестами
// (team-fuzzy-match, registrations-dedup), здесь — регрессия рендера.
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
const API = 'http://localhost:3000';

async function main() {
  let ok = 0, fail = 0;
  const check = (name, cond, extra = '') => {
    if (cond) { ok++; console.log(`  ✓ ${name}${extra ? ' — ' + extra : ''}`); }
    else { fail++; console.log(`  ✗ ${name}${extra ? ' — ' + extra : ''}`); }
  };

  // 1. Здоровье и версия
  const health = await (await fetch(API + '/api/health')).json();
  check('GET /api/health', health.version === '1.0.86', `version ${health.version}`);

  // 2. Публичные страницы
  const league = await prisma.league.findFirst();
  const season = await prisma.season.findFirst({ where: { leagueId: league.id } });
  const match = await prisma.match.findFirst();
  const person = await prisma.person.findFirst();
  const team = await prisma.team.findFirst();
  const pages = [
    ['/', 'главная'],
    ['/league/' + league.id, 'лига'],
    [`/match/${match.id}`, 'матч'],
    [`/player/${person.id}`, 'игрок'],
    [`/team/${team.id}`, 'команда'],
  ];
  for (const [path, name] of pages) {
    const res = await fetch(API + path);
    check(`страница ${name} (${path})`, res.status === 200, `HTTP ${res.status}`);
  }

  // 3. Публичные API
  const st = await (await fetch(API + `/api/public/standings?seasonId=${season.id}`)).json();
  check('GET standings', Array.isArray(st.standings), `команд: ${st.standings?.length ?? 0}`);
  const matches = await (await fetch(API + `/api/public/matches?seasonId=${season.id}`)).json();
  check('GET matches', Array.isArray(matches.matches), `матчей: ${matches.matches?.length ?? 0}`);

  // 4. Админ-разделы открываются (редирект на логин — тоже норм для гостя)
  const admin = await fetch(API + '/admin');
  check('GET /admin', admin.status === 200 || admin.status === 307, `HTTP ${admin.status}`);

  console.log(`\nСМОУК v1.0.86: ${ok}/${ok + fail}`);
  if (fail > 0) process.exit(1);
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
