// Смоук v1.0.93 (feedback93 · «штаб не игроки»):
//  1) персона штаба БЕЗ заявки (специальность «c:<id>») — regRole=null в
//     DTO матча: на вкладке «Составы» НЕ попадает в «Запасные»;
//  2) «играющий сотрудник» (Орлов: игрок состава №97 И начальник команды) —
//     regRole=PLAYER (остаётся в составе) + staffRole=TEAM_MANAGER (в штабе),
//     номер носит только в составе;
//  3) состав команды (заявка сезона): в players — только PLAYER, персонал
//     (представитель) — отдельной группой staff с подписью должности.
// Раскладка та же, что в scripts/dev93-setup.mjs (браузерная проверка).
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
const API = 'http://localhost:3000';

const officials = () => [
  { fullName: 'Смоук93штаб Президент Президентович', role: 'Президент' },
  { fullName: 'Смоук93штаб Вице Вицеевич', role: 'Вице-президент' },
  { fullName: 'Смоук93штаб Представитель Представимович', role: 'Официальный представитель' },
  { fullName: 'Смоук93штаб Тренер Тренерович', role: 'Главный тренер' },
  { fullName: 'Смоук93игрок Орлов Дмитрий', role: 'Начальник команды' },
];
const player = (n, name, bench = 0) => ({ name, number: n, bench, captain: false, goalkeeper: false, lineupEvents: [] });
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
        player(1, 'Смоук93игрок Одинцов Олег'), player(2, 'Смоук93игрок Вторин Василий'),
        player(3, 'Смоук93игрок Третьяков Тарас'), player(4, 'Смоук93игрок Четвёркин Чеслав'),
        player(5, 'Смоук93игрок Пятаков Пётр'), player(6, 'Смоук93игрок Шестов Семён'),
        player(7, 'Смоук93игрок Семёнов Сергей'), player(8, 'Смоук93игрок Восьмеркин Валерий'),
        player(9, 'Смоук93игрок Девяткин Денис'), player(10, 'Смоук93игрок Десяткин Даниил'),
        player(11, 'Смоук93игрок Одиннадцатых Иван'),
        player(21, 'Смоук93игрок Запасной Захар', 1),
        player(97, 'Смоук93игрок Орлов Дмитрий', 1),
      ],
      officials: officials(),
    },
    away: {
      name: 'Смоук93-team-Гости', city: null, kit: [],
      players: Array.from({ length: 11 }, (_, i) => player(i + 1, `Смоук93гость Игрок${i + 1} Имя${i + 1}`)),
      officials: [{ fullName: 'Смоук93гостьтренер Гостев Геннадий', role: 'Тренер' }],
    },
  },
  events: [{ minute: 30, icon: 'goal', team: 'home', author: { name: 'Смоук93игрок Вторин Василий' } }],
  referees: [],
  warnings: [],
});

