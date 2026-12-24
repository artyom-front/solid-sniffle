// Смоук v1.0.91 (feedback91 · матч 3917645):
//  1) «Официальный представитель» — системная роль: автомаппинг из должности
//     источника, запись в протокол (lineupEntry.staffRole) и заявку сезона;
//     «Представитель команды/клуба/представитель» — тот же маппинг;
//  2) тёзки без даты рождения и истории различимы — у кандидатов есть
//     createdAt («заведён …») в suggest-превью.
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
  check('GET /api/health', health.version === '1.0.91', `version ${health.version}`);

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
    const leagues = await prisma.league.findMany({ where: { name: { startsWith: 'Смоук91' } } });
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
    for (const pref of ['Смоук91-team', 'Смоук91тезка']) {
      const teams = await prisma.team.findMany({ where: { name: { startsWith: pref } } });
      for (const t of teams) {
 
        await prisma.lineupEntry.deleteMany({ where: { teamId: t.id } });
        await prisma.registration.deleteMany({ where: { teamId: t.id } });
        await prisma.team.delete({ where: { id: t.id } });
      }
    }
    for (const pref of ['Смоук91', 'Смоук91тезка']) {
      const persons = await prisma.person.findMany({ where: { lastName: { startsWith: pref } } });
      for (const p of persons) {
        await prisma.registration.deleteMany({ where: { personId: p.id } });
        await prisma.lineupEntry.deleteMany({ where: { personId: p.id } });
        await prisma.matchEvent.deleteMany({ where: { personId: p.id } });
        await prisma.matchOfficial.deleteMany({ where: { personId: p.id } });
        await prisma.person.delete({ where: { id: p.id } });
      }
    }
    await prisma.customRole.deleteMany({ where: { name: { startsWith: 'Смоук91' } } });
  };
  await cleanup();

  const league = await prisma.league.create({ data: { name: 'Смоук91 лига', format: 'F11', priority: 60 } });
  const season = await prisma.season.create({ data: { leagueId: league.id, name: 'Сезон 2026', startDate: new Date('2026-05-01'), isCurrent: true } });
  await prisma.stage.create({ data: { seasonId: season.id, name: 'Основной этап', type: 'ROUND_ROBIN' } });

  const proto = (matchId, officials) => ({
    matchId,
    url: `https://rfs21.nagradion.ru/tournament45510/match/${matchId}`,
    fetchedAt: new Date().toISOString(),
    tournamentName: 'Смоук91 турнир',
    round: 1,
    kickoff: '2026-11-20T12:00:00+03:00',
    status: 'ended',
    statusRaw: 'end',
    score: { home: 0, away: 0 },
    stadium: { name: null, city: null, address: null },
    teams: {
      home: { name: 'Смоук91-team-Хозяева', city: null, kit: [], players: [], officials },
      away: { name: 'Смоук91-team-Гости', city: null, kit: [], players: [], officials: [] },
    },
    events: [],
    referees: [],
    warnings: [],
  });

  // 1) «Официальный представитель» без ручного выбора роли → системная роль
  // (имена различаются фамилией+именем: одно и то же lastName+firstName у двух
  // людей — это ОДИН профиль по правилам сопоставления, дедуп молчит)
  const imp = await api('/api/admin/import/nagradion', {
    mode: 'apply',
    protocol: proto(91101, [
      { fullName: 'Смоук91rep Первый Первый', role: 'Официальный представитель' },
      { fullName: 'Смоук91rep Второй Второй', role: 'Представитель команды' },
      { fullName: 'Смоук91rep Тренер Тренерович', role: 'Главный тренер' },
    ]),
    seasonId: season.id,
    dryRun: false,
  });
  check('импорт с «Официальным представителем» прошёл', imp.status === 200 && imp.json?.ok === true,
    `предупреждений: ${imp.json?.result?.warnings?.length ?? '—'}`);
  const staff = await prisma.lineupEntry.findMany({
    where: { staffRole: { not: null }, match: { stage: { seasonId: season.id } } },
    include: { person: true },
  });
  const repEntries = staff.filter((s) => s.staffRole === 'REPRESENTATIVE');
  check('штаб в протоколе матча: REPRESENTATIVE записан (не пустой)',
    repEntries.length === 2, `${repEntries.length} из ${staff.length}: ${staff.map((s) => `${s.person.lastName}=${s.staffRole}`).join(', ')}`);
  const repRegs = await prisma.registration.findMany({
    where: { seasonId: season.id, role: 'REPRESENTATIVE' },
  });
  check('заявки сезона: REPRESENTATIVE созданы', repRegs.length === 2, `заявок: ${repRegs.length}`);
  const coachEntry = staff.find((s) => s.staffRole === 'COACH');
  check('контроль: «Главный тренер» → COACH как раньше', !!coachEntry);

  // персона представителя не получила лишних специальностей
  const repPerson = repEntries[0]?.person;
  check('карточка представителя без клубных должностей', repPerson?.roles.length === 1 && repPerson.roles[0] === 'REPRESENTATIVE',
    `roles: [${repPerson?.roles.join(', ')}]`);

  // 2) тёзки: createdAt в кандидатах suggest-превью (bun-импорт модуля)
  try {
    const { suggestNagradionMerges } = await import('../src/lib/nagradion/apply.ts');
    await prisma.person.create({ data: { lastName: 'Смоук91тезка', firstName: 'Один', roles: [] } });
    await prisma.person.create({ data: { lastName: 'Смоук91тезка', firstName: 'Один', roles: [] } });
    const suggestions = await suggestNagradionMerges(proto(91102, [
      { fullName: 'Смоук91тезка Один', role: 'Администратор команды' },
    ]));
    const cand = suggestions?.[0]?.candidates ?? [];
    check('тёзки: в превью два кандидата с датой заведения',
      cand.length === 2 && cand.every((c) => !!c.createdAt),
      cand.map((c) => `${c.name}: ${c.createdAt?.slice(0, 10) ?? 'нет даты'}`).join(' | '));
  } catch (e) {
    check('тёзки: прямой импорт модуля недоступен — проверка пропущена', false, String(e).slice(0, 60));
  }

  await cleanup();
  console.log(`\nСМОУК v1.0.91: ${ok}/${ok + fail}`);
  if (fail > 0) process.exit(1);
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
