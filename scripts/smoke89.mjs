// Смоук v1.0.89 (feedback89):
//  1) misplacedTeams — заявка в Чемпионате + матч в Первенстве → сканер
//     v1.0.88 говорил «замечаний нет», v1.0.89 находит и снимает;
//  2) idleTeams — заявка + 0 матчей при идущем сезоне → находка;
//  3) специальность штаба: «Президент клуба» без roleCode — персона
//     создаётся, специальность пишется в каталог и на карточку,
//     повторный импорт не дублирует;
//  4) изоляция данных: гол в КУБКЕ не попадает в бомбардиры
//     Чемпионата (общие команда и игрок в двух лигах);
//  5) регресс v1.0.88: 409 на ручную заявку в чужую лигу.
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
const API = 'http://localhost:3000';

async function main() {
  let ok = 0, fail = 0;
  const check = (name, cond, extra = '') => {
    if (cond) { ok++; console.log(`  ✓ ${name}${extra ? ' — ' + extra : ''}`); }
    else { fail++; console.log(`  ✗ ${name}${extra ? ' — ' + extra : ''}`); }
  };

  const health = await (await fetch(API + '/api/health')).json();
  check('GET /api/health', health.version === '1.0.89', `version ${health.version}`);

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

  // ---------- витрина: две лиги ----------
  const MARK = 'smoke89';
  const cleanup = async () => {
    const leagues = await prisma.league.findMany({ where: { name: { startsWith: `Смоук89` } } });
    for (const l of leagues) {
      const seasons = await prisma.season.findMany({ where: { leagueId: l.id }, select: { id: true } });
      for (const s of seasons) {
        const stages = await prisma.stage.findMany({ where: { seasonId: s.id }, select: { id: true } });
        for (const st of stages) {
          const ms = await prisma.match.findMany({ where: { stageId: st.id }, select: { id: true } });
          for (const m of ms) {
            await prisma.lineupEntry.deleteMany({ where: { matchId: m.id } });
            await prisma.matchEvent.deleteMany({ where: { matchId: m.id } });
            await prisma.matchOfficial.deleteMany({ where: { matchId: m.id } });
            await prisma.match.delete({ where: { id: m.id } });
          }
          await prisma.stage.delete({ where: { id: st.id } });
        }
        await prisma.registration.deleteMany({ where: { seasonId: s.id } });
        await prisma.suspension.deleteMany({ where: { seasonId: s.id } });
        await prisma.season.delete({ where: { id: s.id } });
      }
      await prisma.league.delete({ where: { id: l.id } });
    }
    const teams = await prisma.team.findMany({ where: { name: { startsWith: MARK } } });
    for (const t of teams) {
      await prisma.registration.deleteMany({ where: { teamId: t.id } });
      await prisma.team.delete({ where: { id: t.id } });
    }
    const persons = await prisma.person.findMany({ where: { lastName: { startsWith: 'Смоук89' } } });
    for (const p of persons) {
      await prisma.registration.deleteMany({ where: { personId: p.id } });
      await prisma.suspension.deleteMany({ where: { personId: p.id } });
      await prisma.lineupEntry.deleteMany({ where: { personId: p.id } });
      await prisma.matchEvent.deleteMany({ where: { personId: p.id } });
      await prisma.person.delete({ where: { id: p.id } });
    }
    await prisma.customRole.deleteMany({ where: { name: { startsWith: 'Смоук89' } } });
  };
  await cleanup();

  const mkLeague = async (n) => prisma.league.create({ data: { name: `Смоук89 ${n}`, format: 'F11', priority: 60 } });
  const mkSeason = async (leagueId) => prisma.season.create({ data: { leagueId, name: 'Сезон 2026', startDate: new Date('2026-05-01'), isCurrent: true } });
  const mkStage = async (seasonId) => prisma.stage.create({ data: { seasonId, name: 'Основной этап', type: 'ROUND_ROBIN' } });
  const mkTeam = async (n) => prisma.team.create({ data: { name: `${MARK} ${n}` } });
  const mkPerson = async (ln, fn = 'Игрок') => prisma.person.create({ data: { lastName: `Смоук89${ln}`, firstName: fn, roles: ['PLAYER'] } });
  const standings = (sid) => fetch(API + `/api/public/standings?seasonId=${sid}`).then((r) => r.json()).then((j) => j.standings ?? []);

  // ============================================================
  // 1-2) misplaced + idle: сканер ловит расклады «замечаний нет»
  // ============================================================
  const champ = await mkLeague('Чемпионат');
  const perv = await mkLeague('Первенство');
  const sA = await mkSeason(champ.id);
  const sB = await mkSeason(perv.id);
  const stA = await mkStage(sA.id);
  const stB = await mkStage(sB.id);
  // играющие команды Чемпионата (матч завершён — сезон идёт)
  const tMain1 = await mkTeam('Спарта');
  const tMain2 = await mkTeam('Орёл');
  await prisma.match.create({
    data: { stageId: stA.id, round: 1, kickoff: new Date('2026-10-01'), status: 'COMPLETED', homeTeamId: tMain1.id, awayTeamId: tMain2.id, homeScore: 2, awayScore: 1 },
  });
  // misplaced: заявка в A, матч в B (расклад прода «Чебоксары-2»)
  const tMis = await mkTeam('Чебоксары-М');
  const pMis = await mkPerson('М');
  await prisma.registration.create({ data: { personId: pMis.id, teamId: tMis.id, seasonId: sA.id, startDate: new Date('2026-05-01'), role: 'PLAYER' } });
  const tOther = await mkTeam('СоперникМ');
  await prisma.match.create({ data: { stageId: stB.id, round: 1, kickoff: new Date('2026-11-01'), status: 'SCHEDULED', homeTeamId: tMis.id, awayTeamId: tOther.id } });
  // idle: заявка в A, матчей нигде нет
  const tIdle = await mkTeam('Айдил');
  const pIdle = await mkPerson('И');
  await prisma.registration.create({ data: { personId: pIdle.id, teamId: tIdle.id, seasonId: sA.id, startDate: new Date('2026-05-01'), role: 'PLAYER' } });

  let stA0 = await standings(sA.id);
  check('инцидент: в таблице Чемпионата 4 команды (2 игрока + misplaced + idle)', stA0.length === 4, `команд: ${stA0.length}`);
  const rep = await api(`/api/admin/integrity?seasonId=${sA.id}`, undefined, 'GET');
  const mis = rep.json?.misplacedTeams?.find((t) => t.teamId === tMis.id);
  check('integrity v2: misplaced-команда найдена (заявка здесь, матч в Первенстве)',
    !!mis && mis.otherLeagues?.[0]?.matches === 1 && (mis.otherLeagues?.[0]?.leagueName ?? '').includes('Первенство'),
    `лиг-с-матчами: ${mis?.otherLeagues?.length ?? 0}`);
  const idle = rep.json?.idleTeams?.find((t) => t.teamId === tIdle.id);
  check('integrity v2: idle-команда найдена (заявка + 0 матчей)', !!idle, `idle: ${rep.json?.idleTeams?.length ?? 0}`);
  const rmMis = await api('/api/admin/integrity', { action: 'removeTeamFromSeason', teamId: tMis.id, seasonId: sA.id });
  const rmIdle = await api('/api/admin/integrity', { action: 'removeTeamFromSeason', teamId: tIdle.id, seasonId: sA.id });
  stA0 = await standings(sA.id);
  check('снятие заявок: таблица Чемпионата вернулась к 2 командам', rmMis.status === 200 && rmIdle.status === 200 && stA0.length === 2,
    `команд: ${stA0.length}`);

  // ============================================================
  // 3) специальность штаба: «Президент» без roleCode
  // ============================================================
  const protocol = (matchId, homeName, awayName, officials) => ({
    matchId,
    url: `https://rfs21.nagradion.ru/tournament45510/match/${matchId}`,
    fetchedAt: new Date().toISOString(),
    tournamentName: `Смоук89 турнир`,
    round: 1,
    kickoff: '2026-11-20T12:00:00+03:00',
    status: 'ended',
    statusRaw: 'end',
    score: { home: 1, away: 1 },
    stadium: { name: null, city: null, address: null },
    teams: {
      home: { name: homeName, city: null, kit: [], players: [], officials },
      away: { name: awayName, city: null, kit: [], players: [], officials: [] },
    },
    events: [],
    referees: [],
    warnings: [],
  });
  const staffName = 'Смоук89Президент Президент';
  const imp1 = await api('/api/admin/import/nagradion', {
    mode: 'apply',
    protocol: protocol(890001, `${MARK} Президент-Юнайтед`, `${MARK} Клуб-Сосед`, [{ fullName: staffName, role: 'Смоук89 Президент клуба' }]),
    seasonId: sA.id,
    dryRun: false,
  });
  const specAction = imp1.json?.result?.actions?.find((a) => a.kind === 'person' && a.name === staffName && (a.message ?? '').includes('специальность'));
  check('штаб без roleCode: персона + специальность записаны', imp1.status === 200 && !!specAction && specAction.status === 'created',
    `«${specAction?.message ?? '—'}»`);
  const customRoles = await prisma.customRole.findMany({ where: { name: 'Смоук89 Президент клуба' } });
  const pers = await prisma.person.findFirst({ where: { lastName: 'Смоук89Президент' } });
  check('специальность в каталоге (1 шт) и на карточке персоны', customRoles.length === 1 && !!pers && pers.roles.includes('c:' + customRoles[0].id),
    `роль: ${pers?.roles.find((r) => r.startsWith('c:')) ?? 'нет'}`);
  const imp2 = await api('/api/admin/import/nagradion', {
    mode: 'apply',
    protocol: protocol(890001, `${MARK} Президент-Юнайтед`, `${MARK} Клуб-Сосед`, [{ fullName: staffName, role: 'Смоук89 Президент клуба' }]),
    seasonId: sA.id,
    dryRun: false,
  });
  const customRoles2 = await prisma.customRole.count({ where: { name: 'Смоук89 Президент клуба' } });
  const specAction2 = imp2.json?.result?.actions?.find((a) => a.kind === 'person' && a.name === staffName && (a.message ?? '').includes('специальность'));
  check('повторный импорт: дубля специальности нет («уже есть»)', imp2.status === 200 && customRoles2 === 1 && specAction2?.status === 'exists',
    `«${specAction2?.message ?? '—'}»`);

  // ============================================================
  // 4) изоляция: гол в КУБКЕ не попадает в бомбардиры Чемпионата
  // ============================================================
  const cup = await mkLeague('Кубок');
  const sC = await mkSeason(cup.id);
  const stC = await mkStage(sC.id);
  const tShared = await mkTeam('Смесь'); // одна команда в двух лигах — легитимно
  const tCupRival = await mkTeam('КубокСопер');
  const pShared = await mkPerson('Ш');
  await Promise.all([
    prisma.registration.create({ data: { personId: pShared.id, teamId: tShared.id, seasonId: sC.id, startDate: new Date('2026-05-01'), role: 'PLAYER' } }),
    prisma.registration.create({ data: { personId: pShared.id, teamId: tShared.id, seasonId: sA.id, startDate: new Date('2026-05-01'), role: 'PLAYER' } }),
    prisma.registration.create({ data: { personId: pShared.id, teamId: tCupRival.id, seasonId: sC.id, startDate: new Date('2026-05-01'), role: 'PLAYER' } }),
  ]);
  const cupMatch = await prisma.match.create({
    data: { stageId: stC.id, round: 1, kickoff: new Date('2026-10-10'), status: 'COMPLETED', homeTeamId: tShared.id, awayTeamId: tCupRival.id, homeScore: 3, awayScore: 0 },
  });
  await prisma.lineupEntry.create({ data: { matchId: cupMatch.id, teamId: tShared.id, personId: pShared.id, isStarter: true, isCaptain: false, number: 9 } });
  await prisma.matchEvent.create({ data: { matchId: cupMatch.id, minute: 25, type: 'GOAL', personId: pShared.id, teamId: tShared.id, assistPersonId: null } });
  const champMatch = await prisma.match.create({
    data: { stageId: stA.id, round: 2, kickoff: new Date('2026-10-20'), status: 'COMPLETED', homeTeamId: tShared.id, awayTeamId: tMain1.id, homeScore: 1, awayScore: 1 },
  });
  await prisma.lineupEntry.create({ data: { matchId: champMatch.id, teamId: tShared.id, personId: pShared.id, isStarter: true, isCaptain: false, number: 9 } });

  const scorers = (sid) => fetch(API + `/api/public/scorers?seasonId=${sid}`).then((r) => r.json()).then((j) => j.scorers ?? []);
  const cupScorers = await scorers(sC.id);
  const champScorers = await scorers(sA.id);
  const inCup = cupScorers.some((s) => s.personId === pShared.id && s.goals === 1);
  const inChamp = champScorers.some((s) => s.personId === pShared.id);
  check('изоляция: гол кубка — в бомбардирах КУБКА', inCup, `у бомбардира: ${cupScorers.find((s) => s.personId === pShared.id)?.goals ?? 0} гол(а)`);
  check('изоляция: в бомбардирах ЧЕМПИОНАТА гола кубка НЕТ', !inChamp, `записей с игроком: ${champScorers.filter((s) => s.personId === pShared.id).length}`);
  const stC0 = await standings(sC.id);
  const stA1 = await standings(sA.id);
  // чемпионат: tMain1, tMain2, tShared + 2 команды из наградион-импорта = 5;
  // кубок: tShared, tCupRival = 2. Изоляция = нет ПОСТОРОННИХ команд в таблицах.
  const champIds = new Set(stA1.map((r) => r.teamId));
  const cupIds = new Set(stC0.map((r) => r.teamId));
  check('изоляция: таблицы независимы (кубок 2, чемпионат 5, без посторонних)',
    stC0.length === 2 && stA1.length === 5 && !cupIds.has(tMain1.id) && !champIds.has(tCupRival.id),
    `кубок: ${stC0.length}, чемпионат: ${stA1.length}`);
  // целостность не флагует легитимную двойную команду (играет в обеих лигах)
  const repCup = await api(`/api/admin/integrity?seasonId=${sC.id}`, undefined, 'GET');
  check('легитимный кросс-лига (матчи в обеих): сканер не флагует', !(repCup.json?.misplacedTeams ?? []).some((t) => t.teamId === tShared.id),
    `misplaced в кубке: ${(repCup.json?.misplacedTeams ?? []).length}`);

  // ---------- 5) регресс v1.0.88: 409 на чужую заявку ----------
  const p89 = await mkPerson('Р');
  const reg409 = await api('/api/admin/registrations', { personId: p89.id, teamId: tShared.id, seasonId: sA.id, role: 'PLAYER' });
  check('регресс: 409 на заявку в чужую лигу остался', reg409.status === 409, `HTTP ${reg409.status}`);

  await cleanup();
  console.log(`\nСМОУК v1.0.89: ${ok}/${ok + fail}`);
  if (fail > 0) process.exit(1);
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
