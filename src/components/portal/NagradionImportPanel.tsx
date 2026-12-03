"use client";

// ============================================================
// Импорт протокола матча с Наградиона (v1.0.64 — редактируемое
// превью, как в больших сервисах ввода данных для менеджера).
//
// ПОТОК РАБОТЫ (3 шага):
//  1. Ссылка → «Загрузить матч»: протокол скачивается и открывается
//     В ФОРМЕ — до записи ничего не меняется;
//  2. ФОРМА: проверить и ОТРЕДАКТИРОВАТЬ всё, что попадёт в базу —
//     счёт, дату, стадион, составы (номера/старт/запас/капитан/вратарь),
//     должности штаба и судей (выбор из поддерживаемых ролей или
//     «не включать» — клубные должности вроде «Президента» в матчевом
//     протоколе международных (UEFA team sheet) отсутствуют), события
//     (карточка после своей замены помечается «(Не на поле)»), сквозную
//     заявку (метка «*» со сноской — международная конвенция, у
//     Наградиона — буква «ф»);
//  3. «Импортировать» — запись; отчёт показывает план/предупреждения,
//     а по тёзкам — СРАВНЕНИЕ кандидатов бок-о-бок с кнопкой Merge.
//     Если матч уже завершён — кнопка «Вернуть в работу и повторить»
//     (протокол перезапишется, дисциплина пересчитается).
//
// Отредактированный протокол перед записью СТРОГО перепроверяется на
// сервере (validate.ts) — клиенту не доверяем.
// ============================================================

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { Globe, Loader2, Play, ClipboardCheck, AlertTriangle, CheckCircle2, RotateCcw, GitMerge, X, Plus, UserRound } from "lucide-react";
import { apiPost } from "./hooks";
import type { OverviewDTO } from "./types";
import type { NagradionProtocol, NagradionMergeSuggestion } from "@/lib/nagradion/types";
import { NAGRADION_EVENT_ICON_MAP, NAGRADION_STAFF_ROLE_MAP, NAGRADION_REFEREE_ROLE_MAP } from "@/lib/nagradion/types";
import { STAFF_ROLE_OPTIONS } from "@/lib/registration-roles";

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
  mergeSuggestions: NagradionMergeSuggestion[];
}

interface FetchResponse {
  ok: boolean;
  protocol?: NagradionProtocol;
}

