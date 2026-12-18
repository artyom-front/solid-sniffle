"use client";

// CRUD-панели админки (часть 1): лиги+сезоны, клубы+команды.
// Полный продакшен-цикл: создание, редактирование, удаление — с защитами на API.

import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, Trophy, Building2, Shield } from "lucide-react";
import { cn } from "@/lib/utils";
import { apiPost, useFetch, fmtShortDate } from "./hooks";
import { FORMAT_LABELS, DEFAULT_FORMAT_LINKS } from "./types";
import { EmptyState, LoadingBlock } from "./ui-bits";
import { MediaUpload } from "./MediaUpload";
import { SmartDelete } from "./SmartDelete";
import { BulkBar, RowCheckbox } from "./BulkBar";

interface CrudProps {
  bump: () => void;
  onReload: () => void;
  version?: number;
  onNavigate?: (section: string) => void;
}

// ---------- Общие элементы ----------
export function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs font-semibold text-zinc-600">{label}</Label>
      {children}
      {hint && <p className="text-xs text-zinc-400">{hint}</p>}
    </div>
  );
}

export function DeleteBtn({ onClick }: { onClick: () => void }) {
  const [confirming, setConfirming] = useState(false);
  return confirming ? (
    <span className="flex items-center gap-1">
      <Button variant="destructive" size="sm" className="h-7 px-2 text-xs" onClick={onClick}>Точно</Button>
      <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => setConfirming(false)}>Нет</Button>
    </span>
  ) : (
    <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-zinc-400 hover:text-red-600" onClick={() => setConfirming(true)} aria-label="Удалить">
      <Trash2 className="h-3.5 w-3.5" />
    </Button>
  );
}

// ============================================================
// Турниры: лиги + сезоны
// ============================================================

interface AdminLeague {
  id: string; name: string; shortName: string | null; format: string; isPinned: boolean; priority: number;
  yellowCardLimit: number; yellowCardBanMatches: number; redCardBanMatches: number; walkoverScore: number;
  transferWindowEnd: string | null;
  seasons: { id: string; name: string; startDate: string; isCurrent: boolean }[];
}

const emptyLeague = {
  name: "", shortName: "", format: "F11", isPinned: true, priority: 0,
  yellowCardLimit: 3, yellowCardBanMatches: 1, redCardBanMatches: 1, walkoverScore: 3, transferWindowEnd: "",
};

