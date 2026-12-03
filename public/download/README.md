# Поставка SCORESBOX — v1.0.63 «apifallback63» (03.12.2026)

**Что это:** багфикс импорта с Наградиона — матч
rfs21 3917643 (ФК Рубин Ядрин — СШ Авто-Профи Шумерля) не
импортировался: панель отвечала 422 «Наградион ответил HTTP 500», и
**сама страница матча открывалась с ошибкой 500 даже в браузере**.
**МИГРАЦИЙ БД НЕТ**; фикс CI из v1.0.62 внутри и не тронут.

## Это НЕ защита на сайте

Проверено curl'ом напрямую:

- страница матча → **HTTP 500** (SSR-крах конкретного матча на
  стороне Наградиона; браузеру — та же 500, т.е. не анти-бот —
  защита выглядела бы как 403/429 или JS-challenge);
- турнирная страница и другие матчи → 200;
- **платформенный JSON-API жив и отдаёт полный протокол этого же
  матча**: `rfs21.nagradion.ru/api/v2/pages/match/3917643` → 200
  (110 КБ) и центральная `ffmo.ru/api/v2/pages/match/3917643` →
  200 (115 КБ) — API платформы централизован.

## Баг и фикс

Баг был наш: клиент читал базу API со страницы матча и падал на её
500, не попробовав сам API. Теперь в `src/lib/nagradion/client.ts`:

- страница матча **опциональна** (один запрос без ретраев — её крах
  больше не блокирует импорт);
- цепочка зеркал базы API: из конфига страницы (если читалась) →
  `same-origin/api/v2` → центральная `ffmo.ru/api/v2`;
- битое зеркало (5xx/не-JSON) → следующее; все мертвы →
  агрегированная ошибка со всеми попытками;
- `matchId` авторитетен из ссылки пользователя.

## Верификация

- CLI-приёмка на реальном матче 3917643 (страница у Наградиона
  сломана): **1/1 распознано** — счёт 1:2 (по событиям 1:2),
  составы 17/16 с номерами и капитанами, штабы 4/1, бригада 4
  судьи, стадион Хастар; injury (53′) предупреждается и пропускается;
- `bun test tests/unit` — **167 pass** (+3 новых теста на зеркала с
  моком fetch: страница 500 → same-origin; зеркало 404 →
  центральная база; все мертвы → агрегированная ошибка);
- `python3 scripts/check-deps.py` — 0; `bun run typecheck` — 0;
  `bun run lint` — 0; `bun audit --audit-level=critical` — 0.

## Применить и задеплоить (PowerShell, папка вашего клона)

```bash
git fetch "$HOME\Downloads\scoresbox-2026-12-03-apifallback63.git-bundle" main
git log --oneline -3 FETCH_HEAD   # «SCORESBOX 2026-12-03 apifallback63: …»
git log FETCH_HEAD..main          # ПУСТО = терять нечего, безопасно
git reset --hard FETCH_HEAD && git push --force origin main
git tag v1.0.63 && git push origin v1.0.63
```

⚠️ Перед `reset --hard`: если `git log FETCH_HEAD..main` НЕ пуст —
спрячьте свои коммиты: `git branch backup/pre-v1063 main`, потом reset.

После деплоя: пайплайн зелёный; `/api/health` → `"version":"1.0.63"`.

## Что проверить на проде

1. Панель → «Импорт матча (Наградион)» → вставьте ту же ссылку
   `https://rfs21.nagradion.ru/tournament45510/match/3917643` →
   «Проверить» → должно прийти превью (Рубин Ядрин — СШ
   Авто-Профи, счёт 1:2, составы 17/16, судьи 4) — страница
   Наградиона может оставаться сломанной, импорт идёт через API;
2. любой матч со страницы, которая ОТКРЫВАЕТСЯ, — по-прежнему
   импортируется как раньше;
3. `/api/health` → версия 1.0.63.

## Архив поставок (ссылки действуют всегда)

| Версия | Бандл | Что внутри |
|---|---|---|
| **v1.0.63** (текущая) | `scoresbox-2026-12-03-apifallback63.git-bundle` | фикс: импорт матча, когда SSR-страница Наградиона сломана (500) — зеркала API платформы |
| v1.0.62 | `scoresbox-2026-12-02-auditfix62.git-bundle` | фикс CI: override cross-spawn 7.1.2 (GHSA-ghv9-86vm-4v8m, критический) |
| v1.0.61 | `scoresbox-2026-12-02-nagradion61.git-bundle` | фича: импорт протокола матча с Наградиона по ссылке (составы/номера/штаб/события/судьи/стадион), dryRun-превью, идемпотентно |
| v1.0.60 | `scoresbox-2026-11-20-cifix60.git-bundle` | фикс CI: deps-гейт — из scripts/ убраны старые копии генераторов гайда (docx); внутри деплой-фикс v1.0.59 pull_resilient |
| v1.0.58 | `scoresbox-2026-11-18-feedback58.git-bundle` | фикс CI: deps-гейт — генераторы гайдов в tools/docs/, devDep tailwindcss-animate |

**Прямые ссылки (панель /download/):**

- v1.0.63: https://preview-chat-d2608ef6-93f5-4d0d-bfb4-6435f0304186.space-z.ai/download/scoresbox-2026-12-03-apifallback63.git-bundle
- v1.0.62: https://preview-chat-d2608ef6-93f5-4d0d-bfb4-6435f0304186.space-z.ai/download/scoresbox-2026-12-02-auditfix62.git-bundle
- v1.0.61: https://preview-chat-d2608ef6-93f5-4d0d-bfb4-6435f0304186.space-z.ai/download/scoresbox-2026-12-02-nagradion61.git-bundle
- v1.0.56: https://preview-chat-d2608ef6-93f5-4d0d-bfb4-6435f0304186.space-z.ai/download/scoresbox-2026-11-13-feedback56.git-bundle
- v1.0.55: https://preview-chat-d2608ef6-93f5-4d0d-bfb4-6435f0304186.space-z.ai/download/scoresbox-2026-10-09-feedback55.git-bundle
- v1.0.54: https://preview-chat-d2608ef6-93f5-4d0d-bfb4-6435f0304186.space-z.ai/download/scoresbox-2026-10-09-feedback54.git-bundle
- v1.0.53: https://preview-chat-d2608ef6-93f5-4d0d-bfb4-6435f0304186.space-z.ai/download/scoresbox-2026-10-08-feedback53.git-bundle
- v1.0.52: https://preview-chat-d2608ef6-93f5-4d0d-bfb4-6435f0304186.space-z.ai/download/scoresbox-2026-10-08-feedback52.git-bundle
- v1.0.46: https://preview-chat-d2608ef6-93f5-4d0d-bfb4-6435f0304186.space-z.ai/download/scoresbox-2026-10-07-feedback46.git-bundle
- v1.0.45: https://preview-chat-d2608ef6-93f5-4d0d-bfb4-6435f0304186.space-z.ai/download/scoresbox-2026-10-06-dbfix45.git-bundle
- v1.0.44: https://preview-chat-d2608ef6-93f5-4d0d-bfb4-6435f0304186.space-z.ai/download/scoresbox-2026-10-05-fs44.git-bundle
