import { describe, expect, test } from "bun:test";
import { normalizeTeamName, teamSimilarity, TEAM_SIMILARITY_THRESHOLD } from "@/lib/text";

// v1.0.86 (feedback86 №4): нечёткое сопоставление команд при импорте с
// Наградиона. Кейс владельца: в базе «СШ по футболу-2008», протокол
// отдал «СШ - 2008/Каратаева» — импорт создал ДУБЛЬ команды. Теперь
// ensureTeam ищет похожую команду по всей базе (порог 0.72), а эти
// тесты держат порог: пары-синонимы проходят, чужие команды — нет.

describe("normalizeTeamName — нормализация названия к сопоставимому виду", () => {
  test("регистр, дефисы и дробь выравниваются", () => {
    expect(normalizeTeamName("СШ - 2008/Каратаева")).toBe("сш 2008 каратаева");
  });

  test("«по футболу» выкидывается как обвес СШ", () => {
    expect(normalizeTeamName("СШ по футболу-2008")).toBe("сш 2008");
  });

  test("«ФК» и «г.» выкидываются, кавычки и запятые — в пробелы", () => {
    expect(normalizeTeamName('ФК «Спартак», г. Чебоксары')).toBe("спартак чебоксары");
  });

  test("года сливаются: 2008-09 → 200809", () => {
    expect(normalizeTeamName("СШ 2008-09")).toBe("сш 200809");
  });
});

describe("teamSimilarity — кейс владельца и порог", () => {
  test("«СШ по футболу-2008» ≈ «СШ - 2008/Каратаева» — выше порога", () => {
    const s = teamSimilarity("СШ по футболу-2008", "СШ - 2008/Каратаева");
    expect(s).toBeGreaterThanOrEqual(TEAM_SIMILARITY_THRESHOLD);
    expect(s).toBeGreaterThan(0.8);
  });

  test("другой год — ДРУГАЯ команда, ниже порога", () => {
    expect(teamSimilarity("СШ по футболу-2008", "СШ по футболу-2009")).toBeLessThan(TEAM_SIMILARITY_THRESHOLD);
  });

  test("тот же год, другая фамилия в обвесе — та же команда", () => {
    expect(teamSimilarity("СШ - 2009/Морозова", "СШ по футболу-2009")).toBeGreaterThanOrEqual(TEAM_SIMILARITY_THRESHOLD);
  });

  test("«СШ-2008» и «СШ - 2008/Каратаева» — та же команда", () => {
    expect(teamSimilarity("СШ-2008", "СШ - 2008/Каратаева")).toBeGreaterThanOrEqual(TEAM_SIMILARITY_THRESHOLD);
  });

  test("чужие команды не проходят", () => {
    expect(teamSimilarity("Спартак", "Зенит")).toBeLessThan(TEAM_SIMILARITY_THRESHOLD);
    expect(teamSimilarity("Химик", "Урняк")).toBeLessThan(TEAM_SIMILARITY_THRESHOLD);
    expect(teamSimilarity("СШ - 2008/Каратаева", "СШ - 2010/Каратаева")).toBeLessThan(TEAM_SIMILARITY_THRESHOLD);
  });

  test("одинаковые названия — 1; пустые — 0", () => {
    expect(teamSimilarity("Спартак", "Спартак")).toBe(1);
    expect(teamSimilarity("", "Спартак")).toBe(0);
  });

  test("обвес-словоформы не влияют: «ФК Спартак» = «Спартак»", () => {
    expect(teamSimilarity("ФК Спартак", "Спартак")).toBeGreaterThanOrEqual(TEAM_SIMILARITY_THRESHOLD);
  });

  test("«ДЮСШ №2» не путается со «СШ по футболу-2008»", () => {
    expect(teamSimilarity("СШ по футболу-2008", "ДЮСШ №2")).toBeLessThan(TEAM_SIMILARITY_THRESHOLD);
  });
});
