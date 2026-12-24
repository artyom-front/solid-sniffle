// Раскладка dev-данных для браузерной проверки feedback93 (v1.0.93):
// матч со смешанным штабом + СОСТАВОМ (старт/запас) и «играющим
// сотрудником» — Орлов №97, игрок запаса И начальник команды.
// ВНИМАНИЕ: это тестовые данные dev-базы (префикс Смоук93), НЕ чистит —
// чистит scripts/smoke93.mjs (та же раскладка + проверки).
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
const API = 'http://localhost:3000';

const officials = () => [
  { fullName: 'Смоук93штаб Президент Президентович', role: 'Президент' },
  { fullName: 'Смоук93штаб Вице Вицеевич', role: 'Вице-президент' },
  { fullName: 'Смоук93штаб Представитель Представимович', role: 'Официальный представитель' },
  { fullName: 'Смоук93штаб Тренер Тренерович', role: 'Главный тренер' },
  // играющий сотрудник: есть и в составе (№97, запас), и в штабе
  { fullName: 'Смоук93игрок Орлов Дмитрий', role: 'Начальник команды' },
];

const proto = () => ({
  matchId: 93101,
  url: 'https://rfs21.nagradion.ru/tournament45510/match/93101',
  fetchedAt: new Date().toISOString(),
  tournamentName: 'Смоук93 турнир',
  round: 1,
  kickoff: '2026-11-20T12:00:00+03:00',
  status: 'ended',
  statusRaw: 'end',
  score: { home: 2, away: 1 },
  stadium: { name: null, city: null, address: null },
  teams: {
    home: {
      name: 'Смоук93-team-Хозяева', city: null, kit: [],
      players: [
        { name: 'Смоук93игрок Одинцов Олег', number: 1, bench: 0, captain: false, goalkeeper: true, lineupEvents: [] },
        { name: 'Смоук93игрок Вторин Василий', number: 2, bench: 0, captain: true, goalkeeper: false, lineupEvents: [] },
        { name: 'Смоук93игрок Третьяков Тарас', number: 3, bench: 0, captain: false, goalkeeper: false, lineupEvents: [] },
        { name: 'Смоук93игрок Четвёркин Чеслав', number: 4, bench: 0, captain: false, goalkeeper: false, lineupEvents: [] },
        { name: 'Смоук93игрок Пятаков Пётр', number: 5, bench: 0, captain: false, goalkeeper: false, lineupEvents: [] },
        { name: 'Смоук93игрок Шестов Семён', number: 6, bench: 0, captain: false, goalkeeper: false, lineupEvents: [] },
        { name: 'Смоук93игрок Семёнов Сергей', number: 7, bench: 0, captain: false, goalkeeper: false, lineupEvents: [] },
        { name: 'Смоук93игрок Восьмеркин Валерий', number: 8, bench: 0, captain: false, goalkeeper: false, lineupEvents: [] },
        { name: 'Смоук93игрок Девяткин Денис', number: 9, bench: 0, captain: false, goalkeeper: false, lineupEvents: [] },
        { name: 'Смоук93игрок Десяткин Даниил', number: 10, bench: 0, captain: false, goalkeeper: false, lineupEvents: [] },
        { name: 'Смоук93игрок Одиннадцатых Иван', number: 11, bench: 0, captain: false, goalkeeper: false, lineupEvents: [] },
        { name: 'Смоук93игрок Запасной Захар', number: 21, bench: 1, captain: false, goalkeeper: false, lineupEvents: [] },
        { name: 'Смоук93игрок Орлов Дмитрий', number: 97, bench: 1, captain: false, goalkeeper: false, lineupEvents: [] },
      ],
      officials: officials(),
    },
    away: {
      name: 'Смоук93-team-Гости', city: null, kit: [],
      players: [
        { name: 'Смоук93гость Игроков Игнат', number: 1, bench: 0, captain: false, goalkeeper: true, lineupEvents: [] },
        { name: 'Смоук93гость Второй Виталий', number: 2, bench: 0, captain: false, goalkeeper: false, lineupEvents: [] },
        { name: 'Смоук93гость Третий Терентий', number: 3, bench: 0, captain: false, goalkeeper: false, lineupEvents: [] },
        { name: 'Смоук93гость Четвёртый Фома', number: 4, bench: 0, captain: false, goalkeeper: false, lineupEvents: [] },
        { name: 'Смоук93гость Пятый Фрол', number: 5, bench: 0, captain: false, goalkeeper: false, lineupEvents: [] },
        { name: 'Смоук93гость Шестой Шамиль', number: 6, bench: 0, captain: false, goalkeeper: false, lineupEvents: [] },
        { name: 'Смоук93гость Седьмой Святослав', number: 7, bench: 0, captain: false, goalkeeper: false, lineupEvents: [] },
        { name: 'Смоук93гость Восьмой Вадим', number: 8, bench: 0, captain: false, goalkeeper: false, lineupEvents: [] },
        { name: 'Смоук93гость Девятый Давид', number: 9, bench: 0, captain: false, goalkeeper: false, lineupEvents: [] },
        { name: 'Смоук93гость Десятый Юрий', number: 10, bench: 0, captain: false, goalkeeper: false, lineupEvents: [] },
        { name: 'Смоук93гость Одиннадцатый Ярослав', number: 11, bench: 0, captain: false, goalkeeper: false, lineupEvents: [] },
      ],
      officials: [{ fullName: 'Смоук93гостьтренер Гостев Геннадий', role: 'Тренер' }],
    },
  },
  events: [
    { minute: 30, icon: 'goal', team: 'home', author: { name: 'Смоук93игрок Вторин Василий' } },
    { minute: 55, icon: 'yellow', team: 'away', author: { name: 'Смоук93гость Пятый Фрол' } },
    { minute: 72, icon: 'substitution', team: 'home', author: { name: 'Смоук93игрок Десяткин Даниил' }, second: { name: 'Смоук93игрок Орлов Дмитрий' } },
  ],
  referees: [],
  warnings: [],
});

