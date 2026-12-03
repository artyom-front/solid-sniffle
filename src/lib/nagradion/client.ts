// ============================================================
// Наградион · HTTP-клиент: ссылка на матч → чистый JSON протокола.
//
// Схема работы (выяснена разведкой, rfs21.nagradion.ru):
//   1. страница матча — Nuxt-SPA, HTML = оболочка + конфиг
//      window.__NUXT__.config.public.api = "https://ffmo.ru/api/v2";
//   2. все данные матча (шапка, составы, события, судьи) приходят
//      ОДНИМ запросом: GET {api}/pages/match/{id}.
//
// База API достаётся из конфига страницы, но страница может быть
// СЛОМАНА на стороне Наградиона (боевой случай rfs21, матч 3917643:
// SSR-страница отдаёт HTTP 500 даже браузеру, при этом JSON-API жив).
// Поэтому страница НЕ обязательна: базу пробуем по цепочке зеркал —
// из конфига страницы → same-origin/api/v2 → центральная ffmo.ru
// (платформенный API отдаёт матчи всех региональных инстансов).
// ============================================================

import type { NagradionProtocol } from "./types";

const MATCH_URL_RE = /^https:\/\/[a-z0-9-]+\.nagradion\.ru\/tournament\d+\/match\/(\d+)/i;
const FALLBACK_API_BASE = "https://ffmo.ru/api/v2";
const USER_AGENT = "ScoresBox/1.0 (admin import; +https://scoresbox.local)";
const RETRYABLE = new Set([408, 425, 429, 500, 502, 503, 504]);
const MAX_JSON_BYTES = 10 * 1024 * 1024; // 10 МБ — защита от битых ответов

export class NagradionError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function fetchWithRetry(
  url: string,
  accept: string,
  attempt = 0,
  maxAttempt = 3
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25_000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      cache: "no-store",
      headers: { "user-agent": USER_AGENT, accept },
    });
    if (res.ok) return res;
    if (RETRYABLE.has(res.status) && attempt < maxAttempt) {
      await sleep(1500 * 2 ** attempt);
      return fetchWithRetry(url, accept, attempt + 1, maxAttempt);
    }
    throw new NagradionError(res.status, `Наградион ответил HTTP ${res.status} (${url})`);
  } catch (e) {
    if (e instanceof NagradionError) throw e;
    // сеть/таймаут (сайт периодически отдаёт 408 — ретраи обязательны)
    if (attempt < maxAttempt) {
      await sleep(1500 * 2 ** attempt);
      return fetchWithRetry(url, accept, attempt + 1, maxAttempt);
    }
    throw new NagradionError(0, `Не удалось загрузить ${url}: ${(e as Error).message}`);
  } finally {
    clearTimeout(timer);
  }
}

/** Ссылка на матч → { matchId, pageUrl } либо NagradionError */
export function parseMatchUrl(input: string): { matchId: number; pageUrl: string } {
  const url = input.trim();
  const m = url.match(MATCH_URL_RE);
  if (!m) {
    throw new NagradionError(
      422,
      "Ожидается ссылка вида https://<регион>.nagradion.ru/tournamentNNN/match/NNN (со страницы матча)"
    );
  }
  // чистая страница без #вкладки и query (#1 — номер вкладки, серверу не нужен)
  const pageUrl = url.split("#")[0].split("?")[0].replace(/\/+$/, "");
  return { matchId: Number(m[1]), pageUrl };
}

/**
 * Кандидаты баз API по убыванию приоритета. Страница матча опциональна:
 * при её крахе (5xx — SSR-крах конкретного матча на стороне Наградиона)
 * просто идём к same-origin и центральной базе — платформенный JSON-API
 * обычно жив, даже когда SSR-страница упала (боевой случай 3917643).
 */
async function resolveApiBases(pageUrl: string): Promise<string[]> {
  const bases: string[] = [];
  try {
    // одна попытка без ретраев: страница нужна ТОЛЬКО для чтения конфига,
    // её отказ не должен тормозить импорт (зеркала API пробуются дальше)
    const res = await fetchWithRetry(pageUrl, "text/html", 0, 0);
    const html = (await res.text()).slice(0, 512 * 1024);
    const fromPage = html.match(/api:\s*"(https?:\/\/[^"]+\/api\/v\d+)"/)?.[1];
    if (fromPage) bases.push(fromPage);
  } catch {
    // SSR-страница матча сломана у самого Наградиона — не блокер
  }
  bases.push(new URL(pageUrl).origin + "/api/v2", FALLBACK_API_BASE);
  return [...new Set(bases)];
}

/** Ссылка на матч Наградиона → разобранный протокол (parse.ts) */
export async function fetchNagradionProtocol(
  url: string,
  parse: (json: unknown, url: string) => NagradionProtocol
): Promise<NagradionProtocol> {
  const { matchId, pageUrl } = parseMatchUrl(url);
  const failures: string[] = [];
  for (const base of await resolveApiBases(pageUrl)) {
    try {
      const res = await fetchWithRetry(`${base}/pages/match/${matchId}`, "application/json");
      const text = await res.text();
      if (text.length > MAX_JSON_BYTES) {
        throw new NagradionError(422, "Ответ Наградиона подозрительно велик — импорт прерван");
      }
      const protocol = parse(JSON.parse(text), url);
      // id матча авторитетен из ссылки (внутренний id ответа платформы
      // может отсутствовать, а для зеркал всегда совпадает с запросом)
      protocol.matchId = matchId;
      return protocol;
    } catch (e) {
      // это зеркало не ответило/ответило мусором — пробуем следующее
      failures.push(e instanceof NagradionError ? e.message : `${base} вернул не-JSON`);
    }
  }
  throw new NagradionError(502, `Не удалось получить протокол: ${[...new Set(failures)].join("; ")}`);
}
