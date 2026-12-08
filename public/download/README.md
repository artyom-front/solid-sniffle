# Поставка SCORESBOX — v1.0.70 «cifix70» (08.12.2026)

**Что это:** фикс упавшего в CI теста (v1.0.69: 175 pass / 1 fail).
Причина — flaky-проверка времени: тест требовал, чтобы два
ISO-времени с точностью 1 мс были РАЗНЫМИ, а на быстрой CI-машине
оба вызова попадали в одну миллисекунду (весь тест — 1.17ms).
Проверка переписана детерминированно: клиент «подделывает» fetchedAt,
а валидатор обязан подменить его. Прод-код не менялся — только тест.
**Если вы уже задеплоили v1.0.69 — продукту ничего не угрожает**,
этот фикс нужен, чтобы CI был зелёным.

> ✅ **МИГРАЦИЙ НЕТ.** Деплой — обычный `git push`, ничего применять
> не нужно.

## 1. Flaky-тест nagradion-parse: причина и фикс

В CI на v1.0.69 упал тест «валидация: разобранный протокол проходит и
пересобирается»: assert `expect(v.fetchedAt).not.toBe(parsed.fetchedAt)`
сравнивал два `new Date().toISOString()` (точность 1 мс), созданные
вплотную друг к другу. На быстрой машине CI они равны → fail. Замер:
1999 из 2000 подрядных ISO-строк идентичны; в песочнице тест не падал
только из-за более медленного железа. Новый assert: в протоколе
fetchedAt подменяется на эпоху Unix («1970-01-01…», имитация подделки
клиентом) — валидатор обязан заменить его на свежий валидный ISO.
Смысл (сервер не доверяет fetchedAt клиента) сохранён, покрытие усилено
(719 expect вместо 718). Единственное изменение — этот тест.

## 2. Что было в v1.0.69 (для справки)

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

Гейты: bun test **176 pass / 0 fail** (в чистом клоне из бандла,
полный вывод, + форсаж 40 прогонов файла — 0 падений), typecheck 0,
eslint 0. МИГРАЦИЙ НЕТ — миграция не требуется, достаточно
`bun install && bun run build && pm2 restart` (или вашего деплой-цикла).

## Применить и задеплоить (PowerShell, папка вашего клона)

**Вариант А — инкрементальный бандл (~50 КБ).** Подходит, если на
проде v1.0.65 или новее:

```bash
git fetch "$HOME\Downloads\scoresbox-2026-12-08-cifix70-inc.git-bundle" main
git log --oneline -3 FETCH_HEAD   # «test(cifix): v1.0.70 …»
git log FETCH_HEAD..main          # ПУСТО = терять нечего, безопасно
git reset --hard FETCH_HEAD && git push --force origin main
git tag v1.0.70 && git push origin v1.0.70
```

**Вариант Б — полный бандл (вся история, ~47 МБ):**

```bash
git fetch "$HOME\Downloads\scoresbox-2026-12-08-cifix70.git-bundle" main
git log FETCH_HEAD..main           # ПУСТО = терять нечего, безопасно
git reset --hard FETCH_HEAD && git push --force origin main
git tag v1.0.70 && git push origin v1.0.70
```

⚠️ Перед `reset --hard`: если `git log FETCH_HEAD..main` НЕ пуст —
спрячьте свои коммиты: `git branch backup/pre-v1070 main`, потом reset.

Деплой — обычный (миграций нет). После деплоя: Actions зелёный;
`/api/health` → `"version":"1.0.70"`.

## Архив поставок (ссылки действуют всегда)

| Версия | Бандл | Что внутри |
|---|---|---|
| **v1.0.70** (текущая) | `scoresbox-2026-12-08-cifix70.git-bundle` (+ `-inc`) | фикс flaky-теста из CI v1.0.69 (fetchedAt, только тест; миграций нет) |
| v1.0.69 | `scoresbox-2026-12-08-feedback69.git-bundle` (+ `-inc`) | календарь лиги без судьи/стадиона (командам отдано место), «Топ игроков»: мяч в заголовке + возвращена нумерация (миграций нет) |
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

- v1.0.70 (полный): https://preview-chat-d2608ef6-93f5-4d0d-bfb4-6435f0304186.space-z.ai/download/scoresbox-2026-12-08-cifix70.git-bundle
- v1.0.70 (инкрементальный, от v1.0.65): https://preview-chat-d2608ef6-93f5-4d0d-bfb4-6435f0304186.space-z.ai/download/scoresbox-2026-12-08-cifix70-inc.git-bundle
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