async function main() {
  const health = await (await fetch(API + '/api/health')).json();
  if (!health.ok) throw new Error('dev сервер не отвечает: ' + JSON.stringify(health));
  let cookie = '';
  const login = await fetch(API + '/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@ff21.ru', password: 'admin123' }),
  });
  cookie = (login.headers.get('set-cookie') || '').split(';')[0];
  if (login.status !== 200) throw new Error('логин: ' + login.status);

  // чистим старый прогон, чтобы не плодить дублей при повторном запуске
  for (const m of await prisma.match.findMany({ where: { stage: { season: { league: { name: { startsWith: 'Смоук93' } } } } }, select: { id: true } })) {
    await prisma.lineupEntry.deleteMany({ where: { matchId: m.id } });
    await prisma.matchEvent.deleteMany({ where: { matchId: m.id } });
    await prisma.matchOfficial.deleteMany({ where: { matchId: m.id } });
    await prisma.match.delete({ where: { id: m.id } });
  }
  for (const s of await prisma.season.findMany({ where: { league: { name: { startsWith: 'Смоук93' } } }, select: { id: true } })) {
    await prisma.registration.deleteMany({ where: { seasonId: s.id } });
    await prisma.stage.deleteMany({ where: { seasonId: s.id } });
    await prisma.season.delete({ where: { id: s.id } });
  }
  await prisma.league.deleteMany({ where: { name: { startsWith: 'Смоук93' } } });
  for (const t of await prisma.team.findMany({ where: { name: { startsWith: 'Смоук93-team' } } })) {
    await prisma.lineupEntry.deleteMany({ where: { teamId: t.id } });
    await prisma.registration.deleteMany({ where: { teamId: t.id } });
    await prisma.team.delete({ where: { id: t.id } });
  }
  for (const p of await prisma.person.findMany({ where: { lastName: { startsWith: 'Смоук93' } } })) {
    await prisma.registration.deleteMany({ where: { personId: p.id } });
    await prisma.lineupEntry.deleteMany({ where: { personId: p.id } });
    await prisma.matchEvent.deleteMany({ where: { personId: p.id } });
    await prisma.person.delete({ where: { id: p.id } });
  }

  const league = await prisma.league.create({ data: { name: 'Смоук93 лига', format: 'F11', priority: 60 } });
  const season = await prisma.season.create({ data: { leagueId: league.id, name: 'Сезон 2026', startDate: new Date('2026-05-01'), isCurrent: true } });
  await prisma.stage.create({ data: { seasonId: season.id, name: 'Основной этап', type: 'ROUND_ROBIN' } });

  const res = await fetch(API + '/api/admin/import/nagradion', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ mode: 'apply', protocol: proto(), seasonId: season.id, dryRun: false, autoComplete: false }),
  });
  const j = await res.json().catch(() => ({}));
  if (res.status !== 200 || !j?.ok) throw new Error('импорт: ' + res.status + ' ' + JSON.stringify(j).slice(0, 200));
  const matchId = j.result?.match?.id;
  const homeTeamId = await prisma.team.findFirst({ where: { name: 'Смоук93-team-Хозяева' } });
  console.log(JSON.stringify({ matchId, homeTeamId: homeTeamId?.id, warnings: j.result?.warnings?.length ?? 0 }));
  await prisma.$disconnect();
}

main().catch((e) => { console.error(e.message); process.exit(1); }).finally(() => prisma.$disconnect());
