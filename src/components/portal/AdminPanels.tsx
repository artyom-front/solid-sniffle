"use client";

// Разделы панели управления: КДК, расписание, заявки, Merge профилей, аудит

import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { Ban, CalendarPlus, ArrowRightLeft, GitMerge, ScrollText, Save, Trash2, Plus, Clock, SearchCheck, ArrowLeftRight } from "lucide-react";
import { apiPost, useFetch, fmtDate } from "./hooks";
import { SOURCE_LABELS } from "./types";
import { cn } from "@/lib/utils";
import { REGISTRATION_ROLE_OPTIONS as LIB_REGISTRATION_ROLE_OPTIONS } from "@/lib/registration-roles";

// ============================================================
// КДК: ручное управление дисквалификациями (Epic 1)
// ============================================================

interface KdcData {
  suspensions: {
    id: string; person: { id: string; name: string }; team: { id: string; name: string } | null;
    source: string; reason: string | null; matchesTotal: number; matchesServed: number;
    isLifetime: boolean; isActive: boolean; createdAt: string;
  }[];
  persons: { id: string; name: string; team: string }[];
}

export function KdcPanel({ seasonId, bump }: { seasonId: string; bump: () => void }) {
  const { data, loading, error } = useFetch<KdcData>(seasonId ? `/api/admin/suspensions?seasonId=${seasonId}` : null);
  const [newPerson, setNewPerson] = useState("");
  const [newTotal, setNewTotal] = useState("1");
  const [newReason, setNewReason] = useState("");
  const [newLifetime, setNewLifetime] = useState(false);
  const [busy, setBusy] = useState(false);

  async function update(id: string, patch: Record<string, unknown>) {
    setBusy(true);
    const res = await apiPost("/api/admin/suspensions", { action: "update", id, ...patch });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success("Санкция обновлена");
    bump();
  }

  async function create() {
    if (!newPerson) return toast.error("Выберите игрока");
    setBusy(true);
    const res = await apiPost("/api/admin/suspensions", {
      action: "create", personId: newPerson, seasonId, matchesTotal: newLifetime ? 0 : Number(newTotal) || 1, reason: newReason || "Решение КДК", isLifetime: newLifetime,
    });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success("Дисквалификация назначена");
    setNewPerson(""); setNewReason(""); setNewLifetime(false); setNewTotal("1");
    bump();
  }

  if (!seasonId) return <p className="text-sm text-zinc-400">Выберите сезон</p>;
  if (loading && !data) return <p className="py-8 text-center text-sm text-zinc-400">Загрузка...</p>;
  if (error) return <p className="text-sm text-red-500">{error}</p>;
  if (!data) return null;

  return (
    <div className="space-y-4">
      <div>
        <h3 className="font-semibold">Комитет по дисциплине (КДК)</h3>
        <p className="text-sm text-zinc-500">Изменение сроков, причин и отмена дисквалификаций. Все действия пишутся в журнал аудита.</p>
      </div>

      {/* Создать санкцию */}
      <Card className="border-zinc-200">
        <CardHeader className="pb-3"><CardTitle className="flex items-center gap-2 text-base"><Plus className="h-4 w-4 text-emerald-600" /> Назначить санкцию вручную</CardTitle></CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="space-y-1 lg:col-span-2">
            <Label className="text-xs">Игрок</Label>
            <Select value={newPerson} onValueChange={setNewPerson}>
              <SelectTrigger className="bg-white"><SelectValue placeholder="Выбрать" /></SelectTrigger>
              <SelectContent className="max-h-72">
                {data.persons.map((p) => <SelectItem key={p.id} value={p.id}>{p.name} · {p.team}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Матчей пропуска</Label>
            <Input type="number" min={1} value={newTotal} onChange={(e) => setNewTotal(e.target.value)} disabled={newLifetime} className="bg-white" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Причина</Label>
            <Input value={newReason} onChange={(e) => setNewReason(e.target.value)} placeholder="Агрессия / Оскорбление судьи / Договорной матч" className="bg-white" />
          </div>
          <div className="flex items-end gap-3">
            <div className="flex items-center gap-1.5">
              <Switch checked={newLifetime} onCheckedChange={setNewLifetime} id="lifetime" />
              <Label htmlFor="lifetime" className="text-xs">Пожизненно</Label>
            </div>
            <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700" disabled={busy} onClick={create}>Назначить</Button>
          </div>
        </CardContent>
      </Card>

      {/* Список */}
      <Card className="overflow-hidden border-zinc-200">
        <CardContent className="p-0">
          <div className="hidden items-center gap-3 border-b border-zinc-100 bg-zinc-50 px-4 py-2 text-xs font-medium text-zinc-500 md:flex">
            <span className="flex-1">Игрок</span><span className="w-40">Источник</span><span className="flex-1">Причина</span>
            <span className="w-44">Срок</span><span className="w-28">Статус</span><span className="w-20" />
          </div>
          {data.suspensions.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center gap-3 border-b border-zinc-100 px-4 py-3 text-sm">
              <div className="min-w-[160px] flex-1">
                <p className="font-medium">{s.person.name}</p>
                <p className="text-xs text-zinc-400">{s.team?.name ?? "—"} · {fmtDate(s.createdAt, false)}</p>
              </div>
              <span className={`w-40 shrink-0 rounded-full px-2 py-0.5 text-center text-xs font-medium ${s.source === "MANUAL" ? "bg-red-100 text-red-700" : s.source === "AUTO_RED" ? "bg-orange-100 text-orange-700" : "bg-yellow-100 text-yellow-700"}`}>
                {SOURCE_LABELS[s.source]}
              </span>
              <span className="min-w-[140px] flex-1 text-xs text-zinc-500">{s.reason ?? "—"}</span>
              <div className="flex w-44 shrink-0 items-center gap-1.5">
                {s.isLifetime ? (
                  <Badge variant="outline" className="border-red-300 text-red-600">Пожизненно</Badge>
                ) : (
                  <Select defaultValue={String(s.matchesTotal)} onValueChange={(v) => update(s.id, { matchesTotal: Number(v) })}>
                    <SelectTrigger className="h-8 bg-white text-xs"><div className="flex items-center gap-1"><Clock className="h-3 w-3" />{s.matchesServed}/{s.matchesTotal} матч.</div></SelectTrigger>
                    <SelectContent>
                      {[1, 2, 3, 4, 5, 6, 8, 10, 15].map((n) => <SelectItem key={n} value={String(n)}>{n} матчей</SelectItem>)}
                    </SelectContent>
                  </Select>
                )}
                <button
                  onClick={() => update(s.id, { isLifetime: !s.isLifetime, matchesTotal: s.isLifetime ? 1 : 0 })}
                  className="rounded p-1 text-xs text-red-500 hover:bg-red-50"
                  title={s.isLifetime ? "Снять пожизненную" : "Сделать пожизненной"}
                >
                  <Ban className="h-4 w-4" />
                </button>
              </div>
              <div className="w-28 shrink-0">
                {s.isActive ? <Badge className="bg-red-100 text-red-700 hover:bg-red-100">Активна</Badge> : <Badge variant="secondary">Отбыта</Badge>}
              </div>
              <div className="flex w-20 shrink-0 justify-end gap-1">
                <button onClick={() => update(s.id, { isActive: !s.isActive })} className="rounded p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700" title={s.isActive ? "Досрочно снять" : "Вернуть в силу"}>
                  <Save className="h-4 w-4" />
                </button>
                <button
                  onClick={async () => {
                    const res = await apiPost("/api/admin/suspensions", { action: "delete", id: s.id });
                    if (!res.ok) return toast.error(res.error);
                    toast.success("Санкция удалена");
                    bump();
                  }}
                  className="rounded p-1.5 text-zinc-400 hover:bg-red-50 hover:text-red-600"
                  title="Удалить"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
          {data.suspensions.length === 0 && <p className="py-8 text-center text-sm text-zinc-400">Дисквалификаций нет</p>}
        </CardContent>
      </Card>
    </div>
  );
}

// ============================================================
// Генерация расписания (Milestone 2)
// ============================================================

export function SchedulePanel({ seasonId, bump }: { seasonId: string; bump: () => void }) {
  const [double, setDouble] = useState(false);
  const [startDate, setStartDate] = useState("");
  const [replace, setReplace] = useState(true);
  const [busy, setBusy] = useState(false);

  async function generate() {
    if (!startDate) return toast.error("Укажите дату первого тура");
    setBusy(true);
    const res = await apiPost<{ created: number; rounds: number }>("/api/admin/schedule", {
      seasonId, double, startDate, kickoffHour: 11, replaceScheduled: replace,
    });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(`Создано матчей: ${res.data?.created} в ${res.data?.rounds} турах`);
    bump();
  }

  return (
    <div className="space-y-4">
      <div>
        <h3 className="font-semibold">Генерация расписания</h3>
        <p className="text-sm text-zinc-500">Круговая система (round-robin) по командам, заявленным в сезоне. Существующие сыгранные матчи не затрагиваются.</p>
      </div>
      <Card className="border-zinc-200">
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1">
            <Label className="text-xs">Дата 1-го тура</Label>
            <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="bg-white" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Формат</Label>
            <div className="flex items-center gap-2 pt-1.5">
              <Switch checked={double} onCheckedChange={setDouble} id="double" />
              <Label htmlFor="double" className="text-xs">{double ? "Двойной круг" : "Одиночный круг"}</Label>
            </div>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Незыгранные матчи</Label>
            <div className="flex items-center gap-2 pt-1.5">
              <Switch checked={replace} onCheckedChange={setReplace} id="replace" />
              <Label htmlFor="replace" className="text-xs">{replace ? "Пересоздать" : "Оставить"}</Label>
            </div>
          </div>
          <div className="flex items-end">
            <Button className="w-full bg-emerald-600 hover:bg-emerald-700" disabled={busy || !seasonId} onClick={generate}>
              <CalendarPlus className="mr-1 h-4 w-4" /> Сгенерировать
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

// ============================================================
// Заявки и трансферы (Epic 3)
// ============================================================

// v1.0.44: справочник ролей един для API и UI — src/lib/registration-roles.ts
const REGISTRATION_ROLE_OPTIONS = LIB_REGISTRATION_ROLE_OPTIONS;

interface RegData {
  // v1.0.46 · all=1: лёгкий DTO без position (панель его не показывает)
  persons: { id: string; name: string; position?: string | null; isReferee?: boolean; teams: string[] }[];
}

interface RegListItem {
  id: string; personId: string; personName: string; personPhoto: string | null;
  personPosition: string | null; personIsReferee: boolean;
  teamId: string; teamName: string; teamLogo: string | null;
  number: number | null; role: string; startDate: string; endDate: string | null; status: string;
}

export function RegistrationsPanel({ seasonId, bump, version = 0, onOpenTeam, onOpenPerson }: {
  seasonId: string; bump: () => void; version?: number;
  onOpenTeam?: (teamId: string) => void;
  onOpenPerson?: (personId: string) => void;
}) {
  const [personId, setPersonId] = useState("");
  const [number, setNumber] = useState("");
  const [role, setRole] = useState("PLAYER");
  const [endPrevious, setEndPrevious] = useState(true);
  const [regDate, setRegDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [regBusy, setRegBusy] = useState<string | null>(null);

  // v1.0.46 · all=1: полный список персон сезона (раньше первая страница —
  // 50 по алфавиту — игрок «за пределами первых букв» не выбирался в заявке)
  const { data } = useFetch<RegData>(seasonId ? `/api/admin/persons?all=1&seasonId=${seasonId}` : null, version);
  const { data: teamsData } = useFetch<{ teams: { id: string; name: string }[] }>(seasonId ? `/api/public/teams?seasonId=${seasonId}` : null, version);
  const { data: regsData, loading: regsLoading } = useFetch<{ registrations: RegListItem[] }>(seasonId ? `/api/admin/registrations?seasonId=${seasonId}` : null, version);
  const [teamId, setTeamId] = useState("");

  const persons = (data?.persons ?? []).filter((p) => p.name.toLowerCase().includes(query.toLowerCase()));
  const selectedPerson = persons.find((p) => p.id === personId);
  // подсказка: судья + заявка игроком — сработает блок на уровне API, предупредим заранее
  const refereeWarn = selectedPerson?.isReferee && role === "PLAYER";

  async function submit(force = false) {
    if (!personId || !teamId) return toast.error("Выберите игрока и команду");
    setBusy(true);
    const res = await apiPost("/api/admin/registrations", {
      personId, teamId, seasonId, role, number: number ? Number(number) : null,
      // v1.0.46: дата заявки (для матчей задним числом — датируйте раньше)
      startDate: regDate || undefined,
      endDatePrevious: endPrevious ? new Date().toISOString() : null,
      // v1.0.88: осознанный кросс-лига (команда в кубке И чемпионате)
      ...(force ? { force: true } : {}),
    });
    setBusy(false);
    // v1.0.88 (feedback88 · «ФК Чебоксары-2» в чужой таблице): заявка в
    // команду, уже активную в ДРУГОЙ лиге — почти всегда ошибка контекста;
    // легитимный случай подтверждается явно
    if (!res.ok) {
      const conflict = (res.data as { conflict?: string } | undefined)?.conflict;
      if (conflict === "TEAM_FOREIGN_LEAGUE") {
        if (confirm(`${res.error}\n\nЗаявить команду в ЭТУ лигу тоже?`)) return submit(true);
        return;
      }
      return toast.error(res.error, { duration: 6000 });
    }
    toast.success("Заявка оформлена");
    setPersonId(""); setNumber("");
    bump();
  }

  async function regAction(r: RegListItem, action: "end" | "reactivate" | "delete") {
    setRegBusy(r.id);
    const res =
      action === "end"
        ? await apiPost(`/api/admin/registrations/${r.id}`, { endDate: new Date().toISOString() }, "PATCH")
        : action === "reactivate"
          ? await apiPost(`/api/admin/registrations/${r.id}`, { status: "ACTIVE" }, "PATCH")
          : await apiPost(`/api/admin/registrations/${r.id}`, null, "DELETE");
    setRegBusy(null);
    if (!res.ok) return toast.error(res.error, { duration: 9000 });
    toast.success(action === "end" ? "Отзаявлен (история сохранена)" : action === "reactivate" ? "Снова в заявке" : "Заявка удалена");
    bump();
  }

  // Список по командам сезона
  const regs = regsData?.registrations ?? [];
  const byTeam = new Map<string, RegListItem[]>();
  for (const r of regs) {
    const list = byTeam.get(r.teamId) ?? [];
    list.push(r);
    byTeam.set(r.teamId, list);
  }

  return (
    <div className="space-y-4">
      <div>
        <h3 className="font-semibold">Заявки и трансферы</h3>
        <p className="text-sm text-zinc-500">
          Заявка игрока за команду на сезон. При трансфере предыдущая заявка закрывается датой — система учитывает её при валидации событий (Epic 3).
          Трансферное окно лиги проверяется автоматически. Составы команд — в карточке команды (клик по названию ниже).
        </p>
      </div>
      <Card className="border-zinc-200">
        <CardContent className="grid gap-3 lg:grid-cols-4">
          <div className="space-y-1">
            <Label className="text-xs">Поиск игрока</Label>
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Фамилия..." className="bg-white" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Игрок</Label>
            <Select value={personId} onValueChange={setPersonId}>
              <SelectTrigger className="bg-white"><SelectValue placeholder="Выбрать" /></SelectTrigger>
              <SelectContent className="max-h-72">
                {persons.slice(0, 100).map((p) => (
                  <SelectItem key={p.id} value={p.id}>{p.name}{p.isReferee ? " · судья" : ""}{p.teams.length ? ` (${p.teams.join(", ")})` : " — без команды"}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Новая команда</Label>
            <Select value={teamId} onValueChange={setTeamId}>
              <SelectTrigger className="bg-white"><SelectValue placeholder="Выбрать" /></SelectTrigger>
              <SelectContent>
                {(teamsData?.teams ?? []).map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Роль в заявке</Label>
            <select value={role} onChange={(e) => setRole(e.target.value)} className="h-9 rounded-md border border-zinc-200 bg-white px-3 text-sm">
              {REGISTRATION_ROLE_OPTIONS.map((r) => <option key={r.code} value={r.code}>{r.name}</option>)}
            </select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Номер</Label>
            <div className="flex gap-2">
              <Input type="number" value={number} onChange={(e) => setNumber(e.target.value)} placeholder="10" className="bg-white" />
              <Button size="sm" className="shrink-0 bg-emerald-600 hover:bg-emerald-700" disabled={busy} onClick={() => submit()}>
                <ArrowRightLeft className="mr-1 h-4 w-4" /> Заявить
              </Button>
            </div>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Дата заявки</Label>
            <Input type="date" value={regDate} onChange={(e) => setRegDate(e.target.value)} className="bg-white" title="Пусто = сегодня. Для уже сыгранных матчей датируйте заявку раньше матча" />
          </div>
          <div className="flex items-center gap-2 lg:col-span-4">
            <Switch checked={endPrevious} onCheckedChange={setEndPrevious} id="endprev" />
            <Label htmlFor="endprev" className="text-xs text-zinc-500" title="Закрываются только активные заявки ЭТОГО же сезона (трансфер внутри лиги). Заявки в других лигах не трогаются: игрок может одновременно числиться за команду первенства и команду чемпионата — сквозная заявка.">
              Закрыть предыдущую активную заявку игрока (трансфер)
            </Label>
            <span className="text-xs text-zinc-400" title="Сквозная заявка: заявите игрока отдельно в каждом турнире — сезон первенства и сезон чемпионата независимы, переключатель «трансфер» на них не влияет.">
              · действует только внутри сезона этого турнира
            </span>
          </div>
          {refereeWarn && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700 lg:col-span-4">
              Этот человек — судья. Заявка игроком будет отклонена, если он назначен на матчи ЭТОГО сезона. Играет и судит — только в разных чемпионатах.
            </p>
          )}
        </CardContent>
      </Card>

      {/* ---------- Составы сезона по командам ---------- */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-bold text-zinc-700">Составы этого сезона · {regs.length} заявок</h4>
          <p className="text-xs text-zinc-400">Клик по команде — карточка со составом; кнопки справа — отзаявить/вернуть/удалить</p>
        </div>
        {regsLoading && regs.length === 0 && <p className="py-4 text-center text-sm text-zinc-400">Загрузка...</p>}
        {!regsLoading && regs.length === 0 && (
          <p className="rounded-xl border border-dashed border-zinc-200 py-8 text-center text-sm text-zinc-400">
            В этом сезоне пока нет заявок. Оформите заявку выше или откройте карточку команды — там есть массовое добавление из Excel.
          </p>
        )}
        {[...byTeam.entries()].map(([tid, list]) => (
          <div key={tid} className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
            <div className="flex items-center gap-2 border-b border-zinc-100 bg-zinc-50/60 px-4 py-2">
              {onOpenTeam ? (
                <button onClick={() => onOpenTeam(tid)} className="rounded text-sm font-bold text-zinc-800 hover:bg-emerald-50 hover:text-emerald-700" title="Открыть карточку команды">
                  {list[0].teamName}
                </button>
              ) : (
                <span className="text-sm font-bold text-zinc-800">{list[0].teamName}</span>
              )}
              <Badge variant="secondary" className="font-normal">{list.filter((r) => !r.endDate).length} в заявке</Badge>
              {list.some((r) => r.endDate) && <Badge variant="outline" className="font-normal text-zinc-400">{list.filter((r) => r.endDate).length} закрыто</Badge>}
            </div>
            {list.map((r) => (
              <div key={r.id} className={cn("flex flex-wrap items-center gap-2 border-b border-zinc-50 px-4 py-2 last:border-b-0", r.endDate && "bg-zinc-50/50")}>
                <span className="w-7 text-center font-mono text-sm font-bold text-zinc-400">{r.number ?? "–"}</span>
                {r.personPhoto
                  ? <img src={r.personPhoto} alt="" className="h-7 w-7 rounded-full border border-zinc-200 object-cover" />
                  : <span className="flex h-7 w-7 items-center justify-center rounded-full bg-zinc-100 text-xs font-bold text-zinc-400">{r.personName.slice(0, 1)}</span>}
                {onOpenPerson ? (
                  <button onClick={() => onOpenPerson(r.personId)} className="rounded text-sm font-semibold text-zinc-800 hover:bg-emerald-50 hover:text-emerald-700" title="Открыть карточку игрока">
                    {r.personName}
                  </button>
                ) : (
                  <span className="text-sm font-semibold text-zinc-800">{r.personName}</span>
                )}
                {r.personIsReferee && <Badge variant="outline" className="font-normal text-amber-600">судья</Badge>}
                <Badge variant={r.role === "PLAYER" ? "secondary" : "outline"} className="font-normal">{REGISTRATION_ROLE_OPTIONS.find((o) => o.code === r.role)?.name ?? r.role}</Badge>
                <span className="ml-auto hidden text-xs text-zinc-400 md:inline">
                  {new Date(r.startDate).toLocaleDateString("ru-RU")}{r.endDate ? ` — ${new Date(r.endDate).toLocaleDateString("ru-RU")}` : ""}
                </span>
                {r.endDate && <Badge variant="outline" className="font-normal text-zinc-400">закрыта</Badge>}
                {regBusy === r.id ? (
                  <span className="text-xs text-zinc-400">…</span>
                ) : r.endDate ? (
                  <Button variant="ghost" size="sm" className="h-6 w-6 p-0 text-zinc-400 hover:text-emerald-600" onClick={() => regAction(r, "reactivate")} title="Вернуть в заявку" aria-label="Вернуть в заявку">
                    <Plus className="h-3 w-3" />
                  </Button>
                ) : (
                  <Button variant="ghost" size="sm" className="h-6 w-6 p-0 text-zinc-400 hover:text-amber-600" onClick={() => regAction(r, "end")} title="Отзаявить (закрыть датой)" aria-label="Отзаявить">
                    <Clock className="h-3 w-3" />
                  </Button>
                )}
                {regBusy !== r.id && (
                  <Button variant="ghost" size="sm" className="h-6 w-6 p-0 text-zinc-400 hover:text-red-600" onClick={() => regAction(r, "delete")} title="Удалить заявку (если матчей не было)" aria-label="Удалить заявку">
                    <Trash2 className="h-3 w-3" />
                  </Button>
                )}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

// ============================================================
// Merge профилей (Epic 4) + Merge команд («правопреемник», v1.0.19)
// ============================================================

interface MergePersonData {
  persons: { id: string; name: string; position: string | null; isReferee: boolean; links: { registrations: number; events: number; suspensions: number; refereedMatches: number; teams: string[] } }[];
}

interface MergeTeamData {
  teams: { id: string; name: string; clubName: string | null; links: { matches: number; registrations: number; events: number } }[];
}

/** v1.0.87: ответ сканера дублей команд (api/admin/merge?type=team-duplicates) */
interface TeamDupesData {
  duplicates: {
    kind: "exact" | "similar";
    score: number;
    a: { id: string; name: string; city: string | null; clubName: string | null; links: { matches: number; registrations: number; events: number } };
    b: { id: string; name: string; city: string | null; clubName: string | null; links: { matches: number; registrations: number; events: number } };
  }[];
  total: number;
}

export function MergePanel({ bump }: { bump: () => void }) {
  const [mode, setMode] = useState<"persons" | "teams">("persons");
  const [query, setQuery] = useState("");
  const { data: personsData } = useFetch<MergePersonData>(mode === "persons" ? `/api/admin/merge?q=${encodeURIComponent(query)}` : null);
  const { data: teamsData } = useFetch<MergeTeamData>(mode === "teams" ? `/api/admin/merge?type=team&q=${encodeURIComponent(query)}` : null);
  // v1.0.87 (feedback87): сканер дублей — «ФК Рубин» × «ФК Рубин-Ядринмолоко»
  const [scanOpen, setScanOpen] = useState(false);
  const [scanV, setScanV] = useState(0);
  const { data: dupesData } = useFetch<TeamDupesData>(mode === "teams" && scanOpen ? "/api/admin/merge?type=team-duplicates" : null, scanV);
  const [flipped, setFlipped] = useState<Set<string>>(new Set());
  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");
  const [busy, setBusy] = useState(false);

  /** Слить пару из сканера: жертва (меньше истории) → правопреемник (больше истории) */
  const mergePair = async (a: TeamDupesData["duplicates"][number]["a"], b: TeamDupesData["duplicates"][number]["b"], flip: boolean) => {
    const victim = flip ? b : a;
    const keeper = flip ? a : b;
    if (!confirm(
      `Объединить команды?\n\n«${victim.name}» будет удалена, вся её история (${victim.links.matches} матчей, ${victim.links.registrations} заявок) перейдёт команде «${keeper.name}».`
    )) return;
    setBusy(true);
    const res = await apiPost<{ transferred: Record<string, number> }>("/api/admin/merge", { fromId: victim.id, toId: keeper.id, type: "team" });
    setBusy(false);
    if (!res.ok) return toast.error(res.error, { duration: 8000 });
    const t = res.data?.transferred;
    toast.success(`Команды объединены: «${keeper.name}» получила ${t?.matches ?? 0} матчей, ${t?.registrations ?? 0} заявок`);
    setScanV((v) => v + 1); // пересканировать после слияния
    bump();
  };

  const from = mode === "persons"
    ? personsData?.persons.find((p) => p.id === fromId)
    : undefined;
  const to = mode === "persons"
    ? personsData?.persons.find((p) => p.id === toId)
    : undefined;
  const fromTeam = mode === "teams" ? teamsData?.teams.find((t) => t.id === fromId) : undefined;
  const toTeam = mode === "teams" ? teamsData?.teams.find((t) => t.id === toId) : undefined;

  async function merge() {
    if (!fromId || !toId) return toast.error("Выберите обе сущности");
    if (fromId === toId) return toast.error("Выбранные записи совпадают");
    if (mode === "teams" && !confirm(
      `Объединить команды?\n\n«${fromTeam?.name}» будет удалена, вся её история (${fromTeam?.links.matches ?? 0} матчей, ${fromTeam?.links.registrations ?? 0} заявок) перейдёт команде «${toTeam?.name}» — она станет правопреемником.`
    )) return;
    setBusy(true);
    const res = await apiPost<{ transferred: Record<string, number>; alreadyMerged?: boolean }>("/api/admin/merge", { fromId, toId, type: mode === "teams" ? "team" : "person" });
    setBusy(false);
    if (!res.ok) return toast.error(res.error, { duration: 8000 });
    const t = res.data?.transferred;
    // v1.0.65: повторный Merge уже объединённого профиля — не ошибка
    if (res.data?.alreadyMerged) {
      toast.info("Этот профиль уже был объединён ранее — осталось меньше записей с таким ФИО");
      setFromId(""); setToId("");
      bump();
      return;
    }
    if (mode === "teams") {
      toast.success(`Команды объединены: правопреемник получил ${t?.matches ?? 0} матчей, ${t?.registrations ?? 0} заявок, ${t?.events ?? 0} событий`);
    } else {
      toast.success(`Профили объединены: перепривязано ${t?.events ?? 0} событий, ${t?.registrations ?? 0} заявок, ${t?.suspensions ?? 0} дисквалификаций`);
    }
    setFromId(""); setToId("");
    bump();
  }

  return (
    <div className="space-y-4">
      <div>
        <h3 className="flex items-center gap-2 font-semibold"><GitMerge className="h-4 w-4 text-emerald-600" /> Гигиена данных: слияние сущностей</h3>
        <p className="text-sm text-zinc-500">
          Переносит всю историю на выбранную запись и удаляет дубль — транзакционно, с записью в журнал аудита.
          Решает сценарий «сущность пересоздали»: статистика не теряется, а переезжает к правопреемнику.
        </p>
      </div>

      {/* режим: персоны / команды */}
      <div className="flex w-fit rounded-lg bg-zinc-100 p-0.5">
        {([["persons", "Профили (люди)"], ["teams", "Команды (правопреемник)"]] as const).map(([id, label]) => (
          <button key={id} onClick={() => { setMode(id); setFromId(""); setToId(""); }} className={cn("rounded-md px-3 py-1.5 text-xs font-semibold", mode === id ? "bg-white text-emerald-700 shadow-sm" : "text-zinc-500 hover:text-zinc-800")}>
            {label}
          </button>
        ))}
      </div>

      <Card className="border-zinc-200">
        <CardContent className="space-y-3">
          {mode === "persons" ? (
            <>
              <p className="text-xs text-zinc-500">
                Секретари часто создают дубликаты («Иванов И.» и «Иванов Иван»). Выберите дубликат (источник) и канонический профиль (цель):
                все связи будут перепривязаны, дубликат удалён. Профиль игрока/судьи, пересозданный после удаления, «заберёт» свою прошлую статистику.
              </p>
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Поиск по фамилии..." className="max-w-sm bg-white" />
              <div className="grid gap-3 md:grid-cols-2">
                {([["Дубликат (будет удалён)", fromId, setFromId, from], ["Канонический профиль (останется)", toId, setToId, to]] as const).map(([label, value, setter, preview]) => (
                  <div key={label} className="space-y-1 rounded-xl border border-zinc-200 p-3">
                    <Label className="text-xs font-semibold">{label}</Label>
                    <Select value={value} onValueChange={setter}>
                      <SelectTrigger className="bg-white"><SelectValue placeholder="Выбрать профиль" /></SelectTrigger>
                      <SelectContent className="max-h-72">
                        {(personsData?.persons ?? []).slice(0, 100).map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.name} · {p.links.events} соб., {p.links.registrations} заявк.
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {preview && (
                      <div className="mt-2 rounded-lg bg-zinc-50 p-2 text-xs text-zinc-500">
                        <p className="font-medium text-zinc-700">{preview.name}</p>
                        <p>Команды: {preview.links.teams.join(", ") || "—"}</p>
                        <p>Событий: {preview.links.events} · Заявок: {preview.links.registrations} · Дисквалификаций: {preview.links.suspensions} · Матчей судьи: {preview.links.refereedMatches}</p>
                      </div>
                    )}
                  </div>
                ))}
              </div>
              <Button className="bg-emerald-600 hover:bg-emerald-700" disabled={busy || !fromId || !toId} onClick={merge}>
                <GitMerge className="mr-1 h-4 w-4" /> Объединить профили
              </Button>
            </>
          ) : (
            <>
              <p className="text-xs text-zinc-500">
                Команда пересоздана под другим именем (реорганизация, переименование, новый сезон)? Новая команда — <b>правопреемник</b>:
                выберите старую команду (источник, будет удалена) и новую (цель, останется и получит всю историю — матчи, заявки, события протоколов).
                Команды, игравшие друг против друга, объединять нельзя.
              </p>

              {/* v1.0.87 (feedback87 · «ФК Рубин» задублировался): сканер
                  дублей — находит пары по нормализованному названию
                  (практически гарантированный дубль) и по похожести
                  72%+ («проверьте руками»), слияние в один клик */}
              <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-sm font-bold text-amber-900">
                      <SearchCheck className="h-4 w-4 shrink-0" /> Найти дубликаты команд
                    </p>
                    <p className="mt-0.5 text-xs leading-snug text-amber-700">
                      Одно название в разных написаниях — почти наверняка дубль; похожие названия (72%+) — проверьте глазами.
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-9 border-amber-300 bg-white text-amber-800 hover:bg-amber-100"
                    onClick={() => { setScanOpen(true); setScanV((v) => v + 1); }}
                    disabled={busy}
                  >
                    Проверить базу
                  </Button>
                </div>
                {mode === "teams" && scanOpen && (
                  <div className="mt-3 space-y-2">
                    {!dupesData && <p className="py-2 text-center text-sm text-zinc-400">Сканирование…</p>}
                    {dupesData && dupesData.duplicates.length === 0 && (
                      <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">Дублей не найдено — база чистая ✓</p>
                    )}
                    {dupesData?.duplicates.map((d, i) => {
                      const pairKey = `${d.a.id}-${d.b.id}`;
                      const flip = flipped.has(pairKey);
                      const victim = flip ? d.b : d.a;
                      const keeper = flip ? d.a : d.b;
                      return (
                        <div key={pairKey} className="rounded-xl border border-zinc-200 bg-white p-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="outline" className={cn("text-[10px]", d.kind === "exact" ? "border-red-200 bg-red-50 text-red-700" : "border-amber-200 bg-amber-50 text-amber-800")}>
                              {d.kind === "exact" ? "одно название" : `похожесть ${Math.round(d.score * 100)}%`}
                            </Badge>
                            <span className="min-w-0 text-sm font-semibold text-zinc-800">«{d.a.name}»</span>
                            <ArrowLeftRight className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                            <span className="min-w-0 text-sm font-semibold text-zinc-800">«{d.b.name}»</span>
                          </div>
                          <p className="mt-1 text-xs text-zinc-500">
                            Матчи: {d.a.links.matches} / {d.b.links.matches} · заявки: {d.a.links.registrations} / {d.b.links.registrations}
                            {d.kind === "similar" && " — похожие названия могут быть и РАЗНЫМИ командами («Рубин» и «Рубин-2»): сверьте город и историю"}
                          </p>
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <span className="text-xs text-zinc-500">
                              Слить: <b className="text-red-600">«{victim.name}»</b> → <b className="text-emerald-700">«{keeper.name}»</b>
                            </span>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-8 px-2 text-xs text-zinc-500 hover:text-zinc-800"
                              onClick={() => setFlipped((s) => { const n = new Set(s); if (n.has(pairKey)) n.delete(pairKey); else n.add(pairKey); return n; })}
                            >
                              поменять направление
                            </Button>
                            <Button
                              size="sm"
                              className="ml-auto h-9 bg-emerald-600 hover:bg-emerald-700"
                              disabled={busy}
                              onClick={() => mergePair(d.a, d.b, flip)}
                            >
                              <GitMerge className="mr-1 h-3.5 w-3.5" /> Слить
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                    {dupesData && dupesData.total > dupesData.duplicates.length && (
                      <p className="text-xs text-zinc-400">Показаны первые {dupesData.duplicates.length} из {dupesData.total} — сливайте сверху вниз</p>
                    )}
                  </div>
                )}
              </div>

              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Поиск по названию команды..." className="max-w-sm bg-white" />
              <div className="grid gap-3 md:grid-cols-2">
                {([["Старая команда (будет удалена)", fromId, setFromId, fromTeam], ["Правопреемник (получит историю)", toId, setToId, toTeam]] as const).map(([label, value, setter, preview]) => (
                  <div key={label} className="space-y-1 rounded-xl border border-zinc-200 p-3">
                    <Label className="text-xs font-semibold">{label}</Label>
                    <Select value={value} onValueChange={setter}>
                      <SelectTrigger className="bg-white"><SelectValue placeholder="Выбрать команду" /></SelectTrigger>
                      <SelectContent className="max-h-72">
                        {(teamsData?.teams ?? []).slice(0, 150).map((t) => (
                          <SelectItem key={t.id} value={t.id}>
                            {t.name} · {t.links.matches} матчей, {t.links.registrations} заявок
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {preview && (
                      <div className="mt-2 rounded-lg bg-zinc-50 p-2 text-xs text-zinc-500">
                        <p className="font-medium text-zinc-700">{preview.name}{preview.clubName ? ` · ${preview.clubName}` : ""}</p>
                        <p>Матчей: {preview.links.matches} · Заявок: {preview.links.registrations} · Событий протоколов: {preview.links.events}</p>
                      </div>
                    )}
                  </div>
                ))}
              </div>
              <Button className="bg-emerald-600 hover:bg-emerald-700" disabled={busy || !fromId || !toId} onClick={merge}>
                <GitMerge className="mr-1 h-4 w-4" /> Объединить команды (правопреемник)
              </Button>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// ============================================================
// Журнал аудита (инвариант №4)
// ============================================================

interface AuditData {
  logs: { id: string; userEmail: string | null; entity: string; entityId: string; action: string; oldValue: unknown; newValue: unknown; createdAt: string }[];
}

const ACTION_COLORS: Record<string, string> = {
  CREATE: "bg-emerald-100 text-emerald-700",
  UPDATE: "bg-zinc-100 text-zinc-600",
  DELETE: "bg-red-100 text-red-700",
  MERGE: "bg-violet-100 text-violet-700",
  COMPLETE: "bg-emerald-100 text-emerald-700",
  WO_ASSIGN: "bg-amber-100 text-amber-700",
  RESET: "bg-amber-100 text-amber-700",
};

export function AuditPanel() {
  const { data } = useFetch<AuditData>("/api/admin/audit?limit=150");
  const [expanded, setExpanded] = useState<string | null>(null);

  return (
    <div className="space-y-4">
      <div>
        <h3 className="flex items-center gap-2 font-semibold"><ScrollText className="h-4 w-4 text-emerald-600" /> Журнал аудита</h3>
        <p className="text-sm text-zinc-500">Каждое пост-фактум изменение: пользователь, старое и новое значение, время (инвариант №4 PRD).</p>
      </div>
      <Card className="overflow-hidden border-zinc-200">
        <CardContent className="p-0">
          {(data?.logs ?? []).map((l) => (
            <button key={l.id} onClick={() => setExpanded(expanded === l.id ? null : l.id)} className="flex w-full flex-wrap items-center gap-2 border-b border-zinc-100 px-4 py-2 text-left text-sm hover:bg-zinc-50">
              <span className="w-36 shrink-0 text-xs text-zinc-400">{new Date(l.createdAt).toLocaleString("ru-RU", { timeZone: "Europe/Moscow" })}</span>
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${ACTION_COLORS[l.action] ?? "bg-zinc-100"}`}>{l.action}</span>
              <span className="font-medium">{l.entity}</span>
              <span className="w-40 truncate font-mono text-xs text-zinc-400" title={l.entityId}>{l.entityId.slice(0, 14)}…</span>
              <span className="ml-auto text-xs text-zinc-500">{l.userEmail ?? "система"}</span>
              {expanded === l.id && (
                <div className="w-full space-y-1 rounded-lg bg-zinc-900 p-3 font-mono text-xs text-zinc-300">
                  <p><span className="text-red-400">old:</span> {l.oldValue ? JSON.stringify(l.oldValue, null, 1).slice(0, 500) : "—"}</p>
                  <p><span className="text-emerald-400">new:</span> {l.newValue ? JSON.stringify(l.newValue, null, 1).slice(0, 500) : "—"}</p>
                </div>
              )}
            </button>
          ))}
          {(data?.logs ?? []).length === 0 && <p className="py-8 text-center text-sm text-zinc-400">Журнал пуст</p>}
        </CardContent>
      </Card>
    </div>
  );
}
