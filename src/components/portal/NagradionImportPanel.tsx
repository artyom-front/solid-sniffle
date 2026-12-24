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
//     должности штаба и судей, события (карточка после своей замены
//     помечается «(Не на поле)»), сквозную заявку (метка «*» со
//     сноской — международная конвенция, у Наградиона — буква «ф»);
//  3. «Импортировать» — запись; отчёт показывает план/предупреждения.
//     Если матч уже завершён — кнопка «Вернуть матч в работу и повторить»
//     (протокол перезапишется, дисциплина пересчитается).
//
// v1.0.92 (feedback92 · «протокол матча без штаба»): КАЖДАЯ строка
//  штаба пишет персону в протокол матча — Наградион перечисляет этих
//  людей в штабе матча («Президент», «Вице-президент», старые
//  специальности каталога), значит и здесь они должны быть в штабе.
//  Один плоский список должностей (системные роли + специальности,
//  разделения «роль в матче»/«клубная должность» больше нет):
//  системная роль дополнительно даёт заявку сезона, специальность —
//  карточку человека. Тёзка выбирается ОДИН раз в блоке «Тёзки»
//  (в строках — бейдж-индикатор, не второй селект). «Персона в штаб»
//  доступна всегда, не только при пустом списке.
//
// v1.0.65 — ТЁЗКИ (инцидент «Кураков Роман», матч 3917646: два профиля в
// базе → гол и автогол не записались → матч завершился 1:5 вместо 2:6):
//  • тёзки видны СРАЗУ после «Загрузить матч», а не после записи;
//  • в строке игрока/представителя — выбор профиля (или «другой человек —
//    создать профиль»): Merge не обязателен, тёзки бывают разными людьми;
//  • Merge доступен тут же (сравнение бок-о-бок), повторное нажатие и
//    пересекающиеся профили больше не дают ошибку;
//  • матч с несопоставленными строками не завершается автоматически —
//    отчёт говорит, что именно не записалось.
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
import { Globe, Loader2, Play, ClipboardCheck, AlertTriangle, CheckCircle2, RotateCcw, GitMerge, X, Plus, UserRound, UserCheck, ShieldAlert } from "lucide-react";
import { apiPost, useFetch } from "./hooks";
import type { OverviewDTO } from "./types";
import type { NagradionProtocol, NagradionMergeSuggestion, NagradionMergeCandidate, NagradionTeamMapping } from "@/lib/nagradion/types";
import { NAGRADION_EVENT_ICON_MAP, NAGRADION_STAFF_ROLE_MAP, NAGRADION_REFEREE_ROLE_MAP, NEW_PERSON_PICK, NEW_PERSON_ROLELESS, NEW_TEAM_PICK, personPickKey, teamPickKey, mergeGroupsConflict } from "@/lib/nagradion/types";
import { STAFF_ROLE_OPTIONS } from "@/lib/registration-roles";
import { hasRefereeCorpsRole } from "@/lib/roles";
import { SYSTEM_ROLES } from "@/lib/roles";
import { ROLE_LABELS, REGISTRATION_ROLE_LABELS } from "@/lib/labels";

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
  sourceScore?: { home: number; away: number } | null;
  unmapped?: { events: number; persons: number };
  /** v1.0.86: сколько трансферов сделано (заявка закрыта + создана) */
  transferred?: number;
  mergeSuggestions: NagradionMergeSuggestion[];
  /** профили, применённые по выбору из формы (для «создать профиль» — id новой персоны) */
  picked?: { key: string; personId: string; name: string; created: boolean }[];
  /** v1.0.87: план по командам — что импорт сделал/сделает с каждой стороной */
  teamSuggestions?: { home: NagradionTeamMapping | null; away: NagradionTeamMapping | null };
}

interface FetchResponse {
  ok: boolean;
  protocol?: NagradionProtocol;
  /** тёзки базы для ФИО протокола — показываются в форме до записи */
  suggestions?: NagradionMergeSuggestion[];
  /** v1.0.89 (feedback89): превью персонала — кто будет создан
   *  (зелёным), кто существует (обычным), специальность штаба */
  persons?: PersonPreviewRow[];
}

interface PersonPreviewRow {
  who: string;
  key: string;
  status: "new" | "exact" | "multi";
  personId: string | null;
  roleNames: string[];
  /** v1.0.90: существующая специальность «c:<id>», совпадающая с должностью */
  specialtyCode: string | null;
  newSpecialty: string | null;
}

interface ApplyResponse {
  ok: boolean;
  error?: string;
  result?: NagradionResult;
  /** v1.0.87: серая зона похожести команд — кандидаты для блока маппинга */
  teamSuggestions?: { home: NagradionTeamMapping | null; away: NagradionTeamMapping | null };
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

/** Карточка тёзки одной строкой: дата рождения, команды, история — по ним отличают людей */
function candidateLabel(c: NagradionMergeCandidate): string {
  const parts = [c.birthDate ? `род. ${c.birthDate}` : "дата рождения не указана"];
  if (c.teams.length > 0) parts.push(c.teams.join(", "));
  const history: string[] = [];
  if (c.events) history.push(`событий: ${c.events}`);
  if (c.lineups) history.push(`матчей в составе: ${c.lineups}`);
  if (history.length === 0) history.push("истории нет");
  // v1.0.91: дата заведения — последний признак для «пустых» тёзок
  if (c.createdAt) history.push(`заведён ${c.createdAt.slice(0, 10).split("-").reverse().join(".")}`);
  return `${parts.join(" · ")} · ${history.join(", ")}`;
}

/** Роль профиля по-русски (PRESIDENT → «Президент / председатель»,
 *  COACH → «Главный тренер») — обе карты ролей: профильная и заявочная */
const roleLabel = (code: string) => ROLE_LABELS[code] ?? REGISTRATION_ROLE_LABELS[code] ?? code;

/**
 * Конфликт ролей между кандидатами-тёзками (v1.0.67 → обобщено v1.0.85,
 * feedback85 №1а — «Мингалеев»): у пары профилей РАЗНЫЕ группы ролей —
 * судейский корпус (officials) против клубной/врачебной (team/medicine).
 * В федерации это, как правило, РАЗНЫЕ профили одного ФИО (судья в одной
 * лиге, представитель/игрок/врач — в другой): сливать их нельзя.
 * Обобщение: конфликт = любые ДВЕ разные группы, а не только судья×клуб —
 * врач против игрока лечится так же (медицина — нейтральная сторона,
 * не клубный сотрудник). Профили без ролей (unknown) сливаемы.
 */
function rolesConflict(a: NagradionMergeCandidate, b: NagradionMergeCandidate): boolean {
  return mergeGroupsConflict(a, b);
}

/** Группа ролей кандидата — подпись в карточке («судейский корпус») */
function groupLabelOf(c: NagradionMergeCandidate): string | null {
  if (hasRefereeCorpsRole(c.roles)) return "судейский корпус";
  if (c.roles.includes("DOCTOR")) return "медицина";
  if (c.roles.length > 0 && c.roles.every((r) => !r.startsWith("c:"))) return "клубный профиль";
  return null;
}

/** Группы тёзок из загрузки + неразрешённые из отчёта записи (по нормализованному ФИО) */
function unionSuggestions(base: NagradionMergeSuggestion[], extra: NagradionMergeSuggestion[]): NagradionMergeSuggestion[] {
  const out = base.map((s) => ({ ...s }));
  for (const s of extra) {
    const key = personPickKey(s.who);
    const i = out.findIndex((x) => personPickKey(x.who) === key);
    if (i >= 0) out[i] = s;
    else out.push(s);
  }
  return out;
}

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
  /** v1.0.87 (feedback87 · «ФК Рубин» задублировался): план маппинга
   *  команд — чем импорт связывает каждую сторону (точное название /
   *  другое написание / авто-похожесть / выбор админа / новая), для
   *  «серой зоны» 72–85% — кандидаты на подтверждение человеком */
  const [teamSuggestions, setTeamSuggestions] = useState<{ home: NagradionTeamMapping | null; away: NagradionTeamMapping | null } | null>(null);
  // тёзки: группы кандидатов по ФИО (после загрузки и после каждой записи)
  const [suggestions, setSuggestions] = useState<NagradionMergeSuggestion[]>([]);
  const [mergeErrors, setMergeErrors] = useState<Record<string, string>>({});
  const [mergedNames, setMergedNames] = useState<string[]>([]);
  /** v1.0.86 (feedback86 №3): итог успешно импортированного матча —
   *  зелёный баннер с итогами, пока панель чиста и готова к следующей ссылке */
  const [importedSummary, setImportedSummary] = useState<NagradionResult | null>(null);
  /** v1.0.67: стадион как его распарсил Наградион — для опции «создать»
   *  в селекте стадионов (выбор из справочника важнее автосоздания) */
  const [parsedStadium, setParsedStadium] = useState<NagradionProtocol["stadium"] | null>(null);
  /** v1.0.89 (feedback89): превью персонала протокола — зелёная
   *  подсветка «будет создан с нуля» до записи */
  const [personsPreview, setPersonsPreview] = useState<PersonPreviewRow[]>([]);