async function main() {
  let ok = 0, fail = 0;
  const check = (name, cond, extra = '') => {
    if (cond) { ok++; console.log(`  ✓ ${name}${extra ? ' — ' + extra : ''}`); }
    else { fail++; console.log(`  ✗ ${name}${extra ? ' — ' + extra : ''}`); }
  };

  const health = await (await fetch(API + '/api/health')).json();
  check('GET /api/health', health.version === '1.0.93', `version ${health.version}`);

  let cookie = '';
  const api = async (path, body, method = 'POST') => {
    const res = await fetch(API + path, {
      method,
      headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const sc = res.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    return { status: res.status, json: await res.json().catch(() => ({})) };
  };
  const login = await api('/api/auth/login', { email: 'admin@ff21.ru', password: 'admin123' });
  check('логин админа', login.status === 200);

  // чистим предыдущие прогоны (в т.ч. раскладку dev93-setup)
  const cleanup = async () => {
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
    await prisma.customRole.deleteMany({ where: { name: { in: ['Президент', 'Вице-президент'] } } });
  };
  await cleanup();

  const league = await prisma.league.create({ data: { name: 'Смоук93 лига', format: 'F11', priority: 60 } });
  const season = await prisma.season.create({ data: { leagueId: league.id, name: 'Сезон 2026', startDate: new Date('2026-05-01'), isCurrent: true } });
  await prisma.stage.create({ data: { seasonId: season.id, name: 'Основной этап', type: 'ROUND_ROBIN' } });

  const imp = await api('/api/admin/import/nagradion', {
    mode: 'apply',
    protocol: proto(),
    seasonId: season.id,
    dryRun: false,
    autoComplete: false,
  });
  check('импорт со штабом + играющим сотрудником', imp.status === 200 && imp.json?.ok === true,
    `предупреждений: ${imp.json?.result?.warnings?.length ?? '—'}`);
  const matchId = imp.json?.result?.match?.id;
  check('матч создан', !!matchId);

  // 1) матч: DTO «Составов» — регроли строк
  const dto = await api(`/api/public/matches/${matchId}`, undefined, 'GET');
  const lineups = dto.json?.match?.lineups ?? [];
  const byFirst = (part) => lineups.filter((l) => l.person.name.startsWith(part));
  const president = byFirst('Смоук93штаб Президент')[0];
  const vice = byFirst('Смоук93штаб Вице')[0];
  const rep = byFirst('Смоук93штаб Представитель')[0];
  const orlov = byFirst('Смоук93игрок Орлов')[0];
  check('«Президент» (c:) в протоколе со своей должностью', president?.staffRole?.startsWith('c:') === true && president?.staffRoleLabel === 'Президент');
  check('«Президент»/«Вице» без заявки → regRole=null (НЕ игрок, не «Запасные»)',
    president?.regRole === null && vice?.regRole === null,
    `президент regRole=${JSON.stringify(president?.regRole)}, вице=${JSON.stringify(vice?.regRole)}`);
  check('«Официальный представитель» → заявка REPRESENTATIVE', rep?.regRole === 'REPRESENTATIVE' && rep?.staffRole === 'REPRESENTATIVE');
  check('«играющий сотрудник» Орлов: игрок (regRole=PLAYER) + должность в штабе',
    orlov?.regRole === 'PLAYER' && orlov?.staffRole === 'TEAM_MANAGER',
    `regRole=${orlov?.regRole}, staffRole=${orlov?.staffRole}`);
  // номер — только у игроков: у строк штаба без заявки номера нет
  check('у чистого штаба нет игрового номера', president?.number === null && vice?.number === null);

  // 2) состав команды (заявка сезона): персонал — отдельно, players — только игроки
  const homeTeam = await prisma.team.findFirst({ where: { name: 'Смоук93-team-Хозяева' } });
  const team = await api(`/api/public/teams/${homeTeam.id}`, undefined, 'GET');
  const seasons = team.json?.seasons ?? [];
  const cur = seasons.find((s) => s.season.id === season.id) ?? seasons[0];
  const staffNames = (cur?.staff ?? []).map((s) => s.name);
  const playerNames = (cur?.players ?? []).map((p) => p.name);
  check('состав команды: персонал в отдельной группе staff с должностью',
    (cur?.staff ?? []).some((s) => s.name.startsWith('Смоук93штаб Представитель') && s.role === 'Официальный представитель'),
    staffNames.join(', ') || 'пусто');
  check('в players НЕТ персонала (только игроки)',
    !playerNames.some((n) => n.startsWith('Смоук93штаб')),
    `игроков: ${playerNames.length}`);
  check('«играющий сотрудник» числится игроком состава команды', playerNames.some((n) => n.startsWith('Смоук93игрок Орлов')));

  await cleanup();
  console.log(`\nСМОУК v1.0.93: ${ok}/${ok + fail}`);
  if (fail > 0) process.exit(1);
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