export function TournamentsPanel({ bump, onReload, version = 0, onNavigate }: CrudProps) {
  const { data, loading } = useFetch<{ leagues: AdminLeague[] }>("/api/admin/leagues", version);
  // форматы — из админ-списка видов футбола (v1.0.29): видимые и скрытые;
  // пусто (нет сида/новая база) — базовая четвёрка
  const { data: fmtData } = useFetch<{ formats: { code: string; label: string }[] }>("/api/admin/formats", version);
  const fmtOptions = fmtData?.formats?.length ? fmtData.formats : DEFAULT_FORMAT_LINKS;
  const [leagueForm, setLeagueForm] = useState<typeof emptyLeague & { id?: string } | null>(null);
  const [seasonForm, setSeasonForm] = useState<{ id?: string; leagueId: string; name: string; startDate: string; endDate: string; isCurrent: boolean } | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const saveLeague = async () => {
    if (!leagueForm) return;
    setSaving(true);
    const body = { ...leagueForm, transferWindowEnd: leagueForm.transferWindowEnd || null };
    const res = await apiPost<{ league?: { id: string } }>(leagueForm.id ? `/api/admin/leagues/${leagueForm.id}` : "/api/admin/leagues", body, leagueForm.id ? "PATCH" : "POST");
    setSaving(false);
    if (!res.ok) return toast.error(res.error);
    if (!leagueForm.id) {
      toast.success("Лига создана — теперь добавьте ей сезон");
      if (res.data?.league?.id) setExpandedId(res.data.league.id);
    } else {
      toast.success("Лига обновлена");
    }
    setLeagueForm(null);
    bump();
    onReload();
  };

  const saveSeason = async () => {
    if (!seasonForm) return;
    setSaving(true);
    const res = await apiPost(seasonForm.id ? `/api/admin/seasons/${seasonForm.id}` : "/api/admin/seasons", seasonForm, seasonForm.id ? "PATCH" : "POST");
    setSaving(false);
    if (!res.ok) return toast.error(res.error);
    if (!seasonForm.id) {
      toast.success("Сезон создан · дальше: заявите команды и сгенерируйте расписание (раздел «Расписание»)");
      setExpandedId(seasonForm.leagueId);
    } else {
      toast.success("Сезон обновлён");
    }
    setSeasonForm(null);
    bump();
    onReload();
  };

  if (loading && !data) return <LoadingBlock />;
  const leagues = data?.leagues ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-1.5 text-base font-bold"><Trophy className="h-4 w-4 text-emerald-600" /> Лиги и сезоны</h3>
          <p className="text-xs text-zinc-400">Форматы 11×11 / 8×8 / 6×6 / футзал · дисциплинарные правила · закрепление в «Топ-лигах»</p>
        </div>
        <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700" onClick={() => setLeagueForm({ ...emptyLeague })}>
          <Plus className="mr-1 h-4 w-4" /> Создать лигу
        </Button>
      </div>

      {leagues.length === 0 && (
        <div className="rounded-xl border border-dashed border-emerald-300 bg-emerald-50/50 p-4">
          <p className="mb-2 text-sm font-bold text-emerald-800">Как запустить чемпионат — 4 шага</p>
          <ol className="list-decimal space-y-1 pl-5 text-xs text-emerald-700">
            <li><b>Создайте лигу</b> (кнопка сверху) — чемпионат: название, формат, правила</li>
            <li>В карточке лиги нажмите <b>«Сезоны» → «Добавить сезон»</b> — без сезона матчи не создать</li>
            <li>Заявите команды: <b>Справочники → Клубы и команды</b>, затем <b>Заявки и трансферы</b> (или массово через <b>Импорт</b>)</li>
            <li>Раздел <b>«Расписание»</b> — генератор календаря: круговая система за один клик (или создавайте матчи вручную в разделе «Матчи»)</li>
          </ol>
          <p className="mt-2 text-xs text-emerald-600">Товарищеские матчи создаются без лиги: раздел «Матчи» → переключатель «Товарищеские».</p>
        </div>
      )}
      {leagues.map((l) => (
        <div key={l.id} className="rounded-xl border border-zinc-200 bg-white">
          <div className="flex flex-wrap items-center gap-2 border-b border-zinc-100 px-4 py-3">
            <Badge className="bg-emerald-600/10 text-emerald-700 hover:bg-emerald-600/10">{FORMAT_LABELS[l.format] ?? l.format}</Badge>
            <span className="font-bold text-zinc-800">{l.name}</span>
            {l.shortName && <span className="text-xs text-zinc-400">({l.shortName})</span>}
            {l.isPinned && <Badge variant="outline" className="border-amber-200 bg-amber-50 text-amber-700">Топ-лига · приоритет {l.priority}</Badge>}
            <span className="hidden text-xs text-zinc-400 sm:inline">{l.yellowCardLimit} ЖК → бан · КК → {l.redCardBanMatches} · WO {l.walkoverScore}:0</span>
            <div className="ml-auto flex items-center gap-1">
              <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-zinc-500 hover:text-emerald-700" onClick={() => setLeagueForm({ id: l.id, name: l.name, shortName: l.shortName ?? "", format: l.format, isPinned: l.isPinned, priority: l.priority, yellowCardLimit: l.yellowCardLimit, yellowCardBanMatches: l.yellowCardBanMatches, redCardBanMatches: l.redCardBanMatches, walkoverScore: l.walkoverScore, transferWindowEnd: l.transferWindowEnd?.slice(0, 10) ?? "" })}>
                <Pencil className="mr-1 h-3.5 w-3.5" /> Изменить
              </Button>
              <DeleteBtn onClick={async () => {
                const res = await apiPost(`/api/admin/leagues/${l.id}`, null, "DELETE");
                if (!res.ok) return toast.error(res.error);
                toast.success("Лига удалена");
                bump();
                onReload();
              }} />
              <Button variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={() => setExpandedId(expandedId === l.id ? null : l.id)}>
                Сезоны ({l.seasons.length})
              </Button>
            </div>
          </div>

          {expandedId === l.id && (
            <div className="space-y-1.5 px-4 py-3">
              {l.seasons.length === 0 && (
                <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700">У лиги пока нет сезонов — добавьте сезон, иначе матчи создать нельзя</p>
              )}
              {l.seasons.map((s) => (
                <div key={s.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-zinc-100 px-3 py-2 text-sm">
                  <span className="font-semibold text-zinc-700">{s.name}</span>
                  <span className="text-xs text-zinc-400">старт {fmtShortDate(s.startDate)}</span>
                  {s.isCurrent && <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-700">текущий</Badge>}
                  <div className="ml-auto flex items-center gap-1">
                    <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-zinc-500 hover:text-emerald-700" onClick={() => setSeasonForm({ id: s.id, leagueId: l.id, name: s.name, startDate: s.startDate.slice(0, 10), endDate: "", isCurrent: s.isCurrent })}>
                      <Pencil className="mr-1 h-3.5 w-3.5" /> Изменить
                    </Button>
                    <DeleteBtn onClick={async () => {
                      const res = await apiPost(`/api/admin/seasons/${s.id}`, null, "DELETE");
                      if (!res.ok) return toast.error(res.error);
                      toast.success("Сезон удалён");
                      bump();
                      onReload();
                    }} />
                  </div>
                </div>
              ))}
              <Button variant="outline" size="sm" className="w-full border-dashed" onClick={() => setSeasonForm({ leagueId: l.id, name: "Сезон 2027", startDate: "", endDate: "", isCurrent: false })}>
                <Plus className="mr-1 h-3.5 w-3.5" /> Добавить сезон
              </Button>
              <div className="flex flex-wrap gap-2 pt-1">
                <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-zinc-500 hover:text-emerald-600" onClick={() => onNavigate?.("registrations")}>
                  Заявить игроков →
                </Button>
                <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-zinc-500 hover:text-emerald-600" onClick={() => onNavigate?.("schedule")}>
                  Сгенерировать календарь →
                </Button>
              </div>
            </div>
          )}
        </div>
      ))}

      {/* ---------- Диалог лиги ---------- */}
      <Dialog open={!!leagueForm} onOpenChange={(o) => !o && setLeagueForm(null)}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{leagueForm?.id ? "Редактировать лигу" : "Новая лига"}</DialogTitle>
          </DialogHeader>
          {leagueForm && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Название"><Input value={leagueForm.name} onChange={(e) => setLeagueForm({ ...leagueForm, name: e.target.value })} placeholder="Премьер-лига ФФ Чувашии" /></Field>
              <Field label="Короткое имя" hint="Для сайдбара и виджетов"><Input value={leagueForm.shortName} onChange={(e) => setLeagueForm({ ...leagueForm, shortName: e.target.value })} placeholder="Премьер-лига" /></Field>
              <Field label="Формат" hint="Список ведётся в «Сайт → Виды футбола»">
                <select value={leagueForm.format} onChange={(e) => setLeagueForm({ ...leagueForm, format: e.target.value })} className="h-9 w-full rounded-md border border-zinc-200 bg-white px-3 text-sm">
                  {fmtOptions.map((f) => <option key={f.code} value={f.code}>{f.label} · {f.code}</option>)}
                  {/* легаси-формат лиги, которого нет в списке — показываем, чтобы не потерять */}
                  {!fmtOptions.some((f) => f.code === leagueForm.format) && (
                    <option value={leagueForm.format}>{FORMAT_LABELS[leagueForm.format] ?? leagueForm.format} · {leagueForm.format}</option>
                  )}
                </select>
              </Field>
              <Field label="Приоритет (0–100)" hint="Меньше — выше в «Топ-лигах»"><Input type="number" value={leagueForm.priority} onChange={(e) => setLeagueForm({ ...leagueForm, priority: Number(e.target.value) })} /></Field>
              <Field label="ЖК до бана"><Input type="number" value={leagueForm.yellowCardLimit} onChange={(e) => setLeagueForm({ ...leagueForm, yellowCardLimit: Number(e.target.value) })} /></Field>
              <Field label="Матчей бана за ЖК"><Input type="number" value={leagueForm.yellowCardBanMatches} onChange={(e) => setLeagueForm({ ...leagueForm, yellowCardBanMatches: Number(e.target.value) })} /></Field>
              <Field label="Матчей бана за КК"><Input type="number" value={leagueForm.redCardBanMatches} onChange={(e) => setLeagueForm({ ...leagueForm, redCardBanMatches: Number(e.target.value) })} /></Field>
              <Field label="Регламент WO" hint="3 — футбол, 5 — мини-футбол"><Input type="number" value={leagueForm.walkoverScore} onChange={(e) => setLeagueForm({ ...leagueForm, walkoverScore: Number(e.target.value) })} /></Field>
              <Field label="Конец трансферного окна"><Input type="date" value={leagueForm.transferWindowEnd} onChange={(e) => setLeagueForm({ ...leagueForm, transferWindowEnd: e.target.value })} /></Field>
              <div className="flex items-center gap-2 pt-5">
                <Switch checked={leagueForm.isPinned} onCheckedChange={(v) => setLeagueForm({ ...leagueForm, isPinned: v })} />
                <span className="text-sm text-zinc-600">Закрепить в «Топ-лигах»</span>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setLeagueForm(null)}>Отмена</Button>
            <Button disabled={saving} onClick={saveLeague} className="bg-emerald-600 hover:bg-emerald-700">{leagueForm?.id ? "Сохранить" : "Создать"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ---------- Диалог сезона ---------- */}
      <Dialog open={!!seasonForm} onOpenChange={(o) => !o && setSeasonForm(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{seasonForm?.id ? "Редактировать сезон" : "Новый сезон"}</DialogTitle></DialogHeader>
          {seasonForm && (
            <div className="space-y-3">
              <Field label="Название"><Input value={seasonForm.name} onChange={(e) => setSeasonForm({ ...seasonForm, name: e.target.value })} placeholder="Сезон 2027" /></Field>
              <Field label="Дата начала"><Input type="date" value={seasonForm.startDate} onChange={(e) => setSeasonForm({ ...seasonForm, startDate: e.target.value })} /></Field>
              <div className="flex items-center gap-2">
                <Switch checked={seasonForm.isCurrent} onCheckedChange={(v) => setSeasonForm({ ...seasonForm, isCurrent: v })} />
                <span className="text-sm text-zinc-600">Текущий сезон</span>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setSeasonForm(null)}>Отмена</Button>
            <Button disabled={saving} onClick={saveSeason} className="bg-emerald-600 hover:bg-emerald-700">{seasonForm?.id ? "Сохранить" : "Создать"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ============================================================
// Клубы и команды
// ============================================================

interface AdminClub { id: string; name: string; city: string | null; description: string | null; logoUrl: string | null; teams: { id: string; name: string }[]; teamsCount: number }
interface AdminTeam { id: string; name: string; city: string | null; logoUrl: string | null; club: { id: string; name: string } | null; registrationsCount: number; matchesCount: number }

export function ClubsTeamsPanel({ bump, onReload, version = 0, onOpenTeam, userRole }: CrudProps & { onOpenTeam?: (teamId: string) => void; userRole?: string }) {
  const [tab, setTab] = useState<"teams" | "clubs">("teams");
  const { data: teamsData, loading: teamsLoading } = useFetch<{ teams: AdminTeam[] }>("/api/admin/teams", version);
  const { data: clubsData, loading: clubsLoading } = useFetch<{ clubs: AdminClub[] }>("/api/admin/clubs", version);
  const [teamForm, setTeamForm] = useState<{ id?: string; name: string; clubId: string; city: string; logoUrl: string } | null>(null);
  const [clubForm, setClubForm] = useState<{ id?: string; name: string; city: string; description: string; logoUrl: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const canDelete = userRole === "LEAGUE_ADMIN" || userRole === "SUPER_ADMIN";

  const clubs = clubsData?.clubs ?? [];
  const teams = teamsData?.teams ?? [];

  const saveTeam = async () => {
    if (!teamForm) return;
    setSaving(true);
    const res = await apiPost(teamForm.id ? `/api/admin/teams/${teamForm.id}` : "/api/admin/teams", { name: teamForm.name, clubId: teamForm.clubId || null, city: teamForm.city || null, logoUrl: teamForm.logoUrl || null }, teamForm.id ? "PATCH" : "POST");
    setSaving(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(teamForm.id ? "Команда обновлена" : "Команда создана");
    setTeamForm(null);
    bump();
    onReload();
  };

  const saveClub = async () => {
    if (!clubForm) return;
    setSaving(true);
    const res = await apiPost(clubForm.id ? `/api/admin/clubs/${clubForm.id}` : "/api/admin/clubs", { name: clubForm.name, city: clubForm.city, description: clubForm.description, logoUrl: clubForm.logoUrl || null }, clubForm.id ? "PATCH" : "POST");
    setSaving(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(clubForm.id ? "Клуб обновлён" : "Клуб создан");
    setClubForm(null);
    bump();
    onReload();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-1.5 text-base font-bold"><Shield className="h-4 w-4 text-emerald-600" /> Клубы и команды</h3>
          <p className="text-xs text-zinc-400">Клик по команде — карточка со составом, фото и матчами · клуб (бренд/юрлицо) ≠ команда (состав в лиге)</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-lg bg-zinc-100 p-0.5">
            {(["teams", "clubs"] as const).map((t) => (
              <button key={t} onClick={() => setTab(t)} className={cn("rounded-md px-3 py-1 text-xs font-semibold", tab === t ? "bg-white shadow-sm" : "text-zinc-500")}>
                {t === "teams" ? `Команды (${teams.length})` : `Клубы (${clubs.length})`}
              </button>
            ))}
          </div>
          {tab === "teams" ? (
            <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700" onClick={() => setTeamForm({ name: "", clubId: "", city: "", logoUrl: "" })}>
              <Plus className="mr-1 h-4 w-4" /> Команда
            </Button>
          ) : (
            <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700" onClick={() => setClubForm({ name: "", city: "", description: "", logoUrl: "" })}>
              <Plus className="mr-1 h-4 w-4" /> Клуб
            </Button>
          )}
        </div>
      </div>

      {/* ---------- Команды ---------- */}
      {tab === "teams" && (teamsLoading && !teamsData ? <LoadingBlock /> : (
        <>
          {canDelete && teams.length > 0 && (
            <BulkBar
              items={teams}
              selected={selected}
              onSelect={setSelected}
              endpoint="/api/admin/teams"
              entityLabel="команды"
              onDone={() => { bump(); onReload(); }}
            />
          )}
          {/* v1.0.86 (feedback86 №1): команды сгруппированы по КЛУБАМ —
              блок «клуб → его команды» вместо портянки; самостоятельные
              команды — блок «без клуба». Внутри клуба строка команды
              не повторяет бейдж клуба. */}
          {teams.length === 0 && <p className="px-4 py-8 text-center text-sm text-zinc-400">Команд нет — создайте первую или импортируйте списком (раздел «Импорт»)</p>}
          <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
          {(() => {
            const groups = new Map<string, { label: string; clubId: string | null; teams: AdminTeam[] }>();
            for (const t of teams) {
              const key = t.club?.id ?? "_none";
              if (!groups.has(key)) groups.set(key, { label: t.club?.name ?? "Без клуба (самостоятельные команды)", clubId: t.club?.id ?? null, teams: [] });
              groups.get(key)!.teams.push(t);
            }
            const sorted = [...groups.values()].sort((a, b) => {
              if (a.clubId === null) return 1;
              if (b.clubId === null) return -1;
              return a.label.localeCompare(b.label, "ru");
            });
            return sorted.map((g) => (
              <div key={g.clubId ?? "_none"} className="border-b border-zinc-100 last:border-b-0">
                <div className="flex items-center gap-2 border-b border-zinc-50 bg-zinc-50/60 px-4 py-1.5">
                  <Building2 className="h-3.5 w-3.5 text-zinc-400" />
                  <span className="text-xs font-bold text-zinc-700">{g.label}</span>
                  <span className="text-[11px] text-zinc-400">{g.teams.length} команд{g.teams.length === 1 ? "а" : ""}</span>
                </div>
                {g.teams.map((t) => (
                  <div key={t.id} className={cn("group flex flex-wrap items-center gap-2 border-b border-zinc-50 px-4 py-2.5 hover:bg-zinc-50/60", selected.has(t.id) && "bg-emerald-50/50")}>
                    {canDelete && (
                      <RowCheckbox
                        checked={selected.has(t.id)}
                        onChange={() => {
                          const next = new Set(selected);
                          if (next.has(t.id)) next.delete(t.id);
                          else next.add(t.id);
                          setSelected(next);
                        }}
                      />
                    )}
                    {t.logoUrl ? (
                      <img src={t.logoUrl} alt="" className="h-8 w-8 rounded-lg border border-zinc-200 object-cover" />
                    ) : null}
                    <button
                      onClick={() => onOpenTeam?.(t.id)}
                      className="rounded font-semibold text-zinc-800 hover:bg-emerald-50 hover:text-emerald-700"
                      title="Открыть карточку команды: состав, фото, матчи"
                    >
                      {t.name}
                    </button>
                    {g.clubId === null && t.club ? <Badge variant="outline" className="text-zinc-500">{t.club.name}</Badge> : null}
                    {t.city && <span className="text-xs text-zinc-400">{t.city}</span>}
                    <span className="ml-auto text-xs text-zinc-400">{t.matchesCount} матчей · {t.registrationsCount} заявок</span>
                    <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-zinc-500 hover:text-emerald-700" onClick={() => setTeamForm({ id: t.id, name: t.name, clubId: t.club?.id ?? "", city: t.city ?? "", logoUrl: t.logoUrl ?? "" })}>
                      <Pencil className="mr-1 h-3.5 w-3.5" /> Изменить
                    </Button>
                    {canDelete ? (
                      <SmartDelete
                        endpoint={`/api/admin/teams/${t.id}`}
                        entityLabel={`Команда «${t.name}»`}
                        title={`Удаление команды «${t.name}»`}
                        onDone={() => { bump(); onReload(); }}
                        onOpenDetail={onOpenTeam ? () => onOpenTeam(t.id) : undefined}
                      />
                    ) : null}
                  </div>
                ))}
              </div>
            ));
          })()}
          </div>
        </>
      ))}

      {/* ---------- Клубы ---------- */}
      {tab === "clubs" && (clubsLoading && !clubsData ? <LoadingBlock /> : (
        <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
          {clubs.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center gap-2 border-b border-zinc-50 px-4 py-2.5 last:border-b-0">
              {c.logoUrl ? (
                 
                <img src={c.logoUrl} alt="" className="h-8 w-8 rounded-lg border border-zinc-200 object-cover" />
              ) : (
                <Building2 className="h-4 w-4 text-zinc-300" />
              )}
              <span className="font-semibold text-zinc-800">{c.name}</span>
              {c.city && <span className="text-xs text-zinc-400">{c.city}</span>}
              <span className="ml-auto text-xs text-zinc-400">{c.teamsCount} команд</span>
              <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-zinc-500 hover:text-emerald-700" onClick={() => setClubForm({ id: c.id, name: c.name, city: c.city ?? "", description: c.description ?? "", logoUrl: c.logoUrl ?? "" })}>
                <Pencil className="mr-1 h-3.5 w-3.5" /> Изменить
              </Button>
              <DeleteBtn onClick={async () => {
                const res = await apiPost(`/api/admin/clubs/${c.id}`, null, "DELETE");
                if (!res.ok) return toast.error(res.error);
                toast.success("Клуб удалён");
                bump();
                onReload();
              }} />
            </div>
          ))}
        </div>
      ))}

      {/* ---------- Диалог команды ---------- */}
      <Dialog open={!!teamForm} onOpenChange={(o) => !o && setTeamForm(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{teamForm?.id ? "Быстрое редактирование команды" : "Новая команда"}</DialogTitle></DialogHeader>
          {teamForm && (
            <div className="space-y-3">
              {teamForm.id && (
                <p className="rounded-lg bg-zinc-50 px-3 py-2 text-xs text-zinc-500">
                  Это быстрое редактирование. Полная карточка — по клику на название команды в списке: там состав, массовое добавление игроков и матчи.
                </p>
              )}
              <Field label="Название"><Input value={teamForm.name} onChange={(e) => setTeamForm({ ...teamForm, name: e.target.value })} placeholder="Урняк-КУ" /></Field>
              <Field label="Клуб (необязательно)" hint="Вышестоящая организация: у одного клуба может быть несколько команд — основная, дубль, ветераны. Клуб = бренд/юрлицо, команда = состав в лиге">
                <select value={teamForm.clubId} onChange={(e) => setTeamForm({ ...teamForm, clubId: e.target.value })} className="h-9 w-full rounded-md border border-zinc-200 bg-white px-3 text-sm">
                  <option value="">— без клуба (самостоятельная команда) —</option>
                  {clubs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </Field>
              <Field label="Город"><Input value={teamForm.city} onChange={(e) => setTeamForm({ ...teamForm, city: e.target.value })} placeholder="Чебоксары" /></Field>
              <MediaUpload value={teamForm.logoUrl} onChange={(url) => setTeamForm({ ...teamForm, logoUrl: url })} label="Эмблема команды" hint="Квадрат от 200×200 (в матчах — от 20px, на странице команды 56px — не расплывётся)" />
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setTeamForm(null)}>Отмена</Button>
            <Button disabled={saving} onClick={saveTeam} className="bg-emerald-600 hover:bg-emerald-700">{teamForm?.id ? "Сохранить" : "Создать"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ---------- Диалог клуба ---------- */}
      <Dialog open={!!clubForm} onOpenChange={(o) => !o && setClubForm(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{clubForm?.id ? "Редактировать клуб" : "Новый клуб"}</DialogTitle></DialogHeader>
          {clubForm && (
            <div className="space-y-3">
              <Field label="Название"><Input value={clubForm.name} onChange={(e) => setClubForm({ ...clubForm, name: e.target.value })} placeholder="ФК «Урняк»" /></Field>
              <Field label="Город"><Input value={clubForm.city} onChange={(e) => setClubForm({ ...clubForm, city: e.target.value })} /></Field>
              <Field label="Описание"><Input value={clubForm.description} onChange={(e) => setClubForm({ ...clubForm, description: e.target.value })} /></Field>
              <MediaUpload value={clubForm.logoUrl} onChange={(url) => setClubForm({ ...clubForm, logoUrl: url })} label="Эмблема клуба" hint="Квадрат от 200×200 — общая для всех команд клуба" />
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setClubForm(null)}>Отмена</Button>
            <Button disabled={saving} onClick={saveClub} className="bg-emerald-600 hover:bg-emerald-700">{clubForm?.id ? "Сохранить" : "Создать"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