  const leagues = overview?.leagues ?? [];
  const league = leagues.find((l) => l.id === (leagueId || leagues[0]?.id));
  const seasons = league?.seasons ?? [];
  const effectiveSeasonId = friendly ? "friendly" : seasonId || seasons.find((s) => s.isCurrent)?.id || seasons[0]?.id || "";

  // справочник стадионов: импорт ВЫБИРАЕТ существующую арену, а не создаёт
  const { data: stadiumsData } = useFetch<{ stadiums: { id: string; name: string; city: string | null }[] }>("/api/admin/stadiums");
  const stadiums = stadiumsData?.stadiums ?? [];
  // v1.0.90 (feedback90 · «ФИО — Роль»): каталог специальностей —
  // существующие роли штаба для селекта; несуществующая создаётся
  const { data: customRolesData } = useFetch<{ customRoles: { id: string; code: string; name: string }[] }>("/api/admin/customroles");
  const customRoles = customRolesData?.customRoles ?? [];

  // ---------- Шаг 1: скачать и разобрать ----------
  const load = async () => {
    if (!url.trim()) return toast.error("Вставьте ссылку на матч Наградиона");
    if (!effectiveSeasonId) return toast.error("Выберите сезон (или включите «Товарищеские матчи»)");
    setBusy("fetch");
    setBlockError("");
    setImportedSummary(null); // новая загрузка — прошлый успех больше неактуален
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
    setParsedStadium({ ...res.data.protocol.stadium });
    setResult(null);
    setTeamSuggestions(null);
    setSuggestions(res.data.suggestions ?? []);
    setPersonsPreview(res.data.persons ?? []);
    setMergeErrors({});
    setMergedNames([]);
    const namesakes = (res.data.suggestions ?? []).length;
    toast.success(
      namesakes > 0
        ? `Матч загружен. Внимание: у ${namesakes} ФИО в базе несколько профилей — укажите нужный в форме (блок «Тёзки»)`
        : "Матч загружен — проверьте и отредактируйте форму перед записью"
    );
  };

  // ---------- Стадион: выбор из справочника (v1.0.67) ----------
  const normStadium = (s: { name: string | null; city?: string | null }) =>
    `${(s.name ?? "").trim().toLowerCase()}|${(s.city ?? "").trim().toLowerCase().replace(/^г\.\s*/, "")}`;
  /** значение селекта: id существующего стадиона при точном совпадении
   *  имени+города, иначе «— не указывать —» (создание — явная опция) */
  const stadiumPick = (() => {
    if (!protocol?.stadium.name) return "";
    const hit = stadiums.find((s) => normStadium(s) === normStadium(protocol.stadium));
    return hit?.id ?? "";
  })();
  const setStadiumPick = (v: string) => {
    if (v === "__new__") {
      const st = parsedStadium ?? { name: null, city: null, address: null };
      patch((p) => { p.stadium = { ...st }; });
      return;
    }
    if (!v) {
      patch((p) => { p.stadium = { name: null, city: null, address: null }; });
      return;
    }
    const st = stadiums.find((s) => s.id === v);
    if (st) patch((p) => { p.stadium = { name: st.name, city: st.city, address: null }; });
  };
  const stadiumExact = !!protocol?.stadium.name && stadiums.some((s) => normStadium(s) === normStadium(protocol.stadium));

