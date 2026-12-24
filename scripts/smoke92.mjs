// Смоук v1.0.92 (feedback92 · матч ФК Локомотив — «протокол без штаба»):
//  1) КАЖДАЯ строка штаба пишет персону в протокол матча: «Президент» и
//     «Вице-президент» (специальности каталога «c:<id>») — в LineupEntry,
//     а не только на карточку; «Официальный представитель» (REPRESENTATIVE)
//     и «Главный тренер» (COACH) — как раньше;
//  2) доп-эффекты на месте: заявки сезона — только системным ролям (2),
//     специальности — на карточку персоны;
//  3) повторный импорт того же матча не дублирует штаб (перезапись);
//  4) ручной редактор протокола принимает c:<id> в staffRoles (API lineup).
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
  check('GET /api/health', health.version === '1.0.92', `version ${health.version}`);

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
    const leagues = await prisma.league.findMany({ where: { name: { startsWith: 'Смоук92' } } });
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
    for (const pref of ['Смоук92-team']) {
      const teams = await prisma.team.findMany({ where: { name: { startsWith: pref } } });
      for (const t of teams) {
        await prisma.lineupEntry.deleteMany({ where: { teamId: t.id } });
        await prisma.registration.deleteMany({ where: { teamId: t.id } });
        await prisma.team.delete({ where: { id: t.id } });
      }
    }
    const persons = await prisma.person.findMany({ where: { lastName: { startsWith: 'Смоук92' } } });
    for (const p of persons) {
      await prisma.registration.deleteMany({ where: { personId: p.id } });
      await prisma.lineupEntry.deleteMany({ where: { personId: p.id } });
      await prisma.matchEvent.deleteMany({ where: { personId: p.id } });
      await prisma.matchOfficial.deleteMany({ where: { personId: p.id } });
      await prisma.person.delete({ where: { id: p.id } });
    }
    await prisma.customRole.deleteMany({ where: { name: { startsWith: 'Смоук92' } } });
  };
  await cleanup();

  const league = await prisma.league.create({ data: { name: 'Смоук92 лига', format: 'F11', priority: 60 } });
  const season = await prisma.season.create({ data: { leagueId: league.id, name: 'Сезон 2026', startDate: new Date('2026-05-01'), isCurrent: true } });
  await prisma.stage.create({ data: { seasonId: season.id, name: 'Основной этап', type: 'ROUND_ROBIN' } });

  // ШТАБ «как у Локомотива»: клубные должности + системные роли вперемешку
  const officials = () => [
    { fullName: 'Смоук92штаб Президент Президентович', role: 'Президент' },
    { fullName: 'Смоук92штаб Вице Вицеевич', role: 'Вице-президент' },
    { fullName: 'Смоук92штаб Представитель Представимович', role: 'Официальный представитель' },
    { fullName: 'Смоук92штаб Тренер Тренерович', role: 'Главный тренер' },
  ];
  const proto = () => ({
    matchId: 92101,
    url: 'https://rfs21.nagradion.ru/tournament45510/match/92101',
    fetchedAt: new Date().toISOString(),
    tournamentName: 'Смоук92 турнир',
    round: 1,
    kickoff: '2026-11-20T12:00:00+03:00',
    status: 'ended',
    statusRaw: 'end',
    score: { home: 0, away: 0 },
    stadium: { name: null, city: null, address: null },
    teams: {
      home: { name: 'Смоук92-team-Хозяева', city: null, kit: [], players: [], officials: officials() },
      away: { name: 'Смоук92-team-Гости', city: null, kit: [], players: [], officials: [] },
    },
    events: [],
    referees: [],
    warnings: [],
  });

  // 1) импорт: все 4 строки штаба — в протокол матча (autoComplete: false —
  // матч остаётся в работе: дальше проверяем перезапись и ручной редактор)
  const imp = await api('/api/admin/import/nagradion', {
    mode: 'apply',
    protocol: proto(),
    seasonId: season.id,
    dryRun: false,
    autoComplete: false,
  });
  check('импорт со смешанным штабом прошёл', imp.status === 200 && imp.json?.ok === true,
    `предупреждений: ${imp.json?.result?.warnings?.length ?? '—'}`);
  const matchId = imp.json?.result?.match?.id;
  check('матч создан', !!matchId);

  const staff = await prisma.lineupEntry.findMany({ where: { matchId, staffRole: { not: null } }, include: { person: true } });
  const byCode = (pref) => staff.filter((s) => s.staffRole.startsWith(pref));
  check('штаб в протоколе: ВСЕ 4 строки (не пустой)', staff.length === 4,
    staff.map((s) => `${s.person.lastName}=${s.staffRole}`).join(', '));
  check('«Президент» и «Вице-президент» — специальностями c:<id>', byCode('c:').length === 2,
    byCode('c:').map((s) => s.staffRole.slice(0, 6)).join(', '));
  check('«Официальный представитель» → REPRESENTATIVE', staff.some((s) => s.staffRole === 'REPRESENTATIVE'));
  check('«Главный тренер» → COACH', staff.some((s) => s.staffRole === 'COACH'));

  // 2) доп-эффекты: заявки — только системным, специальности — на карточку
  const regs = await prisma.registration.findMany({ where: { seasonId: season.id } });
  check('заявки сезона: только системным ролям (REPRESENTATIVE + COACH)',
    regs.length === 2 && regs.some((r) => r.role === 'REPRESENTATIVE') && regs.some((r) => r.role === 'COACH'),
    `заявок: ${regs.length} (${regs.map((r) => r.role).join(', ')})`);
  const president = staff.find((s) => s.staffRole.startsWith('c:') && s.person.firstName.includes('Президент'));
  check('карточка «Президента» получила специальность c:<id>',
    (president?.person.roles ?? []).some((r) => r.startsWith('c:')),
    `roles: [${president?.person.roles.join(', ')}]`);
  const presRoles = await prisma.customRole.findMany({ where: { name: 'Президент' } });
  check('«Президент» есть в каталоге ролей', presRoles.length === 1);

  // 3) повторный импорт (идемпотентность): штаб не дублируется
  const imp2 = await api('/api/admin/import/nagradion', {
    mode: 'apply',
    protocol: proto(),
    seasonId: season.id,
    dryRun: false,
    autoComplete: false,
  });
  check('повторный импорт прошёл (матч обновлён, не создан)', imp2.status === 200 && imp2.json?.ok === true && imp2.json?.result?.match?.mode === 'update');
  const staff2 = await prisma.lineupEntry.findMany({ where: { matchId: imp2.json?.result?.match?.id, staffRole: { not: null } } });
  check('повторный импорт: штаб перезаписан, не задвоен', staff2.length === 4, `строк: ${staff2.length}`);

  // 4) ручной редактор протокола принимает c:<id> (API lineup): подаём
  // состав из заявленного тренера с должностью-специальностью «Президент»
  const cCode = byCode('c:')[0]?.staffRole;
  const trainer = staff.find((s) => s.staffRole === 'COACH');
  if (matchId && cCode && trainer) {
    const line = await api(`/api/admin/matches/${matchId}`, {
      action: 'lineup',
      teamId: trainer.teamId,
      personIds: [trainer.personId],
      starters: [],
      numbers: [],
      captainId: null,
      staffRoles: [{ personId: trainer.personId, role: cCode }],
    });
    check('редактор протокола: c:<id> принимается (не откатывается к системным)', line.status === 200,
      line.status === 200 ? '' : JSON.stringify(line.json).slice(0, 80));
  } else {
    check('редактор протокола: нет данных для проверки', false);
  }

  await cleanup();
  console.log(`\nСМОУК v1.0.92: ${ok}/${ok + fail}`);
  if (fail > 0) process.exit(1);
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
