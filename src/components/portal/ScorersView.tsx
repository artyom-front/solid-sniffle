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

export default function ScorersView({ seasonId, version, onOpenPlayer }: { seasonId: string; version: number; onOpenPlayer: (id: string) => void }) {
  const { data, loading, error } = useFetch<ScorersDTO>(seasonId ? `/api/public/scorers?seasonId=${seasonId}` : null, version);
  const [tab, setTab] = useState("scorers");

  if (!seasonId) return <EmptyState title="Сезон не выбран" />;
  if (loading && !data) return <LoadingBlock />;
  if (error) return <ErrorBlock message={error} />;
  if (!data) return null;

  // v1.0.72 (feedback72): строка статистики — единый вид «как у
  // бомбардиров»: [место | аватар | ФИО + команда (белым/ink3) |
  // колонка с подписью | метрика]. Колонка задаётся label (Матчи,
  // Голы, Ассисты, Сухие, ЖК, КК) — подписи есть и на мобиле.
  const Row = ({ p, i, metric, metricLabel, colLabel }: { p: PlayerStatRowDTO; i: number; metric: number; metricLabel: string; colLabel: string }) => (
    <button
      onClick={() => onOpenPlayer(p.personId)}
      className="flex w-full items-center gap-3 border-b border-sline/40 px-4 py-2.5 text-left transition-colors hover:bg-s2/50"
    >
      <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full tabular text-xs font-bold ${i < 3 ? "bg-gold text-goldink" : "bg-s2 text-ink2"}`}>
        {i + 1}
      </span>
      <Avatar name={p.name} id={p.personId} photoUrl={p.photoUrl} size="sm" />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 break-words text-sm font-medium text-ink">
          {p.name} <PositionBadge position={p.position} />
        </p>
        <p className="break-words text-xs text-ink3">{p.teamName}</p>
      </div>
      <span className="flex w-16 shrink-0 flex-col items-end">
        <span className="tabular text-sm font-semibold text-ink2" title={colLabel}>{p.games}</span>
        <span className="text-[10px] uppercase tracking-[0.4px] text-ink3">{colLabel}</span>
      </span>
      <span className="flex w-14 shrink-0 flex-col items-end">
        <span className="tabular text-base font-bold text-gold" title={metricLabel}>{metric}</span>
        <span className="text-[10px] uppercase tracking-[0.4px] text-ink3">{metricLabel}</span>
      </span>
    </button>
  );

  return (
    <div className="space-y-4">
      {/* v1.0.72 (feedback72): янтарное пояснение о техпоражениях
          убрано по фидбеку — статистика без дисклеймеров */}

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

        {tab === "scorers" && (
          <div>
            {data.scorers.map((p, i) => <Row key={p.personId} p={p} i={i} metric={p.goals} metricLabel="Голы" colLabel="Матчи" />)}
            {data.scorers.length === 0 && <p className="py-10 text-center text-sm text-ink3">Голов пока нет</p>}
          </div>
        )}

        {tab === "assisters" && (
          <div>
            {data.assisters.map((p, i) => <Row key={p.personId} p={p} i={i} metric={p.assists} metricLabel="Ассисты" colLabel="Матчи" />)}
            {data.assisters.length === 0 && <p className="py-10 text-center text-sm text-ink3">Ассистов пока нет</p>}
          </div>
        )}

        {/* v1.0.72 (feedback72): вратари — та же строка Row, что и
            бомбардиры (была отдельная с кривыми ширинами w-16/w-24,
            из-за которых ФИО и команда переносились на 5+ строк);
            колонки «Матчи» и «Сухие» с подписями под цифрами */}
        {tab === "goalkeepers" && (
          <div>
            {data.goalkeepers.map((p, i) => (
              <Row key={p.personId} p={p} i={i} metric={p.cleanSheets} metricLabel="Сухие" colLabel="Матчи" />
            ))}
            {data.goalkeepers.length === 0 && <p className="py-10 text-center text-sm text-ink3">Нет данных</p>}
          </div>
        )}

        {/* v1.0.72: дисциплина — тоже Row, колонки ЖК/КК с подписями */}
        {tab === "fairPlay" && (
          <div>
            {data.fairPlay.map((p, i) => (
              <Row key={p.personId} p={p} i={i} metric={p.yellowCards} metricLabel="ЖК" colLabel="Матчи" />
            ))}
            {data.fairPlay.length === 0 && <p className="py-10 text-center text-sm text-ink3">Карточек пока нет</p>}
          </div>
        )}
      </div>
    </div>
  );
}
