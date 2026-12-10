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

  // v1.0.78 (feedback78): строка статистики приведена к «золотому
  // стандарту» турнирной таблицы — подписи колонок живут в thead
  // (11px UPPERCASE + тултип), а НЕ мелким текстом под каждой
  // цифрой. Строка: [место | аватар | ФИО + позиция + команда |
  // игры | метрика]. Каждая вкладка задаёт свою пару колонок.
  const Row = ({ p, i, metric, colLabel, metricLabel }: { p: PlayerStatRowDTO; i: number; metric: number; colLabel: string; metricLabel: string }) => (
    <button
      onClick={() => onOpenPlayer(p.personId)}
      className="flex w-full items-center gap-3 border-b border-sline/40 px-4 py-2.5 text-left transition-colors last:border-b-0 hover:bg-s2/50"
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
      <span className="w-10 shrink-0 text-center tabular text-sm text-ink" title={colLabel}>{p.games}</span>
      <span className="w-10 shrink-0 text-center tabular text-sm font-bold text-gold" title={metricLabel}>{metric}</span>
    </button>
  );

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

        {/* v1.0.78 (feedback78): шапка колонок — как в турнирной
            таблице: 11px UPPERCASE tracking, тултипы с расшифровкой.
            У каждой вкладки своя пара колонок (метрика — золотая).
            Дисциплина: ЖК + КК; остальные: Матчи + метрика. */}
        <div className="flex border-b border-sline/60 bg-s2/40 px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.6px] text-ink3">
          <span className="w-7 shrink-0" />
          <span className="w-8 shrink-0" />
          <span className="min-w-0 flex-1">Игрок</span>
          {tab === "fairPlay" ? (
            <>
              <span className="w-10 shrink-0 text-center" title="Матчи">М</span>
              <span className="w-10 shrink-0 text-center" title="Жёлтые карточки">ЖК</span>
              <span className="w-10 shrink-0 text-center" title="Красные карточки">КК</span>
            </>
          ) : (
            <>
              <span className="w-10 shrink-0 text-center" title="Матчи">М</span>
              <span className="w-10 shrink-0 text-center" title={tab === "scorers" ? "Голы" : tab === "assisters" ? "Ассисты" : "Сухие матчи"}>
                {tab === "scorers" ? "Г" : tab === "assisters" ? "А" : "Сух"}
              </span>
            </>
          )}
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

        {/* вратари — та же строка Row, колонки М + «Сухие» */}
        {tab === "goalkeepers" && (
          <div>
            {data.goalkeepers.map((p, i) => (
              <Row key={p.personId} p={p} i={i} metric={p.cleanSheets} metricLabel="Сухие матчи" colLabel="Матчи" />
            ))}
            {data.goalkeepers.length === 0 && <p className="py-10 text-center text-sm text-ink3">Нет данных</p>}
          </div>
        )}

        {/* v1.0.78 (feedback78): дисциплина — ЖК И КК двумя
            колонками (раньше КК показывалась только в тултипе
            числа ЖК); третья метрика после игр */}
        {tab === "fairPlay" && (
          <div>
            {data.fairPlay.map((p, i) => (
              <button
                key={p.personId}
                onClick={() => onOpenPlayer(p.personId)}
                className="flex w-full items-center gap-3 border-b border-sline/40 px-4 py-2.5 text-left transition-colors last:border-b-0 hover:bg-s2/50"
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
                <span className="w-10 shrink-0 text-center tabular text-sm text-ink" title="Матчи">{p.games}</span>
                <span className="w-10 shrink-0 text-center tabular text-sm font-bold text-gold" title="Жёлтые карточки">{p.yellowCards}</span>
                <span className="w-10 shrink-0 text-center tabular text-sm text-ink2" title="Красные карточки">{p.redCards}</span>
              </button>
            ))}
            {data.fairPlay.length === 0 && <p className="py-10 text-center text-sm text-ink3">Карточек пока нет</p>}
          </div>
        )}
      </div>
    </div>
  );
}
