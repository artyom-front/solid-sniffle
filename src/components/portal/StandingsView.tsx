"use client";

// Турнирная таблица «Ночь под прожекторами»: зоны призов, ЖК/КК-чипы, форма.

import { Info } from "lucide-react";
import { useFetch } from "./hooks";
import { navigate } from "./router";
import type { StandingRowDTO } from "./types";
import { LoadingBlock, ErrorBlock, EmptyState } from "./ui-bits";
import { Crest } from "./visuals";

interface StandingsResponse {
  season: { name: string; league: { name: string; format: string } };
  stage: { name: string; tieBreakers: string } | null;
  standings: StandingRowDTO[];
}

const TIE_LABELS: Record<string, string> = {
  points: "очки",
  head_to_head: "личные встречи",
  goal_diff: "разница мячей",
  goals_for: "забитые мячи",
  wins: "победы",
  fair_play: "fair play (ЖК+КК)",
  name: "алфавит",
};

export default function StandingsView({ seasonId, version }: { seasonId: string; version: number }) {
  const { data, loading, error } = useFetch<StandingsResponse>(seasonId ? `/api/public/standings?seasonId=${seasonId}` : null, version);

  if (!seasonId) return <EmptyState title="Сезон не выбран" />;
  if (loading && !data) return <LoadingBlock />;
  if (error) return <ErrorBlock message={error} />;
  if (!data) return null;

  const rows = data.standings;
  const tie = data.stage?.tieBreakers?.split(",").filter(Boolean) ?? [];

  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-lg border border-sline bg-s1">
        <div className="border-b border-sline/60 bg-s2/40 px-3 py-2.5">
          <p className="text-[13px] font-bold text-ink">Турнирная таблица</p>
          <p className="text-xs text-ink3">{data.season.league.name} {data.season.name ? ` — ${data.season.name}` : ""}</p>
        </div>
        {/* Таблица (v1.0.74, feedback74): компактные колонки —
            [# | команда 1fr | М | Г (забито:пропущено) | О]; было 9
            колонок (И/В/Н/П/РМ + дубль М) — «слишком много столбцов».
            Заголовок 11px UPPERCASE серый, строки 36px, топ-3 —
            номер жёлтым, очки — золотые 12px/700. Основное — белым
            (ink), второстепенное — ink2/ink3. БЕЗ скролла. */}
        {/* v1.0.54: предварительная таблица (0 матчей) — все заявленные
          команды с нулями; если команд нет вовсе — понятная заглушка */}
      {rows.length === 0 ? (
        <div className="px-3 py-6 text-center text-[13px] text-ink3">
          В сезоне пока нет команд с заявками — зарегистрируйте игроков или добавьте матчи
        </div>
      ) : (
      <table className="w-full text-sm">
          <thead className="border-b border-sline/60 text-[11px] uppercase tracking-[0.6px] text-ink3">
            <tr>
              <th className="w-6 px-1 py-2 text-center font-semibold">#</th>
              <th className="px-2 py-2 text-left font-semibold">Команда</th>
              <th className="w-9 px-1 py-2 text-center font-semibold" title="Матчи">М</th>
              <th className="w-14 px-1 py-2 text-center font-semibold" title="Забито : пропущено">Г</th>
              <th className="w-10 px-1.5 py-2 text-center font-semibold" title="Очки">О</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.teamId}
                className={`h-9 border-b border-sline/40 transition-colors last:border-b-0 hover:bg-shover ${r.position === 1 ? "bg-gold/[0.06]" : ""}`}
                data-clickable
                onClick={() => navigate(`/team/${r.teamId}`)}
              >
                <td className="px-1.5 text-center">
                  {/* топ-3 — номер жёлтым (Р-28) */}
                  <span className={`tabular text-xs font-bold ${r.position <= 3 ? "text-gold" : "text-ink2"}`}>
                    {r.position}
                  </span>
                </td>
                <td className="px-1.5 max-sm:px-1.5">
                  <span className="flex items-center gap-2">
                    <Crest name={r.teamName} id={r.teamId} logoUrl={r.logoUrl} size="xs" />
                    <span className="min-w-0">
                      {/* v1.0.72: имя команды — белым (ink), основной текст */}
                      <span className="block break-words font-semibold text-ink">{r.teamName}</span>
                      {r.clubName && <span className="block text-[11px] text-ink3">{r.clubName}</span>}
                    </span>
                  </span>
                </td>
                {/* сыгранные матчи — важное, белым */}
                <td className="px-1 text-center tabular text-ink">{r.games}</td>
                {/* мячи «забито:пропущено» (feedback74) — второстепенное,
                    точное содержимое — в тултипе */}
                <td className="px-1 text-center tabular text-ink2" title={`Забито ${r.goalsFor} : пропущено ${r.goalsAgainst}`}>
                  {r.goalsFor}:{r.goalsAgainst}
                </td>
                <td className="px-1.5 text-center">
                  <span className="tabular text-sm font-bold text-gold">{r.points}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      </div>

      {/* легенда распределения мест: В/Н/П/РМ больше нет в таблице —
          но порядок тай-брейков остаётся важным (feedback74 убрал
          колонки, не регламент) */}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-sline bg-s1 p-3 text-[13px] text-ink2">
          <p className="mb-1 flex items-center gap-1.5 font-medium text-ink"><Info className="h-4 w-4 text-gold" /> Технические поражения</p>
          <p className="text-xs">Неявка команды — регламентный счёт, индивидуальная статистика игроков при этом не затрагивается. Обе неявки (0:0) — 0 очков и техпоражение каждой команде. В форме: <b>Т</b> — техпоражение, <b>тВ</b> — техническая победа.</p>
        </div>
        <div className="rounded-lg border border-sline bg-s1 p-3 text-[13px] text-ink2">
          <p className="mb-1 flex items-center gap-1.5 font-medium text-ink"><Info className="h-4 w-4 text-gold" /> Тай-брейки</p>
          <p className="text-xs">Порядок определения мест: {tie.map((t) => TIE_LABELS[t] ?? t).join(" → ")}.</p>
        </div>
      </div>
    </div>
  );
}
