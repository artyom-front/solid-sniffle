// ============================================================
// v1.0.61: Наградион — тесты разбора JSON страницы матча.
// Фикстура — обрезанная копия реального ответа
// ffmo.ru/api/v2/pages/match/{id} (rfs21.nagradion.ru, матч 3917638):
// проверяем и удачный разбор, и защиту от кривых ответов.
// ============================================================

import { describe, test, expect, afterEach } from "bun:test";
import { parseNagradionMatch, parseMinute, splitFullName } from "../../src/lib/nagradion/parse";
import { fetchNagradionProtocol, NagradionError } from "../../src/lib/nagradion/client";
import { validateNagradionProtocol, NagradionValidationError } from "../../src/lib/nagradion/validate";
import { NEW_PERSON_PICK, personPickKey } from "../../src/lib/nagradion/types";

function player(fullName: string, number: number, bench = 0, extra: Record<string, unknown> = {}) {
  return { bench, number, fullName, playerId: 1, memberId: 1, captain: false, goalkeeper: false, labels: [], events: [], ...extra };
}

interface FixtureOpts {
  /** счёт источника (по умолчанию 1:3 — в точности по событиям ниже) */
  score?: { home: string; away: string };
  /** убрать блок TourMatchHeader */
  dropHeader?: boolean;
  /** убрать вкладки (UxTabsSimple) */
  dropTabs?: boolean;
  /** добавить событие неизвестного типа */
  unknownEvent?: boolean;
}

/** Обрезанный, но структурно точный ответ /pages/match/{id} */
function fixture(opts: FixtureOpts = {}): Record<string, unknown> {
  const events: unknown[] = [
    { type: "primary", icon: "goal", team: "away", minute: 7, text: "ГОЛ!", author: { id: 1, number: 44, playerId: 1, name: "Чемерилов Николай" }, scores: { home: 0, away: 1 } },
    { type: "primary", icon: "goal", team: "home", minute: 11, text: "ГОЛ!", author: { id: 2, number: 10, playerId: 2, name: "Васильев Егор" }, scores: { home: 1, away: 1 } },
    { type: "secondary", icon: "yellow", team: "home", minute: 55, text: "Желтая карточка", author: { id: 3, number: 97, playerId: 3, name: "Орлов Дмитрий" } },
    { type: "primary", icon: "substitution", team: "away", minute: 46, text: "Замена", substitution: {
      out: { id: 5, number: 18, playerId: 5, name: "Александров Евгений" },
      in: { id: 6, number: 8, playerId: 6, name: "Григорьев Сергей" },
    } },
    { type: "primary", icon: "autogoal", team: "home", minute: 64, text: "Автогол", author: { id: 7, number: 3, playerId: 7, name: "Смирнов Денис" } },
    { type: "primary", icon: "penalty", team: "away", minute: 70, text: "ГОЛ!", author: { id: 1, number: 44, playerId: 1, name: "Чемерилов Николай" } },
  ];
  if (opts.unknownEvent) events.push({ icon: "rocket", team: "home", minute: 30 });

  const main: unknown[] = [
    { component: "PanelMatches", data: {} },
  ];
  if (!opts.dropHeader) {
    main.push({
      component: "TourMatchHeader",
      data: {
        info: {
          status: "end",
          stage: "1 тур",
          tournamentName: "ПЕНАЛЬТИ.РФ - Чемпионат ЧР",
          date: "2026-05-16T16:00:00+03:00",
          spectators: 200,
          lighting: "Естественное",
        },
        stadium: { id: 3522, name: "Локомотив", city: "Канаш", location: "" },
        teams: {
          home: { id: 434403, name: "Локомотив", city: "Канаш", colors: [{ title: "Футболки", value: "Зелёные" }] },
          away: { id: 435313, name: "ФК Чебоксары", city: "Чебоксары", colors: [] },
        },
        score: [{ id: 3917638, values: opts.score ?? { home: "1", away: "3" }, type: "main" }],
      },
    });
  }
  if (!opts.dropTabs) {
    main.push({
      component: "UxTabsSimple",
      data: [
        {
          id: 1,
          name: "Составы",
          components: [
            {
              component: "TourMatchTabParticipants",
              data: {
                teams: {
                  home: {
                    id: 434403, name: "Локомотив", city: "Канаш",
                    lineup: [
                      { type: "main", position: "Основной состав", players: [
                        player("Борцов Кирилл", 22, 0, { events: [{ type: "substitutionOut", minute: "78′" }] }),
                        player("Васильев Егор", 10, 0, { events: [{ type: "goals", minute: "11′" }] }),
                        player("Егоров Максим", 9, 0, { captain: true }),
                      ] },
                      { type: "dropdown", position: "Запасные", players: [
                        player("Сергеев Павел", 61, 1, {
                          labels: [{ type: "secondary", label: "ф", tooltip: "Из заявки ФК Чебоксары, ПЕНАЛЬТИ.РФ - Первенство ЧР" }],
                        }),
                      ] },
                    ],
                    officials: [
                      { officialId: 1, fullName: "Александров Михаил", role: "Президент" },
                      { officialId: 2, fullName: "Егоров Владимир", role: "Главный тренер" },
                      { officialId: 3, fullName: "Кадушкин Валерий", role: "Врач" },
                    ],
                  },
                  away: {
                    id: 435313, name: "ФК Чебоксары", city: "Чебоксары",
                    lineup: [
                      { type: "main", position: "Основной состав", players: [
                        player("Чемерилов Николай", 44, 0, { goalkeeper: true }),
                      ] },
                      { type: "dropdown", position: "Запасные", players: [] },
                    ],
                    officials: [{ officialId: 4, fullName: "Матвеев Алексей", role: "Администратор команды" }],
                  },
                },
              },
            },
          ],
        },
        {
          id: 2,
          name: "События матча",
          components: [
            {
              component: "TourMatchTabEvent",
              data: { teams: { home: { id: 434403 }, away: { id: 435313 } }, timeline: [], events },
            },
          ],
        },
      ],
    });
  }

  return {
    positions: {
      main,
      aside: [
        {
          component: "SidebarMatchStaff",
          data: {
            title: "Матч обслуживают",
            referees: [
              { role: "Главный судья", request: { id: 1, city: "Чебоксары", category: "СПФ", age: 20, profile: { id: 1, fullName: "Алексеев Роман Игоревич", birthDate: "2006-11-20" } } },
              { role: "Первый помощник", request: { id: 2, city: "Новочебоксарск", profile: { id: 2, fullName: "Ланцов Егор Владимирович" } } },
            ],
          },
        },
      ],
    },
  };
}

