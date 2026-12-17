// ============================================================
// v1.0.85 (feedback85): тесты обобщения «Мингалеев» и ролей импорта.
//  №1а — конфликты Merge по ГРУППАМ ролей (судья × клубный, врач ×
//         игрок, судья × врач — несельяемые пары; клубный × клубный — ок);
//  №3  — роль строки: NEW_PERSON_ROLELESS, явный код, кривой код
//         отбраковывается validate.
// ============================================================

import { describe, expect, test } from "bun:test";
import {
  mergeGroupsConflict,
  roleGroupOf,
  NEW_PERSON_ROLELESS,
  NEW_PERSON_PICK,
  personPickKey,
  type NagradionMergeCandidate,
} from "@/lib/nagradion/types";
import { validateNagradionProtocol } from "@/lib/nagradion/validate";

const cand = (roles: string[]): NagradionMergeCandidate => ({
  id: `id-${roles.join("-") || "none"}`,
  name: "Тёзка Тёзка Тёзкович",
  teams: [],
  roles,
  birthDate: null,
  events: 0,
  lineups: 0,
});

describe("Merge тёзок · конфликт групп ролей (feedback85 №1а)", () => {
  test("судья × клубный (Мингалеев) — сливать нельзя", () => {
    expect(mergeGroupsConflict(cand(["REFEREE"]), cand(["PLAYER"]))).toBe(true);
    expect(mergeGroupsConflict(cand(["PRESIDENT"]), cand(["REFEREE"]))).toBe(true);
    expect(mergeGroupsConflict(cand(["REFEREE"]), cand(["COACH", "DIRECTOR"]))).toBe(true);
  });

  test("судья × врач — тоже разные сущности", () => {
    expect(mergeGroupsConflict(cand(["REFEREE"]), cand(["DOCTOR"]))).toBe(true);
    expect(mergeGroupsConflict(cand(["DOCTOR"]), cand(["REFEREE"]))).toBe(true);
  });

  test("врач × клубный — конфликт (медицина ≠ клубный сотрудник)", () => {
    expect(mergeGroupsConflict(cand(["DOCTOR"]), cand(["PLAYER"]))).toBe(true);
    expect(mergeGroupsConflict(cand(["COACH"]), cand(["DOCTOR"]))).toBe(true);
  });

  test("клубный × клубный — можно сливать (игрок-тренер)", () => {
    expect(mergeGroupsConflict(cand(["PLAYER"]), cand(["COACH"]))).toBe(false);
    expect(mergeGroupsConflict(cand(["PRESIDENT", "MASSEUR"]), cand(["ADMINISTRATOR"]))).toBe(false);
  });

  test("без ролей / кастомные — сливаемы с кем угодно, кроме корпуса", () => {
    expect(mergeGroupsConflict(cand([]), cand(["PLAYER"]))).toBe(false);
    expect(mergeGroupsConflict(cand(["c:1"]), cand(["REFEREE"]))).toBe(true); // защита судья×клуб
    expect(mergeGroupsConflict(cand([]), cand(["DOCTOR"]))).toBe(false);
  });

  test("roleGroupOf — определение группы", () => {
    expect(roleGroupOf(["REFEREE"])).toBe("officials");
    expect(roleGroupOf(["INSPECTOR"])).toBe("officials"); // легаси-должность = корпус
    expect(roleGroupOf(["DOCTOR"])).toBe("medicine");
    expect(roleGroupOf(["PLAYER"])).toBe("team");
    expect(roleGroupOf(["PLAYER", "REFEREE"])).toBe("officials"); // корпус приоритетен
    expect(roleGroupOf([])).toBe("unknown");
    expect(roleGroupOf(["c:99"])).toBe("unknown");
  });
});

// ============================================================
// Валидация протокола: personRoleCodes (feedback85 №3)
// ============================================================

function baseProtocol(personPicks?: Record<string, string>, personRoleCodes?: Record<string, string>) {
  return {
    matchId: 1,
    url: "https://rfs21.nagradion.ru/tournament45510/match/1",
    tournamentName: "Турнир",
    round: 1,
    kickoff: "2026-05-16T16:00:00+03:00",
    status: "ended",
    statusRaw: "end",
    score: { home: 1, away: 1 },
    stadium: { name: "Стадион", city: "Город" },
    teams: {
      home: {
        name: "Хозяева",
        players: [
          { name: "Тёзка Тёзка Тёзкович", bench: 0, captain: false, goalkeeper: false, number: 10, lineupEvents: [] },
        ],
        officials: [],
      },
      away: { name: "Гости", players: [], officials: [] },
    },
    events: [],
    referees: [{ role: "Главный судья", fullName: "Иванов Пётр Петрович" }],
    warnings: [],
    ...(personPicks ? { personPicks } : {}),
    ...(personRoleCodes ? { personRoleCodes } : {}),
  };
}

describe("validate · роли для персон (feedback85 №3)", () => {
  test("NEW_PERSON_ROLELESS и явные коды проходят; лишние ключи отбрасываются", () => {
    const nameKey = personPickKey("Тёзка Тёзка Тёзкович");
    const p = validateNagradionProtocol(
      baseProtocol(
        { [nameKey]: NEW_PERSON_PICK },
        { [nameKey]: NEW_PERSON_ROLELESS, "Иванов Пётр Петрович": "REFEREE", "Нет В Протоколе": "COACH" }
      ),
      "https://rfs21.nagradion.ru/tournament45510/match/1"
    );
    expect(p.personPicks?.[nameKey]).toBe(NEW_PERSON_PICK);
    expect(p.personRoleCodes?.[nameKey]).toBe(NEW_PERSON_ROLELESS);
    expect(p.personRoleCodes?.[personPickKey("Иванов Пётр Петрович")]).toBe("REFEREE");
    // ФИО нет в протоколе — ключ отброшен
    expect(p.personRoleCodes?.[personPickKey("Нет В Протоколе")]).toBeUndefined();
  });

  test("кривой код роли — понятная ошибка", () => {
    const nameKey = personPickKey("Тёзка Тёзка Тёзкович");
    let msg = "";
    try {
      validateNagradionProtocol(baseProtocol(undefined, { [nameKey]: "BANANA" }), "https://x/match/1");
    } catch (e) {
      msg = (e as Error).message;
    }
    expect(msg).toContain("BANANA");
  });

  test("без personRoleCodes протокол валиден и поля нет", () => {
    const p = validateNagradionProtocol(baseProtocol(), "https://x/match/1");
    expect(p.personRoleCodes).toBeUndefined();
  });
});
