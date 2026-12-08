# Поставка SCORESBOX — v1.0.69 «feedback69» (08.12.2026)

**Что это:** правки по вашему фидбеку: в календаре лиги («Матчи»)
**убраны судья и место проведения** — названиям команд отдано всё
место (эту информацию смотрят в матче), а в «Топ игроков»
**возвращена нумерация** мест — мяч заменил иконку-«мишень» в
заголовке блока (в v1.0.68 я неправильно понял и заменил нумерацию).

> ✅ **МИГРАЦИЙ НЕТ.** Деплой — обычный `git push`, ничего применять
> не нужно.

## 1. Календарь лиги: без судьи и стадиона

На странице лиги → «Матчи» (scoresbox.ru/league/…) справа от счёта
были две колонки — стадион и судья (каждая по 128px): длинные названия
команд обрезались. Обе колонки убраны: место проведения и судейская
бригада — на странице матча (превью и протокол), как и на главной.
Командам отдано освободившееся ~256px — проверено: 28 строк, ни одно
название не обрезается. У страницы команды и игрока таких колонок и
не было.

## 2. «Топ игроков»: мяч в заголовке, нумерация на месте

Я неправильно понял прошлую правку: вы имели в виду **иконку блока**
(«мишень» lucide-target перед словами «Топ игроков»), а не нумерацию
строк. Исправлено: в заголовке — **футбольный мяч** (золотой SVG),
нумерация мест **возвращена** — у лидера золотой бейдж с «1», дальше
серые 2–5, как было изначально.

## Верификация (чистый клон бандла = шаги CI)

`bun install --frozen-lockfile` OK · `bunx prisma generate` OK ·
`prisma migrate deploy` — без новых миграций · `bun audit
--audit-level=critical` → 0 · check-deps 0 · typecheck 0 · lint 0 ·
**bun test 176 pass**.

Браузерная приёмка: лига с 28 матчами — строк с иконками
стадиона/судьи 0 из 28, обрезанных названий команд 0 (колонки по
195px); «Топ игроков» — в заголовке SVG-мяч, нумерация 1–5 на месте;
375px (мобильный) — страница лиги без горизонтального переполнения.

## Применить и задеплоить (PowerShell, папка вашего клона)

**Вариант А — инкрементальный бандл (~50 КБ).** Подходит, если на
проде v1.0.65 или новее:

```bash
git fetch "$HOME\Downloads\scoresbox-2026-12-08-feedback69-inc.git-bundle" main
git log --oneline -3 FETCH_HEAD   # «release: v1.0.69 feedback69 …»
git log FETCH_HEAD..main          # ПУСТО = терять нечего, безопасно
git reset --hard FETCH_HEAD && git push --force origin main
git tag v1.0.69 && git push origin v1.0.69
```

**Вариант Б — полный бандл (вся история, ~47 МБ):**

```bash
git fetch "$HOME\Downloads\scoresbox-2026-12-08-feedback69.git-bundle" main
git log FETCH_HEAD..main           # ПУСТО = терять нечего, безопасно
git reset --hard FETCH_HEAD && git push --force origin main
git tag v1.0.69 && git push origin v1.0.69
```

⚠️ Перед `reset --hard`: если `git log FETCH_HEAD..main` НЕ пуст —
спрячьте свои коммиты: `git branch backup/pre-v1069 main`, потом reset.

Деплой — обычный (миграций нет). После деплоя: Actions зелёный;
`/api/health` → `"version":"1.0.69"`.

## Архив поставок (ссылки действуют всегда)

