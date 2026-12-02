"use client";

// ============================================================
// Импорт протокола матча с Наградиона по ссылке (v1.0.61).
//
// Одна ссылка на матч rXX.nagradion.ru/tournamentNNN/match/NNN —
// и в базу уезжает весь протокол: составы (старт+запас, номера,
// капитан, штаб), события (голы/пенальти/автоголы/карточки/замены),
// судейская бригада, стадион, тур, дата, счёт.
//
// • «Проверить» — сухой прогон: полный план записи без записи;
// • «Импортировать» — идемпотентно: повтор того же матча обновляет
//   протокол, тёзки и незнакомые должности подсвечиваются предупреждениями.
// ============================================================

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { Globe, Loader2, Play, ClipboardCheck, AlertTriangle, CheckCircle2 } from "lucide-react";
import { apiPost, fmtDate } from "./hooks";
import type { OverviewDTO } from "./types";

interface ImportAction {
  kind: string;
  name: string;
  status: "created" | "updated" | "exists" | "skipped" | "error";
  message?: string;
}

interface NagradionResult {
  ok: boolean;
  dryRun: boolean;
  match: { id: string; mode: "create" | "update" } | null;
  actions: ImportAction[];
  warnings: { code: string; message: string }[];
  computedScore: { home: number; away: number } | null;
}

interface NagradionResponse {
  ok: boolean;
  error?: string;
  result?: NagradionResult;
  protocol?: {
    tournamentName: string;
    round: number | null;
    kickoff: string | null;
    score: { home: number; away: number } | null;
    status: string;
    stadium: { name: string | null; city?: string | null };
    home: { name: string; players: number; officials: number };
    away: { name: string; players: number; officials: number };
    events: number;
    referees: string[];
  };
}

const STATUS_STYLES: Record<ImportAction["status"], string> = {
  created: "bg-emerald-50 text-emerald-700 border-emerald-200",
  updated: "bg-sky-50 text-sky-700 border-sky-200",
  exists: "bg-zinc-50 text-zinc-500 border-zinc-200",
  skipped: "bg-amber-50 text-amber-700 border-amber-200",
  error: "bg-red-50 text-red-700 border-red-200",
};
const STATUS_LABELS: Record<ImportAction["status"], string> = {
  created: "создано",
  updated: "обновлено",
  exists: "уже есть",
  skipped: "пропущено",
  error: "ошибка",
};

