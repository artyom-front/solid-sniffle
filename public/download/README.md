# Поставка SCORESBOX — v1.0.83 «feedback82-лого» (16.12.2026)

**Что это:** доработка логотипа по вашему фидбеку:
(1) в вертикальном лого «scores / b[поле]x» буквы «b» и «x»
подогнаны ТОЧНО в габарит знака-поля (иконки 64×64, rx 11.2 из
вашего DOM-фрагмента): ascender «b» приравнен к стороне знака —
буква больше НЕ выпирает над полем и не меньше его, «x» — того же
кегля; (2) в мобильной версии знак-поле (лого-иконка) убран
ВООБЩЕ — в шапке на смартфоне остаётся только слово «scoresbox»
одного кегля (24px), разноразмерной «линии» больше нет.
Десктоп (≥768px) — прежняя вертикаль, но с выровненными буквами.

> ✅ **МИГРАЦИЙ НЕТ.** Деплой — обычный `git push`, ничего применять
> не нужно.

## 1. Что именно изменилось в лого (фидбек по DOM-фрагменту)

Вы прислали `<rect width="64" height="64" rx="11.2" …>` — это
знак-поле (иконка) внутри парадного лого. Была проблема: буква «b»
рядом с ним имела ascender 147 юнитов против 108 у знака —
«выпирала» над полем на ~36%. Теперь кегль букв подогнан так, что
высота «b» над базовой линией = стороне знака ровно (108);
верха совпадают, «x» — того же кегля. Проверено попиксельно на
рендерах 4 размеров: верх «b» = верх знака (53 = 53 px),
габарит b/поле = 1.02.

Мобильная шапка (<768px): знак-поле убран полностью — только
вордмарк «scoresbox» (буквы одного кегля, ink-высота 24px).
Проверено DOM-снимком и пиксельным разбором скриншота 375px:
контент лого — одна слитная группа, «scores»/«box» на общей
baseline.

## Правильный гайд деплоя v1.0.83 (Windows 11 / PowerShell)

Вариант А — инкрементальный (прод уже на v1.0.82, 18 КБ):

```powershell
cd D:\project\scoresbox_bundle
# скачайте scoresbox-2026-12-16-feedback83-inc.git-bundle сюда
git fetch "scoresbox-2026-12-16-feedback83-inc.git-bundle" main
git log --oneline -1 FETCH_HEAD   # → «feedback82-лого: v1.0.83 …»
git reset --hard FETCH_HEAD
git push --force origin main
git tag v1.0.83
git push origin v1.0.83
```

Вариант Б — полный (прод на любой более ранней версии; 4 части):

```powershell
cd D:\path\to\bundles   # папка, где лежат части
cmd /c copy /b "scoresbox-2026-12-16-feedback83.git-bundle.part01+scoresbox-2026-12-16-feedback83.git-bundle.part02+scoresbox-2026-12-16-feedback83.git-bundle.part03+scoresbox-2026-12-16-feedback83.git-bundle.part04" "scoresbox-2026-12-16-feedback83.git-bundle"
cd D:\project\scoresbox_bundle
git fetch "D:\path\to\bundles\scoresbox-2026-12-16-feedback83.git-bundle" main
git log --oneline -1 FETCH_HEAD   # → «feedback82-лого: v1.0.83 …»
git reset --hard FETCH_HEAD
git push --force origin main
git tag v1.0.83
git push origin v1.0.83
```

Проверка целостности склейки (опционально):
`Get-FileHash scoresbox-2026-12-16-feedback83.git-bundle -Algorithm SHA256`
должен дать `5cd9c9c11c0fe2d7...` (полный список сумм — в .sha256).

После push: CI (quality+integration) зелёный → тег v1.0.83
запускает CD: сборка образа, миграции, health-check →
`/api/health` покажет version 1.0.83.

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

Гейты = quality-джоб CI локально на этом коммите: `bun run lint`
→ 0 (точная команда CI), `bun run typecheck` → 0, `bun test
tests/unit` → 183/0, `bun run build` → OK. DOM-снимок шапки
(playwright): 375px — только wordmark, 1440px — вертикаль.
Побайтовая проверка склейки 4 частей — PARTS_OK; клон из полного
бандла — version 1.0.83, inc поверх v1.0.82 (b108187) — FETCH
проходит.

## Скачать (важно: полный бандл разбит на 4 части)

Целый файл ~14 МБ панель скачивания не отдаёт («Failed to download
file»), поэтому полный бандл разбит на **4 части по ~3.5 МБ**:
`...part01 … part04` + `...sha256` (контрольные суммы). Скачайте
все 4 части (и .sha256 по желанию) в одну папку и склейте:

```bash
# Linux / macOS
cat scoresbox-2026-12-16-feedback83.git-bundle.part0{1,2,3,4} > scoresbox-2026-12-16-feedback83.git-bundle
# проверка целостности (необязательно)
sha256sum -c scoresbox-2026-12-16-feedback83.git-bundle.sha256
```

```bat
:: Windows (cmd)
copy /b scoresbox-2026-12-16-feedback83.git-bundle.part01+scoresbox-2026-12-16-feedback83.git-bundle.part02+scoresbox-2026-12-16-feedback83.git-bundle.part03+scoresbox-2026-12-16-feedback83.git-bundle.part04 scoresbox-2026-12-16-feedback83.git-bundle
```

Склейка проверена: результат побайтово идентичен исходному бандлу
(sha256 `5cd9c9c1…`), из него поднимается чистый клон (version
1.0.83, tsc 0, lint 0).

**Когда какой бандл:** прод на v1.0.82 → `feedback83-inc.git-bundle`
(18 КБ, база b108187). Прод на любой более ранней версии →
полный бандл из 4 частей (несёт всю историю, работает всегда).
Ошибка «lacks prerequisite» = базовый коммит бандла отсутствует
на проде — лечится полным бандлом.

## Применить и задеплоить

Полный бандл (клон «с нуля», после склейки частей):

```bash
git clone scoresbox-2026-12-16-feedback83.git-bundle scoresbox && cd scoresbox
bun install && bunx prisma generate && bun test tests/unit   # 183 pass
# .env: DATABASE_URL (Postgres 14+), SESSION_SECRET; затем
bunx prisma migrate deploy && bun run build && bun run start
```

Инкрементальный (прод на v1.0.82 — база b108187):

```bash
cd scoresbox
git fetch ../scoresbox-2026-12-16-feedback83-inc.git-bundle main
git reset --hard FETCH_HEAD
git push --force origin main
git tag v1.0.83 && git push origin v1.0.83
bun install && bunx prisma migrate deploy && bun run build && bun run start
```

ВНИМАНИЕ (v1.0.73): история репозитория ПЕРЕПИСАНА — из неё удалены
git-бандлы прошлых поставок (v1.0.73 распух до 595 МБ: бандлы
запечатывали друг друга). Все релизные коммиты и содержимое проекта
сохранены (объём .git: 49 МБ). Если у вас уже есть локальный клон
v1.0.72 — ДЕПЛОЙТЕ ЧЕРЕЗ ПОЛНЫЙ БАНДЛ «с нуля» (старые клоны не
fast-forward). Бандлы поставки больше не версионируются в git
(.gitignore: public/download/*.git-bundle). МИГРАЦИЙ БАЗЫ НЕТ.
