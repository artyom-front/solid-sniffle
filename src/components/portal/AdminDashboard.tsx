"use client";

// Дашборд админки (Ozon-style): KPI-карточки только для администрирования,
// лента «требуют внимания», быстрые действия и свежие изменения.

import { useState } from "react";
import { cn } from "@/lib/utils";
import { useFetch, apiPost, fmtDate } from "./hooks";
import {
  CalendarDays, Radio, ClipboardList, Flag, Ban, CalendarPlus, Trophy, Users,
  Shield, History, ChevronRight, ShieldCheck, Loader2, Trash2,
} from "lucide-react";
import { ArrowRightLeft, CalendarClock } from "lucide-react";
import { toast } from "sonner";

/** v1.0.88 (feedback88): ответ /api/admin/integrity — чужие команды
 *  и матчи в выбранном сезоне (инцидент «ФК Чебоксары-2» из Первенства
 *  оказалась в таблице Чемпионата из-за заявки не в тот сезон). */
interface IntegrityData {
  season: { id: string; name: string; leagueName: string };
  playedMatches: number;
  doubleRegistrations: {
    teamId: string; teamName: string; clubName: string | null;
    activeRegsHere: number; matchesHere: number;
    otherLeagues: { leagueId: string; leagueName: string; seasonName: string; activeRegs: number }[];
  }[];
  /** v1.0.89: заявки здесь, а матчи команды — в другой лиге */
  misplacedTeams: {
    teamId: string; teamName: string; clubName: string | null;
    activeRegsHere: number;
    otherLeagues: { leagueId: string; leagueName: string; seasonName: string; matches: number }[];
  }[];
  /** v1.0.89: заявка есть, матчей здесь нет, сезон идёт */
  idleTeams: {
    teamId: string; teamName: string; clubName: string | null;
    activeRegsHere: number;
  }[];
  foreignMatches: {
    matchId: string; round: number | null; kickoff: string;
    homeTeamName: string; awayTeamName: string;
    foreignTeams: { teamId: string; teamName: string; otherLeagueName: string }[];
  }[];
}

export interface DashboardData {
  kpis: {
    matchesToday: number;
    live: number;
    protocolsPending: number;
    withoutReferee48h: number;
    activeSuspensions: number;
  };
  alerts: { id: string; level: "red" | "amber" | "info"; text: string; matchId: string | null }[];
  recentAudit: { id: string; userEmail: string | null; entity: string; entityId: string; action: string; createdAt: string }[];
}

const ACTION_LABELS: Record<string, string> = {
  CREATE: "создан",
  UPDATE: "изменён",
  DELETE: "удалён",
  MERGE: "merge",
  COMPLETE: "завершён",
  WO_ASSIGN: "техпоражение",
  RESET: "сброшен",
};

interface Props {
  data: DashboardData | null;
  version: number;
  onOpenMatch: (id: string) => void;
  onNavigate: (section: string) => void;
  role: string;
  /** v1.0.88: выбранный в контекст-баре сезон — для проверки целостности */
  seasonId?: string | null;
  seasonName?: string | null;
  leagueName?: string | null;
}

const KPI_NAV_ROLES: Record<string, string[]> = {
  protocol: ["REFEREE", "CLUB_ADMIN", "LEAGUE_ADMIN", "SUPER_ADMIN"],
  matches: ["LEAGUE_ADMIN", "SUPER_ADMIN"],
  kdc: ["LEAGUE_ADMIN", "SUPER_ADMIN"],
};

