# Поставка SCORESBOX — v1.0.84 «feedback83-лого» (16.12.2026)

**Что это:** финиш лого по вашему фидбеку: (1) буква
«x» в строке «b[поле]x» — СВОЙ кегль, ascender приравнен к высоте
знака-поля: теперь «b», «x» и поле — ЕДИНЫЙ габарит (в v1.0.83 «x»
оставался кеглем «b» и «выпадал»: 21px против 28). Знак-поле НЕ
увеличивался — он остался эталоном высоты строки; (2) размеры лого
на страницах приведены к канону «50% высоты шапки»: шапка сайта
32px (было 44 — «гигантское»), футер 32, админ-панель 32,
авторизация 48, мобильный вордмарк 20px (36% шапки 56px). Внешний
вид лого не менялся — только размеры.

> ✅ **МИГРАЦИЙ НЕТ.** Деплой — обычный `git push`, ничего применять
> не нужно.

## 1. Что именно изменилось (фидбек: «x выпадает», «лого гигантское»)

Диагноз по вашему скрину: «b» и знак-поле были по 28px, «x» — 21px
и начинался ниже — выпадала из строки. Причина: в v1.0.83 «x»
масштабировался кеглем «b» (ink 82.3 юн при 108 у знака). Теперь
«x» подобран СВОЙ кегль — ascender «x» == ascender «b» == стороне
знака (108 юн). Результат (пиксельно): b 110.6 / x 110.4 / поле
108 юн; на 32px-рендере шапки b/поле/x = 20/18/19px, разброс 2px
(антиалиасинг). Дисбаланс устранён, знак-поле не раздут.

Размеры на странице — стандарт (лого = 50% высоты шапки):

| Место | Было | Стало |
|---|---|---|
| Шапка сайта (≥768px) | 44px | 32px |
| Мобильный вордмарк (<768px) | 24px | 20px (36% шапки 56px) |
| Футер | 40px | 32px |
| Админ-сайдбар / drawer | 42 / 38px | 32px |
| Карточки входа/пароля | 58px | 48px (~1/3 карточки) |

## Правильный гайд деплоя v1.0.84 (Windows 11 / PowerShell)

Вариант А — инкрементальный (прод уже на v1.0.83, 13 КБ):

```powershell
cd D:\project\scoresbox_bundle
# скачайте scoresbox-2026-12-16-feedback84-inc.git-bundle сюда
git fetch "scoresbox-2026-12-16-feedback84-inc.git-bundle" main
git log --oneline -1 FETCH_HEAD   # → «feedback83: v1.0.84 …»
git reset --hard FETCH_HEAD
git push --force origin main
git tag v1.0.84
git push origin v1.0.84
```

Вариант Б — полный (прод на любой более ранней версии; 4 части):

```powershell
cd D:\path\to\bundles   # папка, где лежат части
cmd /c copy /b "scoresbox-2026-12-16-feedback84.git-bundle.part01+scoresbox-2026-12-16-feedback84.git-bundle.part02+scoresbox-2026-12-16-feedback84.git-bundle.part03+scoresbox-2026-12-16-feedback84.git-bundle.part04" "scoresbox-2026-12-16-feedback84.git-bundle"
cd D:\project\scoresbox_bundle
git fetch "D:\path\to\bundles\scoresbox-2026-12-16-feedback84.git-bundle" main
git log --oneline -1 FETCH_HEAD   # → «feedback83: v1.0.84 …»
git reset --hard FETCH_HEAD
git push --force origin main
git tag v1.0.84
git push origin v1.0.84
```

Проверка целостности склейки (опционально):
`Get-FileHash scoresbox-2026-12-16-feedback84.git-bundle -Algorithm SHA256`
должен дать `47badc2ede63…` (полный список сумм — в .sha256).

