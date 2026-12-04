"use client";

// ============================================================
// MatchFormDialog — единая форма создания/редактирования матча
// (v1.0.66). Используется из двух мест:
//  • «Матчи» (список) — кнопка «Изменить» в строке;
//  • редактор протокола — кнопка «Изменить матч» в шапке:
//    менять данные матча больше не требует выхода из протокола.
//
// Два фикса feedback66:
//  • PATCH шлёт ТОЛЬКО ИЗМЕНЁННЫЕ поля. Раньше форма всегда
//    отправляла homeTeamId/awayTeamId — и правка только стадиона у
//    матча с событиями падала 409 «Нельзя менять команды»;
//  • команды блокируются не только у завершённого, но и у любого
//    матча с протоколом (события/составы) — с объяснением прямо в
//    форме, а не ошибкой сервера после «Сохранить».
// ============================================================

import { useMemo, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { Plus, X } from "lucide-react";
import { REFEREE_CONFLICT_CODES, MATCH_OFFICIAL_ROLES } from "@/lib/roles";
import { apiPost, useFetch } from "./hooks";
import type { OverviewDTO } from "./types";
import { STATUS_LABELS } from "./types";
import { Field } from "./CrudPanels";

interface AdminTeam { id: string; name: string; club: { id: string; name: string } | null }
interface AdminStadium { id: string; name: string; city: string | null }
interface AdminPerson { id: string; name: string; isReferee: boolean; roles: string[] }

/** Что знает форма о матче (из строки списка или редактора протокола) */
export interface MatchFormInput {
  /** нет id — создание нового матча */
  id?: string;
  seasonId: string;
  isFriendly: boolean;
  homeTeamId: string;
  awayTeamId: string;
  kickoff: string; // ISO
  stadiumId: string;
  refereeId: string;
  round: string;
  note: string;
  status: string;
  isFinished: boolean;
  isImportant: boolean;
  officials: { role: string; personId: string }[];
  eventsCount: number;
  lineupsCount: number;
}

// МСК-конвертация для datetime-local
const toLocalInput = (iso: string) => new Date(new Date(iso).getTime() + 3 * 3600 * 1000).toISOString().slice(0, 16);
const fromLocalInput = (v: string) => new Date(`${v}:00+03:00`).toISOString();

/** Кандидаты в «Главный судья»: ТОЛЬКО судейский корпус (как в списке «Матчи») */
const isOfficialCandidate = (p: AdminPerson) =>
  p.isReferee || p.roles.some((r) => REFEREE_CONFLICT_CODES.includes(r));

interface Props {
  input: MatchFormInput | null;
  onClose: () => void;
  onSaved: () => void;
}

export function MatchFormDialog({ input, onClose, onSaved }: Props) {
  const [form, setForm] = useState<MatchFormInput | null>(null);
  const [init, setInit] = useState<MatchFormInput | null>(null);
  const [saving, setSaving] = useState(false);
  // один источник формы: input меняется → перезаливаем черновик
  const [seenInput, setSeenInput] = useState<MatchFormInput | null>(null);
  if (input !== seenInput) {
    setSeenInput(input);
    setForm(input ? { ...input, officials: input.officials.map((o) => ({ ...o })) } : null);
    setInit(input ? { ...input, officials: input.officials.map((o) => ({ ...o })) } : null);
  }

  const { data: teamsData } = useFetch<{ teams: AdminTeam[] }>(form ? "/api/admin/teams" : null);
  const { data: stadiumsData } = useFetch<{ stadiums: AdminStadium[] }>(form ? "/api/admin/stadiums" : null);
  const { data: personsData } = useFetch<{ persons: AdminPerson[] }>(form ? "/api/admin/persons?officials=1" : null);

  const teams = teamsData?.teams ?? [];
  const stadiums = stadiumsData?.stadiums ?? [];
  const officialsPool = useMemo(() => personsData?.persons ?? [], [personsData]);
  const refereePool = useMemo(() => officialsPool.filter(isOfficialCandidate), [officialsPool]);

  const save = async () => {
    if (!form || !init) return;
    setSaving(true);
    let body: Record<string, unknown>;
    if (form.id) {
      // ---------- PATCH: только изменённые поля ----------
      // правка стадиона/даты/тура не тянет за собой команды → нет 409
      body = {};
      if (form.kickoff !== init.kickoff) body.kickoff = fromLocalInput(form.kickoff);
      if (form.round !== init.round) body.round = form.round ? Number(form.round) : null;
      if (form.isImportant !== init.isImportant) body.isImportant = form.isImportant;
      if (form.stadiumId !== init.stadiumId) body.stadiumId = form.stadiumId || null;
      if (form.refereeId !== init.refereeId) body.refereeId = form.refereeId || null;
      if (form.note !== init.note) body.note = form.note || null;
      if (!init.isFinished && form.status !== init.status) body.status = form.status;
      if (form.homeTeamId !== init.homeTeamId) body.homeTeamId = form.homeTeamId;
      if (form.awayTeamId !== init.awayTeamId) body.awayTeamId = form.awayTeamId;
      const nextOfficials = form.officials.filter((o) => o.personId && o.role);
      if (JSON.stringify(nextOfficials) !== JSON.stringify(init.officials.filter((o) => o.personId && o.role))) {
        body.officials = nextOfficials;
      }
    } else {
      body = {
        seasonId: form.isFriendly ? null : form.seasonId,
        isFriendly: form.isFriendly,
        homeTeamId: form.homeTeamId,
        awayTeamId: form.awayTeamId,
        kickoff: fromLocalInput(form.kickoff),
        stadiumId: form.stadiumId || null,
        refereeId: form.refereeId || null,
        round: form.isFriendly ? null : form.round ? Number(form.round) : null,
        note: form.note || null,
        isImportant: form.isImportant,
        status: form.status || undefined,
        officials: form.officials.filter((o) => o.personId && o.role),
      };
    }
    const res = await apiPost(form.id ? `/api/admin/matches/${form.id}` : "/api/admin/matches", body, form.id ? "PATCH" : "POST");
    setSaving(false);
    if (!res.ok) return toast.error(res.error, { duration: 7000 });
    toast.success(form.id ? "Матч обновлён" : "Матч создан");
    onSaved();
  };

  /** Команды меняются, пока у матча нет протокола (события/составы) */
  const teamsLocked = !!form && (form.isFinished || form.eventsCount > 0 || form.lineupsCount > 0);

  return (
    <Dialog open={!!form} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader><DialogTitle>{form?.id ? "Редактировать матч" : "Новый матч"}</DialogTitle></DialogHeader>
        {form && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Хозяева" hint={teamsLocked ? "у матча есть протокол — команды не меняются" : undefined}>
              <select
                value={form.homeTeamId}
                disabled={teamsLocked}
                onChange={(e) => setForm({ ...form, homeTeamId: e.target.value })}
                className="h-9 w-full rounded-md border border-zinc-200 bg-white px-3 text-sm disabled:bg-zinc-50 disabled:text-zinc-400"
              >
                <option value="">— выберите —</option>
                {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </Field>
            <Field label="Гости" hint={teamsLocked ? "у матча есть протокол — команды не меняются" : undefined}>
              <select
                value={form.awayTeamId}
                disabled={teamsLocked}
                onChange={(e) => setForm({ ...form, awayTeamId: e.target.value })}
                className="h-9 w-full rounded-md border border-zinc-200 bg-white px-3 text-sm disabled:bg-zinc-50 disabled:text-zinc-400"
              >
                <option value="">— выберите —</option>
                {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </Field>
            <Field label="Дата и время (МСК)"><Input type="datetime-local" value={form.kickoff} onChange={(e) => setForm({ ...form, kickoff: e.target.value })} /></Field>
            <Field label="Тур" hint={form.isFriendly ? "У товарищеских нет тура" : undefined}><Input type="number" disabled={form.isFriendly} value={form.round} onChange={(e) => setForm({ ...form, round: e.target.value })} placeholder="4" /></Field>
            <div className="sm:col-span-2">
              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-zinc-200 bg-zinc-50/60 px-3 py-2.5 transition-colors hover:border-emerald-300">
                <input
                  type="checkbox"
                  checked={form.isImportant}
                  onChange={(e) => setForm({ ...form, isImportant: e.target.checked })}
                  className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-emerald-600"
                />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-zinc-700">Важный матч</span>
                  <span className="block text-xs leading-snug text-zinc-400">Выделит карточку в ленте (золотая рамка + кубок) и добавит бейдж на странице матча. Решаете вы, а не алгоритм.</span>
                </span>
              </label>
            </div>
            <Field label="Стадион" hint="у завершённого матча стадион меняется без Reset">
              <select value={form.stadiumId} onChange={(e) => setForm({ ...form, stadiumId: e.target.value })} className="h-9 w-full rounded-md border border-zinc-200 bg-white px-3 text-sm">
                <option value="">— не указан —</option>
                {stadiums.map((s) => <option key={s.id} value={s.id}>{s.name}{s.city ? `, ${s.city}` : ""}</option>)}
              </select>
            </Field>
            <Field label="Главный судья" hint={`судейский корпус · доступно ${refereePool.length}; помощники/инспектор — в бригаде`}>
              <select value={form.refereeId} onChange={(e) => setForm({ ...form, refereeId: e.target.value })} className="h-9 w-full rounded-md border border-zinc-200 bg-white px-3 text-sm">
                <option value="">— не назначен —</option>
                {refereePool.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </Field>
            {form.id && !form.isFinished && (
              <Field label="Статус">
                <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="h-9 w-full rounded-md border border-zinc-200 bg-white px-3 text-sm">
                  <option value="SCHEDULED">Запланирован</option>
                  <option value="POSTPONED">Перенесён</option>
                </select>
              </Field>
            )}
            {form.id && form.isFinished && (
              <div className="sm:col-span-2">
                <Field label="Статус">
                  <Input disabled value={STATUS_LABELS[form.status] ?? "Управляется протоколом"} className="bg-zinc-50 text-zinc-400" />
                </Field>
              </div>
            )}

            {/* ---------- Бригада: динамические строки «+/−» ---------- */}
            <div className="sm:col-span-2 space-y-2 rounded-xl border border-zinc-200 bg-zinc-50/60 p-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold uppercase tracking-wide text-zinc-500">Бригада матча</p>
                <Button
                  type="button" size="sm" variant="outline" className="h-7 border-emerald-200 px-2 text-xs text-emerald-700 hover:bg-emerald-50"
                  onClick={() => setForm({ ...form, officials: [...form.officials, { role: "ASSISTANT_REFEREE", personId: "" }] })}
                >
                  <Plus className="mr-0.5 h-3.5 w-3.5" /> Добавить
                </Button>
              </div>
              {form.officials.length === 0 && (
                <p className="text-xs text-zinc-400">
                  По умолчанию — пусто (детский матч: достаточно главного судьи). «+» — помощник судьи, резервный, VAR, инспектор, делегат или врач; «✕» — убрать строку.
                </p>
              )}
              {form.officials.map((row, i) => (
                <div key={i} className="flex items-center gap-2">
                  <select
                    value={row.role}
                    onChange={(e) => {
                      const next = [...form.officials];
                      next[i] = { ...next[i], role: e.target.value };
                      setForm({ ...form, officials: next });
                    }}
                    className="h-8 w-44 rounded-md border border-zinc-200 bg-white px-2 text-xs"
                    aria-label="Роль в бригаде"
                  >
                    {MATCH_OFFICIAL_ROLES.filter((r) => r.code !== "REFEREE").map((r) => (
                      <option key={r.code} value={r.code}>{r.name}</option>
                    ))}
                  </select>
                  <select
                    value={row.personId}
                    onChange={(e) => {
                      const next = [...form.officials];
                      next[i] = { ...next[i], personId: e.target.value };
                      setForm({ ...form, officials: next });
                    }}
                    className="h-8 min-w-0 flex-1 rounded-md border border-zinc-200 bg-white px-2 text-xs"
                    aria-label="Персона"
                  >
                    <option value="">— выбрать —</option>
                    {officialsPool.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                  </select>
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, officials: form.officials.filter((_, j) => j !== i) })}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-400 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-500"
                    aria-label="Убрать строку"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="sm:col-span-2">
              <Field label="Примечание"><Textarea value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} rows={2} placeholder="Причина переноса, организационная информация..." /></Field>
            </div>

            {!form.id && form.kickoff && new Date(form.kickoff).getTime() < Date.now() && (
              <div className="sm:col-span-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs leading-relaxed text-blue-700">
                Дата в прошлом — вводите <b>уже сыгранный</b> матч? Создайте его, затем нажмите «Протокол» в списке:
                составы → события → «Завершить». Статус «Завершён» и счёт выставятся автоматически.
              </div>
            )}
            {teamsLocked && (
              <div className="sm:col-span-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-700">
                {form.isFinished
                  ? "Матч сыгран/закрыт: команды и статус не меняются (события привязаны к составам). Дата, стадион, тур, примечание и бригада — правятся свободно."
                  : "У матча уже есть события или составы (протокол): команды не меняются — иначе события потеряют привязку. Дата, стадион, тур, примечание и бригада — правятся свободно."}
              </div>
            )}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Отмена</Button>
          <Button disabled={saving} onClick={save} className="bg-emerald-600 hover:bg-emerald-700">{form?.id ? "Сохранить" : "Создать"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
