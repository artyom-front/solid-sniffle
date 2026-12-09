import { describe, expect, test } from "bun:test";
// feedback73 (автоголы): регламент записи — автогол пишется ЗА КОМАНДОЙ
// ИГРОКА (teamId = его команда, событие на его стороне в протоколе),
// а ОЧКО засчитывается СОПЕРНИКУ. Проверяем обе точки входа:
//  1) buildRows (MatchTimeline): OWN_GOAL стоит на стороне команды
//     игрока (isHome = teamId игрока), бегущий счёт — в пользу соперника;
//  2) scoreFromEvents (Наградион-импорт): автогол home-игрока даёт
//     очко away.
import { buildRows } from "@/components/portal/MatchTimeline";
import { scoreFromEvents } from "@/lib/nagradion/apply";

const HOME = "home-team";
const AWAY = "away-team";

function ev(id: string, minute: number, type: string, teamId: string) {
  return {
    id, minute, stoppage: null, type, teamId,
    person: { id: "p1", name: "Тестов Игрок" },
  } as Parameters<typeof buildRows>[0][number];
}

test("автогол игрока ХОЗЯЕВ: событие на стороне хозяев, счёт — гостям", () => {
  const rows = buildRows([ev("e1", 10, "OWN_GOAL", HOME)], HOME, "COMPLETED");
  const own = rows.find((r) => r.kind === "event");
  expect(own).toBeDefined();
  // сторона события — команда игрока (хозяева), НЕ соперник
  expect((own as { isHome: boolean }).isHome).toBe(true);
  // но бегущий счёт — в пользу ГОСТЕЙ
  expect((own as { score: string | null }).score).toBe("0:1");
});

test("автогол игрока ГОСТЕЙ: событие на стороне гостей, счёт — хозяевам", () => {
  const rows = buildRows([ev("e2", 25, "OWN_GOAL", AWAY)], HOME, "COMPLETED");
  const own = rows.find((r) => r.kind === "event");
  expect(own).toBeDefined();
  expect((own as { isHome: boolean }).isHome).toBe(false);
  expect((own as { score: string | null }).score).toBe("1:0");
});

test("scoreFromEvents: автогол засчитан сопернику, обыгранная команда не получает очко", () => {
  // игрок HOME забил автогол + обычный гол HOST: 1:1 по командам?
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
