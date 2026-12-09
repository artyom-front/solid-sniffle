# Поставка SCORESBOX — v1.0.73 «feedback73» (09.12.2026)

**Что это:** единые шрифты и цвета по всему сайту + аудит автоголов:
страница команды — имена игроков/тренера **12px белым**, соперники в
матчах и все списки (лента, календарь, scorebox, h2h) — **12px белым**,
второстепенное (даты, номера, роли) — серым 11px; автоголы проверены —
**пишутся за командой игрока, счёт — сопернику** (зафиксировано тестами).

> ✅ **МИГРАЦИЙ НЕТ.** Деплой — обычный `git push`, ничего применять
> не нужно.

## 1. Страница команды — 12px, важное белым

Состав: имена игроков и тренера — 12px белым (были 13px серыми), номера
и «отзаявлен» — серые. Матчи: соперник 12px белым, «дома vs / в гостях у» —
11px серым. «Выступления по сезонам» и бомбардир — белым.

## 2. Единая стилистика по всем спискам

- RightRail scorebox («Прямо сейчас» / «Самый результативный»): команды
  и счёт — 12px белым (было 11px);
- лента матчей главной: имена команд 12px белым, счёт-бейдж 12px;
- календарь лиги: команды белым 12px, даты — серые 11px;
- страница матча: h2h, «Кто пропускает», судейская бригада — имена белым;
- профиль игрока: команда, матчи, события — белым.

## 3. Автоголы — аудит подтвержден

Автогол записывается за командой игрока (в протоколе — на его стороне),
а очко засчитывается сопернику; в статистику идёт в «автоголы» игрока.
Поведение зафиксировано 4 юнит-тестами (обе стороны + смешанные сценарии).

## Верификация (чистый клон бандла = шаги CI)

`bun install --frozen-lockfile` OK · `bunx prisma generate` OK ·
`prisma migrate deploy` — без новых миграций · `bun audit
--audit-level=critical` → 0 · check-deps 0 · typecheck 0 · lint 0 ·
**bun test 176 pass**.

Гейты: typecheck 0, eslint 0, bun test **180 pass / 0 fail** (+4 теста
автоголов) в чистом клоне из бандла; браузерная приёмка: состав — имена
12px rgb(238,238,238), соперники/scorebox/лента/календарь — 12px белые,
даты 11px серые; 375px без переполнений; все страницы HTTP 200.

## Применить и задеплоить (PowerShell, папка вашего клона)

**Вариант А — инкрементальный бандл (~50 КБ).** Подходит, если на
проде v1.0.65 или новее:

```bash
git fetch "$HOME\Downloads\scoresbox-2026-12-09-feedback73-inc.git-bundle" main
git log --oneline -3 FETCH_HEAD   # «SCORESBOX 2026-12-08 feedback71: v1.0.71 …»
git log FETCH_HEAD..main          # ПУСТО = терять нечего, безопасно
git reset --hard FETCH_HEAD && git push --force origin main
git tag v1.0.73 && git push origin v1.0.73
```

**Вариант Б — полный бандл (вся история, ~47 МБ):**

```bash
git fetch "$HOME\Downloads\scoresbox-2026-12-09-feedback73.git-bundle" main
git log FETCH_HEAD..main           # ПУСТО = терять нечего, безопасно
git reset --hard FETCH_HEAD && git push --force origin main
git tag v1.0.73 && git push origin v1.0.73
```

⚠️ Перед `reset --hard`: если `git log FETCH_HEAD..main` НЕ пуст —
спрячьте свои коммиты: `git branch backup/pre-v1073 main`, потом reset.

Деплой — обычный (миграций нет). После деплоя: Actions зелёный;
`/api/health` → `"version":"1.0.73"`.

## Архив поставок (ссылки действуют всегда)

| Версия | Бандл | Что внутри |
|---|---|---|
| **v1.0.70** (текущая) | `scoresbox-2026-12-09-feedback73.git-bundle` (+ `-inc`) | фикс flaky-теста из CI v1.0.69 (fetchedAt, только тест; миграций нет) |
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

- v1.0.73 (полный): https://preview-chat-d2608ef6-93f5-4d0d-bfb4-6435f0304186.space-z.ai/download/scoresbox-2026-12-09-feedback73.git-bundle
- v1.0.73 (инкрементальный, от v1.0.72): https://preview-chat-d2608ef6-93f5-4d0d-bfb4-6435f0304186.space-z.ai/download/scoresbox-2026-12-09-feedback73-inc.git-bundle
- v1.0.72 (полный): https://preview-chat-d2608ef6-93f5-4d0d-bfb4-6435f0304186.space-z.ai/download/scoresbox-2026-12-09-feedback73.git-bundle
- v1.0.72 (инкрементальный, от v1.0.71): https://preview-chat-d2608ef6-93f5-4d0d-bfb4-6435f0304186.space-z.ai/download/scoresbox-2026-12-09-feedback73-inc.git-bundle
- v1.0.71 (полный): https://preview-chat-d2608ef6-93f5-4d0d-bfb4-6435f0304186.space-z.ai/download/scoresbox-2026-12-09-feedback73.git-bundle
- v1.0.71 (инкрементальный, от v1.0.65): https://preview-chat-d2608ef6-93f5-4d0d-bfb4-6435f0304186.space-z.ai/download/scoresbox-2026-12-09-feedback73-inc.git-bundle
- v1.0.70 (полный): https://preview-chat-d2608ef6-93f5-4d0d-bfb4-6435f0304186.space-z.ai/download/scoresbox-2026-12-09-feedback73.git-bundle
- v1.0.70 (инкрементальный, от v1.0.65): https://preview-chat-d2608ef6-93f5-4d0d-bfb4-6435f0304186.space-z.ai/download/scoresbox-2026-12-09-feedback73-inc.git-bundle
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