После push: CI (quality+integration) зелёный → тег v1.0.83
запускает CD: сборка образа, миграции, health-check →
`/api/health` покажет version 1.0.84.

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
(playwright): 375px — wordmark 20px, 1440px — вертикаль 32px.
Пиксельный разбор: строка «b[поле]x» равновысокая (разброс 2px),
на мобиле «box» 48×20px (слова, знака нет). Побайтовая проверка
склейки 4 частей — PARTS_OK; клон из полного бандла — version
1.0.84, inc поверх v1.0.83 (c2f0638) — FETCH проходит.

## Скачать (важно: полный бандл разбит на 4 части)

Прямые ссылки панели (клик — скачать; откройте в новой вкладке,
если браузер показывает превью):

- Инкрементальный (прод на v1.0.83): `/download/scoresbox-2026-12-16-feedback84-inc.git-bundle`
- Полный, 4 части: `/download/scoresbox-2026-12-16-feedback84.git-bundle.part01` … `part04`
- Суммы: `/download/scoresbox-2026-12-16-feedback84.git-bundle.sha256`

Целый файл ~14 МБ панель скачивания не отдаёт («Failed to download
file»), поэтому полный бандл разбит на **4 части по ~3.5 МБ**:
`...part01 … part04` + `...sha256` (контрольные суммы). Скачайте
все 4 части (и .sha256 по желанию) в одну папку и склейте:

```bash
# Linux / macOS
cat scoresbox-2026-12-16-feedback84.git-bundle.part0{1,2,3,4} > scoresbox-2026-12-16-feedback84.git-bundle
# проверка целостности (необязательно)
sha256sum -c scoresbox-2026-12-16-feedback84.git-bundle.sha256
```

```bat
:: Windows (cmd)
copy /b scoresbox-2026-12-16-feedback84.git-bundle.part01+scoresbox-2026-12-16-feedback84.git-bundle.part02+scoresbox-2026-12-16-feedback84.git-bundle.part03+scoresbox-2026-12-16-feedback84.git-bundle.part04 scoresbox-2026-12-16-feedback84.git-bundle
```

Склейка проверена: результат побайтово идентичен исходному бандлу
(PARTS_OK), из него поднимается чистый клон (version 1.0.84, tsc 0,
lint 0).

**Когда какой бандл:** прод на v1.0.83 → `feedback84-inc.git-bundle`
(16 КБ, база c2f0638). Прод на любой более ранней версии →
полный бандл из 4 частей (несёт всю историю, работает всегда).
Ошибка «lacks prerequisite» = базовый коммит бандла отсутствует
на проде — лечится полным бандлом.

## Применить и задеплоить

Полный бандл (клон «с нуля», после склейки частей):

```bash
git clone scoresbox-2026-12-16-feedback84.git-bundle scoresbox && cd scoresbox
bun install && bunx prisma generate && bun test tests/unit   # 183 pass
# .env: DATABASE_URL (Postgres 14+), SESSION_SECRET; затем
bunx prisma migrate deploy && bun run build && bun run start
```

Инкрементальный (прод на v1.0.83 — база c2f0638):

```bash
cd scoresbox
git fetch ../scoresbox-2026-12-16-feedback84-inc.git-bundle main
git reset --hard FETCH_HEAD
git push --force origin main
git tag v1.0.84 && git push origin v1.0.84
bun install && bunx prisma migrate deploy && bun run build && bun run start
```

ВНИМАНИЕ (v1.0.73): история репозитория ПЕРЕПИСАНА — из неё удалены
git-бандлы прошлых поставок (v1.0.73 распух до 595 МБ: бандлы
запечатывали друг друга). Все релизные коммиты и содержимое проекта
сохранены (объём .git: 49 МБ). Если у вас уже есть локальный клон
v1.0.72 — ДЕПЛОЙТЕ ЧЕРЕЗ ПОЛНЫЙ БАНДЛ «с нуля» (старые клоны не
fast-forward). Бандлы поставки больше не версионируются в git
(.gitignore: public/download/*.git-bundle). МИГРАЦИЙ БАЗЫ НЕТ.