interface ApplyResponse {
  ok: boolean;
  error?: string;
  result?: NagradionResult;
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

const EVENT_LABELS: Record<string, string> = {
  goal: "Гол",
  penalty: "Пенальти (реализованный)",
  autogoal: "Автогол",
  yellow: "Жёлтая карточка",
  yellowred: "2-я ЖК → удаление",
  red: "Красная карточка",
  substitution: "Замена",
};
const REFEREE_ROLE_OPTIONS = [...new Set(Object.values(NAGRADION_REFEREE_ROLE_MAP))].map((code) => ({
  code,
  name:
    code === "REFEREE" ? "Главный судья" :
    code === "ASSISTANT_REFEREE" ? "Помощник судьи" :
    code === "FOURTH_OFFICIAL" ? "Резервный судья" :
    code === "INSPECTOR" ? "Инспектор" :
    code === "DELEGATE" ? "Делегат" : code,
}));

/** ISO (+03:00) → значение для <input type="datetime-local"> в локальном времени браузера */
function isoToLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
function localInputToIso(v: string): string | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Должность по названию → код роли (для предвыбора в селекте) */
const staffRoleOf = (roleName: string): string => NAGRADION_STAFF_ROLE_MAP[roleName.trim().toLowerCase()] ?? "";
const refereeRoleOf = (roleName: string): string => NAGRADION_REFEREE_ROLE_MAP[roleName.trim().toLowerCase()] ?? "";

export function NagradionImportPanel({ bump, overview }: { bump: () => void; overview: OverviewDTO | null }) {
  const [url, setUrl] = useState("https://rfs21.nagradion.ru/tournament45510/match/3917638");
  const [leagueId, setLeagueId] = useState("");
  const [seasonId, setSeasonId] = useState("");
  const [friendly, setFriendly] = useState(false);
  const [createMissing, setCreateMissing] = useState(true);
  const [createRegs, setCreateRegs] = useState(true);
  const [autoComplete, setAutoComplete] = useState(true);
  const [busy, setBusy] = useState<"" | "fetch" | "apply" | "merge">("");
  const [protocol, setProtocol] = useState<NagradionProtocol | null>(null);
  const [result, setResult] = useState<NagradionResult | null>(null);
  const [blockError, setBlockError] = useState("");

  const leagues = overview?.leagues ?? [];
  const league = leagues.find((l) => l.id === (leagueId || leagues[0]?.id));
  const seasons = league?.seasons ?? [];
  const effectiveSeasonId = friendly ? "friendly" : seasonId || seasons.find((s) => s.isCurrent)?.id || seasons[0]?.id || "";

  // ---------- Шаг 1: скачать и разобрать ----------
  const load = async () => {
    if (!url.trim()) return toast.error("Вставьте ссылку на матч Наградиона");
    if (!effectiveSeasonId) return toast.error("Выберите сезон (или включите «Товарищеские матчи»)");
    setBusy("fetch");
    setBlockError("");
    const res = await apiPost<FetchResponse>("/api/admin/import/nagradion", {
      mode: "fetch",
      url,
      seasonId: effectiveSeasonId,
    });
    setBusy("");
    if (!res.ok || !res.data?.protocol) {
      toast.error(res.error ?? "Не удалось загрузить матч");
      return;
    }
    setProtocol(res.data.protocol);
    setResult(null);
    toast.success("Матч загружен — проверьте и отредактируйте форму перед записью");
  };

  // ---------- Шаг 3: применить (правленый) протокол ----------
  const apply = async (dryRun: boolean, reopen = false) => {
    if (!protocol) return;
    if (!effectiveSeasonId) return toast.error("Выберите сезон (или включите «Товарищеские матчи»)");
    setBusy("apply");
    setBlockError("");
    const res = await apiPost<ApplyResponse>("/api/admin/import/nagradion", {
      mode: "apply",
      protocol,
      seasonId: effectiveSeasonId,
      dryRun,
      reopen,
      createMissingTeams: createMissing,
      createMissingPersons: createMissing,
      createRegistrations: createRegs,
      autoComplete,
    });
    setBusy("");
    if (!res.ok) {
      const r = res.data?.result;
      if (r) setResult(r);
      setBlockError(res.error ?? "Импорт не удался");
      toast.error(res.error ?? "Импорт не удался");
      return;
    }
    const r = res.data?.result ?? null;
    setResult(r);
    if (dryRun) toast.info(`Проверка без записи: создать ${r?.actions.filter((a) => a.status === "created").length ?? 0}, предупреждений ${r?.warnings.length ?? 0}`);
    else {
      toast.success(`Импорт выполнен: предупреждений ${r?.warnings.length ?? 0}`);
      bump();
    }
  };

  // ---------- Merge профилей тёзок ----------
  const mergePerson = async (fromId: string, toId: string, who: string) => {
    setBusy("merge");
    const res = await apiPost<{ ok: boolean }>("/api/admin/merge", { fromId, toId, type: "person" });
    setBusy("");
    if (!res.ok) {
      toast.error(res.error ?? "Merge не удался");
      return;
    }
    toast.success(`Профили «${who}» объединены — повторите импорт, строка сопоставится`);
    setResult((prev) => (prev ? { ...prev, mergeSuggestions: prev.mergeSuggestions.filter((s) => s.who !== who) } : prev));
  };

  // ---------- утилиты редактирования протокола ----------
  const patch = (fn: (p: NagradionProtocol) => void) => {
    setProtocol((prev) => {
      if (!prev) return prev;
      const next = structuredClone(prev);
      fn(next);
      return next;
    });
  };

  /** «(Не на поле)»: карточка игрока, который уже ушёл по замене */
  const subOutMinute = (side: "home" | "away", name: string): number | null => {
    if (!protocol) return null;
    for (const e of protocol.events) {
      if (e.team === side && e.icon === "substitution" && e.subOut?.name === name) return e.minute;
    }
    return null;
  };

  const reopenable = result?.warnings.some((w) => w.code === "REOPEN_REQUIRED") ?? false;

  return (
    <div className="space-y-4">
      <div>
        <h3 className="flex items-center gap-1.5 text-base font-bold">
          <Globe className="h-4 w-4 text-emerald-600" /> Импорт матча с Наградиона
        </h3>
        <p className="text-xs text-zinc-400">
          Ссылка → проверка и правка протокола в форме → запись · идемпотентно, повтор — обновление
        </p>
      </div>

      {/* ---------- Шаг 1: ссылка и настройки ---------- */}
      <div className="space-y-2 rounded-lg border border-zinc-200 bg-white p-3">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://rfs21.nagradion.ru/tournament45510/match/3917638"
            className="min-w-56 flex-1 font-mono text-xs"
          />
          <Button size="sm" variant="outline" className="text-xs" onClick={load} disabled={busy !== ""}>
            {busy === "fetch" ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <ClipboardCheck className="mr-1 h-3.5 w-3.5" />}
            Загрузить матч
          </Button>
          {protocol && (
            <Button size="sm" variant="ghost" className="text-xs text-zinc-400" onClick={() => { setProtocol(null); setResult(null); setBlockError(""); }} disabled={busy !== ""}>
              <RotateCcw className="mr-1 h-3.5 w-3.5" /> Сбросить
            </Button>
          )}
        </div>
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
      </div>

      {/* ---------- Блокирующая ошибка (в т.ч. «матч завершён») ---------- */}
      {blockError && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-red-700">
            <AlertTriangle className="h-3.5 w-3.5" /> Импорт остановлен
          </p>
          <p className="mt-1 text-xs text-red-700">{blockError}</p>
          {reopenable && protocol && (
            <Button size="sm" className="mt-2 bg-amber-600 text-xs hover:bg-amber-700" onClick={() => apply(false, true)} disabled={busy !== ""}>
              {busy === "apply" ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="mr-1 h-3.5 w-3.5" />}
              Вернуть матч в работу и повторить импорт
            </Button>
          )}
        </div>
      )}

      {/* ---------- Шаг 2: редактируемая форма протокола ---------- */}
      {protocol && (
        <div className="space-y-3">
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 text-xs text-emerald-800">
            <b>Проверьте и при необходимости поправьте данные до записи.</b> Всё, что в форме, уедет в базу как есть:
            счёт, дата, стадион, составы с номерами, должности (выпадающие списки), события, судьи.
          </div>

          {/* Шапка матча */}
          <div className="rounded-lg border border-zinc-200 bg-white p-3">
            <p className="mb-2 text-xs font-semibold text-zinc-600">Матч</p>
            <div className="grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-4">
              <label className="space-y-1">
                <span className="text-zinc-400">Счёт (дом : гости)</span>
                <span className="flex items-center gap-1">
                  <Input
                    type="number" min={0} max={99} value={protocol.score?.home ?? ""}
                    onChange={(e) => patch((p) => {
                      const h = e.target.value === "" ? null : Number(e.target.value);
                      p.score = h === null && (p.score?.away ?? "") === "" ? null : { home: h ?? 0, away: p.score?.away ?? 0 };
                    })}
                    className="h-8 w-12 text-center"
                  />
                  <b>:</b>
                  <Input
                    type="number" min={0} max={99} value={protocol.score?.away ?? ""}
                    onChange={(e) => patch((p) => {
                      const a = e.target.value === "" ? null : Number(e.target.value);
                      p.score = a === null && (p.score?.home ?? "") === "" ? null : { home: p.score?.home ?? 0, away: a ?? 0 };
                    })}
                    className="h-8 w-12 text-center"
                  />
                </span>
              </label>
              <label className="space-y-1">
                <span className="text-zinc-400">Дата и время</span>
                <Input
                  type="datetime-local"
                  value={isoToLocalInput(protocol.kickoff)}
                  onChange={(e) => patch((p) => {
                    p.kickoff = localInputToIso(e.target.value);
                  })}
                  className="h-8"
                />
              </label>
              <label className="space-y-1">
                <span className="text-zinc-400">Тур</span>
                <Input
                  type="number" min={1} max={60} value={protocol.round ?? ""}
                  onChange={(e) => patch((p) => {
                    p.round = e.target.value === "" ? null : Number(e.target.value);
                  })}
                  className="h-8"
                />
              </label>
              <label className="space-y-1">
                <span className="text-zinc-400">Статус источника</span>
                <select
                  className="h-8 w-full rounded-md border border-zinc-200 bg-white px-2"
                  value={protocol.status}
                  onChange={(e) => patch((p) => {
                    p.status = e.target.value === "ended" ? "ended" : "other";
                  })}
                >
                  <option value="ended">сыгран (end)</option>
                  <option value="other">не сыгран</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-zinc-400">Стадион</span>
                <Input
                  value={protocol.stadium.name ?? ""}
                  onChange={(e) => patch((p) => { p.stadium.name = e.target.value || null; })}
                  className="h-8"
                />
              </label>
              <label className="space-y-1">
                <span className="text-zinc-400">Город стадиона</span>
                <Input
                  value={protocol.stadium.city ?? ""}
                  onChange={(e) => patch((p) => { p.stadium.city = e.target.value || null; })}
                  className="h-8"
                />
              </label>
              <label className="space-y-1">
                <span className="text-zinc-400">Турнир</span>
                <Input
                  value={protocol.tournamentName}
                  onChange={(e) => patch((p) => { p.tournamentName = e.target.value; })}
                  className="h-8"
                />
              </label>
            </div>
          </div>

          {/* Команды: составы + штаб */}
          {(["home", "away"] as const).map((side) => {
            const team = protocol.teams[side];
            const sideLabel = side === "home" ? "хозяева" : "гости";
            return (
              <div key={side} className="rounded-lg border border-zinc-200 bg-white p-3">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="text-[10px]">{sideLabel}</Badge>
                  <Input
                    value={team.name}
                    onChange={(e) => patch((p) => { p.teams[side].name = e.target.value; })}
                    className="h-8 w-44 text-xs"
                  />
                  <Input
                    value={team.city ?? ""}
                    placeholder="город"
                    onChange={(e) => patch((p) => { p.teams[side].city = e.target.value || undefined; })}
                    className="h-8 w-28 text-xs"
                  />
                  <span className="text-xs text-zinc-400">состав {team.players.length} · штаб {team.officials.length}</span>
                </div>

                {/* игроки */}
                <div className="overflow-x-auto">
                  <div className="min-w-[540px] space-y-0.5">
                    {team.players.map((pl, i) => {
                      const cross = pl.crossRegistration;
                      return (
                        <div key={i} className="flex items-center gap-1.5 text-xs">
                          <Input
                            type="number" min={1} max={99} placeholder="№" value={pl.number ?? ""}
                            onChange={(e) => patch((p) => { p.teams[side].players[i].number = e.target.value === "" ? null : Number(e.target.value); })}
                            className="h-7 w-11 text-center"
                          />
                          <Input
                            value={pl.name}
                            onChange={(e) => patch((p) => { p.teams[side].players[i].name = e.target.value; })}
                            className={`h-7 flex-1 ${cross ? "font-semibold" : ""}`}
                          />
                          {cross && (
                            <span
                              className="shrink-0 text-[11px] font-semibold text-zinc-400"
                              title={`Сквозная заявка: из заявки ${cross.sourceTeam} · ${cross.sourceTournament}`}
                            >
                              *
                            </span>
                          )}
                          <select
                            className="h-7 rounded-md border border-zinc-200 bg-white px-1"
                            value={pl.bench === 0 ? "0" : "1"}
                            onChange={(e) => patch((p) => { p.teams[side].players[i].bench = e.target.value === "0" ? 0 : 1; })}
                          >
                            <option value="0">старт</option>
                            <option value="1">запас</option>
                          </select>
                          <label className="flex shrink-0 items-center gap-1 text-[11px] text-zinc-500" title="Капитан">
                            <input
                              type="checkbox" checked={pl.captain}
                              onChange={(e) => patch((p) => { p.teams[side].players[i].captain = e.target.checked; })}
                            />
                            К
                          </label>
                          <label className="flex shrink-0 items-center gap-1 text-[11px] text-zinc-500" title="Вратарь">
                            <input
                              type="checkbox" checked={pl.goalkeeper}
                              onChange={(e) => patch((p) => { p.teams[side].players[i].goalkeeper = e.target.checked; })}
                            />
                            ВР
                          </label>
                          <button
                            className="shrink-0 rounded p-1 text-zinc-300 hover:bg-red-50 hover:text-red-500"
                            title="Убрать из протокола"
                            onClick={() => patch((p) => { p.teams[side].players.splice(i, 1); })}
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
                <Button
                  size="sm" variant="ghost" className="mt-1 h-7 text-[11px] text-zinc-400"
                  onClick={() => patch((p) => { p.teams[side].players.push({ name: "", bench: 1, lineupEvents: [] }); })}
                >
                  <Plus className="mr-1 h-3 w-3" /> игрок
                </Button>

                {/* штаб */}
                {team.officials.length > 0 && (
                  <div className="mt-3 border-t border-zinc-100 pt-2">
                    <p className="mb-1 text-[11px] font-semibold text-zinc-500">
                      Штаб на матч
                      <span className="font-normal text-zinc-400"> (клубные должности — «Президент» и т.п. — в матчевый протокол не входят: выберите роль или «не включать»)</span>
                    </p>
                    <div className="space-y-0.5">
                      {team.officials.map((off, i) => {
                        const auto = staffRoleOf(off.role);
                        return (
                          <div key={i} className="flex flex-wrap items-center gap-1.5 text-xs">
                            <UserRound className="h-3.5 w-3.5 shrink-0 text-zinc-300" />
                            <Input
                              value={off.fullName}
                              onChange={(e) => patch((p) => { p.teams[side].officials[i].fullName = e.target.value; })}
                              className="h-7 w-44 flex-1"
                            />
                            <Input
                              value={off.role}
                              placeholder="должность по источнику"
                              onChange={(e) => patch((p) => { p.teams[side].officials[i].role = e.target.value; })}
                              className="h-7 w-40 text-zinc-400"
                            />
                            <select
                              className={`h-7 rounded-md border px-1 ${auto || off.roleCode !== undefined ? "border-zinc-200 bg-white" : "border-amber-300 bg-amber-50"}`}
                              value={off.roleCode ?? auto}
                              title={auto ? "" : "Должность не поддерживается — выберите роль или «не включать»"}
                              onChange={(e) => patch((p) => { p.teams[side].officials[i].roleCode = e.target.value; })}
                            >
                              <option value="">не включать</option>
                              {STAFF_ROLE_OPTIONS.map((r) => (
                                <option key={r.code} value={r.code}>{r.name}</option>
                              ))}
                            </select>
                            <button
                              className="shrink-0 rounded p-1 text-zinc-300 hover:bg-red-50 hover:text-red-500"
                              title="Убрать из протокола"
                              onClick={() => patch((p) => { p.teams[side].officials.splice(i, 1); })}
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
                {team.officials.length === 0 && (
                  <Button
                    size="sm" variant="ghost" className="mt-2 h-7 text-[11px] text-zinc-400"
                    onClick={() => patch((p) => { p.teams[side].officials.push({ fullName: "", role: "Тренер" }); })}
                  >
                    <Plus className="mr-1 h-3 w-3" /> штаб
                  </Button>
                )}
              </div>
            );
          })}

          {/* События */}
          <div className="rounded-lg border border-zinc-200 bg-white p-3">
            <p className="mb-2 text-xs font-semibold text-zinc-600">
              События ({protocol.events.length})
              <span className="font-normal text-zinc-400"> · карточка после своей замены помечается «(Не на поле)»</span>
            </p>
            <div className="space-y-0.5">
              {protocol.events.map((ev, i) => {
                const offAt = ev.author ? subOutMinute(ev.team, ev.author.name) : null;
                const offPitch = offAt !== null && offAt <= ev.minute && (ev.icon === "yellow" || ev.icon === "red" || ev.icon === "yellowred");
                return (
                  <div key={i} className="flex flex-wrap items-center gap-1.5 text-xs">
                    <Input
                      type="number" min={0} max={130} placeholder="′" value={ev.minute}
                      onChange={(e) => patch((p) => { p.events[i].minute = e.target.value === "" ? 0 : Number(e.target.value); })}
                      className="h-7 w-12 text-center"
                    />
                    <select
                      className="h-7 rounded-md border border-zinc-200 bg-white px-1"
                      value={ev.icon}
                      onChange={(e) => patch((p) => { p.events[i].icon = e.target.value; })}
                    >
                      {Object.keys(NAGRADION_EVENT_ICON_MAP).map((icon) => (
                        <option key={icon} value={icon}>{EVENT_LABELS[icon] ?? icon}</option>
                      ))}
                    </select>
                    <select
                      className="h-7 rounded-md border border-zinc-200 bg-white px-1"
                      value={ev.team}
                      onChange={(e) => patch((p) => { p.events[i].team = e.target.value as "home" | "away"; })}
                    >
                      <option value="home">{protocol.teams.home.name.slice(0, 14)}</option>
                      <option value="away">{protocol.teams.away.name.slice(0, 14)}</option>
                    </select>
                    {ev.icon === "substitution" ? (
                      <span className="flex min-w-0 flex-1 items-center gap-1">
                        <Input
                          value={ev.subIn?.name ?? ""} placeholder="вышел" onChange={(e) => patch((p) => { p.events[i].subIn = { name: e.target.value }; })}
                          className="h-7 flex-1"
                        />
                        <span className="text-zinc-400">←</span>
                        <Input
                          value={ev.subOut?.name ?? ""} placeholder="ушёл" onChange={(e) => patch((p) => { p.events[i].subOut = { name: e.target.value }; })}
                          className="h-7 flex-1"
                        />
                      </span>
                    ) : (
                      <span className="flex min-w-0 flex-1 items-center gap-1.5">
                        <Input
                          value={ev.author?.name ?? ""} placeholder="автор" onChange={(e) => patch((p) => { p.events[i].author = { name: e.target.value }; })}
                          className="h-7 flex-1"
                        />
                        {offPitch && (
                          <span className="shrink-0 text-[11px] text-zinc-400" title="Игрок уже заменён (не на поле)">
                            (Не на поле)
                          </span>
                        )}
                      </span>
                    )}
                    <button
                      className="shrink-0 rounded p-1 text-zinc-300 hover:bg-red-50 hover:text-red-500"
                      title="Убрать событие"
                      onClick={() => patch((p) => { p.events.splice(i, 1); })}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
            <Button
              size="sm" variant="ghost" className="mt-1 h-7 text-[11px] text-zinc-400"
              onClick={() => patch((p) => { p.events.push({ icon: "goal", team: "home", minute: 0 }); })}
            >
              <Plus className="mr-1 h-3 w-3" /> событие
            </Button>
          </div>

          {/* Судьи */}
          <div className="rounded-lg border border-zinc-200 bg-white p-3">
            <p className="mb-2 text-xs font-semibold text-zinc-600">Судейская бригада ({protocol.referees.length})</p>
            <div className="space-y-0.5">
              {protocol.referees.map((ref, i) => {
                const auto = refereeRoleOf(ref.role);
                return (
                  <div key={i} className="flex flex-wrap items-center gap-1.5 text-xs">
                    <Input
                      value={ref.fullName}
                      onChange={(e) => patch((p) => { p.referees[i].fullName = e.target.value; })}
                      className="h-7 w-44 flex-1"
                    />
                    <Input
                      value={ref.role}
                      placeholder="по источнику"
                      onChange={(e) => patch((p) => { p.referees[i].role = e.target.value; })}
                      className="h-7 w-36 text-zinc-400"
                    />
                    <select
                      className={`h-7 rounded-md border px-1 ${auto || ref.roleCode !== undefined ? "border-zinc-200 bg-white" : "border-amber-300 bg-amber-50"}`}
                      value={ref.roleCode ?? auto}
                      onChange={(e) => patch((p) => { p.referees[i].roleCode = e.target.value; })}
                    >
                      <option value="">не включать</option>
                      {REFEREE_ROLE_OPTIONS.map((r) => (
                        <option key={r.code} value={r.code}>{r.name}</option>
                      ))}
                    </select>
                    <button
                      className="shrink-0 rounded p-1 text-zinc-300 hover:bg-red-50 hover:text-red-500"
                      title="Убрать из бригады"
                      onClick={() => patch((p) => { p.referees.splice(i, 1); })}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
            <Button
              size="sm" variant="ghost" className="mt-1 h-7 text-[11px] text-zinc-400"
              onClick={() => patch((p) => { p.referees.push({ role: "Главный судья", fullName: "" }); })}
            >
              <Plus className="mr-1 h-3 w-3" /> судья
            </Button>
          </div>

          {/* Кнопки записи */}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" className="text-xs" onClick={() => apply(true)} disabled={busy !== ""}>
              {busy === "apply" ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <ClipboardCheck className="mr-1 h-3.5 w-3.5" />} Проверить без записи
            </Button>
            <Button size="sm" className="bg-emerald-600 text-xs hover:bg-emerald-700" onClick={() => apply(false)} disabled={busy !== ""}>
              <Play className="mr-1 h-3.5 w-3.5" /> Импортировать
            </Button>
          </div>
        </div>
      )}

      {/* ---------- Тёзки: сравнение и Merge ---------- */}
      {result?.mergeSuggestions && result.mergeSuggestions.length > 0 && (
        <div className="space-y-2 rounded-lg border border-violet-200 bg-violet-50 p-3">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-violet-700">
            <GitMerge className="h-3.5 w-3.5" /> Тёзки: объедините профили, затем повторите импорт ({result.mergeSuggestions.length})
          </p>
          {result.mergeSuggestions.map((s) => (
            <div key={s.who} className="rounded-md border border-violet-200 bg-white p-2">
              <p className="text-xs font-semibold text-zinc-700">«{s.who}» — в базе {s.candidates.length} профиля:</p>
              <div className="mt-1 grid gap-2 sm:grid-cols-2">
                {s.candidates.map((c) => (
                  <div key={c.id} className="rounded border border-zinc-100 bg-zinc-50/60 p-2 text-[11px]">
                    <p className="font-semibold text-zinc-700">{c.name}</p>
                    <p className="text-zinc-400">{c.id}</p>
                    <p className="text-zinc-500">{c.teams.length > 0 ? c.teams.join(" · ") : "заявок нет"}</p>
                    <p className="text-zinc-500">{c.roles.join(", ") || "без ролей"}</p>
                    <Button
                      size="sm" variant="outline" className="mt-1 h-6 text-[10px]"
                      onClick={() => mergePerson(c.id, s.candidates.find((x) => x.id !== c.id)!.id, s.who)}
                      disabled={busy !== "" || s.candidates.length !== 2}
                      title={s.candidates.length === 2 ? "Слить этот дубль в оставшийся профиль (Merge доступен супер-админу)" : "Merge — только для двух профилей: обработайте остальные тёзки вручную"}
                    >
                      <GitMerge className="mr-1 h-3 w-3" /> Слить в другой профиль
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          ))}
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

      {/* ---------- План записи / отчёт ---------- */}
      {result && (
        <div className="rounded-lg border border-zinc-200 bg-white p-3">
          <p className="flex items-center gap-1.5 text-xs font-semibold">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
            {result.ok ? (result.dryRun ? "План записи (проверка, без записи)" : "Протокол применён") : "Импорт остановлен"}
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
          {!result.dryRun && result.ok && result.match && (
            <p className="mt-2 text-xs text-zinc-500">
              Матч {result.match.mode === "create" ? "создан" : "обновлён"} — откройте «Протоколы матчей», чтобы проверить карточку.
              Нужно поправить? Отредактируйте форму выше и импортируйте снова — протокол перезапишется.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
