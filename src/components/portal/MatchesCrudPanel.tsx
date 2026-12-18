"use client";

// CRUD матчей: создание (команды, дата МСК, стадион, бригада «+/−», тур),
// редактирование (в т.ч. безопасные поля завершённого: дата/стадион/тур/
// примечание/бригада), массовое выделение и удаление, переход в протокол.
//
// v1.0.66: форма вынесена в MatchFormDialog (она же — в редакторе
// протокола); в строках подписанные кнопки вместо иконок-«пальцев»
// (feedback66: «не могу найти, как отредактировать»).

import { useState, useMemo } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Plus, Trash2, ClipboardPen, CalendarPlus, Flag, CheckSquare, Square, AlertTriangle, Trophy, Pencil } from "lucide-react";
import { cn } from "@/lib/utils";
import { apiPost, useFetch, fmtDate } from "./hooks";
import type { MatchDTO, OverviewDTO } from "./types";
import { EmptyState, LoadingBlock, ScoreBox, StatusBadge } from "./ui-bits";
import { MatchFormDialog, type MatchFormInput } from "./MatchFormDialog";
import { MATCH_OFFICIAL_ROLES } from "@/lib/roles";

interface AdminMatch extends MatchDTO {
  referee: { id: string; name: string } | null;
  officials: { id: string; role: string; person: { id: string; name: string } }[];
  eventsCount: number;
  lineupsCount: number;
  note: string | null;
  stadium: { id: string; name: string; city: string | null } | null;
}

// МСК-конвертация для datetime-local
const toLocalInput = (iso: string) => new Date(new Date(iso).getTime() + 3 * 3600 * 1000).toISOString().slice(0, 16);

/** Строка списка → форма редактирования (MatchFormDialog) */
const rowToForm = (m: AdminMatch, seasonId: string): MatchFormInput => ({
  id: m.id,
  seasonId: m.isFriendly ? "" : seasonId,
  isFriendly: !!m.isFriendly,
  homeTeamId: m.homeTeam.id,
  awayTeamId: m.awayTeam.id,
  kickoff: toLocalInput(m.kickoff),
  stadiumId: m.stadium?.id ?? "",
  refereeId: m.referee?.id ?? "",
  round: m.round ? String(m.round) : "",
  note: m.note ?? "",
  status: m.status === "POSTPONED" ? "POSTPONED" : "SCHEDULED",
  isFinished: m.status === "COMPLETED" || m.status === "WALKOVER" || m.status === "LIVE",
  isImportant: !!m.isImportant,
  officials: m.officials.filter((o) => o.role !== "REFEREE").map((o) => ({ role: o.role, personId: o.person.id })),
  eventsCount: m.eventsCount,
  lineupsCount: m.lineupsCount,
});

