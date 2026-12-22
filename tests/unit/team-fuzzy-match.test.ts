import { describe, expect, test } from "bun:test";
import { normalizeTeamName, teamSimilarity, TEAM_SIMILARITY_THRESHOLD, TEAM_AUTO_LINK_THRESHOLD } from "@/lib/text";
import { teamPickKey, NEW_TEAM_PICK } from "@/lib/nagradion/types";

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

// v1.0.87 (feedback87): инцидент «ФК Рубин» задублировался — импорт
// создал дубль «ФК Рубин-Ядринмолоко» и новую «ФК Рубин». Правила:
//  • то же название в ЛЮБОМ написании — один и тот же нормализованный
//    ключ → вариантный мэтч, дубль невозможен;
//  • похожая, но не идентичная команда (0.72–0.85) — «серая зона»:
//    метрика НЕ отличает «Рубин = Рубин-Ядринмолоко» (спонсор) от
//    «Рубин ≠ Рубин-2» (вторая команда клуба) — решает человек (teamPicks);
//  • авто-связь — только от 0.85.
describe("v1.0.87 · кейс «ФК Рубин» — полосы уверенности", () => {
  test("то же название в кавычках = тот же нормализованный ключ (дубль невозможен)", () => {
    expect(normalizeTeamName('ФК «Рубин-Ядринмолоко»')).toBe(normalizeTeamName("ФК Рубин-Ядринмолоко"));
    expect(normalizeTeamName("ФК Рубин-Ядринмолоко")).toBe("рубин ядринмолоко");
    // и ключ выбора команды симметричен — pick из превью применяется
    expect(teamPickKey('ФК «Рубин-Ядринмолоко»')).toBe(teamPickKey("ФК Рубин-Ядринмолоко"));
  });

  test("«ФК Рубин» ↔ «ФК Рубин-Ядринмолоко» — серая зона: не авто, но и не чужие", () => {
    const s = teamSimilarity("ФК Рубин", "ФК Рубин-Ядринмолоко");
    expect(s).toBeGreaterThanOrEqual(TEAM_SIMILARITY_THRESHOLD);
    expect(s).toBeLessThan(TEAM_AUTO_LINK_THRESHOLD);
  });

  test("«Рубин» ↔ «Рубин-2» — тоже серая зона: авто-связь НЕдопустима", () => {
    const s = teamSimilarity("Рубин", "Рубин-2");
    expect(s).toBeGreaterThanOrEqual(TEAM_SIMILARITY_THRESHOLD);
    expect(s).toBeLessThan(TEAM_AUTO_LINK_THRESHOLD);
  });

  test("«Рубин-Ядринмолоко» ↔ «Рубин Ядринмолоко» — один ключ, вариантный мэтч", () => {
    expect(normalizeTeamName("Рубин-Ядринмолоко")).toBe(normalizeTeamName("Рубин Ядринмолоко"));
  });

  test("маркер «создать новую команду» не совпадает с cuid-формат id", () => {
    // NEW_TEAM_PICK — специальная строка, которую validate.ts принимает
    // как отдельное значение, а id команд проходят отдельную маску
    expect(NEW_TEAM_PICK).toBe("__new__");
    expect(teamPickKey("ФК Рубин")).toBe("рубин");
  });
});
