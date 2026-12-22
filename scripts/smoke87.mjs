// Смоук v1.0.87: живой прогон по dev-серверу.
// Часть 1 — регрессия рендера (страницы/health), как в smoke86.
// Часть 2 — E2E кейс feedback87 «ФК Рубин»:
//   • то же название в другом написании (кавычки) → вариантный мэтч,
//     дубль НЕ создаётся;
//   • «ФК Рубин» при существующей «ФК Рубин-Ядринмолоко» — серая зона
//     72–85%: без выбора человека импорт останавливается (422 +
//     teamSuggestions), с выбором «создать новую» — создаётся ОДИН раз,
//     повторный импорт идемпотентен;
//   • сканер дублей находит exact-пару (одно название в разных
//     написаниях) и similar-пару («ФК Рубин» ↔ «ФК Рубин-Ядринмолоко»);
//   • merge exact-пары переносит историю и удаляет дубль.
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
  check('GET /api/health', health.version === '1.0.87', `version ${health.version}`);

  const league = await prisma.league.findFirst();
  const season = await prisma.season.findFirst({ where: { leagueId: league.id } });
  const anyMatch = await prisma.match.findFirst();
  const anyPerson = await prisma.person.findFirst();
  const anyTeam = await prisma.team.findFirst();
  for (const [path, name] of [
    ['/', 'главная'],
    ['/league/' + league.id, 'лига'],
    [`/match/${anyMatch.id}`, 'матч'],
    [`/player/${anyPerson.id}`, 'игрок'],
    [`/team/${anyTeam.id}`, 'команда'],
  ]) {
    const res = await fetch(API + path);
    check(`страница ${name}`, res.status === 200, `HTTP ${res.status}`);
  }
  const st = await (await fetch(API + `/api/public/standings?seasonId=${season.id}`)).json();
  check('GET standings', Array.isArray(st.standings), `команд: ${st.standings?.length ?? 0}`);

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
    const json = await res.json().catch(() => ({}));
    return { status: res.status, json };
  };
  const login = await api('/api/auth/login', { email: 'admin@ff21.ru', password: 'admin123' });
  check('логин админа', login.status === 200 && !!login.json?.id, `HTTP ${login.status}, role ${login.json?.role}`);

  // ---------- Часть 2: чистая витрина сценария «Рубин» ----------
  const TEST_NAMES = ['ФК Рубин-Ядринмолоко', 'ФК «Рубин-Ядринмолоко»', 'Рубин Ядринмолоко', 'ФК Рубин', 'Чебоксары-87', 'ФК Рубин-2'];
  const cleanup = async () => {
    const teams = await prisma.team.findMany({ where: { name: { in: TEST_NAMES } } });
    for (const t of teams) {
      const matches = await prisma.match.findMany({ where: { OR: [{ homeTeamId: t.id }, { awayTeamId: t.id }] }, select: { id: true } });
      for (const m of matches) {
        await prisma.lineupEntry.deleteMany({ where: { matchId: m.id } });
        await prisma.matchEvent.deleteMany({ where: { matchId: m.id } });
        await prisma.matchOfficial.deleteMany({ where: { matchId: m.id } });
        await prisma.match.delete({ where: { id: m.id } });
      }
      await prisma.registration.deleteMany({ where: { teamId: t.id } });
      await prisma.team.delete({ where: { id: t.id } });
    }
  };
  await cleanup();

  // «прод» владельца: команда уже создана руками
  const keeper = await prisma.team.create({ data: { name: 'ФК Рубин-Ядринмолоко', city: 'Казань' } });

  const protocol = (matchId, homeName, awayName, round, picks) => ({
    matchId,
    url: `https://rfs21.nagradion.ru/tournament45510/match/${matchId}`,
    fetchedAt: new Date().toISOString(),
    tournamentName: 'Смоук-лига feedback87',
    round,
    kickoff: '2026-11-20T12:00:00+03:00',
    status: 'ended',
    statusRaw: 'end',
    score: { home: 2, away: 1 },
    stadium: { name: null, city: null, address: null },
    teams: {
      home: { name: homeName, city: null, kit: [], players: [], officials: [] },
      away: { name: awayName, city: null, kit: [], players: [], officials: [] },
    },
    events: [],
    referees: [],
    warnings: [],
    ...(picks ? { teamPicks: picks } : {}),
  });

  // 2а. Вариантное написание (кавычки) → «variant», дубль не создаётся
  const tA = protocol(870001, 'ФК «Рубин-Ядринмолоко»', 'Чебоксары-87', 1);
  const dryA = await api('/api/admin/import/nagradion', { mode: 'apply', protocol: tA, seasonId: season.id, dryRun: true });
  check('dryRun: вариантное написание не создаёт дубль', dryA.status === 200 && dryA.json?.result?.teamSuggestions?.home?.resolved === 'variant',
    `home → ${dryA.json?.result?.teamSuggestions?.home?.resolved}`);
  const teamsAfterDry = await prisma.team.count({ where: { name: { contains: 'Ядринмолоко' } } });
  check('dryRun откатил запись (команда одна)', teamsAfterDry === 1, `Ядринмолоко: ${teamsAfterDry}`);

  // 2б. Серая зона: «ФК Рубин» ↔ «ФК Рубин-Ядринмолоко» (72%)
  const tB = protocol(870002, 'ФК Рубин', 'Чебоксары-87', 2);
  const blocked = await api('/api/admin/import/nagradion', { mode: 'apply', protocol: tB, seasonId: season.id, dryRun: false });
  check('серая зона без выбора → 422 + teamSuggestions', blocked.status === 422 && blocked.json?.teamSuggestions?.home?.resolved === 'review',
    `HTTP ${blocked.status}, home → ${blocked.json?.teamSuggestions?.home?.resolved}`);
  check('кандидат серой зоны — существующая команда', blocked.json?.teamSuggestions?.home?.candidates?.[0]?.id === keeper.id,
    `${Math.round((blocked.json?.teamSuggestions?.home?.candidates?.[0]?.score ?? 0) * 100)}%`);

  // 2в. Выбор «создать новую» → команда создаётся ОДИН раз
  const tBnew = protocol(870002, 'ФК Рубин', 'Чебоксары-87', 2, { рубин: '__new__' });
  const applyB = await api('/api/admin/import/nagradion', { mode: 'apply', protocol: tBnew, seasonId: season.id, dryRun: false });
  check('применение с выбором «создать новую»', applyB.status === 200 && applyB.json?.ok === true, `HTTP ${applyB.status}`);
  const rubinCount = await prisma.team.count({ where: { name: 'ФК Рубин' } });
  check('«ФК Рубин» создана ровно одна', rubinCount === 1, `команд: ${rubinCount}`);

  // 2г. Идемпотентность: повторный импорт того же матча — обновление, без дублей
  const applyB2 = await api('/api/admin/import/nagradion', { mode: 'apply', protocol: tBnew, seasonId: season.id, dryRun: false });
  const rubinCount2 = await prisma.team.count({ where: { name: 'ФК Рубин' } });
  check('повторный импорт идемпотентен', applyB2.status === 200 && rubinCount2 === 1,
    `режим: ${applyB2.json?.result?.match?.mode}, команд: ${rubinCount2}`);

  // 2д. Сканер дублей: exact-пара (то же название) и similar-пара (72%)
  const dupe = await prisma.team.create({ data: { name: 'ФК «Рубин-Ядринмолоко»' } }); // кавычки = другой ключ для exact-группы... нет: тот же нормализованный ключ!
  const scan = await api('/api/admin/merge?type=team-duplicates', undefined, 'GET');
  const dups = scan.json?.duplicates ?? [];
  const exactPair = dups.find((d) => d.kind === 'exact' && [d.a.name, d.b.name].includes('ФК Рубин-Ядринмолоко') && [d.a.name, d.b.name].includes('ФК «Рубин-Ядринмолоко»'));
  const similarPair = dups.find((d) => d.kind === 'similar' && [d.a.name, d.b.name].sort().join('|') === ['ФК Рубин', 'ФК Рубин-Ядринмолоко'].sort().join('|'));
  check('сканер: exact-пара найдена', !!exactPair, exactPair ? `${exactPair.a.name} ↔ ${exactPair.b.name}` : 'нет');
  check('сканер: similar-пара (инцидент владельца) найдена', !!similarPair, similarPair ? `${Math.round(similarPair.score * 100)}%` : 'нет');

  // 2е. Merge exact-пары: история переезжает, дубль удаляется
  const beforeRubin = await prisma.match.count({ where: { OR: [{ homeTeamId: keeper.id }, { awayTeamId: keeper.id }] } });
  const mg = await api('/api/admin/merge', { fromId: dupe.id, toId: keeper.id, type: 'team' });
  const dupeGone = !(await prisma.team.findUnique({ where: { id: dupe.id } }));
  const keeperMatches = await prisma.match.count({ where: { OR: [{ homeTeamId: keeper.id }, { awayTeamId: keeper.id }] } });
  check('merge: дубль удалён', mg.status === 200 && dupeGone, `HTTP ${mg.status}`);
  check('merge: история при правопреемнике', keeperMatches >= beforeRubin, `матчей: ${keeperMatches}`);

  // 2ж. «Рубин-2» — серая зона остаётся НЕ авто-связанной (защита разных команд)
  const s2 = (await import('../src/lib/text.ts'));
  const simRubin2 = s2.teamSimilarity('ФК Рубин', 'Рубин-2');
  check('«Рубин» ↔ «Рубин-2» — не авто (серая зона)', simRubin2 >= s2.TEAM_SIMILARITY_THRESHOLD && simRubin2 < s2.TEAM_AUTO_LINK_THRESHOLD,
    `${Math.round(simRubin2 * 100)}%`);

  // уборка сценария (матчи оставляем? — нет, чистим за собой базу смоука)
  await cleanup();

  console.log(`\nСМОУК v1.0.87: ${ok}/${ok + fail}`);
  if (fail > 0) process.exit(1);
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