export function MatchesCrudPanel({ bump, version, overview, onOpenProtocol }: { bump: () => void; version: number; overview: OverviewDTO | null; onOpenProtocol: (matchId: string) => void }) {
  const [mode, setMode] = useState<"league" | "friendly">("league");
  const [leagueId, setLeagueId] = useState("");
  const [seasonId, setSeasonId] = useState("");
  const [edit, setEdit] = useState<MatchFormInput | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  // v1.0.32 · каскадное удаление: явный диалог вместо мёртвого 409
  const [deleteDialog, setDeleteDialog] = useState<(AdminMatch & { isFriendly?: boolean }) | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [bulkDialog, setBulkDialog] = useState(false);
  // v1.0.86 (feedback86 №1): туры — «папки». По умолчанию раскрыт только
  // АКТУАЛЬНЫЙ тур (ближайший к сегодняшней дате) — остальное свёрнуто:
  // список из портянки становится навигацией по турам. null = «все
  // раскрыты» (после «Развернуть всё»); до первого клика (undefined-набор
  // не задан) открыты актуальный тур и «без тура».
  const [openRounds, setOpenRounds] = useState<Set<number | null> | null | undefined>(undefined);

  const leagues = overview?.leagues ?? [];
  const league = leagues.find((l) => l.id === (leagueId || leagues[0]?.id));
  const seasons = league?.seasons ?? [];
  const leagueSeasonId = seasonId || seasons.find((s) => s.isCurrent)?.id || seasons[0]?.id || "";
  const effectiveSeasonId = mode === "friendly" ? "friendly" : leagueSeasonId;

  const { data, loading } = useFetch<{ matches: (AdminMatch & { isFriendly?: boolean })[] }>(effectiveSeasonId ? `/api/admin/matches?seasonId=${effectiveSeasonId}` : null, version);

  const matches = data?.matches ?? [];

  const allSelected = matches.length > 0 && matches.every((m) => selected.has(m.id));

  const toggleSelect = (id: string) => {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // v1.0.86 (feedback86 №1): группировка по турам. Матчи сезона делятся
  // на блоки «N тур» (без тура — отдельный блок); внутри блока —
  // привычные строки. Актуальный тур (ближайший к сегодня) раскрыт,
  // остальные свёрнуты — в большом сезоне сразу видна структура, а не
  // портянка. Товарищеские матчи туров не имеют — остаются одним списком.
  const rounds = useMemo(() => {
    const byRound = new Map<number | null, typeof matches>();
    for (const m of matches) {
      const r = m.isFriendly ? null : (m.round ?? null);
      const list = byRound.get(r) ?? [];
      list.push(m);
      byRound.set(r, list);
    }
    for (const [r, list] of byRound) {
      list.sort((a, b) => new Date(a.kickoff).getTime() - new Date(b.kickoff).getTime());
    }
    const keys = [...byRound.keys()].sort((a, b) => (a ?? Infinity) - (b ?? Infinity));
    const activeRound = keys.reduce<number | null>((best, r) => {
      if (r === null) return best;
      // ближайший тур к сегодня: минимальная |сегодня − тур|
      const day = 24 * 3600 * 1000;
      const now = Date.now();
      const score = (x: number | null) => {
        if (x === null) return Infinity;
        const t = byRound.get(x)!.reduce((acc, m) => acc + new Date(m.kickoff).getTime(), 0) / byRound.get(x)!.length;
        return Math.abs(now - t);
      };
      return score(r) < score(best ?? null) ? r : best;
    }, null);
    return { byRound, keys, activeRound };
  }, [matches]);
  // до первого ручного клика: открыты актуальный тур и «без тура»
  const roundOpen = (r: number | null) =>
    openRounds === undefined
      ? r === null || r === rounds.activeRound
      : openRounds === null
        ? true
        : openRounds.has(r);
  const toggleRound = (r: number | null) => {
    setOpenRounds((prev) => {
      const cur = prev === null || prev === undefined ? new Set<number | null>([null, rounds.activeRound]) : new Set(prev);
      if (cur.has(r)) cur.delete(r);
      else cur.add(r);
      return cur;
    });
  };
  const allRoundsOpen = roundOpen(rounds.keys[0] ?? null) && rounds.keys.every((r) => roundOpen(r));

  const toggleSelectAll = () => {
    setSelected(allSelected ? new Set() : new Set(matches.map((m) => m.id)));
  };

  const deleteOne = async () => {
    if (!deleteDialog) return;
    setDeleteBusy(true);
    const res = await apiPost<{ removed?: { events: number; lineups: number; ratings: number; officials: number } }>(`/api/admin/matches/${deleteDialog.id}`, {}, "DELETE");
    setDeleteBusy(false);
    if (!res.ok) return toast.error(res.error, { duration: 8000 });
    toast.success(`Матч «${deleteDialog.homeTeam.name} — ${deleteDialog.awayTeam.name}» удалён`);
    setDeleteDialog(null);
    setSelected((s) => { const n = new Set(s); n.delete(deleteDialog.id); return n; });
    bump();
  };

  const bulkDelete = async () => {
    if (selected.size === 0) return;
    setBulkBusy(true);
    const res = await apiPost<{ deleted: number; withProtocol: number }>("/api/admin/matches", {
      action: "bulk-delete", ids: [...selected],
    });
    setBulkBusy(false);
    if (!res.ok) return toast.error(res.error);
    setBulkDialog(false);
    toast.success(`Удалено матчей: ${res.data?.deleted ?? 0}${res.data?.withProtocol ? ` (в т.ч. с протоколом: ${res.data.withProtocol})` : ""}`);
    setSelected(new Set());
    bump();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-1.5 text-base font-bold"><CalendarPlus className="h-4 w-4 text-emerald-600" /> Матчи</h3>
          <p className="text-xs text-zinc-400">Чемпионат: лига → сезон → матч. Товарищеские — без лиги и сезона: без таблиц, статистики и дисквалификаций</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg bg-zinc-100 p-0.5">
            {(["league", "friendly"] as const).map((m) => (
              <button key={m} onClick={() => { setMode(m); setSelected(new Set()); }} className={cn("rounded-md px-3 py-1 text-xs font-semibold", mode === m ? "bg-white shadow-sm text-emerald-700" : "text-zinc-500")}>
                {m === "league" ? "Чемпионат" : "Товарищеские"}
              </button>
            ))}
          </div>
          {mode === "league" && (
            <>
              <select
                value={leagueId || leagues[0]?.id || ""}
                onChange={(e) => { setLeagueId(e.target.value); setSeasonId(""); }}
                className="h-9 rounded-md border border-zinc-200 bg-white px-2 text-sm"
                aria-label="Лига"
              >
                {leagues.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
              <select
                value={leagueSeasonId}
                onChange={(e) => setSeasonId(e.target.value)}
                className="h-9 rounded-md border border-zinc-200 bg-white px-2 text-sm"
                aria-label="Сезон"
              >
                {seasons.map((s) => <option key={s.id} value={s.id}>{s.name}{s.isCurrent ? " (тек.)" : ""}</option>)}
              </select>
            </>
          )}
          <Button
            size="sm"
            className="bg-emerald-600 hover:bg-emerald-700"
            disabled={mode === "league" && !leagueSeasonId}
            onClick={() => setEdit({
              seasonId: leagueSeasonId, isFriendly: mode === "friendly", homeTeamId: "", awayTeamId: "",
              kickoff: toLocalInput(new Date().toISOString()), stadiumId: "", refereeId: "", round: "", note: "", status: "SCHEDULED",
              isFinished: false, isImportant: false, officials: [], eventsCount: 0, lineupsCount: 0,
            })}
          >
            <Plus className="mr-1 h-4 w-4" /> Матч
          </Button>
        </div>
      </div>

      {mode === "league" && !leagueSeasonId && (
        <div className="rounded-xl border border-dashed border-amber-300 bg-amber-50/60 p-4 text-xs text-amber-700">
          Для чемпионатного матча нужны <b>лига и сезон</b> (раздел «Лиги и сезоны»). У лиги нет сезона — добавьте его в карточке лиги.
        </div>
      )}
      {mode === "friendly" && matches.length === 0 && !loading && (
        <EmptyState title="Товарищеских матчей нет" hint="Создайте матч: команды, дата, стадион и судья — без лиги, сезона и тура" />
      )}
      {loading && !data && effectiveSeasonId && <LoadingBlock />}
      {effectiveSeasonId && mode === "league" && matches.length === 0 && !loading && <EmptyState title="Матчей нет" hint="Создайте матч или сгенерируйте расписание (раздел «Расписание»)" />}

      {/* ---------- Панель массовых действий ---------- */}
      {matches.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2">
          <button onClick={toggleSelectAll} className="flex items-center gap-1.5 text-xs font-semibold text-zinc-600 hover:text-emerald-700">
            {allSelected ? <CheckSquare className="h-4 w-4 text-emerald-600" /> : <Square className="h-4 w-4 text-zinc-300" />}
            {allSelected ? "Снять выделение" : "Выбрать все"}
          </button>
          <span className="text-xs text-zinc-300">·</span>
          <span className="text-xs text-zinc-400">{matches.length} матчей</span>
          {selected.size > 0 && (
            <>
              <span className="text-xs font-semibold text-emerald-700">выбрано: {selected.size}</span>
              <Button size="sm" variant="outline" className="ml-auto h-7 border-red-200 px-2 text-xs text-red-600 hover:bg-red-50" disabled={bulkBusy} onClick={() => setBulkDialog(true)}>
                <Trash2 className="mr-1 h-3 w-3" /> Удалить выбранные ({selected.size})
              </Button>
              <Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-zinc-400" onClick={() => setSelected(new Set())}>Отменить</Button>
            </>
          )}
        </div>
      )}

      {/* v1.0.86 (feedback86 №1): матчи сгруппированы по турам — блоки
          «N тур» с датами периода и счётчиком; клик по заголовку —
          свернуть/развернуть. Товарищеские (без туров) — один блок. */}
      {mode === "league" && matches.length > 0 && rounds.keys.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-zinc-400">Туры:</span>
          {rounds.keys.map((r) => (
            <button
              key={String(r)}
              onClick={() => toggleRound(r)}
              className={`rounded-full border px-2 py-0.5 font-medium transition-colors ${roundOpen(r) ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-zinc-200 bg-white text-zinc-500 hover:border-emerald-100 hover:text-emerald-600"}`}
            >
              {r === null ? "без тура" : `${r} тур`} · {(rounds.byRound.get(r) ?? []).length}
            </button>
          ))}
          <button
            className="ml-auto text-zinc-400 underline-offset-2 hover:text-emerald-700 hover:underline"
            onClick={() => setOpenRounds(allRoundsOpen ? new Set<number | null>() : null)}
          >
            {allRoundsOpen ? "свернуть все" : "развернуть все"}
          </button>
        </div>
      )}

      {mode === "league" && matches.length > 0 ? (
        rounds.keys.map((r) => {
          const list = rounds.byRound.get(r) ?? [];
          if (list.length === 0) return null;
          const dates = list.map((m) => new Date(m.kickoff));
          const period = dates.length > 1
            ? `${fmtDate(dates.reduce((a, b) => (a < b ? a : b)).toISOString())} — ${fmtDate(dates.reduce((a, b) => (a > b ? a : b)).toISOString())}`
            : fmtDate(dates[0].toISOString());
          const done = list.filter((m) => m.status === "COMPLETED" || m.status === "WALKOVER").length;
          return (
            <div key={String(r)} className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
              <button
                onClick={() => toggleRound(r)}
                className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 border-b border-zinc-100 bg-zinc-50/70 px-4 py-2 text-left hover:bg-emerald-50/40"
              >
                <CalendarPlus className="h-3.5 w-3.5 text-emerald-600" />
                <span className="text-sm font-bold text-zinc-800">{r === null ? "Без тура" : `${r} тур`}</span>
                <span className="text-xs text-zinc-400">{period}</span>
                <span className="text-xs font-medium text-zinc-500">{list.length} матчей</span>
                {done < list.length && (
                  <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
                    не сыграно: {list.length - done}
                  </span>
                )}
                {r === rounds.activeRound && (
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">текущий</span>
                )}
                <span className="ml-auto text-[11px] font-medium text-zinc-400">{roundOpen(r) ? "свернуть ⌃" : `развернуть ⌄ (${list.length})`}</span>
              </button>
              {roundOpen(r) && list.map((m) => <MatchRow key={m.id} m={m} selected={selected.has(m.id)} onToggle={() => toggleSelect(m.id)} onOpenProtocol={() => onOpenProtocol(m.id)} onEdit={() => setEdit(rowToForm(m, effectiveSeasonId))} onDelete={() => setDeleteDialog(m)} />)}
            </div>
          );
        })
      ) : (
        <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
          {matches.map((m) => (
            <MatchRow key={m.id} m={m} selected={selected.has(m.id)} onToggle={() => toggleSelect(m.id)} onOpenProtocol={() => onOpenProtocol(m.id)} onEdit={() => setEdit(rowToForm(m, effectiveSeasonId))} onDelete={() => setDeleteDialog(m)} />
          ))}
        </div>
      )}
      {matches.length > 0 && (
        <p className="text-xs text-zinc-400">
          Статус «Завершён» ставится протоколом (составы → события → «Завершить»), а не вручную · дату, стадион, тур и бригаду завершённого матча можно править без Reset
        </p>
      )}

      {/* ---------- Диалог матча (общий с редактором протокола) ---------- */}
      <MatchFormDialog input={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); bump(); }} />

      {/* ---------- v1.0.32 · Удаление матча: каскад + предупреждение ---------- */}
      <Dialog open={!!deleteDialog} onOpenChange={(o) => !o && setDeleteDialog(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-700">
              <Trash2 className="h-4 w-4" /> Удалить матч?
            </DialogTitle>
          </DialogHeader>
          {deleteDialog && (
            <div className="space-y-3">
              <p className="text-sm font-semibold text-zinc-800">
                {deleteDialog.homeTeam.name} — {deleteDialog.awayTeam.name}
                {deleteDialog.round ? ` · ${deleteDialog.round} тур` : ""}
                {deleteDialog.homeScore !== null ? ` · счёт ${deleteDialog.homeScore}:${deleteDialog.awayScore}` : ""}
              </p>
              {(deleteDialog.status === "COMPLETED" || deleteDialog.status === "WALKOVER") && (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs leading-relaxed text-red-700">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>Матч <b>завершён</b>: его результат уйдёт из турнирной таблицы и статистики, авто-дисквалификации с этого матча снимутся. Действие необратимо.</span>
                </div>
              )}
              <div className="space-y-2 rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs leading-relaxed">
                <p className="font-semibold text-zinc-700">Удалится навсегда (детали матча):</p>
                <ul className="space-y-1 text-zinc-500">
                  <li>• события протокола — голы, карточки, замены (статистика и таблица пересчитаются)</li>
                  <li>• составы и бригада матча, оценка судейства, файл протокола</li>
                  <li>• авто-дисквалификации, порождённые этим матчем (красная/жёлтые карточки)</li>
                </ul>
                <p className="font-semibold text-zinc-700">Останутся (мастер-данные):</p>
                <ul className="space-y-1 text-zinc-500">
                  <li>• игроки, команды, клубы, стадионы, судьи</li>
                  <li>• заявки на сезон — все люди доступны для других матчей</li>
                </ul>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteDialog(null)}>Не удалять</Button>
            <Button variant="destructive" disabled={deleteBusy} onClick={deleteOne}>
              <Trash2 className="mr-1 h-3.5 w-3.5" /> Удалить безвозвратно
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ---------- Массовое удаление с каскадом ---------- */}
      <Dialog open={bulkDialog} onOpenChange={setBulkDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-700">
              <Trash2 className="h-4 w-4" /> Удалить выбранные матчи ({selected.size})?
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-sm text-zinc-600">
              Удалятся <b>все выбранные матчи</b>, включая сыгранные — вместе с событиями,
              составами, бригадами, оценками и файлами протоколов.
            </p>
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>Результаты удаляемых матчей уйдут из таблиц и статистики, дисквалификации пересчитаются. Игроки, команды, судьи и стадионы не затрагиваются. Действие необратимо.</span>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBulkDialog(false)}>Отмена</Button>
            <Button variant="destructive" disabled={bulkBusy} onClick={bulkDelete}>
              <Trash2 className="mr-1 h-3.5 w-3.5" /> Удалить {selected.size} матчей
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** v1.0.86 (feedback86 №1): строка матча, вынесенная из списка — строка
 *  используется и в плоском списке (товарищеские), и внутри блока тура.
 *  Содержимое прежнее: чекбокс, дата, пары со счётом, статус, судья,
 *  бригада, кнопки протокола/изменения/удаления. Без колонки тура —
 *  тур теперь заголовок блока. */
function MatchRow({ m, selected, onToggle, onOpenProtocol, onEdit, onDelete }: {
  m: AdminMatch & { isFriendly?: boolean };
  selected: boolean;
  onToggle: () => void;
  onOpenProtocol: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const brigade = m.officials.filter((o) => o.role !== "REFEREE");
  return (
    <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-zinc-50 px-4 py-2.5 last:border-b-0 transition-colors", selected && "bg-emerald-50/50")}>
      <button
        onClick={onToggle}
        className="flex h-5 w-5 shrink-0 items-center justify-center rounded"
        aria-label={selected ? "Снять выделение" : "Выбрать матч"}
      >
        {selected ? <CheckSquare className="h-4 w-4 text-emerald-600" /> : <Square className="h-4 w-4 text-zinc-300 hover:text-zinc-400" />}
      </button>
      {m.isFriendly && <Badge variant="outline" className="border-zinc-200 text-zinc-400">друж.</Badge>}
      <span className="w-36 shrink-0 text-xs text-zinc-400">{fmtDate(m.kickoff)}</span>
      <span className="flex min-w-[200px] flex-1 items-center gap-2 text-sm font-medium text-zinc-700">
        {m.homeTeam.name}
        <ScoreBox score={m.homeScore !== null ? { home: m.homeScore, away: m.awayScore ?? 0 } : null} status={m.status} />
        {m.awayTeam.name}
      </span>
      <StatusBadge status={m.status} />
      {m.isImportant && (
        <Badge variant="outline" className="border-amber-200 bg-amber-50 text-amber-600" title="Матч помечен как важный">
          <Trophy className="mr-1 h-3 w-3" />важный
        </Badge>
      )}
      {m.referee ? (
        <Badge variant="outline" className="font-normal text-zinc-500"><Flag className="mr-1 h-3 w-3" />{m.referee.name}</Badge>
      ) : (
        <Badge variant="outline" className="border-red-200 bg-red-50 text-red-500">судья не назначен</Badge>
      )}
      {brigade.length > 0 && (
        <Badge variant="outline" className="font-normal text-zinc-400" title={brigade.map((o) => `${o.person.name} — ${MATCH_OFFICIAL_ROLES.find((r) => r.code === o.role)?.name ?? o.role}`).join("\n")}>
          +{brigade.length} в бригаде
        </Badge>
      )}
      <div className="ml-auto flex shrink-0 items-center gap-1">
        <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-zinc-500 hover:text-emerald-700" onClick={onOpenProtocol} title="Составы, события, завершение матча">
          <ClipboardPen className="mr-1 h-3.5 w-3.5" /> Протокол
        </Button>
        <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-zinc-500 hover:text-emerald-700" onClick={onEdit} title="Изменить дату, стадион, тур, судью, бригаду">
          <Pencil className="mr-1 h-3.5 w-3.5" /> Изменить
        </Button>
        <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-zinc-400 hover:text-red-600" onClick={onDelete} aria-label="Удалить матч" title="Удалить матч">
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}