| Версия | Бандл | Что внутри |
|---|---|---|
| **v1.0.69** (текущая) | `scoresbox-2026-12-08-feedback69.git-bundle` (+ `-inc`) | календарь лиги без судьи/стадиона (командам отдано место), «Топ игроков»: мяч в заголовке + возвращена нумерация (миграций нет) |
| v1.0.68 | `scoresbox-2026-12-08-feedback68.git-bundle` (+ `-inc`) | белые команды 12px по всему клиенту, стадион/судья убраны с главной, карточки в одну строку, превью 12px, таблица М/О, без «ПЕНАЛЬТИ.РФ» (миграций нет) |
| v1.0.67 | `scoresbox-2026-12-04-feedback67.git-bundle` (+ `-inc`) | ясный Merge/тёзки + предупреждение «судья vs клубный», импорт 800px, стадион из справочника, чистый клиент (даты/статусы цветом/ровные колонки) |
| v1.0.66 | `scoresbox-2026-12-04-feedback66.git-bundle` (+ `-inc`) | стадион с городом, форма матча без 409 и без затирания, компактный импорт, подписанные кнопки правки, «Изменить матч» в протоколе, меню |
| v1.0.65 | `scoresbox-2026-12-03-namesakes65.git-bundle` | тёзки видны сразу, выбор профиля в форме, матч не закрывается с недописанным протоколом, Merge без ошибок |
| v1.0.64 | `scoresbox-2026-12-03-importui64.git-bundle` | редактируемое превью импорта + reopen матча + P2002 + должности + «(Не на поле)» + merge-сравнение + сквозная заявка «\*» (1 аддитивная миграция) |
| v1.0.63 | `scoresbox-2026-12-03-apifallback63.git-bundle` | фикс: импорт матча, когда SSR-страница Наградиона сломана (500) — зеркала API платформы |
| v1.0.62 | `scoresbox-2026-12-02-auditfix62.git-bundle` | фикс CI: override cross-spawn 7.1.2 (критический) |
| v1.0.61 | `scoresbox-2026-12-02-nagradion61.git-bundle` | фича: импорт протокола матча с Наградиона по ссылке |
| v1.0.60 | `scoresbox-2026-11-20-cifix60.git-bundle` | фикс CI: deps-гейт; внутри деплой-фикс v1.0.59 pull_resilient |
| v1.0.58 | `scoresbox-2026-11-18-feedback58.git-bundle` | фикс CI: deps-гейт — генераторы гайдов в tools/docs/ |

**Прямые ссылки (панель /download/):**

- v1.0.69 (полный): https://preview-chat-d2608ef6-93f5-4d0d-bfb4-6435f0304186.space-z.ai/download/scoresbox-2026-12-08-feedback69.git-bundle
- v1.0.69 (инкрементальный, от v1.0.65): https://preview-chat-d2608ef6-93f5-4d0d-bfb4-6435f0304186.space-z.ai/download/scoresbox-2026-12-08-feedback69-inc.git-bundle
- v1.0.68 (полный): https://preview-chat-d2608ef6-93f5-4d0d-bfb4-6435f0304186.space-z.ai/download/scoresbox-2026-12-08-feedback68.git-bundle
- v1.0.68 (инкрементальный, от v1.0.65): https://preview-chat-d2608ef6-93f5-4d0d-bfb4-6435f0304186.space-z.ai/download/scoresbox-2026-12-08-feedback68-inc.git-bundle
- v1.0.67 (полный): https://preview-chat-d2608ef6-93f5-4d0d-bfb4-6435f0304186.space-z.ai/download/scoresbox-2026-12-04-feedback67.git-bundle
- v1.0.67 (инкрементальный): https://preview-chat-d2608ef6-93f5-4d0d-bfb4-6435f0304186.space-z.ai/download/scoresbox-2026-12-04-feedback67-inc.git-bundle
- v1.0.66 (полный): https://preview-chat-d2608ef6-93f5-4d0d-bfb4-6435f0304186.space-z.ai/download/scoresbox-2026-12-04-feedback66.git-bundle
- v1.0.66 (инкрементальный): https://preview-chat-d2608ef6-93f5-4d0d-bfb4-6435f0304186.space-z.ai/download/scoresbox-2026-12-04-feedback66-inc.git-bundle
- v1.0.65: https://preview-chat-d2608ef6-93f5-4d0d-bfb4-6435f0304186.space-z.ai/download/scoresbox-2026-12-03-namesakes65.git-bundle
- v1.0.64: https://preview-chat-d2608ef6-93f5-4d0d-bfb4-6435f0304186.space-z.ai/download/scoresbox-2026-12-03-importui64.git-bundle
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
