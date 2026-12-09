# Поставка SCORESBOX — v1.0.72 «feedback72» (09.12.2026)

**Что это:** мобильные таблицы и компактность по вашему фидбеку:
таблица матча/лиги на мобиле — настоящие колонки **М / Р / О с
подписями** (без «уезжающих вниз» данных), шапка матча — **2 строки**
вместо трёх, точки-разделители «·» убраны по всему сайту, вратари —
единая строка как у бомбардиров (подписи «Матчи»/«Сухие»), шрифты
уменьшены: **текст 12px, подписи 10–11px**, основной текст — белым.

> ✅ **МИГРАЦИЙ НЕТ.** Деплой — обычный `git push`, ничего применять
> не нужно.

## 1. Таблицы на мобильном (М / Р / О)

В таблице матча (вкладка «Таблица») и турнирной таблице лиги: заголовки
колонок видны и на мобиле; <480px — короткие колонки **М** (матчи),
**Р** (разница голов), **О** (очки); ≥480px — полные И / В-Н-П / РМ / О.
Убрана вторая строка «В-Н-П 1-0-0 · РМ +2» под командой.

## 2. Шапка матча — 2 строки на мобиле

Вместо трёхэтажной: [эмблема | имя 12px | счёт 12px mono] × 2, статус
(время/минута) — компактно между строками. Высота ~81px вместо ~132px,
названия команд не сокращаются.

## 3. Чистка и единый стиль

- Точки-разделители «·» убраны по всему сайту (33 замены в 13 файлах);
- «Главный судья матча · профиль» → «Главный судья — профиль»;
- янтарное пояснение о техпоражениях в статистике убрано;
- вратари: единая строка-ряд как у бомбардиров, подписи «Матчи» и
  «Сухие» под цифрами (были переносы ФИО на 5+ строк);
- команды в таблицах — белым (основной текст), второстепенное — серым;
- шрифты: тело 12px, подписи 11px, пометки 10px (h1 страниц 22px).

## Верификация (чистый клон бандла = шаги CI)

`bun install --frozen-lockfile` OK · `bunx prisma generate` OK ·
`prisma migrate deploy` — без новых миграций · `bun audit
--audit-level=critical` → 0 · check-deps 0 · typecheck 0 · lint 0 ·
**bun test 176 pass**.

Гейты: typecheck 0, eslint 0, bun test **176 pass / 0 fail** (в чистом
клоне из бандла); браузерная приёмка 375px: шапка матча 2 строки 81px
(имя 12px/700 белым, счёт 12px mono), таблица с подписями М/И/В-Н-П/Р/РМ/О,
вратари — строка 64px с подписями «Матчи»/«Сухие», видимых «·» — 0,
горизонтального переполнения нет; home/admin/match/league HTTP 200.

## Применить и задеплоить (PowerShell, папка вашего клона)

**Вариант А — инкрементальный бандл (~50 КБ).** Подходит, если на
проде v1.0.65 или новее:

```bash
git fetch "$HOME\Downloads\scoresbox-2026-12-09-feedback72-inc.git-bundle" main
git log --oneline -3 FETCH_HEAD   # «SCORESBOX 2026-12-08 feedback71: v1.0.71 …»
git log FETCH_HEAD..main          # ПУСТО = терять нечего, безопасно
git reset --hard FETCH_HEAD && git push --force origin main
git tag v1.0.72 && git push origin v1.0.72
```

**Вариант Б — полный бандл (вся история, ~47 МБ):**

```bash
git fetch "$HOME\Downloads\scoresbox-2026-12-09-feedback72.git-bundle" main
git log FETCH_HEAD..main           # ПУСТО = терять нечего, безопасно
git reset --hard FETCH_HEAD && git push --force origin main
git tag v1.0.72 && git push origin v1.0.72
```

⚠️ Перед `reset --hard`: если `git log FETCH_HEAD..main` НЕ пуст —
спрячьте свои коммиты: `git branch backup/pre-v1072 main`, потом reset.

Деплой — обычный (миграций нет). После деплоя: Actions зелёный;
`/api/health` → `"version":"1.0.72"`.

## Архив поставок (ссылки действуют всегда)

| Версия | Бандл | Что внутри |
|---|---|---|
| **v1.0.70** (текущая) | `scoresbox-2026-12-09-feedback72.git-bundle` (+ `-inc`) | фикс flaky-теста из CI v1.0.69 (fetchedAt, только тест; миграций нет) |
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

- v1.0.72 (полный): https://preview-chat-d2608ef6-93f5-4d0d-bfb4-6435f0304186.space-z.ai/download/scoresbox-2026-12-09-feedback72.git-bundle
- v1.0.72 (инкрементальный, от v1.0.71): https://preview-chat-d2608ef6-93f5-4d0d-bfb4-6435f0304186.space-z.ai/download/scoresbox-2026-12-09-feedback72-inc.git-bundle
- v1.0.71 (полный): https://preview-chat-d2608ef6-93f5-4d0d-bfb4-6435f0304186.space-z.ai/download/scoresbox-2026-12-09-feedback72.git-bundle
- v1.0.71 (инкрементальный, от v1.0.65): https://preview-chat-d2608ef6-93f5-4d0d-bfb4-6435f0304186.space-z.ai/download/scoresbox-2026-12-09-feedback72-inc.git-bundle
- v1.0.70 (полный): https://preview-chat-d2608ef6-93f5-4d0d-bfb4-6435f0304186.space-z.ai/download/scoresbox-2026-12-09-feedback72.git-bundle
- v1.0.70 (инкрементальный, от v1.0.65): https://preview-chat-d2608ef6-93f5-4d0d-bfb4-6435f0304186.space-z.ai/download/scoresbox-2026-12-09-feedback72-inc.git-bundle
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
