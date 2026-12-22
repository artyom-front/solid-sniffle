// Смоук v1.0.88: живой прогон по dev-серверу.
// Часть 1 — регрессия (health/страницы/public API), как в smoke87.
// Часть 2 — E2E кейс feedback88 «ФК Чебоксары-2 в чужой таблице»:
//   • воспроизведение: заявка команды в сезоне ДРУГОЙ лиги → команда
//     появляется в таблице лиги (9-я команда при 8 заявленных);
//   • GET /api/admin/integrity — находит «заявлена в двух лигах»;
//   • POST removeTeamFromSeason — заявки сняты, команда ушла из таблицы;
//   • импорт Наградиона в сезон, где команда не играет, но активна в
//     другой лиге → предупреждение TEAM_FOREIGN_LEAGUE + foreignMatches;
//   • защита при записи: 409 на ручную заявку без force (force проходит),
//     409 на массовый импорт заявки (CSV) в чужую лигу.
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
const API = 'http://localhost:3000';

async function main() {
  let ok = 0, fail = 0;
  const check = (name, cond, extra = '') => {
    if (cond) { ok++; console.log(`  ✓ ${name}${extra ? ' — ' + extra : ''}`); }
    else { fail++; console.log(`  ✗ ${name}${extra ? ' — ' + extra : ''}`); }
  };

  // ---------- Часть 1: здоровье и страницы ----------
  const health = await (await fetch(API + '/api/health')).json();
  check('GET /api/health', health.version === '1.0.88', `version ${health.version}`);
  const anyMatch = await prisma.match.findFirst();
  const anyTeam = await prisma.team.findFirst();
  for (const [path, name] of [['/', 'главная'], [`/team/${anyTeam.id}`, 'команда'], [`/match/${anyMatch.id}`, 'матч']]) {
    const res = await fetch(API + path);
    check(`страница ${name}`, res.status === 200, `HTTP ${res.status}`);
  }

  // ---------- Логин ----------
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
  check('логин админа', login.status === 200 && !!login.json?.id, `HTTP ${login.status}`);

  // ---------- Витрина сценария: две лиги, команда в одной ----------
  const MARK = 'smoke88';
  const cleanup = async () => {
    const leagues = await prisma.league.findMany({ where: { name: { startsWith: `Смоук88` } } });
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
    await prisma.person.deleteMany({ where: { AND: [{ lastName: 'Смоук88' }] } });
  };
  await cleanup();

  const leagueA = await prisma.league.create({ data: { name: `Смоук88 Чемпионат ${MARK}`, format: 'F11', priority: 50 } });
  const leagueB = await prisma.league.create({ data: { name: `Смоук88 Первенство ${MARK}`, format: 'F11', priority: 51 } });
  const seasonA = await prisma.season.create({ data: { leagueId: leagueA.id, name: 'Сезон 2026', startDate: new Date('2026-05-01'), isCurrent: true } });
  const seasonB = await prisma.season.create({ data: { leagueId: leagueB.id, name: 'Сезон 2026', startDate: new Date('2026-05-01'), isCurrent: true } });
  await prisma.stage.create({ data: { seasonId: seasonA.id, name: 'Основной этап', type: 'ROUND_ROBIN' } });
  // «родная» лига команды — Первенство (B)
  const team = await prisma.team.create({ data: { name: `${MARK} Чебоксары-2` } });
  const person = await prisma.person.create({ data: { lastName: 'Смоук88', firstName: 'Игрок', roles: ['PLAYER'] } });
  await prisma.registration.create({ data: { personId: person.id, teamId: team.id, seasonId: seasonB.id, startDate: new Date('2026-05-01'), role: 'PLAYER' } });
  const standings = (sid) => fetch(API + `/api/public/standings?seasonId=${sid}`).then((r) => r.json()).then((j) => j.standings ?? []);

  // 1. ВОСПРОИЗВЕДЕНИЕ: заявка в чужую лигу A → команда в таблице A
  let stA = await standings(seasonA.id);
  check('до инцидента: в Чемпионате 0 команд', stA.length === 0, `команд: ${stA.length}`);
  await prisma.registration.create({ data: { personId: person.id, teamId: team.id, seasonId: seasonA.id, startDate: new Date(), role: 'PLAYER' } });
  stA = await standings(seasonA.id);
  check('инцидент: чужая заявка привела команду в таблицу', stA.length === 1 && stA[0].teamName.includes('Чебоксары-2'),
    `команд в таблице: ${stA.length}`);

  // 2. Сканер целостности: находит «заявлена в двух лигах»
  const rep = await api(`/api/admin/integrity?seasonId=${seasonA.id}`, undefined, 'GET');
  const dbl = rep.json?.doubleRegistrations?.find((d) => d.teamId === team.id);
  check('integrity: команда найдена в двух лигах', rep.status === 200 && !!dbl && dbl.otherLeagues?.[0]?.leagueName.includes('Первенство'),
    `${dbl?.otherLeagues?.length ?? 0} чужих лиг`);

  // 3. Снять заявку с сезона → команда ушла из таблицы
  const rm = await api('/api/admin/integrity', { action: 'removeTeamFromSeason', teamId: team.id, seasonId: seasonA.id });
  stA = await standings(seasonA.id);
  check('снятие заявки: команда ушла из таблицы', rm.status === 200 && rm.json?.removed === 1 && stA.length === 0,
    `удалено заявок: ${rm.json?.removed}, команд: ${stA.length}`);

  // 4. Чужой матч: импорт в сезон A команды из лиги B → предупреждение
  const protocol = (matchId, homeName, awayName, round) => ({
    matchId,
    url: `https://rfs21.nagradion.ru/tournament45510/match/${matchId}`,
    fetchedAt: new Date().toISOString(),
    tournamentName: `Смоук88 турнир ${MARK}`,
    round,
    kickoff: '2026-11-20T12:00:00+03:00',
    status: 'ended',
    statusRaw: 'end',
    score: { home: 1, away: 1 },
    stadium: { name: null, city: null, address: null },
    teams: {
      home: { name: homeName, city: null, kit: [], players: [], officials: [] },
      away: { name: awayName, city: null, kit: [], players: [], officials: [] },
    },
    events: [],
    referees: [],
    warnings: [],
  });
  const imp = await api('/api/admin/import/nagradion', {
    mode: 'apply',
    protocol: protocol(880001, `${MARK} Чебоксары-2`, `${MARK} Вектор`, 1),
    seasonId: seasonA.id,
    dryRun: false,
  });
  const foreignWarn = imp.json?.result?.warnings?.some((w) => w.code === 'TEAM_FOREIGN_LEAGUE');
  check('импорт чужой команды: предупреждение TEAM_FOREIGN_LEAGUE', imp.status === 200 && !!foreignWarn,
    `warnings: ${imp.json?.result?.warnings?.length ?? 0}`);
  const rep2 = await api(`/api/admin/integrity?seasonId=${seasonA.id}`, undefined, 'GET');
  const fm = rep2.json?.foreignMatches?.some((m) => m.foreignTeams?.some((t) => t.teamId === team.id));
  check('integrity: чужой матч найден', !!fm, `foreignMatches: ${rep2.json?.foreignMatches?.length ?? 0}`);

  // 5. Защита при записи: ручная заявка без подтверждения → 409
  const reg409 = await api('/api/admin/registrations', { personId: person.id, teamId: team.id, seasonId: seasonA.id, role: 'PLAYER' });
  check('ручная заявка в чужую лигу: 409 + conflict', reg409.status === 409 && reg409.json?.conflict === 'TEAM_FOREIGN_LEAGUE',
    `HTTP ${reg409.status}`);
  const regForce = await api('/api/admin/registrations', { personId: person.id, teamId: team.id, seasonId: seasonA.id, role: 'PLAYER', force: true });
  check('осознанный кросс-лига (force): заявка прошла', regForce.status === 200, `HTTP ${regForce.status}`);
  stA = await standings(seasonA.id);
  // в таблице 2 команды: Чебоксары-2 (осознанная заявка) + Вектор (матч из шага 4)
  check('после force заявка видна в таблице (осознанно)', stA.length === 2 && stA.some((r) => r.teamName.includes('Чебоксары-2')),
    `команд: ${stA.length}`);

  // 6. Массовый импорт заявки (CSV) в чужую лигу → 409
  const csv409 = await api('/api/admin/import', {
    entity: 'players',
    csv: 'Фамилия;Имя\nСмоук88;Игрок2',
    teamId: team.id,
    seasonId: seasonA.id,
    dryRun: false,
  });
  check('CSV-импорт заявки в чужую лигу: 409', csv409.status === 409, `HTTP ${csv409.status}, «${(csv409.json?.error ?? '').slice(0, 60)}»`);

  // 7. removeTeamFromSeason отказывает, если есть матчи
  const rm2 = await api('/api/admin/integrity', { action: 'removeTeamFromSeason', teamId: team.id, seasonId: seasonA.id });
  check('снятие при наличии матчей: 409 с объяснением', rm2.status === 409 && (rm2.json?.error ?? '').includes('матч'), `HTTP ${rm2.status}`);

  await cleanup();
  console.log(`\nСМОУК v1.0.88: ${ok}/${ok + fail}`);
  if (fail > 0) process.exit(1);
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
