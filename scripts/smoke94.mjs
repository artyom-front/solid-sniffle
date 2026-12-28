// Смоук v1.0.94 (feedback94 · «матчевый лист: кто игрок матча»).
// Воспроизводит ТОЧНО прод-кейс cmvfbns4l00a1mn01mio12tnu (ФК Локомотив):
//  • представители штаба (Егоров/Кадушкин/Федоров) числятся в «запасных»
//    Наградиона БЕЗ номеров и одновременно во вкладке «Штаб» с должностью
//    «Официальный представитель»;
//  • до v1.0.94 у них появлялась PLAYER-заявка → «Запасные» на сайте;
//  • «играющий сотрудник» (Орлов, запас №97 + начальник команды) —
//    остаётся и в составе, и в штабе.
// Проверки:
//  1) health 1.0.94;
//  2) импорт: у reps заявка REPRESENTATIVE (не PLAYER), строка протокола —
//     staffRole=REPRESENTATIVE, number=null, isMatchPlayer=false;
//  3) Орлов №97: isMatchPlayer=true + staffRole=TEAM_MANAGER (двойная роль);
//  4) повторная подача состава из редактора (админ-API) не возвращает reps
//     в запас (номер остаётся null, должность сохраняется);
//  5) статистика сезона: reps БЕЗ «сыгранных» матчей, игроки — с играми;
//  6) публичная страница матча отдаёт DTO с isMatchPlayer.
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
const API = 'http://localhost:3000';

// протокол Наградиона: reps в списке ЗАПАСНЫХ без номеров (прод-кейс)
const player = (n, name, bench = 0) => ({ name, number: n, bench, captain: false, goalkeeper: false, lineupEvents: [] });
const proto = () => ({
  matchId: 94941,
  url: 'https://rfs21.nagradion.ru/tournament45510/match/94941',
  fetchedAt: new Date().toISOString(),
  tournamentName: 'Смоук94 турнир',
  round: 1,
  kickoff: '2026-11-20T12:00:00+03:00',
  status: 'ended',
  statusRaw: 'end',
  score: { home: 2, away: 1 },
  stadium: { name: null, city: null, address: null },
  teams: {
    home: {
      name: 'Смоук94-team-Хозяева', city: null, kit: [],
      players: [
        player(1, 'Смоук94игрок Одинцов Олег'), player(2, 'Смоук94игрок Вторин Василий'),
        player(3, 'Смоук94игрок Третьяков Тарас'), player(4, 'Смоук94игрок Четвёркин Чеслав'),
        player(5, 'Смоук94игрок Пятаков Пётр'), player(6, 'Смоук94игрок Шестов Семён'),
        player(7, 'Смоук94игрок Семёнов Сергей'), player(8, 'Смоук94игрок Восьмеркин Валерий'),
        player(9, 'Смоук94игрок Девяткин Денис'), player(10, 'Смоук94игрок Десяткин Даниил'),
        player(11, 'Смоук94игрок Одиннадцатых Иван'),
        player(21, 'Смоук94игрок Запасной Захар', 1),
        // ПРОД-КЕЙС: представители в «запасных» БЕЗ НОМЕРОВ
        player(null, 'Смоук94rep Егоров Владимир', 1),
        player(null, 'Смоук94rep Кадушкин Валерий', 1),
        player(null, 'Смоук94rep Федоров Константин', 1),
        player(97, 'Смоук94игрок Орлов Дмитрий', 1),
      ],
      officials: [
        { fullName: 'Смоук94rep Егоров Владимир', role: 'Официальный представитель' },
        { fullName: 'Смоук94rep Кадушкин Валерий', role: 'Официальный представитель' },
        { fullName: 'Смоук94rep Федоров Константин', role: 'Официальный представитель' },
        { fullName: 'Смоук94игрок Орлов Дмитрий', role: 'Начальник команды' },
        { fullName: 'Смоук94штаб Тренер Тренерович', role: 'Главный тренер' },
      ],
    },
    away: {
      name: 'Смоук94-team-Гости', city: null, kit: [],
      players: Array.from({ length: 11 }, (_, i) => player(i + 1, `Смоук94гость Игрок${i + 1} Имя${i + 1}`)),
      officials: [{ fullName: 'Смоук94гостьтренер Гостев Геннадий', role: 'Тренер' }],
    },
  },
  events: [{ minute: 30, icon: 'goal', team: 'home', author: { name: 'Смоук94игрок Вторин Василий' } }],
  referees: [{ fullName: 'Смоук94судья Главный Главнович', role: 'Главный судья' }],
  warnings: [],
});

