import { describe, expect, test } from "bun:test";
// feedback77 (автогол на стороне соперника): раньше (feedback73) событие
// OWN_GOAL рендерилось на стороне команды ИГРОКА, а очко — сопернику;
// фидбек 2026-12-10: «гол записан не на той стороне» — автогол Куракова
// (ФК Чебоксары) показывался на стороне ФК Чебоксары, а должен на стороне
// СШ по футболу-2009, кому гол засчитан. Новые правила:
//  1) buildRows (MatchTimeline): OWN_GOAL стоит на стороне СОПЕРНИКА
//     (isHome = кому засчитан), бегущий счёт там же — в пользу соперника;
//  2) scoreFromEvents (Наградион-импорт): автогол home-игрока даёт очко
//     away (не менялось — считалось всегда верно).
// Хранение не меняется: teamId события = команда автора (по схеме БД).
import { buildRows, goalBenefitsHome } from "@/components/portal/MatchTimeline";
import { scoreFromEvents } from "@/lib/nagradion/apply";

const HOME = "home-team";
const AWAY = "away-team";

function ev(id: string, minute: number, type: string, teamId: string) {
  return {
    id, minute, stoppage: null, type, teamId,
    person: { id: "p1", name: "Тестов Игрок" },
  } as Parameters<typeof buildRows>[0][number];
}

test("автогол игрока ХОЗЯЕВ: строка на стороне ГОСТЕЙ (кому засчитан), счёт 0:1", () => {
  const rows = buildRows([ev("e1", 10, "OWN_GOAL", HOME)], HOME, "COMPLETED");
  const own = rows.find((r) => r.kind === "event");
  expect(own).toBeDefined();
  // сторона события — СОПЕРНИК автора (гости), как на futbol24
  expect((own as { isHome: boolean }).isHome).toBe(false);
  // бегущий счёт — в пользу гостей
  expect((own as { score: string | null }).score).toBe("0:1");
});

test("автогол игрока ГОСТЕЙ: строка на стороне ХОЗЯЕВ (кому засчитан), счёт 1:0", () => {
  const rows = buildRows([ev("e2", 25, "OWN_GOAL", AWAY)], HOME, "COMPLETED");
  const own = rows.find((r) => r.kind === "event");
  expect(own).toBeDefined();
  expect((own as { isHome: boolean }).isHome).toBe(true);
  expect((own as { score: string | null }).score).toBe("1:0");
});

test("обычный гол и пенальти остаются на стороне своей команды", () => {
  const rows = buildRows(
    [ev("g1", 5, "GOAL", HOME), ev("g2", 60, "PENALTY", AWAY)],
    HOME, "COMPLETED"
  );
  const events = rows.filter((r) => r.kind === "event");
  expect(events[0]).toMatchObject({ isHome: true, score: "1:0" });
  expect(events[1]).toMatchObject({ isHome: false, score: "1:1" });
});

test("карточки и замены НЕ переворачиваются (сторона по teamId события)", () => {
  const rows = buildRows([ev("c1", 30, "YELLOW_CARD", HOME)], HOME, "COMPLETED");
  const card = rows.find((r) => r.kind === "event");
  expect(card).toBeDefined();
  expect((card as { isHome: boolean }).isHome).toBe(true);
});

test("goalBenefitsHome: гол/пенальти — своей команде, автогол — сопернику", () => {
  expect(goalBenefitsHome(ev("g", 1, "GOAL", HOME), HOME)).toBe(true);
  expect(goalBenefitsHome(ev("p", 1, "PENALTY", AWAY), HOME)).toBe(false);
  expect(goalBenefitsHome(ev("o", 1, "OWN_GOAL", HOME), HOME)).toBe(false);
  expect(goalBenefitsHome(ev("o", 1, "OWN_GOAL", AWAY), HOME)).toBe(true);
});

test("scoreFromEvents: автогол засчитан сопернику, обыгранная команда не получает очко", () => {
  const r = scoreFromEvents([
    { icon: "autogoal", team: "home", minute: 10 } as never,
    { icon: "goal", team: "away", minute: 20 } as never,
  ]);
  expect(r).toEqual({ home: 0, away: 2 });
});

test("смешанный сценарий: голы обеих команд + автогол", () => {
  const r = scoreFromEvents([
    { icon: "goal", team: "home", minute: 5 } as never,
    { icon: "autogoal", team: "away", minute: 15 } as never,
    { icon: "goal", team: "away", minute: 30 } as never,
  ]);
  // home: свой гол + автогол соперника = 2; away: свой гол = 1
  expect(r).toEqual({ home: 2, away: 1 });
});