describe("parseMinute", () => {
  test("обычная и добавленная минута", () => {
    expect(parseMinute(78)).toEqual({ minute: 78, stoppage: null });
    expect(parseMinute("78′")).toEqual({ minute: 78, stoppage: null });
    expect(parseMinute("45+3′")).toEqual({ minute: 45, stoppage: 3 });
    expect(parseMinute("мусор")).toEqual({ minute: 0, stoppage: null });
  });
});

describe("splitFullName", () => {
  test("две и три части", () => {
    expect(splitFullName("Борцов Кирилл")).toEqual({ lastName: "Борцов", firstName: "Кирилл", middleName: null });
    expect(splitFullName("Крюков Юрий Алексеевич")).toEqual({ lastName: "Крюков", firstName: "Юрий", middleName: "Алексеевич" });
  });
});

describe("parseNagradionMatch", () => {
  test("полный протокол реальной структуры", () => {
    const p = parseNagradionMatch(fixture(), "https://rfs21.nagradion.ru/tournament45510/match/3917638");
    expect(p.matchId).toBe(3917638);
    expect(p.tournamentName).toBe("ПЕНАЛЬТИ.РФ - Чемпионат ЧР");
    expect(p.round).toBe(1);
    expect(p.kickoff).toBe("2026-05-16T16:00:00+03:00");
    expect(p.status).toBe("ended");
    expect(p.score).toEqual({ home: 1, away: 3 });
    expect(p.stadium).toEqual({ name: "Локомотив", city: "Канаш", address: null });

    expect(p.teams.home.name).toBe("Локомотив");
    expect(p.teams.home.players).toHaveLength(4);
    expect(p.teams.home.players.filter((x) => x.bench === 0)).toHaveLength(3);
    expect(p.teams.home.players.find((x) => x.name === "Егоров Максим")?.captain).toBe(true);
    expect(p.teams.away.players.find((x) => x.name === "Чемерилов Николай")?.goalkeeper).toBe(true);
    expect(p.teams.home.officials.map((o) => o.role)).toEqual(["Президент", "Главный тренер", "Врач"]);

    // счёт по событиям совпадает с источником — предупреждения SCORE_MISMATCH нет
    expect(p.warnings.some((w) => w.code === "SCORE_MISMATCH")).toBe(false);
    expect(p.events).toHaveLength(6);
    const sub = p.events.find((e) => e.icon === "substitution")!;
    expect(sub.subIn?.name).toBe("Григорьев Сергей");
    expect(sub.subOut?.name).toBe("Александров Евгений");
    expect(p.events.find((e) => e.icon === "penalty")?.minute).toBe(70);
    expect(p.events.find((e) => e.icon === "autogoal")?.author?.name).toBe("Смирнов Денис");

    expect(p.referees).toHaveLength(2);
    expect(p.referees[0].fullName).toBe("Алексеев Роман Игоревич");
    expect(p.referees[0].birthDate).toBe("2006-11-20");
    expect(p.referees[1].city).toBe("Новочебоксарск");
  });

  test("расхождение счёта источника и событий — предупреждение", () => {
    const p = parseNagradionMatch(fixture({ score: { home: "3", away: "0" } }), "url");
    expect(p.score).toEqual({ home: 3, away: 0 });
    expect(p.warnings.some((w) => w.code === "SCORE_MISMATCH")).toBe(true);
  });

  test("неизвестный тип события — предупреждение, событие сохранено", () => {
    const p = parseNagradionMatch(fixture({ unknownEvent: true }), "url");
    expect(p.events.some((e) => e.icon === "rocket")).toBe(true);
    expect(p.warnings.some((w) => w.code === "EVENT_TYPE_UNKNOWN" && w.message.includes("rocket"))).toBe(true);
  });

  test("пустой ответ и отсутствие шапки — понятные ошибки", () => {
    expect(() => parseNagradionMatch({}, "url")).toThrow();
    expect(() => parseNagradionMatch(null, "url")).toThrow();
    expect(() => parseNagradionMatch(fixture({ dropHeader: true }), "url")).toThrow(/TourMatchHeader/);
  });

  test("без вкладок — предупреждения, но протокол собирается", () => {
    const p = parseNagradionMatch(fixture({ dropTabs: true }), "url");
    expect(p.events).toHaveLength(0);
    expect(p.warnings.some((w) => w.code === "NO_LINEUPS")).toBe(true);
    expect(p.warnings.some((w) => w.code === "NO_EVENTS_TAB")).toBe(true);
  });
});