export default function AdminDashboard({ data, version, onOpenMatch, onNavigate, role, seasonId, seasonName, leagueName }: Props) {
  const k = data?.kpis;
  // Свежие изменения — лениво подтягиваем из журнала при открытом дашборде
  // (журнал — раздел супер-админа; остальным хватает recentAudit из дашборда)
  const { data: audit } = useFetch<{ logs: { id: string; userEmail: string | null; entity: string; action: string; createdAt: string }[] }>(
    role === "SUPER_ADMIN" ? "/api/admin/audit?limit=8" : null,
    version
  );

  const kpis = [
    // v1.0.32 · каждая KPI ведёт к месту, где с ней работают — дашборд
    // утилитарный, а не «красивые цифры»
    { label: "Матчей сегодня", value: k?.matchesToday ?? "—", icon: CalendarDays, color: "text-emerald-600 bg-emerald-50", hint: "открыть протоколы", section: "protocol" },
    { label: "Идут сейчас", value: k?.live ?? "—", icon: Radio, color: "text-red-600 bg-red-50", hint: "открыть протоколы", section: "protocol" },
    { label: "Протоколов к вводу", value: k?.protocolsPending ?? "—", icon: ClipboardList, color: "text-amber-600 bg-amber-50", hint: "открыть протоколы", section: "protocol" },
    { label: "Без судьи ≤48 ч", value: k?.withoutReferee48h ?? "—", icon: Flag, color: "text-orange-600 bg-orange-50", hint: "назначить арбитров", section: "matches" },
    { label: "Активных дисквалов", value: k?.activeSuspensions ?? "—", icon: Ban, color: "text-red-600 bg-red-50", hint: "открыть КДК", section: "kdc" },
  ];

  const quickActions = [
    { label: "Создать матч", icon: CalendarPlus, section: "matches", roles: ["LEAGUE_ADMIN", "SUPER_ADMIN"] },
    { label: "Лига и сезон", icon: Trophy, section: "tournaments", roles: ["LEAGUE_ADMIN", "SUPER_ADMIN"] },
    { label: "Добавить человека", icon: Users, section: "people", roles: ["CLUB_ADMIN", "LEAGUE_ADMIN", "SUPER_ADMIN"] },
    { label: "Заявить игрока", icon: ArrowRightLeft, section: "registrations", roles: ["CLUB_ADMIN", "LEAGUE_ADMIN", "SUPER_ADMIN"] },
    { label: "Расписание туров", icon: CalendarClock, section: "schedule", roles: ["LEAGUE_ADMIN", "SUPER_ADMIN"] },
    { label: "Клубы и команды", icon: Shield, section: "teams", roles: ["CLUB_ADMIN", "LEAGUE_ADMIN", "SUPER_ADMIN"] },
  ].filter((a) => a.roles.includes(role));

  const recent = audit?.logs ?? data?.recentAudit ?? [];

  return (
    <div className="space-y-5">
      {/* ---------- KPI: кликабельные ---------- */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {kpis.map((kpi) => {
          const allowed = !!kpi.section && (KPI_NAV_ROLES[kpi.section]?.includes(role) ?? false);
          return (
            <button
              key={kpi.label}
              onClick={() => allowed && onNavigate(kpi.section)}
              className={cn(
                "rounded-xl border border-zinc-200 bg-white p-4 text-left transition-colors",
                allowed ? "hover:border-emerald-300 hover:bg-emerald-50/40" : "cursor-default"
              )}
            >
              <div className="flex items-center justify-between">
                <span className={cn("flex h-9 w-9 items-center justify-center rounded-lg", kpi.color)}>
                  <kpi.icon className="h-4.5 w-4.5" />
                </span>
                <span className="font-mono text-2xl font-black text-zinc-900 tabular">{kpi.value}</span>
              </div>
              <p className="mt-2 text-xs font-bold text-zinc-700">{kpi.label}</p>
              <p className={cn("text-xs", allowed ? "text-emerald-600" : "text-zinc-400")}>{allowed ? `${kpi.hint} →` : kpi.hint}</p>
            </button>
          );
        })}
      </div>

      {/* ---------- Целостность лиги (v1.0.88, feedback88) ---------- */}
      {(role === "LEAGUE_ADMIN" || role === "SUPER_ADMIN") && (
        <IntegrityCard seasonId={seasonId ?? null} seasonName={seasonName ?? null} leagueName={leagueName ?? null} onOpenMatch={onOpenMatch} />
      )}

      <div className="grid gap-4 xl:grid-cols-[1.2fr_1fr]">
        {/* ---------- Требуют внимания ---------- */}
        <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
          <div className="flex items-center gap-2 border-b border-zinc-100 px-4 py-3">
            <History className="h-4 w-4 text-amber-600" />
            <p className="text-sm font-bold text-zinc-800">Требуют внимания</p>
            <span className="ml-auto rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-bold text-zinc-500">{data?.alerts.length ?? 0}</span>
          </div>
          <div className="max-h-96 overflow-y-auto scrollbar-s21">
            {(data?.alerts.length ?? 0) === 0 && (
              <p className="py-8 text-center text-sm text-zinc-400">Всё под контролем — алертов нет</p>
            )}
            {data?.alerts.map((a) => (
              <button
                key={a.id}
                onClick={() => a.matchId && onOpenMatch(a.matchId)}
                className="flex w-full items-center gap-3 border-b border-zinc-100 px-4 py-3 text-left transition-colors last:border-b-0 hover:bg-zinc-50"
              >
                <span className={cn("h-2 w-2 shrink-0 rounded-full", a.level === "red" ? "bg-red-600" : "bg-amber-500")} />
                <span className="min-w-0 flex-1 text-sm text-zinc-600">{a.text}</span>
                {a.matchId && (
                  <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-emerald-600">
                    протокол <ChevronRight className="h-3.5 w-3.5" />
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-4">
          {/* ---------- Быстрые действия ---------- */}
          <div className="rounded-xl border border-zinc-200 bg-white p-4">
            <p className="mb-3 text-sm font-bold text-zinc-800">Быстрые действия</p>
            <div className="grid grid-cols-2 gap-2">
              {quickActions.map((a) => (
                <button
                  key={a.label}
                  onClick={() => onNavigate(a.section)}
                  className="flex items-center gap-2.5 rounded-lg border border-zinc-200 px-3 py-2.5 text-left text-xs font-semibold text-zinc-700 transition-colors hover:border-emerald-300 hover:bg-emerald-50/50 hover:text-emerald-800"
                >
                  <a.icon className="h-4 w-4 shrink-0 text-emerald-600" />
                  {a.label}
                </button>
              ))}
            </div>
          </div>

          {/* ---------- Свежие изменения (v1.0.42: журнал — только супер-админу) ---------- */}
          {role === "SUPER_ADMIN" && (
          <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
            <div className="flex items-center justify-between border-b border-zinc-100 px-4 py-3">
              <p className="text-sm font-bold text-zinc-800">Свежие изменения</p>
              <button onClick={() => onNavigate("audit")} className="text-xs font-semibold text-emerald-600 hover:text-emerald-700">
                весь журнал →
              </button>
            </div>
            <div className="max-h-64 overflow-y-auto scrollbar-s21">
              {recent.length === 0 && <p className="py-6 text-center text-sm text-zinc-400">Изменений пока нет</p>}
              {recent.slice(0, 8).map((l) => (
                <div key={l.id} className="flex items-center gap-2.5 border-b border-zinc-100 px-4 py-2 text-xs last:border-b-0">
                  <span className={cn(
                    "shrink-0 rounded px-1.5 py-0.5 font-semibold",
                    l.action === "CREATE" ? "bg-emerald-50 text-emerald-700" :
                    l.action === "DELETE" ? "bg-red-50 text-red-600" :
                    l.action === "COMPLETE" || l.action === "WO_ASSIGN" ? "bg-amber-50 text-amber-700" :
                    "bg-zinc-100 text-zinc-500"
                  )}>
                    {ACTION_LABELS[l.action] ?? l.action.toLowerCase()}
                  </span>
                  <span className="shrink-0 font-medium text-zinc-700">{l.entity}</span>
                  <span className="min-w-0 flex-1 truncate text-zinc-400">{l.userEmail ?? "система"}</span>
                  <span className="shrink-0 text-zinc-300">{fmtDate(l.createdAt, false)}</span>
                </div>
              ))}
            </div>
          </div>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * v1.0.88 (feedback88 · «ФК Чебоксары-2» оказалась в таблице Чемпионата,
 * хотя играет в Первенстве): проверка целостности выбранного сезона.
 * Находит: чужие заявки (команда активна в ДВУХ лигах), заявки не в той
 * лиге (v1.0.89: заявка здесь, а матчи — в другой лиге; заявка без единого
 * матча в идущем сезоне) и чужие матчи (команда играет здесь без заявки,
 * но заявлена в другой лиге). Действие: снять заявку команды с сезона —
 * команда уходит из таблицы.
 */
function IntegrityCard({ seasonId, seasonName, leagueName, onOpenMatch }: {
  seasonId: string | null;
  seasonName: string | null;
  leagueName: string | null;
  onOpenMatch: (id: string) => void;
}) {
  const [checkV, setCheckV] = useState(0);
  const [busy, setBusy] = useState("");
  const { data } = useFetch<IntegrityData>(seasonId && checkV > 0 ? `/api/admin/integrity?seasonId=${seasonId}` : null, checkV);
  const canCheck = !!seasonId;

  async function removeTeam(teamId: string, teamName: string) {
    if (!seasonId) return;
    if (!confirm(
      `Снять команду «${teamName}» с этого сезона?\n\nЕё заявки здесь будут удалены — команда уйдёт из турнирной таблицы. Заявки в других лигах не тронутся.`
    )) return;
    setBusy(teamId);
    const res = await apiPost<{ removed: number; teamName: string }>("/api/admin/integrity", {
      action: "removeTeamFromSeason", teamId, seasonId,
    });
    setBusy("");
    if (!res.ok) return toast.error(res.error, { duration: 8000 });
    toast.success(`Команда «${res.data?.teamName}» снята с сезона: удалено заявок ${res.data?.removed}. Таблица обновится при перезагрузке`);
    setCheckV((v) => v + 1);
  }

  const doubles = data?.doubleRegistrations ?? [];
  const misplaced = data?.misplacedTeams ?? [];
  const idle = data?.idleTeams ?? [];
  const foreign = data?.foreignMatches ?? [];
  const findings = doubles.length + misplaced.length + idle.length + foreign.length;

  return (
    <div className="rounded-xl border border-zinc-200 bg-white">
      <div className="flex flex-wrap items-center gap-2 border-b border-zinc-100 px-4 py-3">
        <ShieldCheck className="h-4 w-4 text-emerald-600" />
        <p className="text-sm font-bold text-zinc-800">Целостность лиги</p>
        <span className="min-w-0 truncate text-xs text-zinc-400">
          {seasonId ? `${leagueName ?? "лига"} · ${seasonName ?? "сезон"}` : "выберите лигу и сезон в контекст-баре"}
        </span>
        <button
          onClick={() => setCheckV((v) => v + 1)}
          disabled={!canCheck || busy !== ""}
          className={cn(
            "ml-auto flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors",
            canCheck ? "bg-emerald-600 text-white hover:bg-emerald-700" : "cursor-not-allowed bg-zinc-100 text-zinc-400"
          )}
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />}
          Проверить
        </button>
      </div>
      {data && (
        <div className="max-h-80 space-y-2 overflow-y-auto p-3 scrollbar-s21">
          {findings === 0 && (
            <p className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2.5 text-sm text-emerald-700">
              <ShieldCheck className="h-4 w-4 shrink-0" /> Замечаний нет — чужих команд и матчей в сезоне не найдено
            </p>
          )}
          {doubles.map((d) => (
            <div key={d.teamId} className="rounded-xl border border-amber-200 bg-amber-50/60 p-3">
              <p className="text-sm font-bold text-amber-900">«{d.teamName}»{d.clubName ? ` · ${d.clubName}` : ""}</p>
              <p className="mt-0.5 text-xs leading-snug text-amber-800">
                Заявлена в этом сезоне ({d.activeRegsHere} активных заявок, матчей: {d.matchesHere}) и одновременно —{" "}
                {d.otherLeagues.map((l) => `в «${l.leagueName}» (${l.seasonName}, заявок: ${l.activeRegs})`).join(", ")}.
                Если команда должна играть только там — снимите заявку здесь, и она уйдёт из таблицы.
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {d.matchesHere > 0 ? (
                  <span className="text-xs text-amber-700">
                    У команды {d.matchesHere} матч(а/ей) в этом сезоне — сначала перенесите или удалите их (раздел «Матчи»)
                  </span>
                ) : (
                  <button
                    onClick={() => removeTeam(d.teamId, d.teamName)}
                    disabled={busy === d.teamId}
                    className="flex h-9 items-center gap-1.5 rounded-lg bg-red-600 px-3 text-xs font-semibold text-white hover:bg-red-700"
                  >
                    {busy === d.teamId ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                    Снять заявку с сезона
                  </button>
                )}
              </div>
            </div>
          ))}
          {misplaced.map((t) => (
            <div key={t.teamId} className="rounded-xl border border-red-200 bg-red-50/60 p-3">
              <p className="text-sm font-bold text-red-900">«{t.teamName}»{t.clubName ? ` · ${t.clubName}` : ""}</p>
              <p className="mt-0.5 text-xs leading-snug text-red-800">
                Заявлена в этом сезоне ({t.activeRegsHere} активных заявок), но не сыграла здесь ни одного матча — все её матчи проходят{" "}
                {t.otherLeagues.map((l) => `в «${l.leagueName}» (${l.seasonName}, матчей: ${l.matches})`).join(", ")}.
                Похоже, заявки попали в чужую лигу: снимите их здесь, и команда уйдёт из таблицы.
              </p>
              <button
                onClick={() => removeTeam(t.teamId, t.teamName)}
                disabled={busy === t.teamId}
                className="mt-2 flex h-9 items-center gap-1.5 rounded-lg bg-red-600 px-3 text-xs font-semibold text-white hover:bg-red-700"
              >
                {busy === t.teamId ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                Снять заявку с сезона
              </button>
            </div>
          ))}
          {idle.map((t) => (
            <div key={t.teamId} className="rounded-xl border border-zinc-200 bg-zinc-50 p-3">
              <p className="text-sm font-bold text-zinc-800">«{t.teamName}»{t.clubName ? ` · ${t.clubName}` : ""}</p>
              <p className="mt-0.5 text-xs leading-snug text-zinc-600">
                Заявлена в этом сезоне ({t.activeRegsHere} активных заявок), но не играет: ни одного матча, при том что в сезоне уже
                сыграно {data?.playedMatches ?? 0}. Если команда не участвует в этом турнире — снимите заявку, и она уйдёт из таблицы.
              </p>
              <button
                onClick={() => removeTeam(t.teamId, t.teamName)}
                disabled={busy === t.teamId}
                className="mt-2 flex h-9 items-center gap-1.5 rounded-lg bg-zinc-700 px-3 text-xs font-semibold text-white hover:bg-zinc-800"
              >
                {busy === t.teamId ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                Снять заявку с сезона
              </button>
            </div>
          ))}
          {foreign.map((m) => (
            <button
              key={m.matchId}
              onClick={() => onOpenMatch(m.matchId)}
              className="w-full rounded-xl border border-zinc-200 bg-white p-3 text-left transition-colors hover:border-emerald-300 hover:bg-emerald-50/30"
            >
              <p className="text-sm font-semibold text-zinc-800">
                Матч {m.round != null ? `· ${m.round} тур · ` : ""}«{m.homeTeamName}» — «{m.awayTeamName}»
              </p>
              <p className="mt-0.5 text-xs text-zinc-500">
                {m.foreignTeams
                  .map((t) => `«${t.teamName}» играет без заявки здесь, но заявлена в «${t.otherLeagueName}»`)
                  .join("; ")}{" "}
                · нажмите, чтобы открыть матч
              </p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
