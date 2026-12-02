// ============================================================
// Наградион · HTTP-клиент: ссылка на матч → чистый JSON протокола.
//
// Схема работы (выяснена разведкой, rfs21.nagradion.ru):
//   1. страница матча — Nuxt-SPA, HTML = оболочка + конфиг
//      window.__NUXT__.config.public.api = "https://ffmo.ru/api/v2";
//   2. все данные матча (шапка, составы, события, судьи) приходят
//      ОДНИМ запросом: GET {api}/pages/match/{id}.
//
// Базу API вытаскиваем из конфига САМОЙ страницы — работает для
// любого регионального инстанса (*.nagradion.ru), не только rfs21.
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

async function fetchWithRetry(url: string, accept: string, attempt = 0): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25_000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      cache: "no-store",
      headers: { "user-agent": USER_AGENT, accept },
    });
    if (res.ok) return res;
    if (RETRYABLE.has(res.status) && attempt < 3) {
      await sleep(1500 * 2 ** attempt);
      return fetchWithRetry(url, accept, attempt + 1);
    }
    throw new NagradionError(res.status, `Наградион ответил HTTP ${res.status} (${url})`);
  } catch (e) {
    if (e instanceof NagradionError) throw e;
    // сеть/таймаут (сайт периодически отдаёт 408 — ретраи обязательны)
    if (attempt < 3) {
      await sleep(1500 * 2 ** attempt);
      return fetchWithRetry(url, accept, attempt + 1);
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

/** Конфиг Накста со страницы матча: базовый URL API платформы */
async function resolveApiBase(pageUrl: string): Promise<string> {
  const res = await fetchWithRetry(pageUrl, "text/html");
  const html = (await res.text()).slice(0, 512 * 1024);
  const m = html.match(/api:\s*"(https?:\/\/[^"]+\/api\/v\d+)"/);
  return m?.[1] ?? FALLBACK_API_BASE;
}

/** Ссылка на матч Наградиона → разобранный протокол (parse.ts) */
export async function fetchNagradionProtocol(
  url: string,
  parse: (json: unknown, url: string) => NagradionProtocol
): Promise<NagradionProtocol> {
  const { matchId, pageUrl } = parseMatchUrl(url);
  const apiBase = await resolveApiBase(pageUrl);
  const res = await fetchWithRetry(`${apiBase}/pages/match/${matchId}`, "application/json");
  const text = await res.text();
  if (text.length > MAX_JSON_BYTES) {
    throw new NagradionError(422, "Ответ Наградиона подозрительно велик — импорт прерван");
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new NagradionError(422, "Наградион вернул не-JSON (проверьте ссылку на матч)");
  }
  const protocol = parse(json, url);
  // id матча авторитетен из ссылки (score.id может отсутствовать)
  if (!protocol.matchId) protocol.matchId = matchId;
  return protocol;
}