// ============================================================
// v1.0.63: клиент — цепочка зеркал API. Боевой кейс rfs21 3917643:
// SSR-страница матча отдаёт HTTP 500 даже браузеру (крах SSR у
// Наградиона), при этом платформенный JSON-API жив. Импорт обязан
// проходить мимо сломанной страницы.
// ============================================================

describe("клиент Наградиона: зеркала API при сломанной странице", () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  /** мок fetch по правилам «какой URL → какой ответ» */
  function mockFetch(rules: Array<[string, number, string]>) {
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      const rule = rules.find(([prefix]) => url.startsWith(prefix));
      if (!rule) throw new Error(`неожидаемый запрос: ${url}`);
      return new Response(rule[2], { status: rule[1] });
    }) as unknown as typeof fetch;
  }

  test("страница 500 → протокол берётся с same-origin API (кейс 3917643)", async () => {
    mockFetch([
      ["https://rfs21.nagradion.ru/tournament", 500, "SSR crash"],
      ["https://rfs21.nagradion.ru/api/v2", 200, JSON.stringify(fixture())],
    ]);
    const p = await fetchNagradionProtocol(
      "https://rfs21.nagradion.ru/tournament45510/match/3917643#1",
      parseNagradionMatch
    );
    expect(p.matchId).toBe(3917643);
    expect(p.teams.home.name).toBe("Локомотив");
    expect(p.teams.home.players.length).toBeGreaterThan(0);
    expect(p.referees.length).toBeGreaterThan(0);
  });

  test("конфига на странице нет, same-origin 404 → выручает центральная база", async () => {
    mockFetch([
      ["https://rfs21.nagradion.ru/tournament", 200, "<html>без конфига</html>"],
      ["https://rfs21.nagradion.ru/api/v2", 404, "not found"],
      ["https://ffmo.ru/api/v2", 200, JSON.stringify(fixture())],
    ]);
    const p = await fetchNagradionProtocol(
      "https://rfs21.nagradion.ru/tournament45510/match/3917643",
      parseNagradionMatch
    );
    expect(p.matchId).toBe(3917643);
    expect(p.teams.away.name).toBe("ФК Чебоксары");
  });

  test("все зеркала мертвы — агрегированная ошибка со всеми попытками", async () => {
    mockFetch([
      ["https://rfs21.nagradion.ru/tournament", 500, "SSR crash"],
      ["https://rfs21.nagradion.ru/api/v2", 404, "not found"],
      ["https://ffmo.ru/api/v2", 404, "not found"],
    ]);
    let err: NagradionError | null = null;
    try {
      await fetchNagradionProtocol(
        "https://rfs21.nagradion.ru/tournament45510/match/3917643",
        parseNagradionMatch
      );
    } catch (e) {
      err = e as NagradionError;
    }
    expect(err).toBeInstanceOf(NagradionError);
    // обе попытки API видны в сообщении (страница в список не попадает)
    expect(err!.message).toContain("rfs21.nagradion.ru/api/v2");
    expect(err!.message).toContain("ffmo.ru/api/v2");
  });
});

