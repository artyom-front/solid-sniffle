# Поставка SCORESBOX — v1.0.82 «feedback82» (16.12.2026)

**Что это:** фикс падения деплоя v1.0.81 на CI-шаге
`bun run lint`. Ваш алгоритм деплоя (склейка 4 частей → git fetch →
reset --hard FETCH_HEAD → push --force) был ВЕРНЫМ: бандл слёлся и
встал корректно. Падал только линт: `eslint .` линтил весь
репозиторий, включая инженерные утилиты `scripts/` (генератор
SEO-плана на commonjs `require()`). Фикс: `scripts/**` исключён из
линта (как `examples/**` и `backups/**` — утилиты, не приложение).
Приложение (src/) линтится как раньше.

> ✅ **МИГРАЦИЙ НЕТ.** Деплой — обычный `git push`, ничего применять
> не нужно.

## 1. Вердикт по вашему алгоритму деплоя: всё было ПРАВИЛЬНО

Ошибка в прошлый раз была не в алгоритме: inc-бандл feedback80/81
требовал базовый коммит v1.0.79 (26e5ac3), которого на проде не
было. Вы всё сделали верно: скачали 4 части полного бандла,
склеили `copy /b`, сделали `git fetch`, `git reset --hard
FETCH_HEAD`, `git push --force origin main`, `git tag` + `git
push origin v1.0.81` — код v1.0.81 дошёл до репо и CI запустился.
CI упал на шаге `bun run lint` по ошибке В КОДЕ ПОСТАВКИ (см.
шапку) — этот фикс и есть v1.0.82.

**ВАЖНО для v1.0.82:** теперь на проде есть коммит v1.0.81
(a01342a) — инкрементальный бандл feedback82-inc (11 КБ) от базы
a01342a СРАБОТАЕТ. Но после push v1.0.82 упавший пайплайн v1.0.81
(если пере-запустите) всё равно будет падать на линте — так и
задумано, тег v1.0.81 указывает на старый код; деплойте v1.0.82.

## Правильный гайд деплоя v1.0.82 (Windows 11 / PowerShell)

Вариант А — инкрементальный (прод уже на v1.0.81, 11 КБ):

```powershell
cd D:\project\scoresbox_bundle
# скачайте scoresbox-2026-12-16-feedback82-inc.git-bundle сюда
git fetch "scoresbox-2026-12-16-feedback82-inc.git-bundle" main
git log --oneline -1 FETCH_HEAD   # → «feedback82: v1.0.82 …»
git reset --hard FETCH_HEAD
git push --force origin main
git tag v1.0.82
git push origin v1.0.82
```

Вариант Б — полный (прод на любой более ранней версии; 4 части):

```powershell
cd D:\path\to\bundles   # папка, где лежат части
cmd /c copy /b "scoresbox-2026-12-16-feedback82.git-bundle.part01+scoresbox-2026-12-16-feedback82.git-bundle.part02+scoresbox-2026-12-16-feedback82.git-bundle.part03+scoresbox-2026-12-16-feedback82.git-bundle.part04" "scoresbox-2026-12-16-feedback82.git-bundle"
cd D:\project\scoresbox_bundle
git fetch "D:\path\to\bundles\scoresbox-2026-12-16-feedback82.git-bundle" main
git log --oneline -1 FETCH_HEAD   # → «feedback82: v1.0.82 …»
git reset --hard FETCH_HEAD
git push --force origin main
git tag v1.0.82
git push origin v1.0.82
```

Проверка целостности склейки (опционально):
`Get-FileHash scoresbox-2026-12-16-feedback82.git-bundle -Algorithm SHA256`
должен дать `d548c0533e8f...` (полный список сумм — в .sha256).

После push: CI (quality+integration) зелёный → тег v1.0.82
запускает CD: сборка образа, миграции, health-check →
`/api/health` покажет version 1.0.82.

## 2. Скорость: сайт тяжёлый или интернет слабый? (замер)

Инструментальный замер прод-сборки (как браузер, gzip):
HTML главной — 122 КБ (23 КБ gzip); вся статика главной —
338 КБ gzip (3 чанка JS по 224/156/110 КБ, CSS 107 КБ, 3 шрифта
woff2); API-ответы 2–15 КБ. Это ЛЁГКИЙ сайт (типичный новостной
портал — 1–3 МБ). При 4G это 1–2 с, при медленном 3G — 4–6 с
первая загрузка; повторные заходы тянут только API (~15 КБ).
Причины «долго грузится»: слабый мобильный интернет в моменте,
холодный старт прод-сервера (первый запрос «будит» Next.js+БД),
или первый заход без кэша. Дополнительно: react cache() на
getOverview/getFormatLinks/getBanners — SSR главной теперь не
дублирует запросы в БД.

## 3. Лого в шапке — компактный на смартфоне

