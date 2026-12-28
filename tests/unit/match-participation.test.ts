// Юнит-тесты v1.0.94 (feedback94) · lib/match-participation — «кто игрок
// матча» по матчевому листу (золотой стандарт: UEFA Art. 55 / IFAB Law 3).
//
// Кейс из фидбека (матч cmvfbns4l00a1mn01mio12tnu, ФК Локомотив):
// представители штаба (Егоров/Кадушкин/Федоров) попали в «Запасные»
// из-за PLAYER-заявок, хотя в протоколе матча они — только штаб.

import { describe, expect, it } from "bun:test";
import { isMatchPlayerRow, isDualRoleRow, type MatchParticipationRow } from "@/lib/match-participation";

const row = (o: Partial<MatchParticipationRow>): MatchParticipationRow => ({
  isStarter: false,
  number: null,
  staffRole: null,
  regRole: null,
  ...o,
});

describe("isMatchPlayerRow — игрок ЭТОГО матча", () => {
  it("стартовый состав — игрок (номер не обязателен)", () => {
    expect(isMatchPlayerRow(row({ isStarter: true }))).toBe(true);
  });

  it("запас с номером — игрок (номер = маркер игрока матчевого листа)", () => {
    expect(isMatchPlayerRow(row({ number: 12 }))).toBe(true);
  });

  it("легаси-запас: PLAYER-заявка, без номера, без должности — игрок", () => {
    expect(isMatchPlayerRow(row({ regRole: "PLAYER" }))).toBe(true);
  });

  it("запас без номера и без заявки (fallback PLAYER) — игрок", () => {
    expect(isMatchPlayerRow(row({ regRole: "PLAYER", staffRole: null }))).toBe(true);
  });

  it("КЕЙС Локомотива: PLAYER-заявка + должность + без номера + запас — НЕ игрок (только штаб)", () => {
    // Егоров Владимир / Кадушкин Валерий / Федоров Константин:
    // regRole=PLAYER (заявка), staffRole=REPRESENTATIVE, number=null, isStarter=false
    expect(isMatchPlayerRow(row({ regRole: "PLAYER", staffRole: "REPRESENTATIVE" }))).toBe(false);
  });

  it("Мингалеев: без заявки + специальность c:<id> — НЕ игрок", () => {
    expect(isMatchPlayerRow(row({ regRole: null, staffRole: "c:cmxripwvg0004n901ip5ncyp2" }))).toBe(false);
  });

  it("Александров: заявка-штаб (PRESIDENT) без должности матча — НЕ игрок", () => {
    expect(isMatchPlayerRow(row({ regRole: "PRESIDENT" }))).toBe(false);
  });

  it("тренер с заявкой COACH, без номера — НЕ игрок", () => {
    expect(isMatchPlayerRow(row({ regRole: "COACH" }))).toBe(false);
  });
});

describe("isDualRoleRow — «играющий сотрудник» (играющий тренер/начальник)", () => {
  it("Орлов: запас №97 + начальник команды — двойная роль (состав + штаб)", () => {
    // Орлов Дмитрий: number=97, regRole=PLAYER, staffRole=TEAM_MANAGER
    expect(isDualRoleRow(row({ number: 97, regRole: "PLAYER", staffRole: "TEAM_MANAGER" }))).toBe(true);
  });

  it("старт + должность — двойная роль (играющий тренер в старте)", () => {
    expect(isDualRoleRow(row({ isStarter: true, regRole: "PLAYER", staffRole: "ASSISTANT_COACH" }))).toBe(true);
  });

  it("обычный запас — не двойная роль (нет должности)", () => {
    expect(isDualRoleRow(row({ number: 7, regRole: "PLAYER" }))).toBe(false);
  });

  it("представитель без номера — не двойная роль (не игрок матча)", () => {
    expect(isDualRoleRow(row({ regRole: "PLAYER", staffRole: "REPRESENTATIVE" }))).toBe(false);
  });
});