// ============================================================
// v1.0.64: сквозная заявка (на Наградионе — «ф», labels[].tooltip
// «Из заявки X, Y») и серверная валидация редактированного протокола.
// ============================================================

describe("сквозная заявка (ф) и валидация протокола из превью", () => {
  test("labels → crossRegistration: команда и турнир источника", () => {
    const p = parseNagradionMatch(fixture(), "url");
    const sergeev = p.teams.home.players.find((x) => x.name === "Сергеев Павел")!;
    expect(sergeev.crossRegistration).toEqual({
      sourceTeam: "ФК Чебоксары",
      sourceTournament: "ПЕНАЛЬТИ.РФ - Первенство ЧР",
    });
    // обычный игрок — без метки
    expect(p.teams.home.players.find((x) => x.name === "Борцов Кирилл")!.crossRegistration ?? null).toBeNull();
  });

  test("валидация: разобранный протокол проходит и пересобирается", () => {
    const parsed = parseNagradionMatch(fixture(), "https://rfs21.nagradion.ru/tournament45510/match/1");
    const v = validateNagradionProtocol(JSON.parse(JSON.stringify(parsed)), parsed.url);
    expect(v.teams.home.players).toHaveLength(4);
    expect(v.teams.away.players).toHaveLength(1);
    expect(v.events).toHaveLength(6);
    expect(v.referees).toHaveLength(2);
    // сквозная заявка пережила пересборку
    expect(v.teams.home.players.find((x) => x.name === "Сергеев Павел")!.crossRegistration?.sourceTeam).toBe("ФК Чебоксары");
    // fetchedAt присваивает сервер — значению клиента не доверяем.
    // v1.0.70 (cifix): раньше assert был not.toBe(parsed.fetchedAt) —
    // flaky на быстрых CI-машинах: parse и validate ставят ISO-время
    // с точностью 1 мс, на быстром железе оба вызова попадают в одну
    // миллисекунду → строки равны → тест падал (репро: 1999 из 2000
    // подрядных new Date().toISOString() идентичны). Проверяем СМЫСЛ:
    // сервер подменяет ЛЮБОЕ значение клиента (в т.ч. подделанное)
    // на свежий валидный ISO-timestamp.
    const hacked = JSON.parse(JSON.stringify(parsed));
    hacked.fetchedAt = "1970-01-01T00:00:00.000Z"; // клиент подделал
    const v2 = validateNagradionProtocol(hacked, parsed.url);
    expect(v2.fetchedAt).not.toBe("1970-01-01T00:00:00.000Z");
    expect(Number.isNaN(Date.parse(v.fetchedAt))).toBe(false); // и это валидная дата
  });

  test("валидация: должность, выбранная в превью (roleCode), проходит; мусорная — нет", () => {
    const parsed = parseNagradionMatch(fixture(), "https://rfs21.nagradion.ru/tournament45510/match/1");
    const edited = JSON.parse(JSON.stringify(parsed));
    edited.teams.home.officials[0].roleCode = ""; // «Президент» — осознанный пропуск
    edited.teams.home.officials[1].roleCode = "COACH"; // выбор из превью
    const v = validateNagradionProtocol(edited, edited.url);
    expect(v.teams.home.officials[0].roleCode).toBe("");
    expect(v.teams.home.officials[1].roleCode).toBe("COACH");

    const hacked = JSON.parse(JSON.stringify(parsed));
    hacked.teams.home.officials[1].roleCode = "HACKER";
    expect(() => validateNagradionProtocol(hacked, hacked.url)).toThrow(NagradionValidationError);
  });

  test("валидация: битые значения — понятные ошибки", () => {
    const base = () => JSON.parse(JSON.stringify(parseNagradionMatch(fixture(), "url")));
    const badScore = base();
    badScore.score = { home: "много", away: 1 };
    expect(() => validateNagradionProtocol(badScore, "url")).toThrow(/счёт/);
    const badName = base();
    badName.teams.home.players[0].name = "Иванов";
    expect(() => validateNagradionProtocol(badName, "url")).toThrow(/фамилия и имя/);
    const badMinute = base();
    badMinute.events[0].minute = 999;
    expect(() => validateNagradionProtocol(badMinute, "url")).toThrow(/минута/);
  });

  test("валидация: неизвестный тип события и замена без пары — выбрасываются", () => {
    const base = () => JSON.parse(JSON.stringify(parseNagradionMatch(fixture(), "url")));
    const withUnknown = base();
    withUnknown.events.push({ icon: "rocket", team: "home", minute: 30 });
    expect(validateNagradionProtocol(withUnknown, "url").events).toHaveLength(6);

    const brokenSub = base();
    brokenSub.events.push({ icon: "substitution", team: "away", minute: 60, subIn: { name: "Иванов Иван" } });
    expect(validateNagradionProtocol(brokenSub, "url").events).toHaveLength(6);
  });
});

