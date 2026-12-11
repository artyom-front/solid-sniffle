"use client";

// Статистика игроков «Ночь под прожекторами»: бомбардиры, ассистенты,
// вратари, fair play. Табы — единый стиль Р-07 (жёлтый текст + линия
// 2px снизу, без рамок-боксов); имена/команды переносятся, не режутся.

import { useState } from "react";
import { Target, Zap, Shield, Ban } from "lucide-react";
import { cn } from "@/lib/utils";
import { useFetch } from "./hooks";
import type { PlayerStatRowDTO, ScorersDTO } from "./types";
import { LoadingBlock, ErrorBlock, EmptyState, PositionBadge } from "./ui-bits";
import { Avatar } from "./visuals";

const TABS: { id: string; label: string; icon: React.ReactNode }[] = [
  { id: "scorers", label: "Бомбардиры", icon: <Target className="h-3.5 w-3.5" /> },
  { id: "assisters", label: "Ассистенты", icon: <Zap className="h-3.5 w-3.5" /> },
  { id: "goalkeepers", label: "Вратари", icon: <Shield className="h-3.5 w-3.5" /> },
  { id: "fairPlay", label: "Дисциплина", icon: <Ban className="h-3.5 w-3.5" /> },
];

// v1.0.79 (feedback79): шапка «уехала» относительно цифр — строки
// были флексами с gap-3, а шапка — флексом БЕЗ gap и с фикс-ширинами,
// не совпадающими с реальными размерами бейджа/аватара (накопленный
// сдвиг 12–24px: «М» правее цифры, «Игрок» — над аватаром).
// Лечение: НАСТОЯЩАЯ <table> — th/td физически делят одну сетку
// колонок, как в турнирной таблице (эталон). Клик — по <tr>.
export default function ScorersView({ seasonId, version, onOpenPlayer }: { seasonId: string; version: number; onOpenPlayer: (id: string) => void }) {
  const { data, loading, error } = useFetch<ScorersDTO>(seasonId ? `/api/public/scorers?seasonId=${seasonId}` : null, version);
  const [tab, setTab] = useState("scorers");

  if (!seasonId) return <EmptyState title="Сезон не выбран" />;
  if (loading && !data) return <LoadingBlock />;
  if (error) return <ErrorBlock message={error} />;
  if (!data) return null;

  // Колонки активной вкладки: надпись thead + тултип.
  // Бомбардиры/Ассистенты/Вратари: [Игрок | М | метрика];
  // Дисциплина: [Игрок | М | ЖК | КК] (КК — отдельная колонка).
  const headCols: { label: string; title: string }[] =
    tab === "fairPlay"
      ? [
          { label: "М", title: "Матчи" },
          { label: "ЖК", title: "Жёлтые карточки" },
          { label: "КК", title: "Красные карточки" },
        ]
      : [
          { label: "М", title: "Матчи" },
          { label: tab === "scorers" ? "Г" : tab === "assisters" ? "А" : "Сух", title: tab === "scorers" ? "Голы" : tab === "assisters" ? "Ассисты" : "Сухие матчи" },
        ];

  // Строка-человек: контент колонок зависит от вкладки.
  // Числа в ячейках той же сетки, что и th, — alignment идентичен.
  const rowCells = (p: PlayerStatRowDTO): React.ReactNode[] =>
    tab === "fairPlay"
      ? [
          <span key="g" className="tabular text-ink" title="Матчи">{p.games}</span>,
          <span key="y" className="tabular font-bold text-gold" title="Жёлтые карточки">{p.yellowCards}</span>,
          <span key="r" className="tabular text-ink2" title="Красные карточки">{p.redCards}</span>,
        ]
      : [
          <span key="g" className="tabular text-ink" title="Матчи">{p.games}</span>,
          tab === "scorers" ? (
            <span key="m" className="tabular font-bold text-gold" title="Голы">{p.goals}</span>
          ) : tab === "assisters" ? (
            <span key="m" className="tabular font-bold text-gold" title="Ассисты">{p.assists}</span>
          ) : (
            <span key="m" className="tabular font-bold text-gold" title="Сухие матчи">{p.cleanSheets}</span>
          ),
        ];

  const list: PlayerStatRowDTO[] =
    tab === "scorers" ? data.scorers : tab === "assisters" ? data.assisters : tab === "goalkeepers" ? data.goalkeepers : data.fairPlay;

  const emptyText =
    tab === "scorers" ? "Голов пока нет" : tab === "assisters" ? "Ассистов пока нет" : tab === "goalkeepers" ? "Нет данных" : "Карточек пока нет";

  return (
    <div className="space-y-4">
      {/* Табы (Р-07): активный — жёлтый текст + линия 2px снизу, 13px/600 */}
      <div className="overflow-hidden rounded-lg border border-sline bg-s1">
        <div className="flex gap-1 overflow-x-auto border-b border-sline/60 px-2 scrollbar-none">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                "relative flex shrink-0 items-center gap-1.5 px-4 py-2.5 text-[13px] font-semibold transition-colors",
                tab === t.id ? "text-gold" : "text-ink2 hover:text-ink"
              )}
            >
              {t.icon}
              {t.label}
              {tab === t.id && <span className="absolute inset-x-3 bottom-0 h-0.5 bg-gold" />}
            </button>
          ))}
        </div>

        {/* Одна таблица на вкладку: thead и tbody в общей сетке
            колонок. Шапка — 11px UPPERCASE tracking + тултипы
            (эталон турнирной таблицы). */}
        {list.length === 0 ? (
          <p className="py-10 text-center text-sm text-ink3">{emptyText}</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-sline/60 text-[11px] uppercase tracking-[0.6px] text-ink3">
              <tr>
                <th className="w-10 px-1 py-2 text-center font-semibold" title="Место">#</th>
                <th className="px-2 py-2 text-left font-semibold">Игрок</th>
                {headCols.map((c) => (
                  <th key={c.label} className="w-10 px-1 py-2 text-center font-semibold" title={c.title}>
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {list.map((p, i) => (
                <tr
                  key={p.personId}
                  data-clickable
                  onClick={() => onOpenPlayer(p.personId)}
                  className="border-b border-sline/40 transition-colors last:border-b-0 hover:bg-shover"
                >
                  {/* место: бейдж как в турнирной таблице, топ-3 — золотые */}
                  <td className="px-1 text-center">
                    <span className={cn("tabular text-xs font-bold", i < 3 ? "text-gold" : "text-ink2")}>{i + 1}</span>
                  </td>
                  {/* игрок: аватар + ФИО с позиционным бейджем + команда */}
                  <td className="px-1.5 py-2">
                    <span className="flex items-center gap-2.5">
                      <Avatar name={p.name} id={p.personId} photoUrl={p.photoUrl} size="sm" />
                      <span className="min-w-0">
                        <span className="flex items-center gap-2 break-words text-sm font-medium text-ink">
                          {p.name} <PositionBadge position={p.position} />
                        </span>
                        <span className="block break-words text-xs text-ink3">{p.teamName}</span>
                      </span>
                    </span>
                  </td>
                  {rowCells(p).map((cell, k) => (
                    <td key={k} className="px-1 text-center tabular text-sm">{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
