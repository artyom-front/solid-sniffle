"use client";

// Календарь матчей: туры, статусы, стадион и судья.
//
// v1.0.67 (feedback67, золотой стандарт livescore-лент):
//  • статусы — ЦВЕТОМ цифр, без слов: сыгран — зелёный, идёт — красный
//    (LIVE), запланирован — серые прочерки; WO/«перенесён» — компактные
//    пометки в колонке даты (title-подсказка — на каждой ячейке);
//  • даты короткие «16.05.26 · 13:00» (вместо «16 мая 2026 г., 13:00»);
//  • заголовки туров — без даты («1-й тур»), шапка «Календарь матчей ·
//    N матчей в сезоне» убрана (фильтры остались);
//  • колонки ровные: счёт — в фиксированной колонке по центру блока
//    команд (хозяева/гости — flex-1 с двух сторон), стадион и судья —
//    фиксированные колонки с «—» вместо пустоты.

import { useState } from "react";
import { MapPin, Flag } from "lucide-react";
import { cn } from "@/lib/utils";
import { useFetch } from "./hooks";
import type { MatchDTO } from "./types";
import { LoadingBlock, ErrorBlock, matchScore, EmptyState } from "./ui-bits";

const TZ = "Europe/Moscow";

export default function CalendarView({ seasonId, version, onOpenMatch }: { seasonId: string; version: number; onOpenMatch: (id: string) => void }) {
  const { data, loading, error } = useFetch<{ matches: MatchDTO[] }>(seasonId ? `/api/public/matches?seasonId=${seasonId}` : null, version);
  const [filter, setFilter] = useState<"all" | "past" | "upcoming">("all");

  if (!seasonId) return <EmptyState title="Сезон не выбран" />;
  if (loading && !data) return <LoadingBlock />;
  if (error) return <ErrorBlock message={error} />;
  if (!data) return null;

  const matches = data.matches.filter((m) => {
    if (filter === "past") return m.status !== "SCHEDULED";
    if (filter === "upcoming") return m.status === "SCHEDULED";
    return true;
  });

  const rounds = new Map<number, MatchDTO[]>();
  for (const m of matches) {
    const r = m.round ?? 0;
    if (!rounds.has(r)) rounds.set(r, []);
    rounds.get(r)!.push(m);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex gap-1 rounded-lg bg-s2 p-1">
          {([["all", "Все"], ["past", "Сыгранные"], ["upcoming", "Предстоящие"]] as const).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setFilter(id)}
              className={cn("rounded-md px-3 py-1 text-xs font-semibold transition-colors", filter === id ? "bg-gold text-goldink" : "text-ink2 hover:text-ink")}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {[...rounds.entries()].map(([round, list]) => (
        <div key={round} className="overflow-hidden rounded-xl border border-sline bg-s1">
          <div className="flex items-center border-b border-sline/60 bg-s2/50 px-3 py-2.5 md:px-4">
            <span className="rounded-md bg-gold px-2 py-0.5 text-xs font-bold text-goldink">{round > 0 ? `${round}-й тур` : "Без тура"}</span>
          </div>
          <div className="divide-y divide-sline/40">
            {list.map((m) => {
              const score = matchScore(m);
              const ko = new Date(m.kickoff);
              const dateShort = ko.toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit", year: "2-digit", timeZone: TZ });
              const time = ko.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
              const dateLong = ko.toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric", timeZone: TZ });
              // статус — ЦВЕТОМ цифр (FS-стандарт): сыгран — зелёный,
              // идёт — красный, технический — янтарный, запланирован — серый
              const digitColor =
                m.status === "COMPLETED" ? "text-ok"
                : m.status === "LIVE" ? "text-live"
                : m.status === "WALKOVER" ? "text-amber-400"
                : "text-ink3";
              const scoreTitle =
                m.status === "COMPLETED" ? `Сыгран — ${score?.home}:${score?.away}`
                : m.status === "LIVE" ? "Матч идёт сейчас"
                : m.status === "WALKOVER" ? `Техническое поражение — ${score?.home}:${score?.away}`
                : m.status === "POSTPONED" ? "Перенесён"
                : "Запланирован";
              return (
                <button
                  key={m.id}
                  onClick={() => onOpenMatch(m.id)}
                  className={cn(
                    // мобайл (<md): мета-строка (дата·статус) + команды друг под
                    // другом, счёт по цифре справа (см. комментарий в MatchDayView)
                    "grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-3 py-2.5 text-left transition-colors hover:bg-s2/50",
                    // v1.0.67: без wrap на десктопе — при переносе колонка
                    // судьи уезжала на вторую строку под дату («поехавшая
                    // вёрстка», feedback67); всё в одну строку, колонки —
                    // фиксированной ширины, переполнение режется truncate
                    "md:flex md:items-center md:gap-x-4 md:px-4 md:py-3"
                  )}
                >
                  {/* дата·время (+ компактная пометка статуса, если нестандартный):
                      мобайл — строка 1 слева; десктоп — колонка слева */}
                  <span className="col-start-1 row-start-1 flex min-w-0 flex-col items-start gap-0.5 md:order-1 md:w-28 md:shrink-0" title={`${dateLong}, ${time} — ${scoreTitle}`}>
                    <span className="truncate whitespace-nowrap text-xs tabular text-ink3">{dateShort} · {time}</span>
                    {m.status === "LIVE" && (
                      <span className="rounded bg-live/15 px-1.5 py-0.5 text-[10px] font-bold leading-none text-live">LIVE</span>
                    )}
                    {m.status === "WALKOVER" && (
                      <span className="rounded bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-bold leading-none text-amber-400" title="Техническое поражение">WO</span>
                    )}
                    {m.status === "POSTPONED" && (
                      <span className="rounded bg-warn/15 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-warn">перенесён</span>
                    )}
                  </span>
                  {/* команды и счёт: мобайл — «растворяются» (contents) в строки
                   *  грида; десктоп — «Хозяева 2:1 Гости»: команды flex-1 по
                   *  обе стороны, счёт — фиксированная колонка по центру →
                   *  у всех строк цифры на одной вертикали (feedback67) */}
                  <span className="contents text-sm font-medium md:order-2 md:flex md:min-w-[180px] md:flex-1 md:items-center md:gap-2">
                    <span className="col-start-1 row-start-2 min-w-0 truncate text-ink2 md:flex-1 md:text-right">{m.homeTeam.name}</span>
                    {/* счёт: цифры в фиксированных полуколонках (w-5) по обе
                     *  стороны двоеточия → двоеточие ВСЕГДА на одной вертикали,
                     *  у любого количества цифр (10:9 не сдвигает «:») */}
                    <span className="contents font-mono text-sm font-bold tabular md:flex md:w-14 md:shrink-0 md:items-center md:justify-center">
                      <span className={cn("col-start-2 row-start-2 flex items-center justify-end tabular md:w-5 md:justify-end", digitColor)}>
                        {score ? score.home : "—"}
                      </span>
                      <span className="hidden px-0.5 md:inline" aria-hidden>
                        :
                      </span>
                      <span className={cn("col-start-2 row-start-3 flex items-center justify-end tabular md:w-5 md:justify-start", digitColor)}>
                        {score ? score.away : "—"}
                      </span>
                    </span>
                    <span className="col-start-1 row-start-3 min-w-0 truncate text-ink2 md:flex-1">{m.awayTeam.name}</span>
                  </span>
                  {/* стадион / судья — только десктоп; «—» вместо пустоты,
                      чтобы колонка была ровной у всех строк */}
                  <span
                    className="hidden items-center gap-1 text-xs text-ink3 md:order-3 md:flex md:w-32 md:shrink-0"
                    title={m.stadium ? `${m.stadium.name}${m.stadium.city ? `, ${m.stadium.city}` : ""}` : "Стадион не указан"}
                  >
                    <MapPin className="h-3 w-3 shrink-0" />
                    <span className="truncate">{m.stadium?.name ?? "—"}</span>
                  </span>
                  <span
                    className="hidden items-center gap-1 text-xs text-ink3 md:order-4 md:flex md:w-32 md:shrink-0"
                    title={m.referee ? `Главный судья: ${m.referee.name}` : "Судья не назначен"}
                  >
                    <Flag className="h-3 w-3 shrink-0" />
                    <span className="truncate">{m.referee?.name ?? "—"}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ))}

      {matches.length === 0 && <EmptyState title="Матчей не найдено" hint="Измените фильтр" />}
    </div>
  );
}