// ============================================================
// v1.0.65: тёзки — выбор профиля в форме (personPicks). Инцидент
// «Кураков Роман» (матч 3917646): два профиля в базе → гол и автогол
// не сопоставились → матч завершился 1:5 вместо 2:6.
// ============================================================
describe("выбор профиля тёзки в форме (personPicks)", () => {
  const base = () => JSON.parse(JSON.stringify(parseNagradionMatch(fixture(), "url")));

  test("personPickKey: регистр и лишние пробелы не важны", () => {
    expect(personPickKey("  Кураков   Роман ")).toBe("кураков роман");
    expect(personPickKey("КУРАКОВ Роман")).toBe("кураков роман");
    expect(NEW_PERSON_PICK).toBe("__new__");
  });

  test("выбор игрока и «другой человек» для автора события — проходят, ключ нормализуется", () => {
    const p = base();
    p.personPicks = {
      "  Васильев   ЕГОР ": "person-id-1", // ключ в ином регистре/с пробелами
      "чемерилов николай": NEW_PERSON_PICK, // автор двух голов — другой человек
    };
    const v = validateNagradionProtocol(p, "url");
    expect(v.personPicks).toEqual({ "васильев егор": "person-id-1", "чемерилов николай": NEW_PERSON_PICK });
  });

  test("выбор по ФИО, которого нет в протоколе, молча отбрасывается; пустой объект не возвращается", () => {
    const p = base();
    p.personPicks = { "Кто-то Чужой": "person-id-9" };
    expect(validateNagradionProtocol(p, "url").personPicks).toBeUndefined();
    // «мусорный» пустой объект тоже не попадает в протокол
    p.personPicks = {};
    expect("personPicks" in validateNagradionProtocol(p, "url")).toBe(false);
  });

  test("неверное значение и не-объект — понятная ошибка (422)", () => {
    const bad = base();
    bad.personPicks = { "Васильев Егор": "id с пробелами!" };
    expect(() => validateNagradionProtocol(bad, "url")).toThrow(/выбор профиля для «Васильев Егор»/);
    const notObject = base();
    notObject.personPicks = ["x"];
    expect(() => validateNagradionProtocol(notObject, "url")).toThrow(/выбор профилей тёзок/);
    const notString = base();
    notString.personPicks = { "Васильев Егор": 42 };
    expect(() => validateNagradionProtocol(notString, "url")).toThrow(NagradionValidationError);
  });
});
