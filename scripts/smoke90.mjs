// Смоук v1.0.90 (feedback90 · «ФИО — Роль»):
//  1) дефолт НЕ «не включать»: должность без автомаппинга → специальность
//     создаётся автоматически, попадает в базу ролей и на карточку;
//  2) выбор существующей специальности c:<id> — прикрепляется, дубля нет;
//  3) «не включать» (roleCode "") — персона импортируется БЕЗ ролей;
//  4) персона штаба без системной роли создаётся без PLAYER-роли;
//  5) инвариант «судья ≠ игрок/представитель в одном чемпионате»:
//     заявка игроку-судье не создаётся; заявленный игрок судьёй в
//     бригаду не записывается; предупреждения в отчёте.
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
  check('GET /api/health', health.version === '1.0.90', `version ${health.version}`);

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

  // ---------- витрина ----------
  const cleanup = async () => {
    const leagues = await prisma.league.findMany({ where: { name: { startsWith: 'Смоук90' } } });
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
        await prisma.season.delete({ where: { id: s.id } });
      }
      await prisma.league.delete({ where: { id: l.id } });
    }
    for (const pref of ['Смоук90-team', 'Смоук90ref-team']) {
      const teams = await prisma.team.findMany({ where: { name: { startsWith: pref } } });
      for (const t of teams) {
        await prisma.registration.deleteMany({ where: { teamId: t.id } });
        await prisma.team.delete({ where: { id: t.id } });
      }
    }
    for (const pref of ['Смоук90', 'Смоук90ref']) {
      const persons = await prisma.person.findMany({ where: { lastName: { startsWith: pref } } });
      for (const p of persons) {
        await prisma.registration.deleteMany({ where: { personId: p.id } });
        await prisma.lineupEntry.deleteMany({ where: { personId: p.id } });
        await prisma.matchEvent.deleteMany({ where: { personId: p.id } });
        await prisma.matchOfficial.deleteMany({ where: { personId: p.id } });
        await prisma.person.delete({ where: { id: p.id } });
      }
    }
    await prisma.customRole.deleteMany({ where: { name: { startsWith: 'Смоук90' } } });
  };
  await cleanup();

  const league = await prisma.league.create({ data: { name: 'Смоук90 лига', format: 'F11', priority: 60 } });
  const season = await prisma.season.create({ data: { leagueId: league.id, name: 'Сезон 2026', startDate: new Date('2026-05-01'), isCurrent: true } });
  const stage = await prisma.stage.create({ data: { seasonId: season.id, name: 'Основной этап', type: 'ROUND_ROBIN' } });
  void stage;

  // ---------- 1–4: роли штаба ----------
  const proto = (matchId, officials, players = [], referees = []) => ({
    matchId,
    url: `https://rfs21.nagradion.ru/tournament45510/match/${matchId}`,
    fetchedAt: new Date().toISOString(),
    tournamentName: 'Смоук90 турнир',
    round: 1,
    kickoff: '2026-11-20T12:00:00+03:00',
    status: 'ended',
    statusRaw: 'end',
    score: { home: 0, away: 0 },
    stadium: { name: null, city: null, address: null },
    teams: {
      home: { name: 'Смоук90-team-Хозяева', city: null, kit: [], players, officials },
      away: { name: 'Смоук90-team-Гости', city: null, kit: [], players: [], officials: [] },
    },
    events: [],
    referees,
    warnings: [],
  });

  // 1) дефолт: «Президент» без roleCode → создаётся автоматически
  const imp1 = await api('/api/admin/import/nagradion', {
    mode: 'apply',
    protocol: proto(890101, [
      { fullName: 'Смоук90Президент Перс', role: 'Смоук90 Президент' }, // дефолт → создать
    ]),
    seasonId: season.id,
    dryRun: false,
  });
  const specA1 = imp1.json?.result?.actions?.find((a) => (a.message ?? '').includes('специальность'));
  check('дефолт «включать всех»: специальность создана автоматически', imp1.status === 200 && specA1?.status === 'created', `«${specA1?.message ?? '—'}»`);
  const roleRow = await prisma.customRole.findFirst({ where: { name: 'Смоук90 Президент' } });
  const persA = await prisma.person.findFirst({ where: { lastName: 'Смоук90Президент' } });
  check('новая персона штаба: без PLAYER, специальность на карточке',
    !!persA && persA.roles.length === 1 && persA.roles[0] === 'c:' + roleRow?.id && !persA.isReferee,
    `roles: [${persA?.roles.join(', ')}]`);
  const regsA = await prisma.registration.count({ where: { personId: persA?.id } });
  check('специальность заявки не создаёт', regsA === 0, `заявок: ${regsA}`);

  // 2) существующая специальность c:<id> — прикрепляется новому человеку
  const imp2 = await api('/api/admin/import/nagradion', {
    mode: 'apply',
    protocol: proto(890102, [
      { fullName: 'Смоук90Директор Дир', role: 'Смоук90 Президент', roleCode: 'c:' + roleRow?.id },
    ]),
    seasonId: season.id,
    dryRun: false,
  });
  const persB = await prisma.person.findFirst({ where: { lastName: 'Смоук90Директор' } });
  const specB = imp2.json?.result?.actions?.find((a) => (a.message ?? '').includes('специальность'));
  const rolesB = await prisma.customRole.count({ where: { name: 'Смоук90 Президент' } });
  check('выбор существующей c:<id>: прикреплена, дубля в каталоге нет',
    imp2.status === 200 && specB?.status === 'created' && rolesB === 1 && persB?.roles.includes('c:' + roleRow?.id),
    `«${specB?.message ?? '—'}», в каталоге: ${rolesB}`);

  // 3) «не включать» — персона без ролей
  const imp3 = await api('/api/admin/import/nagradion', {
    mode: 'apply',
    protocol: proto(890103, [
      { fullName: 'Смоук90Гость Гост', role: 'Смоук90 Директор по безопасности', roleCode: '' },
    ]),
    seasonId: season.id,
    dryRun: false,
  });
  const persC = await prisma.person.findFirst({ where: { lastName: 'Смоук90Гость' } });
  check('«не включать»: персона импортирована без ролей', imp3.status === 200 && !!persC && persC.roles.length === 0, `roles: [${persC?.roles.join(', ')}]`);

  // 4) повторный импорт дефолта — «уже есть», дубля нет
  const imp4 = await api('/api/admin/import/nagradion', {
    mode: 'apply',
    protocol: proto(890101, [{ fullName: 'Смоук90Президент Перс', role: 'Смоук90 Президент' }]),
    seasonId: season.id,
    dryRun: false,
  });
  const specA4 = imp4.json?.result?.actions?.find((a) => (a.message ?? '').includes('специальность'));
  const rolesA4 = await prisma.customRole.count({ where: { name: 'Смоук90 Президент' } });
  check('повторный импорт: «уже есть», дубля нет', imp4.status === 200 && specA4?.status === 'exists' && rolesA4 === 1, `«${specA4?.message ?? '—'}»`);

  // ---------- 5) инвариант судья ≠ игрок/представитель ----------
  // 5а) судья (REFEREE на карточке) в составе игроков → заявка не создаётся
  // (ФИО протокола «Смоук90ref Судья Судьячук» = lastName/firstName/middleName)
  const refPerson = await prisma.person.create({ data: { lastName: 'Смоук90ref', firstName: 'Судья', middleName: 'Судьячук', roles: ['REFEREE'], isReferee: true } });
  const imp5 = await api('/api/admin/import/nagradion', {
    mode: 'apply',
    protocol: proto(890105, [], [{ name: 'Смоук90ref Судья Судьячук', bench: 1, captain: false, goalkeeper: false, lineupEvents: [] }]),
    seasonId: season.id,
    dryRun: false,
  });
  const refReg = await prisma.registration.count({ where: { personId: refPerson.id } });
  const refWarn = (imp5.json?.result?.warnings ?? []).find((w) => w.code === 'REFEREE_CONFLICT');
  check('инвариант: судье-игроку заявка НЕ создана + предупреждение',
    imp5.status === 200 && refReg === 0 && !!refWarn, `«${refWarn?.message?.slice(0, 70) ?? '—'}…»`);

  // 5б) заявленный игрок в судейской бригаде → в бригату не записан
  const playerPerson = await prisma.person.create({ data: { lastName: 'Смоук90ref', firstName: 'Игрок', middleName: 'Игроков', roles: ['PLAYER'] } });
  const teamHost = await prisma.team.findFirst({ where: { name: 'Смоук90-team-Хозяева' } });
  await prisma.registration.create({ data: { personId: playerPerson.id, teamId: teamHost?.id ?? '', seasonId: season.id, startDate: new Date('2026-05-01'), role: 'PLAYER' } });
  const imp6 = await api('/api/admin/import/nagradion', {
    mode: 'apply',
    protocol: proto(890106, [], [], [{ fullName: 'Смоук90ref Игрок Игроков', role: 'Главный судья' }]),
    seasonId: season.id,
    dryRun: false,
  });
  const asRefOfficial = await prisma.matchOfficial.count({
    where: { personId: playerPerson.id, match: { stage: { seasonId: season.id } } },
  });
  const playWarn = (imp6.json?.result?.warnings ?? []).find((w) => w.code === 'REFEREE_CONFLICT');
  check('инвариант: заявленный игрок в бригаду НЕ записан + предупреждение',
    imp6.status === 200 && asRefOfficial === 0 && !!playWarn, `«${playWarn?.message?.slice(0, 70) ?? '—'}…»`);

  // 5в) контроль: настоящий судья записывается в бригаду как раньше
  const imp7 = await api('/api/admin/import/nagradion', {
    mode: 'apply',
    protocol: proto(890107, [], [], [{ fullName: 'Смоук90ref Судья Судьячук', role: 'Главный судья' }]),
    seasonId: season.id,
    dryRun: false,
  });
  const refOfficial = await prisma.matchOfficial.count({
    where: { personId: refPerson.id, match: { stage: { seasonId: season.id } } },
  });
  check('контроль: настоящий судья в бригаде', imp7.status === 200 && refOfficial >= 1, `записей: ${refOfficial}`);

  await cleanup();
  console.log(`\nСМОУК v1.0.90: ${ok}/${ok + fail}`);
  if (fail > 0) process.exit(1);
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
