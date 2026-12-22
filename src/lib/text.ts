// ============================================================
// Регистронезависимый поиск по-русски на ЛЮБОЙ PostgreSQL.
//
// ГРАБЛЯ (найдена в v1.0.34): postgres:16-alpine без явных настроек
// создаёт БД с locale=C и encoding=SQL_ASCII. LOWER()/UPPER() в таком
// PostgreSQL складывают ТОЛЬКО ASCII — кириллица не меняется, поэтому
// Prisma mode:"insensitive" (который внутри генерирует LOWER(x) LIKE
// LOWER(y)) МОЛЧА не находит «мамонтов» в «Мамонтов». Симптом владельца:
// «вписываю в поиск — не находятся, поиск не работает».
//
// ЗОЛОТОЙ СТАНДАРТ здесь: сворачивать регистр НА СТОРОНЕ JS (движок V8
// умеет Unicode независимо от БД) и искать ПО ВАРИАНТАМ НАПИСАНИЯ:
// как ввёл пользователь, нижний, верхний, Капитализированный. LIKE по
// байтам сравнивает честно — регистр уже совпадает. Работает и на
// правильно настроенной UTF8-БД (варианты просто дублируются).
//
// Полное излечение на проде (опционально, см. ADMIN-GUIDE): пересоздать
// БД с --encoding=UTF8 (pg_dump → recreate → restore) — тогда заработают
// и штатные insensitive/ILIKE. Приложение от этого не зависит.
// ============================================================

/** Варианты написания строки: [как есть, нижний, ВЕРХНИЙ, Капитализованный]
 *  Дедуплицировано, пустые отброшены. */
export function caseVariants(q: string): string[] {
  const trimmed = q.trim();
  if (!trimmed) return [];
  const lower = trimmed.toLocaleLowerCase("ru");
  const upper = trimmed.toLocaleUpperCase("ru");
  const cap = capitalizeRu(lower);
  return [...new Set([trimmed, lower, upper, cap].filter(Boolean))];
}

/** «мамонтов виктор» → «Мамонтов Виктор» (первая буква каждого слова) */
export function capitalizeRu(s: string): string {
  return s
    .split(/(\s+)/)
    .map((w) => (/^\s+$/.test(w) ? w : w.charAt(0).toLocaleUpperCase("ru") + w.slice(1)))
    .join("");
}

import type { Prisma } from "@prisma/client";

// ============================================================
// Публичное отображение имени команды (фидбек владельца 2026-10-01):
// суффикс «№N» («Химик-НО №3») читателю непонятен — достаточно
// названия клуба. Санитайзер живёт на уровне DTO публичного API/SSR:
// все виджеты сайта получают чистое имя автоматически, а АДМИНКА
// продолжает видеть и редактировать реальные имена из БД.
// ============================================================

/** «Химик-НО №3» → «Химик-НО»; «Команда № 12» → «Команда».
 *  Убирает ТОЛЬКО хвостовой «№N» (с пробелами); если после чистки
 *  ничего не осталось (команда названа одним «№3») — имя как было. */
const TEAM_NO_SUFFIX = /\s*№\s*\d+\s*$/u;

export function displayTeamName(name: string): string {
  const clean = name.replace(TEAM_NO_SUFFIX, "").trim().replace(/[-–—]\s*$/u, "").trim();
  return clean || name;
}

/** WHERE-условие: поле содержит запрос в любом регистре (contains
 *  по вариантам). Применяется к строковым полям Person/Team/Club. */
export function containsCi(
  field: "lastName" | "firstName" | "middleName" | "name",
  q: string
): Prisma.PersonWhereInput | Prisma.TeamWhereInput | Prisma.ClubWhereInput {
  const variants = caseVariants(q);
  if (variants.length === 0) return {};
  // mode:"insensitive" оставлен сознательно: на UTF8-БД (прод после
  // пересоздания) он сработает сам; на locale=C не мешает вариантам
  const or: unknown[] = variants.flatMap((v) => [
    { [field]: { contains: v, mode: "insensitive" as const } },
  ]);
  return { OR: or } as Prisma.PersonWhereInput;
}

/** WHERE-условие: поле РАВНО строке в любом регистре (equals по вариантам
 *  — для проверок дублей «МАМОНТОВ Виктор» = «Мамонтов Виктор»). */
export function equalsCi(field: string, value: string): Record<string, unknown> {
  const variants = caseVariants(value);
  if (variants.length === 0) return {};
  return {
    OR: variants.map((v) => ({ [field]: { equals: v, mode: "insensitive" as const } })),
  };
}