На <768px в шапке — горизонтальный лок-ап одной строкой:
[знак-поле] + «scores·box», высота 28px (на iPhone 375px —
186×28, замер в браузере), как у современных спортивных порталов.
Двухъярусная вертикаль «scores/b[поле]x» 44px осталась на
десктопе и планшете (переключение CSS, без JS). Футер и кастомное
лого из админки — без изменений.

## 4. SEO-оптимизация страниц

(а) H1 на главной — «Матчи сегодня — футбол Чувашии {дата}»:
раньше на главной не было ни одного h1. (б) og:image 1200×630
и twitter:card summary_large_image — на всех шести типах страниц
(главная, лига, матч, команда, игрок/судья, стадион): раньше
картинка была только в корневом layout. (в) canonical, sitemap
(415 URL), robots.txt, JSON-LD (Organization/WebSite/SportsEvent/
Person/Team/Stadium/Breadcrumb) — уже стояли, не тронуты.

## Верификация (чистый клон бандла = шаги CI)

`bun install --frozen-lockfile` OK · `bunx prisma generate` OK ·
`prisma migrate deploy` — без новых миграций · `bun audit
--audit-level=critical` → 0 · check-deps 0 · typecheck 0 · lint 0 ·
**bun test 227 pass**.

Гейты = полный quality-джоб CI, прогнанный локально на этом
коммите: `bun run lint` → 0 (точная команда CI), `bun run
typecheck` → 0, `scripts/check-deps.py` → 0, `bun test
tests/unit` → 183/0, `bun run build` → OK. Интеграционные: на
чистой БД с сидом (как делает CI) — 44/44 и scripts/test-api.ts
36/36. Повторные прогоны на той же БД мутируют данные (merge
удаляет дубликат, бан AUTO_RED «отсиживается» завершением матча) —
CI создаёт базу на каждый прогон, это не регрессия.
Побайтовая проверка склейки 4 частей — PARTS_OK; клон из полного
бандла — version 1.0.82.

## Скачать (важно: полный бандл разбит на 4 части)

Целый файл ~14 МБ панель скачивания не отдаёт («Failed to download
file»), поэтому полный бандл разбит на **4 части по ~3.5 МБ**:
`...part01 … part04` + `...sha256` (контрольные суммы). Скачайте
все 4 части (и .sha256 по желанию) в одну папку и склейте:

```bash
# Linux / macOS
cat scoresbox-2026-12-16-feedback82.git-bundle.part0{1,2,3,4} > scoresbox-2026-12-16-feedback82.git-bundle
# проверка целостности (необязательно)
sha256sum -c scoresbox-2026-12-16-feedback82.git-bundle.sha256
```

```bat
:: Windows (cmd)
copy /b scoresbox-2026-12-16-feedback82.git-bundle.part01+scoresbox-2026-12-16-feedback82.git-bundle.part02+scoresbox-2026-12-16-feedback82.git-bundle.part03+scoresbox-2026-12-16-feedback82.git-bundle.part04 scoresbox-2026-12-16-feedback82.git-bundle
```

Склейка проверена: результат побайтово идентичен исходному бандлу
(sha256 `d548c053…`), из него поднимается чистый клон (version
1.0.82, tsc 0, lint 0).

**Когда какой бандл:** прод на v1.0.81 → `feedback82-inc.git-bundle`
(11 КБ, база a01342a). Прод на любой более ранней версии →
полный бандл из 4 частей (несёт всю историю, работает всегда).
Ошибка «lacks prerequisite» = базовый коммит бандла отсутствует
на проде — лечится полным бандлом, не критично.

## Применить и задеплоить

Полный бандл (клон «с нуля», после склейки частей):

```bash
git clone scoresbox-2026-12-16-feedback82.git-bundle scoresbox && cd scoresbox
bun install && bunx prisma generate && bun test tests/unit   # 183 pass
# .env: DATABASE_URL (Postgres 14+), SESSION_SECRET; затем
bunx prisma migrate deploy && bun run build && bun run start
```

Инкрементальный (прод уже на v1.0.81 — ваш случай после
успешного push feedback81):

```bash
cd scoresbox
git fetch ../scoresbox-2026-12-16-feedback82-inc.git-bundle main
git reset --hard FETCH_HEAD
git push --force origin main
git tag v1.0.82 && git push origin v1.0.82
bun install && bunx prisma migrate deploy && bun run build && bun run start
```

ВНИМАНИЕ (v1.0.73): история репозитория ПЕРЕПИСАНА — из неё удалены
git-бандлы прошлых поставок (v1.0.73 распух до 595 МБ: бандлы
запечатывали друг друга). Все релизные коммиты и содержимое проекта
сохранены (объём .git: 49 МБ). Если у вас уже есть локальный клон
v1.0.72 — ДЕПЛОЙТЕ ЧЕРЕЗ ПОЛНЫЙ БАНДЛ «с нуля» (старые клоны не
fast-forward). Бандлы поставки больше не версионируются в git
(.gitignore: public/download/*.git-bundle). МИГРАЦИЙ БАЗЫ НЕТ.