export function NagradionImportPanel({ bump, overview }: { bump: () => void; overview: OverviewDTO | null }) {
  const [url, setUrl] = useState("https://rfs21.nagradion.ru/tournament45510/match/3917638");
  const [leagueId, setLeagueId] = useState("");
  const [seasonId, setSeasonId] = useState("");
  const [friendly, setFriendly] = useState(false);
  const [createMissing, setCreateMissing] = useState(true);
  const [createRegs, setCreateRegs] = useState(true);
  const [autoComplete, setAutoComplete] = useState(true);
  const [busy, setBusy] = useState(false);
  const [data, setData] = useState<NagradionResponse | null>(null);

  const leagues = overview?.leagues ?? [];
  const league = leagues.find((l) => l.id === (leagueId || leagues[0]?.id));
  const seasons = league?.seasons ?? [];
  const effectiveSeasonId = friendly ? "friendly" : seasonId || seasons.find((s) => s.isCurrent)?.id || seasons[0]?.id || "";

  const run = async (dryRun: boolean) => {
    if (!url.trim()) return toast.error("Вставьте ссылку на матч Наградиона");
    if (!effectiveSeasonId) return toast.error("Выберите сезон (или включите «Товарищеские матчи»)");
    setBusy(true);
    const res = await apiPost<NagradionResponse>("/api/admin/import/nagradion", {
      url,
      seasonId: effectiveSeasonId,
      dryRun,
      createMissingTeams: createMissing,
      createMissingPersons: createMissing,
      createRegistrations: createRegs,
      autoComplete,
    });
    setBusy(false);
    setData(res.data ?? null);
    if (!res.ok) {
      toast.error(res.error ?? "Импорт не удался");
      return;
    }
    const r = res.data?.result;
    const created = r?.actions.filter((a) => a.status === "created").length ?? 0;
    const warnings = r?.warnings.length ?? 0;
    if (dryRun) toast.info(`Проверка: создать ${created}, предупреждений ${warnings}`);
    else {
      toast.success(`Импорт выполнен: создать ${created}, предупреждений ${warnings}`);
      bump();
    }
  };

  const protocol = data?.protocol;
  const result = data?.result;

  return (
    <div className="space-y-4">
      <div>
        <h3 className="flex items-center gap-1.5 text-base font-bold">
          <Globe className="h-4 w-4 text-emerald-600" /> Импорт матча с Наградиона
        </h3>
        <p className="text-xs text-zinc-400">
          Ссылка на матч → весь протокол: составы, номера, штаб, события, судьи, стадион · идемпотентно, повтор — обновление
        </p>
      </div>

      {/* ---------- Что импортировать ---------- */}
      <div className="space-y-2 rounded-lg border border-zinc-200 bg-white p-3">
        <Input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://rfs21.nagradion.ru/tournament45510/match/3917638"
          className="font-mono text-xs"
        />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
          <label className="flex items-center gap-1.5">
            <span className="text-zinc-500">Лига</span>
            <select
              className="rounded-md border border-zinc-200 bg-white px-2 py-1"
              value={leagueId || leagues[0]?.id || ""}
              onChange={(e) => {
                setLeagueId(e.target.value);
                setSeasonId("");
              }}
              disabled={friendly || leagues.length === 0}
            >
              {leagues.map((l) => (
                <option key={l.id} value={l.id}>{l.name}</option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1.5">
            <span className="text-zinc-500">Сезон</span>
            <select
              className="rounded-md border border-zinc-200 bg-white px-2 py-1"
              value={effectiveSeasonId}
              onChange={(e) => (e.target.value === "friendly" ? setFriendly(true) : setSeasonId(e.target.value))}
              disabled={friendly}
            >
              {seasons.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
              <option value="friendly">Товарищеские матчи</option>
            </select>
          </label>
          <label className="flex items-center gap-1.5">
            <Switch checked={friendly} onCheckedChange={setFriendly} />
            <span className="text-zinc-500">товарищеский</span>
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
          <label className="flex items-center gap-1.5">
            <Switch checked={createMissing} onCheckedChange={setCreateMissing} />
            <span className="text-zinc-500">создавать команды/людей</span>
          </label>
          <label className="flex items-center gap-1.5">
            <Switch checked={createRegs} onCheckedChange={setCreateRegs} />
            <span className="text-zinc-500">заявки сезона</span>
          </label>
          <label className="flex items-center gap-1.5">
            <Switch checked={autoComplete} onCheckedChange={setAutoComplete} />
            <span className="text-zinc-500">завершать сыгранный матч</span>
          </label>
        </div>
        <div className="flex flex-wrap gap-2 pt-1">
          <Button size="sm" variant="outline" className="text-xs" onClick={() => run(true)} disabled={busy}>
            {busy ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <ClipboardCheck className="mr-1 h-3.5 w-3.5" />} Проверить
          </Button>
          <Button size="sm" className="bg-emerald-600 text-xs hover:bg-emerald-700" onClick={() => run(false)} disabled={busy}>
            <Play className="mr-1 h-3.5 w-3.5" /> Импортировать
          </Button>
        </div>
      </div>

      {/* ---------- Превью протокола источника ---------- */}
      {protocol && (
        <div className="rounded-lg border border-zinc-200 bg-white p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm font-semibold">
              {protocol.home.name} {protocol.score ? `${protocol.score.home}:${protocol.score.away}` : "—"} {protocol.away.name}
            </div>
            <Badge variant="outline" className="text-[11px]">{protocol.status}</Badge>
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            {protocol.tournamentName}
            {protocol.round ? ` · ${protocol.round} тур` : ""}
            {protocol.kickoff ? ` · ${fmtDate(protocol.kickoff)}` : ""}
            {protocol.stadium.name ? ` · ${protocol.stadium.name}${protocol.stadium.city ? ` (${protocol.stadium.city})` : ""}` : ""}
          </p>
          <div className="mt-2 grid gap-2 text-xs text-zinc-600 sm:grid-cols-2">
            <p>
              <b>{protocol.home.name}</b>: состав {protocol.home.players} чел. (штаб {protocol.home.officials})
            </p>
            <p>
              <b>{protocol.away.name}</b>: состав {protocol.away.players} чел. (штаб {protocol.away.officials})
            </p>
          </div>
          <p className="mt-1 text-xs text-zinc-600">События: {protocol.events} · Судьи: {protocol.referees.length}</p>
          {protocol.referees.length > 0 && (
            <p className="mt-1 text-xs text-zinc-400">{protocol.referees.join(" · ")}</p>
          )}
        </div>
      )}

      {/* ---------- Предупреждения ---------- */}
      {result && result.warnings.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-700">
            <AlertTriangle className="h-3.5 w-3.5" /> Предупреждения ({result.warnings.length}) — проверьте после импорта
          </p>
          <ul className="mt-1 space-y-0.5 text-xs text-amber-700">
            {result.warnings.map((w, i) => (
              <li key={i}>• {w.message}</li>
            ))}
          </ul>
        </div>
      )}

      {/* ---------- План записи ---------- */}
      {result && (
        <div className="rounded-lg border border-zinc-200 bg-white p-3">
          <p className="flex items-center gap-1.5 text-xs font-semibold">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
            {data?.ok ? (result.dryRun ? "План записи (проверка, без записи)" : "Протокол применён") : "Импорт остановлен"}
            {result.computedScore && ` · счёт по событиям ${result.computedScore.home}:${result.computedScore.away}`}
          </p>
          <div className="mt-2 max-h-72 overflow-auto rounded-md border border-zinc-100">
            <table className="w-full text-xs">
              <tbody>
                {result.actions.map((a, i) => (
                  <tr key={i} className="border-b border-zinc-100 last:border-0">
                    <td className="px-2 py-1 text-zinc-400">{a.kind}</td>
                    <td className="px-2 py-1">{a.name}</td>
                    <td className="px-2 py-1 text-zinc-500">{a.message ?? ""}</td>
                    <td className="px-2 py-1 text-right">
                      <span className={`inline-block rounded border px-1.5 py-0.5 text-[11px] ${STATUS_STYLES[a.status]}`}>
                        {STATUS_LABELS[a.status]}
                      </span>
                    </td>
                  </tr>
                ))}
                {result.actions.length === 0 && (
                  <tr><td className="px-2 py-2 text-zinc-400">Нет изменений</td></tr>
                )}
              </tbody>
            </table>
          </div>
          {!result.dryRun && data?.ok && result.match && (
            <p className="mt-2 text-xs text-zinc-500">
              Матч {result.match.mode === "create" ? "создан" : "обновлён"} — откройте «Протоколы матчей», чтобы проверить карточку.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