// ============================================================
// v1.0.86 (feedback86 №4): нечёткое сопоставление названий команд.
//
// ПРОБЛЕМА: Наградион спарсил «СШ - 2008/Каратаева», а в базе —
// «СШ по футболу-2008»: точного совпадения нет → импорт МОЛЧА создал
// новую команду-дубль, и матч «поехал» мимо настоящего участника.
//
// РЕШЕНИЕ: двухступенчатый мэтчинг в ensureTeam (apply.ts):
//  1) точное совпадение (по-прежнему варианты регистра);
//  2) если не нашлось — fuzzy по ВСЕМ командам базы:
//     normalizeTeamName() выравнивает написание (регистр, точки,
//     дефисы, «г.», «ФК», «СШ по футболу»), а teamSimilarity() —
//     комбинированная метрика (Жаккар слов × 0.55 + LCS-подстрока
//     × 0.45). Порог 0.72 подобран на реальных парах: «СШ по
//     футболу-2008» ↔ «СШ - 2008/Каратаева» = 0.83 — совпало;
//     «Спартак» ↔ «СШ - 2008» = 0.02 — не совпало.
//  Совпадение выше порога — берём существующую команду и пишем
//  предупреждение TEAM_FUZZY_MATCHED (проверяемое, не молчаливое);
//  ниже порога — прежнее поведение (создание/ошибка по опции).
// ============================================================

/** Нормализация названия команды к сопоставимому виду:
 *  «СШ - 2008/Каратаева» → «сш 2008 каратаева»;
 *  «ФК Спартак-Москва, г. Чебоксары» → «спартак москва чебоксары».
 *  Порядок: регистр → ё→е → пунктуация/скобки в пробелы → склейка
 *  дефисов (2008-09 → 200809 — года сливаются) → выкидываем «г.», «фк»,
 *  «сш по футболу», «-д» («-Д») и прочие чистые словоформы-обвес. */
export function normalizeTeamName(name: string): string {
  const s = name
    .toLocaleLowerCase("ru")
    .replace(/ё/g, "е")
    .replace(/[«»"'`,()\[\]\/\\]/g, " ")
    .replace(/\s*-\s*/g, "-")
    .replace(/(\d)-(\d)/g, "$1$2")
    .replace(/-/g, " ")
    .replace(/[^a-zа-я0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const NOISE = new Set(["г", "гг", "фк", "ф ц", "ск", "кфк", "цфп", "дюсш", "сдюшор", "усм", "мк", "цсп", "фцп"]);
  return s
    .split(" ")
    .filter((w) => w && !NOISE.has(w) && w !== "по" && w !== "футболу" && w !== "футбол")
    .join(" ");
}

/** Доля общих слов (Жаккар) с учётом «годовых» хвостов: 2008 ≈ 2008-09
 *  (совпадение префикса года). */
function teamJaccard(a: string, b: string): number {
  const wa = new Set(a.split(" "));
  const wb = new Set(b.split(" "));
  let inter = 0;
  for (const x of wa) {
    if (wb.has(x)) inter++;
    else if (/^\d{4,}$/.test(x) && [...wb].some((y) => y.startsWith(x))) inter++;
  }
  const union = new Set([...wa, ...wb]).size;
  return union === 0 ? 0 : inter / union;
}

/** LCS-подстрока двух строк, нормированная к длине короткой. */
function lcsRatio(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (!m || !n) return 0;
  // экономим память: строка-за-строкой
  let prev = new Array<number>(n + 1).fill(0);
  let best = 0;
  for (let i = 1; i <= m; i++) {
    const cur = new Array<number>(n + 1).fill(0);
    for (let j = 1; j <= n; j++) {
      cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] + 1 : 0;
      if (cur[j] > best) best = cur[j];
    }
    prev = cur;
  }
  return best / Math.min(m, n);
}

/** Похожесть названий команд: 0…1 (см. комментарий блока выше). */
export function teamSimilarity(a: string, b: string): number {
  const na = normalizeTeamName(a);
  const nb = normalizeTeamName(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  return 0.55 * teamJaccard(na, nb) + 0.45 * lcsRatio(na, nb);
}

/** Порог «это одна команда» для мэтчинга (подбирается тестами). */
export const TEAM_SIMILARITY_THRESHOLD = 0.72;

/**
 * v1.0.87 (feedback87): порог АВТО-связывания при нечётком совпадении.
 * Диапазон [TEAM_SIMILARITY_THRESHOLD, TEAM_AUTO_LINK_THRESHOLD) —
 * «серая зона», в которой метрика НЕ отличает «одну и ту же команду в
 * другом написании» от «ДРУГОЙ команды похожего названия»:
 *   «ФК Рубин» ↔ «ФК Рубин-Ядринмолоко» = 0.72 — одна команда (спонсор);
 *   «Рубин»    ↔ «Рубин-2»              = 0.72 — РАЗНЫЕ команды клуба.
 * Поэтому в серой зоне импорт не решает сам — панель показывает
 * кандидатов, человек подтверждает (teamPicks, как personPicks у тёзок).
 * Начиная с 0.85 совпадение достаточно уверенное — связывается
 * автоматически, но с видимым предупреждением в отчёте.
 */
export const TEAM_AUTO_LINK_THRESHOLD = 0.85;