  // ---------- v1.0.87: маппинг команд (серая зона похожести) ----------
  /** Текущий выбор для команды стороны матча: id существующей | NEW_TEAM_PICK | undefined */
  const teamPickOf = (side: "home" | "away"): string | undefined => {
    const name = protocol?.teams[side].name;
    if (!name) return undefined;
    const key = teamPickKey(name);
    return key ? protocol?.teamPicks?.[key] : undefined;
  };
  /** Выбор человека: «связать с существующей» (id) или «создать новую».
   *  Уезжает в protocol.teamPicks → apply.ts (серая зона без выбора не пишет) */
  const setTeamPick = (side: "home" | "away", value: string) => {
    const name = protocol?.teams[side].name;
    if (!name) return;
    const key = teamPickKey(name);
    if (!key) return;
    patch((p) => {
      if (!p.teamPicks) p.teamPicks = {};
      p.teamPicks[key] = value;
    });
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
      // v1.0.87: серая зона команд — панель сразу показывает блок
      // маппинга с кандидатами (не нужен повторный «проверить без записи»)
      const ts = res.data?.teamSuggestions ?? r?.teamSuggestions;
      if (ts && (ts.home || ts.away)) setTeamSuggestions(ts);
      setBlockError(res.error ?? "Импорт не удался");
      toast.error(res.error ?? "Импорт не удался");
      return;
    }
    const r = res.data?.result ?? null;
    setResult(r);
    if (r?.teamSuggestions) setTeamSuggestions(r.teamSuggestions);
    // тёзки, оставшиеся неразрешёнными, — в блок «Тёзки» (группы из загрузки
    // сохраняются: выбор профиля в строках продолжают быть видны)
    if (r) setSuggestions((prev) => unionSuggestions(prev, r.mergeSuggestions));
    // «другой человек — создать профиль» сработал: запоминаем созданный
    // профиль вместо «создать», иначе повторный импорт создаст ещё один дубль
    if (r && !dryRun) rememberCreatedPicks(r.picked ?? []);
    if (dryRun) toast.info(`Проверка без записи: создать ${r?.actions.filter((a) => a.status === "created").length ?? 0}, предупреждений ${r?.warnings.length ?? 0}`);
    else {
      const notCompleted = r?.warnings.some((w) => w.code === "NOT_COMPLETED") ?? false;
      // v1.0.86 (feedback86 №3): успешный импорт ВИДЕН и форма ЧИСТА.
      // Отчёт остаётся (баннер + таблица ниже), а протокол, тёзки и
      // выборы сбрасываются: панель возвращается в исходное состояние —
      // можно вставлять следующую ссылку, ничего не напоминает о прошлом
      // матче. Если записано не всё (тёзки не разрешены) — форма ОСТАЁТСЯ
      // (иначе нечего доразрешать), сброс только при полном успехе.
      if (r?.ok && !notCompleted) {
        toast.success("Матч импортирован");
        setImportedSummary(r);
        setProtocol(null);
        setResult(null);
        setTeamSuggestions(null);
        setSuggestions([]);
        setMergeErrors({});
        setMergedNames([]);
        setParsedStadium(null);
        setBlockError("");
      } else {
        if (notCompleted) toast.warning(`Протокол записан не целиком — матч оставлен в работе. Неразрешённых строк: ${r?.unmapped?.persons ?? "?"}, событий: ${r?.unmapped?.events ?? "?"}`);
        else toast.success(`Импорт выполнен: предупреждений ${r?.warnings.length ?? 0}`);
      }
      bump();
    }
  };

  // ---------- Merge профилей тёзок ----------
  const mergePerson = async (fromId: string, toId: string, who: string) => {
    const key = personPickKey(who);
    setMergeErrors((prev) => ({ ...prev, [key]: "" }));
    setBusy("merge");
    const res = await apiPost<{ ok: boolean; alreadyMerged?: boolean; transferred?: Record<string, number> }>("/api/admin/merge", {
      fromId,
      toId,
      type: "person",
    });
    setBusy("");
    if (!res.ok) {
      // ошибка — рядом с карточками тёзок (не только тостом): объясняет, что делать
      setMergeErrors((prev) => ({ ...prev, [key]: res.error ?? "Merge не удался" }));
      toast.error(res.error ?? "Merge не удался");
      return;
    }
    const moved = res.data?.transferred;
    const total = moved ? Object.values(moved).reduce((a, b) => a + b, 0) : null;
    if (res.data?.alreadyMerged) {
      toast.info(`«${who}»: этот профиль уже был объединён ранее — в базе остался один, строка сопоставится сама`);
    } else {
      toast.success(
        total === 0
          ? `Профили «${who}» объединены (у дубля не было своей истории)`
          : `Профили «${who}» объединены — в оставшийся профиль передано записей: ${total}. Повторите импорт`
      );
    }
    setSuggestions((prev) => prev.filter((s) => personPickKey(s.who) !== key));
    setMergedNames((prev) => (prev.includes(who) ? prev : [...prev, who]));
    // выбор в строке — на оставшийся профиль (выбранный ранее дубль удалён)
    patch((p) => {
      if (!p.personPicks) return;
      const cur = p.personPicks[key];
      if (cur === undefined) return;
      if (cur === fromId || cur === toId) p.personPicks[key] = toId;
    });
  };

  // ---------- тёзки: выбор профиля в строке формы ----------
  /** После записи: «создать профиль» → id созданного профиля (в выборе и в карточках тёзок) */
  const rememberCreatedPicks = (picked: NonNullable<NagradionResult["picked"]>) => {
    const created = picked.filter((p) => p.created);
    if (created.length === 0) return;
    setProtocol((prev) => {
      if (!prev?.personPicks) return prev;
      const next = structuredClone(prev);
      for (const p of created) {
        if (next.personPicks?.[p.key] === NEW_PERSON_PICK) next.personPicks[p.key] = p.personId;
      }
      return next;
    });
    setSuggestions((prev) =>
      prev.map((s) => {
        const key = personPickKey(s.who);
        const add = created.filter((p) => p.key === key && !s.candidates.some((c) => c.id === p.personId));
        if (add.length === 0) return s;
        return {
          ...s,
          candidates: [
            ...s.candidates.map((c) => ({ ...c })),
            ...add.map((p) => ({ id: p.personId, name: p.name, teams: [], roles: [], birthDate: null, events: 0, lineups: 0 })),
          ],
        };
      })
    );
  };

  const groupFor = (fullName: string) => suggestions.find((s) => s.who === fullName || personPickKey(s.who) === personPickKey(fullName)) ?? null;
  const pickOf = (fullName: string) => protocol?.personPicks?.[personPickKey(fullName)] ?? "";
  const setPick = (fullName: string, value: string) =>
    patch((p) => {
      p.personPicks ??= {};
      if (value) p.personPicks[personPickKey(fullName)] = value;
      else delete p.personPicks[personPickKey(fullName)];
    });

  // v1.0.85 (feedback85 №3): явная роль для ФИО — создаваемому профилю
  // или дописываемая существующему «без ролей» (никого не упускаем)
  const roleOf = (fullName: string) => protocol?.personRoleCodes?.[personPickKey(fullName)] ?? "";
  const setRoleOf = (fullName: string, value: string) =>
    patch((p) => {
      p.personRoleCodes ??= {};
      if (value) p.personRoleCodes[personPickKey(fullName)] = value;
      else delete p.personRoleCodes[personPickKey(fullName)];
    });

  /** v1.0.92 (feedback92 №2): тёзка решается ОДИН раз — в блоке «Тёзки»
   *  сверху. В строках формы — только индикатор: не выбрано (клик ведёт
   *  к блоку) или выбранный профиль. Раньше в каждой строке штаба стоял
   *  такой же селект — выглядело как «выбираю заново», и рядом с селектом
   *  должности было не понять, «кого выбираю: судью или президента» */
  const pickBadge = (fullName: string) => {
    const group = groupFor(fullName);
    if (!group) return null;
    const cur = pickOf(fullName);
    if (!cur) {
      return (
        <a
          href="#namesakes"
          className="shrink-0 rounded border border-violet-400 bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold text-violet-800 hover:bg-violet-100"
          title="В базе несколько профилей с этим ФИО. Выберите, кто это, в блоке «Тёзки» вверху формы — выбор действует сразу для всех строк с этим ФИО"
        >
          тёзка — выбрать ↑
        </a>
      );
    }
    const c = cur === NEW_PERSON_PICK ? null : group.candidates.find((x) => x.id === cur);
    return (
      <span
        className="shrink-0 rounded border border-violet-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-violet-700"
        title={cur === NEW_PERSON_PICK ? "Будет создан новый профиль (изменить — в блоке «Тёзки»)" : c ? `Выбран профиль: ${candidateLabel(c)} (изменить — в блоке «Тёзки»)` : "Профиль выбран (изменить — в блоке «Тёзки»)"}
      >
        ✓ тёзка{cur === NEW_PERSON_PICK ? ": новый" : ""}
      </span>
    );
  };

  /** v1.0.89 (feedback89 · «выделять зелёным то, что создаётся с нуля»):
   *  бейдж для ФИО протокола: зелёный «будет создан» / обычный «в базе»
   *  (+ специальности персоны, у штаба — будущая специальность) */
  const personBadge = (fullName: string) => {
    const row = personsPreview.find((p) => p.key === personPickKey(fullName));
    if (!row) return null;
    if (row.status === "new") {
      return (
        <span className="shrink-0 rounded border border-emerald-300 bg-emerald-50 px-1 py-0.5 text-[10px] font-semibold text-emerald-700" title="Профиля с таким ФИО в базе нет — будет создан">
          новый
        </span>
      );
    }
    if (row.status === "exact" && row.roleNames.length > 0) {
      return (
        <span className="shrink-0 rounded border border-zinc-200 bg-zinc-50 px-1 py-0.5 text-[10px] text-zinc-500" title="Существующий профиль — его специальности">
          {row.roleNames.slice(0, 3).join(", ")}
        </span>
      );
    }
    return null;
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
    // v1.0.67 (feedback67): панель не шире 800px — на широких экранах
    // строка состава «разбегалась», глаза бегали от номеров к кнопкам
    <div className="mx-auto w-full max-w-[800px] space-y-4">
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
            <Button size="sm" variant="ghost" className="text-xs text-zinc-400" onClick={() => { setProtocol(null); setResult(null); setBlockError(""); setSuggestions([]); setMergeErrors({}); setMergedNames([]); }} disabled={busy !== ""}>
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

      {/* ---------- v1.0.86 (feedback86 №3): матч ИМПОРТИРОВАН — итог и
          чистая форма: панель готова к следующей ссылке ---------- */}
      {importedSummary && !protocol && (
        <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-3">
          <p className="flex items-center gap-1.5 text-sm font-bold text-emerald-800">
            <CheckCircle2 className="h-4 w-4" /> Матч импортирован ✓
          </p>
          <p className="mt-1 text-xs text-emerald-800">
            {importedSummary.match && importedSummary.match.mode === "create" ? "Матч создан" : "Матч обновлён (повторный импорт)"}
            {importedSummary.computedScore && ` · счёт ${importedSummary.computedScore.home}:${importedSummary.computedScore.away}`}
            {` · создано записей: ${importedSummary.actions.filter((a) => a.status === "created").length}`}
            {(importedSummary.transferred ?? 0) > 0 && ` · трансферов: ${importedSummary.transferred}`}
            {` · предупреждений: ${importedSummary.warnings.length}`}
            {` · событий записано: ${importedSummary.actions.filter((a) => a.kind === "event").reduce((n, a) => n + (a.message ? Number(a.message.split(" ")[0]) || 0 : 0), 0)}`}
          </p>
          {importedSummary.warnings.length > 0 && (
            <details className="mt-1.5">
              <summary className="cursor-pointer select-none text-[11px] font-semibold text-emerald-700 hover:text-emerald-800">
                предупреждения ({importedSummary.warnings.length}) ▾
              </summary>
              <ul className="mt-1 space-y-0.5 text-[11px] text-emerald-900/80">
                {importedSummary.warnings.map((w, i) => (
                  <li key={i}>• {w.message}</li>
                ))}
              </ul>
            </details>
          )}
          <p className="mt-1.5 text-[11px] text-emerald-700">
            Форма очищена — вставляйте ссылку следующего матча. Открыть карточку: «Протоколы матчей».
          </p>
        </div>
      )}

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
            <b>Проверьте данные до записи.</b> Шапка матча — перед глазами;
            составы, события и судьи свёрнуты ниже — раскройте «поправить ▾», только если нужно
            что-то изменить. Всё, что в форме, уедет в базу как есть.
            Импорт идемпотентен: тот же матч не создаёт дубль — протокол перезаписывается;
            завершённый матч перед перезаписью вернётся в работу (кнопка в отчёте).
            {suggestions.length > 0 && (
              <span className="mt-1 block font-semibold text-violet-800">
                <UserCheck className="mr-1 inline h-3.5 w-3.5" />
                У {suggestions.length} ФИО в базе несколько профилей (тёзки): пока профиль не выбран, строки с этими ФИО и их события не запишутся,
                а матч не завершится автоматически.
              </span>
            )}
          </div>

          {/* Тёзки: v1.0.86 → v1.0.92 (feedback92 №2): ЕДИНСТВЕННОЕ место
              выбора профиля тёзки — этот блок. В строках формы — только
              бейдж-индикатор (pickBadge): раньше селект повторялся в каждой
              строке и выглядел как второй, отдельный выбор. */}
          {suggestions.length > 0 && (
            <div id="namesakes" className="scroll-mt-2 space-y-2 rounded-lg border border-violet-200 bg-violet-50 p-3">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-violet-700">
                <UserCheck className="h-3.5 w-3.5" /> Тёзки — выберите, кто это ({suggestions.length})
              </p>
              {suggestions.map((s) => {
                const key = personPickKey(s.who);
                const cur = pickOf(s.who);
                const err = mergeErrors[key];
                const two = s.candidates.length === 2;
                const conflict = two && rolesConflict(s.candidates[0], s.candidates[1]);
                const rolePick = roleOf(s.who);
                return (
                  <div key={key} className="rounded-md border border-violet-200 bg-white p-2">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                      <p className="text-xs font-semibold text-zinc-800">«{s.who}»</p>
                      {cur && (
                        <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-semibold text-violet-800">
                          {cur === NEW_PERSON_PICK ? "выбран: новый профиль" : "выбран ✓"}
                        </span>
                      )}
                      <span className="text-[11px] text-zinc-400">
                        в базе {s.candidates.length} проф.{s.candidates.length === 2 ? "а" : "ей"} — кто из них этот человек?
                      </span>
                    </div>
                    {/* v1.0.91 (feedback91 №1): главный вопрос был «какой профиль
                        уже существует в БД, а какой добавляется из протокола» —
                        все карточки ниже ИЗ БАЗЫ, из протокола ничего не видно */}
                    <p className="mt-0.5 text-[10px] leading-snug text-zinc-400">
                      Профили ниже — уже существующие в базе (это НЕ люди из протокола): строки матча запишутся на выбранный.
                      Если этого человека среди них нет — «Другой человек — новый профиль» создаст карточку из протокола.
                    </p>

                    {/* Строки-кандидаты: клик по строке = выбор профиля.
                        Строка несёт ВСЁ для решения: группа, роли, год,
                        команды, история и «в этом импорте». */}
                    <div className="mt-1.5 space-y-1">
                      {s.candidates.map((c) => {
                        const selected = cur === c.id;
                        return (
                          <div
                            key={c.id}
                            className={`rounded-md border text-[11px] transition-colors ${selected ? "border-violet-400 bg-violet-50/70" : "border-zinc-200 bg-white hover:border-violet-200"}`}
                          >
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-2 py-1.5">
                              <button
                                onClick={() => setPick(s.who, c.id)}
                                disabled={busy !== ""}
                                className={`flex min-w-0 flex-1 items-center gap-2 text-left ${selected ? "cursor-default" : "cursor-pointer"}`}
                                title="Записывать строки протокола с этим ФИО на этот профиль"
                              >
                                <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${selected ? "border-violet-600 bg-violet-600" : "border-zinc-300"}`}>
                                  {selected && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
                                </span>
                                <span className="min-w-0">
                                  <span className="font-semibold text-zinc-800">{c.name}</span>
                                  {groupLabelOf(c) && (
                                    <span className={`ml-1.5 rounded px-1.5 py-0.5 text-[10px] font-medium ${groupLabelOf(c) === "судейский корпус" ? "bg-sky-100 text-sky-700" : groupLabelOf(c) === "медицина" ? "bg-teal-100 text-teal-700" : "bg-zinc-100 text-zinc-600"}`}>
                                      {groupLabelOf(c)}
                                    </span>
                                  )}
                                  <span className="ml-1.5 text-zinc-500">
                                    {c.roles.length > 0 ? c.roles.map((r) => roleLabel(r)).join(", ") : "без ролей"}
                                    {c.birthDate ? ` · ${c.birthDate.slice(0, 4)} г.р.` : ""}
                                  </span>
                                </span>
                              </button>
                              <Button
                                size="sm"
                                variant={selected ? "default" : "outline"}
                                className={`h-6 shrink-0 px-2 text-[10px] ${selected ? "bg-violet-600 hover:bg-violet-700" : "text-violet-700"}`}
                                onClick={() => setPick(s.who, c.id)}
                                disabled={busy !== ""}
                              >
                                {selected ? "✓ выбран" : "Это он"}
                              </Button>
                            </div>
                            {/* «В этом импорте» — главный решающий фактор: видно, что запишется */}
                            {c.will && (c.will.appearances.length > 0 || c.will.eventNotes.length > 0) && (
                              <p className="border-t border-zinc-100 bg-zinc-50/60 px-2 py-1 text-[10px] leading-snug text-zinc-600">
                                <b className="text-emerald-700">в этом матче:</b>{" "}
                                {[...c.will.appearances, ...c.will.eventNotes.map((n) => n.replace(/^— /, ""))].join("; ")}
                                {c.will.registration ? ` · заявка: ${c.will.registration.team}` : ""}
                              </p>
                            )}
                            <details className="px-2 pb-1.5">
                              <summary className="cursor-pointer select-none text-[10px] text-zinc-400 hover:text-zinc-600">подробности ▾</summary>
                              <ul className="mt-0.5 space-y-0.5 text-[10px] text-zinc-500">
                                <li>Дата рождения: {c.birthDate ?? "не указана"}</li>
                                <li>Команды по заявкам: {c.teams.length > 0 ? c.teams.join(", ") : "нет заявок"}</li>
                                <li>События: {c.events} · матчей в составе: {c.lineups}</li>
                                {c.createdAt && <li>Профиль заведён: {c.createdAt.slice(0, 10).split("-").reverse().join(".")}</li>}
                              </ul>
                            </details>
                          </div>
                        );
                      })}
                    </div>

                    {conflict && (
                      <p className="mt-1.5 flex items-start gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] leading-relaxed text-amber-800">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>
                          Это <b>разные сущности</b> ({groupLabelOf(s.candidates[0]) ?? "без группы"} × {groupLabelOf(s.candidates[1]) ?? "без группы"}):
                          судья в одном турнире и клубный человек в другом — два отдельных профиля, <b>сливать нельзя</b>. Просто выберите нужный.
                        </span>
                      </p>
                    )}

                    {/* подвес карточки: роль строки + новый профиль + Merge (только дубли) */}
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-semibold text-zinc-500">Роль:</span>
                      <select
                        className="h-6 rounded-md border border-zinc-200 bg-white px-1 text-[10px]"
                        value={rolePick}
                        title="Роль создаваемому профилю или дописываемая существующему без ролей. Пусто — по строке протокола"
                        onChange={(e) => setRoleOf(s.who, e.target.value)}
                      >
                        <option value="">по строке протокола</option>
                        <option value={NEW_PERSON_ROLELESS}>без ролей</option>
                        {SYSTEM_ROLES.map((r) => (
                          <option key={r.code} value={r.code}>{r.name}</option>
                        ))}
                      </select>
                      <Button
                        size="sm" variant="ghost"
                        className={`h-6 px-2 text-[10px] ${cur === NEW_PERSON_PICK ? "bg-violet-600 text-white hover:bg-violet-700" : "text-violet-700 hover:bg-violet-50"}`}
                        onClick={() => setPick(s.who, NEW_PERSON_PICK)}
                        disabled={busy !== ""}
                        title="Это другой человек с таким же ФИО — создать отдельный профиль"
                      >
                        <UserRound className="mr-1 h-3 w-3" /> Другой человек — новый профиль
                      </Button>
                      {two && !conflict && (
                        <button
                          className="ml-auto flex items-center gap-1 text-[10px] text-zinc-400 underline-offset-2 hover:text-violet-700 hover:underline"
                          onClick={() => mergePerson(s.candidates[0].id, s.candidates[1].id, s.who)}
                          disabled={busy !== ""}
                          title="Только если это случайно заведённый дубль ОДНОГО человека: заявки, события, составы и роли переедут в первый профиль"
                        >
                          {busy === "merge" ? <Loader2 className="h-3 w-3 animate-spin" /> : <GitMerge className="h-3 w-3" />}
                          это дубль — слить
                        </button>
                      )}
                    </div>
                    {two && !conflict && (
                      <p className="mt-1 text-[10px] leading-snug text-zinc-400">
                        «Слить» — если в базе один человек ошибочно заведён дважды. Сомневаетесь — просто выберите профиль.
                      </p>
                    )}
                    {s.candidates.length > 2 && (
                      <p className="mt-1 text-[11px] text-zinc-500">Профилей больше двух — выберите нужный; сливать отсюда нельзя.</p>
                    )}
                    {err && <p className="mt-1 text-[11px] font-semibold text-red-700">Merge не выполнен: {err}</p>}
                  </div>
                );
              })}
            </div>
          )}

          {/* Merge сделан: подсказка остаётся (тост исчезает через секунды) */}
          {mergedNames.length > 0 && (
            <div className="flex items-start gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
              <GitMerge className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                Профили объединены: {mergedNames.join(", ")}. Нажмите «Импортировать» ещё раз — строки сопоставятся с оставшимся профилем
                (если матч ещё в работе, возврат не нужен; если уже завершён — «Вернуть матч в работу и повторить импорт»).
              </span>
            </div>
          )}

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
              <label className="space-y-1 sm:col-span-2">
                <span className="text-zinc-400">Стадион (из справочника)</span>
                <select
                  className="h-8 w-full rounded-md border border-zinc-200 bg-white px-2"
                  value={stadiumPick}
                  onChange={(e) => setStadiumPick(e.target.value)}
                  title="Стадион выбирается из справочника «Стадионы» — новый создаётся только явным выбором опции"
                >
                  <option value="">— не указывать —</option>
                  {stadiums.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}{s.city ? `, ${s.city}` : ""}</option>
                  ))}
                  {!stadiumExact && protocol.stadium.name && (
                    <option value="__new__">
                      создать: «{protocol.stadium.name}»{protocol.stadium.city ? ` (${protocol.stadium.city})` : ""}
                    </option>
                  )}
                </select>
                <span className="block text-[10px] leading-snug text-zinc-400">
                  {stadiumExact
                    ? "Найден в справочнике — будет привязан к матчу"
                    : protocol.stadium.name
                      ? "Точного совпадения в справочнике нет: выберите арену сами или создайте новую явно"
                      : "У матча стадиона не будет (можно указать позже в форме матча)"}
                </span>
              </label>
            </div>
          </div>

          {/* v1.0.87 (feedback87 · «ФК Рубин» задублировался): сверка
              команд с базой ДО записи. Импорт не создаёт дубли молча:
              другое написание того же названия привяжется к существующей
              команде, а «похожая, но не идентичная» (72–85%) требует
              подтверждения человека — связать или создать новую */}
          {teamSuggestions && (["home", "away"] as const).some((s) => teamSuggestions[s]) && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 sm:p-4">
              <p className="flex items-center gap-2 text-sm font-bold text-amber-800">
                <ShieldAlert className="h-4 w-4 shrink-0" /> Команды: сверка с базой перед записью
              </p>
              <p className="mt-1 text-xs leading-relaxed text-amber-700">
                Если название из Наградиона написано иначе, чем в базе, — команда привяжется к существующей,
                дубль не создастся. Если найдена похожая (но не идентичная) команда — подтвердите: это она или новая.
              </p>
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                {(["home", "away"] as const).map((side) => {
                  const m = teamSuggestions[side];
                  if (!m) return null;
                  const sideLabel = side === "home" ? "хозяева" : "гости";
                  const pick = teamPickOf(side);
                  const pct = m.score != null ? Math.round(m.score * 100) : null;
                  const status =
                    pick !== undefined
                      ? { cls: "border-emerald-200 bg-emerald-50 text-emerald-700", text: pick === NEW_TEAM_PICK ? "по вашему выбору — будет создана новая команда" : "связана с существующей по вашему выбору" }
                      : m.resolved === "exact"
                        ? { cls: "border-emerald-200 bg-emerald-50 text-emerald-700", text: "найдена по точному названию — будет привязана" }
                        : m.resolved === "variant"
                          ? { cls: "border-emerald-200 bg-emerald-50 text-emerald-700", text: "то же название в другом написании — привяжется к существующей, дубль не создастся" }
                          : m.resolved === "auto"
                            ? { cls: "border-amber-200 bg-white text-amber-800", text: `свяжется автоматически: похожесть ${pct ?? "?"}% — можно поменять выбор` }
                            : m.resolved === "picked"
                              ? { cls: "border-emerald-200 bg-emerald-50 text-emerald-700", text: "связана по вашему выбору" }
                              : m.resolved === "review"
                                ? { cls: "border-amber-300 bg-white text-amber-900", text: "похожая команда найдена — подтвердите связку или создайте новую" }
                                : { cls: "border-emerald-300 bg-emerald-50 text-emerald-700", text: "в базе похожей нет — будет создана новая команда (зелёная подсветка = создаётся с нуля)" };
                  const showSelect = pick !== undefined || m.resolved === "auto" || m.resolved === "review";
                  const selectValue = pick ?? (m.resolved === "auto" ? m.teamId ?? "" : "");
                  return (
                    <div key={side} className={`rounded-xl border p-3 ${status.cls}`}>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <Badge variant="outline" className="text-[10px]">{sideLabel}</Badge>
                        <span className="min-w-0 truncate text-sm font-semibold">«{m.incoming}»</span>
                      </div>
                      <p className="mt-1 text-xs leading-snug">{status.text}</p>
                      {showSelect && (
                        <select
                          className="mt-2 h-10 w-full rounded-lg border border-zinc-200 bg-white px-2 text-sm text-zinc-800"
                          value={selectValue}
                          onChange={(e) => setTeamPick(side, e.target.value)}
                          aria-label={`Команда для «${m.incoming}»`}
                        >
                          <option value="" disabled={m.resolved === "review"}>— выберите команду —</option>
                          {m.candidates.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}{c.city ? `, ${c.city}` : ""} — похожесть {Math.round(c.score * 100)}%
                            </option>
                          ))}
                          <option value={NEW_TEAM_PICK}>создать новую: «{m.incoming}»</option>
                        </select>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Команды: составы + штаб — свёрнуты (v1.0.66: компактная
              раскладка, feedback66 «слишком растянута информация»);
              раскрыть — поправить номера/профили/старт */}
          {(["home", "away"] as const).map((side) => {
            const team = protocol.teams[side];
            const sideLabel = side === "home" ? "хозяева" : "гости";
            const starters = team.players.filter((pl) => pl.bench === 0).length;
            const picksLeft = team.players.filter((pl) => groupFor(pl.name) && !pickOf(pl.name)).length
              + team.officials.filter((off) => groupFor(off.fullName) && !pickOf(off.fullName)).length;
            return (
              <details key={side} className="rounded-lg border border-zinc-200 bg-white">
                <summary className="flex cursor-pointer select-none flex-wrap items-center gap-2 px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50/60">
                  <Badge variant="outline" className="text-[10px]">{sideLabel}</Badge>
                  <span className="min-w-0 truncate">{team.name}</span>
                  <span className="font-normal text-zinc-400">
                    состав {team.players.length} (старт {starters} · запас {team.players.length - starters}) · штаб {team.officials.length}
                  </span>
                  {picksLeft > 0 && (
                    <span className="rounded-full border border-violet-300 bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold text-violet-800">
                      тёзки: {picksLeft} без профиля
                    </span>
                  )}
                  <span className="ml-auto shrink-0 font-normal text-zinc-400">поправить ▾</span>
                </summary>
                <div className="space-y-2 border-t border-zinc-100 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      value={team.name}
                      onChange={(e) => patch((p) => { p.teams[side].name = e.target.value; })}
                      className="h-8 w-44 text-xs"
                      aria-label="Название команды"
                    />
                    <Input
                      value={team.city ?? ""}
                      placeholder="город"
                      onChange={(e) => patch((p) => { p.teams[side].city = e.target.value || undefined; })}
                      className="h-8 w-28 text-xs"
                      aria-label="Город команды"
                    />
                  </div>

                  {/* игроки: таблица с шапкой — № читается, поля не слипаются */}
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[620px] text-xs">
                      <thead>
                        <tr className="border-b border-zinc-100 text-left text-[10px] font-semibold uppercase tracking-wide text-zinc-400">
                          <th className="w-16 py-1 pr-1">№</th>
                          <th className="py-1">Игрок</th>
                          <th className="py-1">Тёзка</th>
                          <th className="w-20 py-1">Состав</th>
                          <th className="w-8 py-1 text-center" title="Капитан">К</th>
                          <th className="w-8 py-1 text-center" title="Вратарь">ВР</th>
                          <th className="w-8 py-1" />
                        </tr>
                      </thead>
                      <tbody>
                        {team.players.map((pl, i) => {
                          const cross = pl.crossRegistration;
                          return (
                            <tr key={i} className="border-b border-zinc-50 last:border-0">
                              <td className="py-0.5 pr-1">
                                <Input
                                  type="number" min={1} max={99} placeholder="№" value={pl.number ?? ""}
                                  onChange={(e) => patch((p) => { p.teams[side].players[i].number = e.target.value === "" ? null : Number(e.target.value); })}
                                  className="h-7 w-14 text-center"
                                  title="Игровой номер"
                                />
                              </td>
                              <td className="py-0.5">
                                <span className="flex min-w-0 items-center gap-1">
                                  <Input
                                    value={pl.name}
                                    onChange={(e) => patch((p) => { p.teams[side].players[i].name = e.target.value; })}
                                    className={`h-7 min-w-0 flex-1 ${cross ? "font-semibold" : ""}`}
                                  />
                                  {personBadge(pl.name)}
                                  {cross && (
                                    <span
                                      className="shrink-0 text-[11px] font-semibold text-zinc-400"
                                      title={`Сквозная заявка: из заявки ${cross.sourceTeam} · ${cross.sourceTournament}`}
                                    >
                                      *
                                    </span>
                                  )}
                                </span>
                              </td>
                              <td className="py-0.5">{pickBadge(pl.name)}</td>
                              <td className="py-0.5">
                                <select
                                  className="h-7 w-full rounded-md border border-zinc-200 bg-white px-1"
                                  value={pl.bench === 0 ? "0" : "1"}
                                  onChange={(e) => patch((p) => { p.teams[side].players[i].bench = e.target.value === "0" ? 0 : 1; })}
                                >
                                  <option value="0">старт</option>
                                  <option value="1">запас</option>
                                </select>
                              </td>
                              <td className="py-0.5 text-center">
                                <label className="flex items-center justify-center text-[11px] text-zinc-500" title="Капитан">
                                  <input
                                    type="checkbox" checked={pl.captain}
                                    onChange={(e) => patch((p) => { p.teams[side].players[i].captain = e.target.checked; })}
                                  />
                                </label>
                              </td>
                              <td className="py-0.5 text-center">
                                <label className="flex items-center justify-center text-[11px] text-zinc-500" title="Вратарь">
                                  <input
                                    type="checkbox" checked={pl.goalkeeper}
                                    onChange={(e) => patch((p) => { p.teams[side].players[i].goalkeeper = e.target.checked; })}
                                  />
                                </label>
                              </td>
                              <td className="py-0.5 text-right">
                                <button
                                  className="rounded p-1 text-zinc-300 hover:bg-red-50 hover:text-red-500"
                                  title="Убрать из протокола"
                                  onClick={() => patch((p) => { p.teams[side].players.splice(i, 1); })}
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <Button
                    size="sm" variant="ghost" className="h-7 text-[11px] text-zinc-400"
                    onClick={() => patch((p) => { p.teams[side].players.push({ name: "", bench: 1, lineupEvents: [] }); })}
                  >
                    <Plus className="mr-1 h-3 w-3" /> игрок
                  </Button>

                {/* штаб — v1.0.90 → v1.0.92 (feedback92 №1/№4): ОДИН плоский
                    список должностей: «роль в матче» и «клубная должность»
                    больше не разделены. КАЖДАЯ строка штаба пишется в протокол
                    матча; роли из начала списка дополнительно дают заявку
                    сезона, специальности каталога (ниже) — карточку человека.
                    Дефолт — НЕ «не включать»: автомаппинг → специальность из
                    каталога → «создать» (зелёная). Специальности, чьё имя
                    совпадает с системной ролью (наследие старых импортов:
                    «Начальник команды», «Официальный представитель»), из
                    списка скрыты — системная роль покрывает их. */}
                <div className="mt-3 border-t border-zinc-100 pt-2">
                  <p className="mb-1 text-[11px] font-semibold text-zinc-500">Штаб</p>
                  <div className="space-y-0.5">
                    {(() => {
                      const sysNames = new Set(STAFF_ROLE_OPTIONS.map((r) => r.name.toLowerCase()));
                      const customOpts = customRoles.filter((r) => !sysNames.has(r.name.trim().toLowerCase()));
                      return team.officials.map((off, i) => {
                        const auto = staffRoleOf(off.role);
                        const pv = personsPreview.find((p) => p.key === personPickKey(off.fullName));
                        // предвыбор: автомаппинг → специальность из каталога → создание
                        const def = auto || pv?.specialtyCode || (off.role.trim() ? "new" : "");
                        const val = off.roleCode ?? def;
                        const isNew = val === "new";
                        return (
                          <div key={i} className="flex flex-wrap items-center gap-1.5 text-xs">
                            <UserRound className="h-3.5 w-3.5 shrink-0 text-zinc-300" />
                            <Input
                              value={off.fullName}
                              placeholder="ФИО"
                              onChange={(e) => patch((p) => { p.teams[side].officials[i].fullName = e.target.value; })}
                              className="h-7 w-44 flex-1"
                            />
                            {pickBadge(off.fullName)}
                            <select
                              className={`h-7 rounded-md border px-1 ${isNew ? "border-emerald-300 bg-emerald-50 font-semibold text-emerald-700" : "border-zinc-200 bg-white"}`}
                              value={val}
                              title="Все должности пишутся в протокол матча (штаб). Роли из начала списка дополнительно дают заявку сезона; специальности каталога (ниже) — записываются и на карточку человека. «Создать» — новой специальности в каталоге нет, она будет добавлена. «Не включать» — не записывать строку"
                              onChange={(e) => patch((p) => { p.teams[side].officials[i].roleCode = e.target.value; })}
                            >
                              {STAFF_ROLE_OPTIONS.map((r) => (
                                <option key={r.code} value={r.code}>{r.name}</option>
                              ))}
                              {customOpts.map((r) => (
                                <option key={r.code} value={r.code}>{r.name}</option>
                              ))}
                              <option value="new" className="text-emerald-700">
                                {off.role.trim() ? `＋ создать «${off.role.trim()}»` : "＋ создать новую…"}
                              </option>
                              {val.startsWith("c:") && !customRoles.some((r) => r.code === val) && (
                                <option value={val}>{off.role.trim() || val}</option>
                              )}
                              <option value="">не включать</option>
                            </select>
                            {isNew && (
                              <Input
                                value={off.role}
                                placeholder="название специальности"
                                onChange={(e) => patch((p) => { p.teams[side].officials[i].role = e.target.value; })}
                                className="h-7 w-40 text-emerald-700"
                                title="Название новой специальности — будет создана в каталоге ролей, записана в протокол матча и на карточку персоны"
                              />
                            )}
                            <button
                              className="shrink-0 rounded p-1 text-zinc-300 hover:bg-red-50 hover:text-red-500"
                              title="Убрать из протокола"
                              onClick={() => patch((p) => { p.teams[side].officials.splice(i, 1); })}
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        );
                      });
                    })()}
                  </div>
                  {/* v1.0.92 (feedback92 №4): добавить персону в штаб можно
                      всегда, а не только при пустом списке (например,
                      вручную вписать не попавшего в протокол человека) */}
                  <Button
                    size="sm" variant="ghost" className="h-7 text-[11px] text-zinc-400"
                    onClick={() => patch((p) => { p.teams[side].officials.push({ fullName: "", role: "Тренер" }); })}
                  >
                    <Plus className="mr-1 h-3 w-3" /> персона в штаб
                  </Button>
                </div>
                </div>
              </details>
            );
          })}

          {/* События — свёрнуты (v1.0.66): проверить/поправить минуту,
              тип и автора можно после раскрытия */}
          <details className="rounded-lg border border-zinc-200 bg-white">
            <summary className="flex cursor-pointer select-none flex-wrap items-center gap-2 px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50/60">
              События ({protocol.events.length})
              <span className="font-normal text-zinc-400">карточка после своей замены помечается «(Не на поле)»</span>
              <span className="ml-auto shrink-0 font-normal text-zinc-400">поправить ▾</span>
            </summary>
            <div className="space-y-2 border-t border-zinc-100 p-3">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[620px] text-xs">
                  <thead>
                    <tr className="border-b border-zinc-100 text-left text-[10px] font-semibold uppercase tracking-wide text-zinc-400">
                      <th className="w-16 py-1 pr-1">Мин</th>
                      <th className="w-32 py-1">Тип</th>
                      <th className="w-28 py-1">Команда</th>
                      <th className="py-1">Автор / замена</th>
                      <th className="w-8 py-1" />
                    </tr>
                  </thead>
                  <tbody>
                    {protocol.events.map((ev, i) => {
                      const offAt = ev.author ? subOutMinute(ev.team, ev.author.name) : null;
                      const offPitch = offAt !== null && offAt <= ev.minute && (ev.icon === "yellow" || ev.icon === "red" || ev.icon === "yellowred");
                      return (
                        <tr key={i} className="border-b border-zinc-50 last:border-0">
                          <td className="py-0.5 pr-1">
                            <Input
                              type="number" min={0} max={130} placeholder="′" value={ev.minute}
                              onChange={(e) => patch((p) => { p.events[i].minute = e.target.value === "" ? 0 : Number(e.target.value); })}
                              className="h-7 w-14 text-center"
                              title="Минута события"
                            />
                          </td>
                          <td className="py-0.5">
                            <select
                              className="h-7 w-full rounded-md border border-zinc-200 bg-white px-1"
                              value={ev.icon}
                              onChange={(e) => patch((p) => { p.events[i].icon = e.target.value; })}
                            >
                              {Object.keys(NAGRADION_EVENT_ICON_MAP).map((icon) => (
                                <option key={icon} value={icon}>{EVENT_LABELS[icon] ?? icon}</option>
                              ))}
                            </select>
                          </td>
                          <td className="py-0.5">
                            <select
                              className="h-7 w-full rounded-md border border-zinc-200 bg-white px-1"
                              value={ev.team}
                              onChange={(e) => patch((p) => { p.events[i].team = e.target.value as "home" | "away"; })}
                            >
                              <option value="home">{protocol.teams.home.name.slice(0, 14)}</option>
                              <option value="away">{protocol.teams.away.name.slice(0, 14)}</option>
                            </select>
                          </td>
                          <td className="py-0.5">
                            {ev.icon === "substitution" ? (
                              <span className="flex min-w-0 items-center gap-1">
                                <Input
                                  value={ev.subIn?.name ?? ""} placeholder="вышел" onChange={(e) => patch((p) => { p.events[i].subIn = { name: e.target.value }; })}
                                  className="h-7 min-w-0 flex-1"
                                />
                                <span className="text-zinc-400">←</span>
                                <Input
                                  value={ev.subOut?.name ?? ""} placeholder="ушёл" onChange={(e) => patch((p) => { p.events[i].subOut = { name: e.target.value }; })}
                                  className="h-7 min-w-0 flex-1"
                                />
                              </span>
                            ) : (
                              <span className="flex min-w-0 flex-1 items-center gap-1.5">
                                <Input
                                  value={ev.author?.name ?? ""} placeholder="автор" onChange={(e) => patch((p) => { p.events[i].author = { name: e.target.value }; })}
                                  className="h-7 min-w-0 flex-1"
                                />
                                {ev.author && pickBadge(ev.author.name)}
                                {offPitch && (
                                  <span className="shrink-0 text-[11px] text-zinc-400" title="Игрок уже заменён (не на поле)">
                                    (Не на поле)
                                  </span>
                                )}
                              </span>
                            )}
                          </td>
                          <td className="py-0.5 text-right">
                            <button
                              className="rounded p-1 text-zinc-300 hover:bg-red-50 hover:text-red-500"
                              title="Убрать событие"
                              onClick={() => patch((p) => { p.events.splice(i, 1); })}
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <Button
                size="sm" variant="ghost" className="h-7 text-[11px] text-zinc-400"
                onClick={() => patch((p) => { p.events.push({ icon: "goal", team: "home", minute: 0 }); })}
              >
                <Plus className="mr-1 h-3 w-3" /> событие
              </Button>
            </div>
          </details>

          {/* Судьи — свёрнуты (v1.0.66) */}
          <details className="rounded-lg border border-zinc-200 bg-white">
            <summary className="flex cursor-pointer select-none flex-wrap items-center gap-2 px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50/60">
              Судейская бригада ({protocol.referees.length})
              <span className="ml-auto shrink-0 font-normal text-zinc-400">поправить ▾</span>
            </summary>
            <div className="space-y-2 border-t border-zinc-100 p-3">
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
                      {personBadge(ref.fullName)}
                      <Input
                        value={ref.role}
                        placeholder="по источнику"
                        onChange={(e) => patch((p) => { p.referees[i].role = e.target.value; })}
                        className="h-7 w-36 text-zinc-400"
                      />
                      {pickBadge(ref.fullName)}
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
                size="sm" variant="ghost" className="h-7 text-[11px] text-zinc-400"
                onClick={() => patch((p) => { p.referees.push({ role: "Главный судья", fullName: "" }); })}
              >
                <Plus className="mr-1 h-3 w-3" /> судья
              </Button>
            </div>
          </details>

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

      {/* ---------- Предупреждения ---------- */}
      {result && result.warnings.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-700">
            <AlertTriangle className="h-3.5 w-3.5" /> Предупреждения ({result.warnings.length}) — проверьте после импорта
          </p>
          <ul className="mt-1 space-y-0.5 text-xs text-amber-700">
            {result.warnings.map((w, i) => (
              <li key={i} className={w.code === "NOT_COMPLETED" || w.code === "EVENTS_NOT_WRITTEN" ? "font-semibold text-red-700" : ""}>
                • {w.message}
                {w.code === "NOT_COMPLETED" && protocol && (
                  <span className="font-normal text-zinc-600">
                    {" — "}разрешите тёзки в блоке «Тёзки» формы (или снимите флажок «завершать сыгранный матч», если матч должен остаться в работе)
                    и нажмите «Импортировать» ещё раз: матч оставлен в работе, повторная запись не требует возврата.
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* ---------- План записи / отчёт ---------- */}
      {result && (
        <div className="rounded-lg border border-zinc-200 bg-white p-3">
          <p className="flex flex-wrap items-center gap-1.5 text-xs font-semibold">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
            {result.ok ? (result.dryRun ? "План записи (проверка, без записи)" : "Протокол применён") : "Импорт остановлен"}
            {result.computedScore && ` · счёт по записанным событиям ${result.computedScore.home}:${result.computedScore.away}`}
            {result.computedScore && result.sourceScore &&
              (result.sourceScore.home !== result.computedScore.home || result.sourceScore.away !== result.computedScore.away) && (
                <span className="font-semibold text-red-700">— в источнике {result.sourceScore.home}:{result.sourceScore.away}: часть событий не записана</span>
              )}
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