async function main() {
  let ok = 0, fail = 0;
  const check = (name, cond, extra = '') => {
    if (cond) { ok++; console.log(`  ✓ ${name}${extra ? ' — ' + extra : ''}`); }
    else { fail++; console.log(`  ✗ ${name}${extra ? ' — ' + extra : ''}`); }
  };

  const health = await (await fetch(API + '/api/health')).json();
  check('GET /api/health', health.version === '1.0.94', `version ${health.version}`);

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

  const cleanup = async () => {
    for (const m of await prisma.match.findMany({ where: { stage: { season: { league: { name: { startsWith: 'Смоук94' } } } } }, select: { id: true } })) {
      await prisma.lineupEntry.deleteMany({ where: { matchId: m.id } });
      await prisma.matchEvent.deleteMany({ where: { matchId: m.id } });
      await prisma.matchOfficial.deleteMany({ where: { matchId: m.id } });
      await prisma.match.delete({ where: { id: m.id } });
    }
    for (const s of await prisma.season.findMany({ where: { league: { name: { startsWith: 'Смоук94' } } }, select: { id: true } })) {
      await prisma.registration.deleteMany({ where: { seasonId: s.id } });
      await prisma.stage.deleteMany({ where: { seasonId: s.id } });
      await prisma.season.delete({ where: { id: s.id } });
    }
    await prisma.league.deleteMany({ where: { name: { startsWith: 'Смоук94' } } });
    for (const t of await prisma.team.findMany({ where: { name: { startsWith: 'Смоук94-team' } } })) {
      await prisma.lineupEntry.deleteMany({ where: { teamId: t.id } });
      await prisma.registration.deleteMany({ where: { teamId: t.id } });
      await prisma.team.delete({ where: { id: t.id } });
    }
    for (const p of await prisma.person.findMany({ where: { lastName: { startsWith: 'Смоук94' } } })) {
      await prisma.registration.deleteMany({ where: { personId: p.id } });
      await prisma.lineupEntry.deleteMany({ where: { personId: p.id } });
      await prisma.matchEvent.deleteMany({ where: { personId: p.id } });
      await prisma.matchOfficial.deleteMany({ where: { personId: p.id } });
      await prisma.person.delete({ where: { id: p.id } });
    }
    const smokeSeasons = await prisma.season.findMany({ where: { league: { name: { startsWith: 'Смоук94' } } }, select: { id: true } });
    for (const s of smokeSeasons) await prisma.suspension.deleteMany({ where: { seasonId: s.id } });
  };
  await cleanup();

  const league = await prisma.league.create({ data: { name: 'Смоук94 лига', format: 'F11', priority: 60 } });
  const season = await prisma.season.create({ data: { leagueId: league.id, name: 'Сезон 2026', startDate: new Date('2026-05-01'), isCurrent: true } });
  await prisma.stage.create({ data: { seasonId: season.id, name: 'Основной этап', type: 'ROUND_ROBIN' } });

  const imp = await api('/api/admin/import/nagradion', {
    mode: 'apply',
    protocol: proto(),
    seasonId: season.id,
    dryRun: false,
    // матч сыгран + есть главный судья → COMPLETED (нужно для статистики)
    autoComplete: true,
  });
  check('импорт прод-кейса (reps в запасе без номеров + штаб)', imp.status === 200 && imp.json?.ok === true,
    `предупреждений: ${imp.json?.result?.warnings?.length ?? '—'}`);
  const matchId = imp.json?.result?.match?.id;
  check('матч создан', !!matchId);

  // ---------- 1. DTO матчевого листа ----------
  const dto = await api(`/api/public/matches/${matchId}`, undefined, 'GET');
  const lineups = dto.json?.match?.lineups ?? [];
  const byFirst = (part) => lineups.filter((l) => l.person.name.startsWith(part));
  const reps = ['Смоук94rep Егоров', 'Смоук94rep Кадушкин', 'Смоук94rep Федоров'].map(byFirst).map((x) => x[0]);
  const orlov = byFirst('Смоук94игрок Орлов')[0];
  const zakhar = byFirst('Смоук94игрок Запасной')[0];
  const coach = byFirst('Смоук94штаб Тренер')[0];

  check('DTO: isMatchPlayer присутствует в строках', lineups.every((l) => typeof l.isMatchPlayer === 'boolean'));
  check('reps в запасе без номеров → НЕ игроки матча (isMatchPlayer=false)',
    reps.every((r) => r?.isMatchPlayer === false),
    `staffRole=${reps.map((r) => r?.staffRole).join('/')}`);
  check('reps: staffRole=REPRESENTATIVE, number=null, не старт',
    reps.every((r) => r?.staffRole === 'REPRESENTATIVE' && r?.number === null && r?.isStarter === false));
  check('«играющий сотрудник» Орлов №97: isMatchPlayer=true + должность',
    orlov?.isMatchPlayer === true && orlov?.staffRole === 'TEAM_MANAGER' && orlov?.number === 97,
    `regRole=${orlov?.regRole}`);
  check('запасной Захар №21: isMatchPlayer=true', zakhar?.isMatchPlayer === true && zakhar?.regRole === 'PLAYER');
  check('тренер (COACH, без номера): isMatchPlayer=false', coach?.isMatchPlayer === false);

  // ---------- 2. заявки: reps — REPRESENTATIVE, не PLAYER ----------
  const homeTeam = await prisma.team.findFirst({ where: { name: 'Смоук94-team-Хозяева' } });
  const repRegs = await prisma.registration.findMany({
    where: { teamId: homeTeam.id, seasonId: season.id, person: { lastName: { startsWith: 'Смоук94rep' } } },
    select: { role: true },
  });
  check('заявки reps созданы с ролью должности (REPRESENTATIVE, не PLAYER)',
    repRegs.length === 3 && repRegs.every((r) => r.role === 'REPRESENTATIVE'),
    `роли: ${[...new Set(repRegs.map((r) => r.role))].join('/')}`);
  const orlovReg = await prisma.registration.findFirst({
    where: { teamId: homeTeam.id, seasonId: season.id, person: { firstName: 'Орлов' } },
    select: { role: true, number: true },
  });
  check('заявка Орлова (с номером) — PLAYER («играющий сотрудник»)', orlovReg?.role === 'PLAYER' && orlovReg?.number === 97);

  // ---------- 3. статистика сезона (матч ещё COMPLETED): reps не «играли» ----------
  const stats = await import('../src/lib/engine/stats.ts');
  const rows = await stats.seasonPlayerStats(season.id);
  const statByName = (part) => rows.find((r) => r.name.startsWith(part));
  const repStat = rows.filter((r) => r.name.startsWith('Смоук94rep'));
  check('статистика: reps НЕ в таблице (не играли)', repStat.length === 0,
    repStat.length ? `остались: ${repStat.map((r) => r.name).join(', ')}` : '0 строк');
  check('статистика: игроки с номерами — по 1 матчу',
    (statByName('Смоук94игрок Одинцов')?.games ?? 0) === 1 && (statByName('Смоук94игрок Запасной')?.games ?? 0) === 1);
  check('статистика: играющий сотрудник Орлов — 1 матч', statByName('Смоук94игрок Орлов')?.games === 1);

  // ---------- 4. повторная подача состава из редактора ----------
  // матч завершён автокомплитом → пересохранение запрещено инвариантом
  // протокола; редактор тестируем на «возвращённом в работу» матче
  const reopen = await api(`/api/admin/matches/${matchId}`, { action: 'reset' });
  check('возврат матча в работу (супер-админ)', reopen.status === 200, `HTTP ${reopen.status}`);
  // редактор отправляет personIds всех, starters=11, номера — только
  // ненулевые, staffRoles — с должностями; reps НЕ должны получить номер
  const allRows = await prisma.lineupEntry.findMany({
    where: { matchId, teamId: homeTeam.id },
    select: { personId: true, isStarter: true, number: true, staffRole: true },
  });
  const resubmit = await api(`/api/admin/matches/${matchId}`, {
    action: 'lineup',
    teamId: homeTeam.id,
    personIds: allRows.map((r) => r.personId),
    starters: allRows.filter((r) => r.isStarter).map((r) => r.personId),
    numbers: allRows.filter((r) => r.number != null).map((r) => ({ personId: r.personId, number: r.number })),
    captainId: null,
    staffRoles: allRows.filter((r) => r.staffRole != null).map((r) => ({ personId: r.personId, role: r.staffRole })),
  });
  check('повторная подача состава (как из редактора)', resubmit.status === 200 && resubmit.json?.ok === true);
  const afterRows = await prisma.lineupEntry.findMany({
    where: { matchId, teamId: homeTeam.id, person: { lastName: { startsWith: 'Смоук94rep' } } },
    select: { isStarter: true, number: true, staffRole: true },
  });
  check('после пересохранения reps: номер null, не старт, должность на месте',
    afterRows.length === 3 && afterRows.every((r) => r.number === null && !r.isStarter && r.staffRole === 'REPRESENTATIVE'));

  // ---------- 5. публичная страница матча ----------
  const page = await fetch(`${API}/match/${matchId}`);
  const html = await page.text();
  check('страница матча отвечает 200', page.status === 200);
  check('RSC-пейлояд страницы содержит isMatchPlayer (DTO до клиента)', html.includes('isMatchPlayer'));

  await cleanup();
  console.log(`\nСМОУК v1.0.94: ${ok}/${ok + fail}`);
  if (fail > 0) process.exit(1);
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
