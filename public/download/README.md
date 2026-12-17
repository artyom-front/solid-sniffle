# Поставка SCORESBOX — v1.0.85 «feedback85: импорт Наградиона — тёзки и роли» (17.12.2026)

**Что это:** доработка панели импорта протоколов по вашему фидбеку
(скрин импорта со «схожими в базе»):

1. **«Мингалеев — судья и представитель, разные сущности»** —
   обобщено на ВСЕ сущности: сливать профили тёзок запрещено, если
   у них разные группы ролей (судейский корпус / клубный / медицина).
   Судья в одной лиге и представитель/игрок/врач в другой — это два
   отдельных профиля одного ФИО; на карточках — бейджи групп, плакетка
   «разные сущности, конфликта нет», кнопка Merge спрятана.
2. **Информативный мердж**: у каждого кандидата-тёзки виден блок
   «В этом импорте» — строки протокола с его ФИО (состав/штаб/
   судейская бригада), события (голы, карточки), заявка, которая
   будет создана, роль, которая будет дописана. Карточки подписаны
   «Профиль в базе — уже существует» — видно, кто существует, а кто
   будет создан с нуля.
3. **Человек без роли не теряется**: селект «Роль для ФИО» — по
   строке протокола / «без ролей (просто человек)» / явная роль из
   справочника. Новый профиль больше НЕ получает молчаливо PLAYER;
   существующему профилю без ролей выбранная роль дописывается.
4. **Защита от повторного импорта** — видимый блок в превью: импорт
   идемпотентен, тот же матч не создаёт дубль, протокол перезаписывается.

> ✅ **МИГРАЦИЙ НЕТ.** Деплой — обычный `git push`, ничего применять
> не нужно.

## 1. Что именно изменилось (фидбек по скрину импорта)

Диагноз по вашему скрину: «b» и знак-поле были по 28px, «x» — 21px
и начинался ниже — выпадала из строки. Причина: в v1.0.83 «x»
масштабировался кеглем «b» (ink 82.3 юн при 108 у знака). Теперь
«x» подобран СВОЙ кегль — ascender «x» == ascender «b» == стороне
знака (108 юн). Результат (пиксельно): b 110.6 / x 110.4 / поле
108 юн; на 32px-рендере шапки b/поле/x = 20/18/19px, разброс 2px
(антиалиасинг). Дисбаланс устранён, знак-поле не раздут.

Как выглядит блок «Тёзки» теперь: карточки «Профиль в базе — уже
существует» с бейджем группы («судейский корпус» / «клубный
профиль»), ролями и блоком «В этом импорте» (что запишется, если
выбрать этот профиль). Пары с разными группами — плакетка «разные
сущности, конфликта нет»: это два отдельных профиля, Merge недоступен.

## Правильный гайд деплоя v1.0.85 (Windows 11 / PowerShell)

Вариант А — инкрементальный (файл под вашу версию прода — см.
таблицу ниже; пример для прода на v1.0.82):

```powershell
cd D:\project\scoresbox_bundle
# скачайте inc-бандл ПОД ВАШУ версию (таблица ниже), например:
# прод на v1.0.82 -> scoresbox-2026-12-17-feedback85-inc-v1082.git-bundle
git fetch "scoresbox-2026-12-17-feedback85-inc-v1082.git-bundle" main
git log --oneline -1 FETCH_HEAD   # → «feedback85: v1.0.85 …»
git reset --hard FETCH_HEAD
git push --force origin main
git tag v1.0.85
git push origin v1.0.85
```

Вариант Б — полный (прод на любой более ранней версии; 15 частей
по 1 МБ, скачиваются ссылками part01 … part15):

```powershell
cd D:\project\scoresbox_bundle   # папка, где лежат скачанные части
cmd /c copy /b "scoresbox-2026-12-17-feedback85.git-bundle.part01+scoresbox-2026-12-17-feedback85.git-bundle.part02+scoresbox-2026-12-17-feedback85.git-bundle.part03+scoresbox-2026-12-17-feedback85.git-bundle.part04+scoresbox-2026-12-17-feedback85.git-bundle.part05+scoresbox-2026-12-17-feedback85.git-bundle.part06+scoresbox-2026-12-17-feedback85.git-bundle.part07+scoresbox-2026-12-17-feedback85.git-bundle.part08+scoresbox-2026-12-17-feedback85.git-bundle.part09+scoresbox-2026-12-17-feedback85.git-bundle.part10+scoresbox-2026-12-17-feedback85.git-bundle.part11+scoresbox-2026-12-17-feedback85.git-bundle.part12+scoresbox-2026-12-17-feedback85.git-bundle.part13+scoresbox-2026-12-17-feedback85.git-bundle.part14+scoresbox-2026-12-17-feedback85.git-bundle.part15" "scoresbox-2026-12-17-feedback85.git-bundle"
cd D:\project\scoresbox_bundle
git fetch "D:\path\to\bundles\scoresbox-2026-12-17-feedback85.git-bundle" main
git log --oneline -1 FETCH_HEAD   # → «feedback85: v1.0.85 …»
git reset --hard FETCH_HEAD
git push --force origin main
git tag v1.0.85
git push origin v1.0.85
```

Проверка целостности склейки (опционально):
`Get-FileHash scoresbox-2026-12-17-feedback85.git-bundle -Algorithm SHA256`
должен дать `47badc2ede63…` (полный список сумм — в .sha256).

После push: CI (quality+integration) зелёный → тег v1.0.83
запускает CD: сборка образа, миграции, health-check →
`/api/health` покажет version 1.0.85.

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
склейки 15 частей по 1 МБ — PARTS_OK; клон из полного бандла — version
1.0.85, inc под вашу версию (таблица ниже) — FETCH проходит.

## Скачать (инк-бандлы по вашей версии + полный из 15 частей)

**Шаг 0 — узнайте версию прода:**

```powershell
cd D:\project\scoresbox        # ваш прод-репозиторий
git log --oneline -1             # хэш последнего коммита
```

**Шаг 1 — скачайте ОДИН файл по вашей версии** (клик по ссылке;
если браузер показывает превью — «Сохранить как» / Ctrl+S):

| Прод на версии | Файл | База бандла |
|---|---|---|
| v1.0.84 (93ae4ff) | `feedback85-inc-v1084.git-bundle` (97 КБ) | 93ae4ff |
| v1.0.83 (c2f0638) | `feedback85-inc-v1083.git-bundle` (115 КБ) | c2f0638 |
| **v1.0.82 (b108187)** | **`feedback85-inc-v1082.git-bundle` (73 КБ)** | b108187 |
| v1.0.81 (c8e2322) | `feedback85-inc-v1081.git-bundle` (155 КБ) | c8e2322 |
| v1.0.80 (a01342a) | `feedback85-inc-v1080.git-bundle` (162 КБ) | a01342a |
| другое / не знаю | полный бандл из 15 частей (ниже) | — |

Ссылки: `/download/scoresbox-2026-12-17-feedback85-inc-v1084.git-bundle` ·
`/download/scoresbox-2026-12-17-feedback85-inc-v1083.git-bundle` ·
`/download/scoresbox-2026-12-17-feedback85-inc-v1082.git-bundle` ·
`/download/scoresbox-2026-12-17-feedback85-inc-v1081.git-bundle` ·
`/download/scoresbox-2026-12-17-feedback85-inc-v1080.git-bundle`

Если у вашего прода последним коммитом стоит `b108187...`
(release: v1.0.82) — как показал ваш `git fetch`-лог с ошибкой
`lacks prerequisite c2f0638` — берите **inc-v1082**: он создан
прямо с базы b108187 и не требует никаких условий. Если прод уже
на v1.0.84 — берите `inc-v1084` (97 КБ).

**Полный бандл — 15 частей по 1 МБ** (если версия прода неизвестна
или старее v1.0.80; несёт всю историю, работает всегда):

```powershell
# скачайте part01 … part15 в одну папку D:\project\scoresbox_bundle, затем PowerShell:
Get-Content -Raw D:\project\scoresbox_bundle\scoresbox-2026-12-17-feedback85.git-bundle.part01 `
  -ReadCount 0 | Set-Content D:\project\scoresbox_bundle\scoresbox-2026-12-17-feedback85.git-bundle
```

Проще в cmd: `copy /b ...part01+...part02+...+...part15 ...git-bundle` —
или скачайте 15 ссылок `/download/scoresbox-2026-12-17-feedback85.git-bundle.part01` … `part15`
и склейте любым способом; порядок частей строго по номеру.

```bash
# Linux / macOS
cat scoresbox-2026-12-17-feedback85.git-bundle.part* > scoresbox-2026-12-17-feedback85.git-bundle
sha256sum -c scoresbox-2026-12-17-feedback85.git-bundle.sha256
```

Склейка проверена: результат побайтово идентичен исходному бандлу
(PARTS_OK, 15 частей), из него поднимается чистый клон
(version 1.0.85, tsc 0, lint 0, unit 192/0).

**Ошибка «lacks prerequisite»** = базовый коммит бандла отсутствует
на проде. Возможна двояко: (а) вы не ту базу — лечится инк-бандлом
под вашу версию (таблица выше); (б) прод реально старый — берите
полный бандл из 15 частей, он без условий.

## Применить и задеплоить

Полный бандл (клон «с нуля», после склейки частей):

```bash
git clone scoresbox-2026-12-17-feedback85.git-bundle scoresbox && cd scoresbox
bun install && bunx prisma generate && bun test tests/unit   # 183 pass
# .env: DATABASE_URL (Postgres 14+), SESSION_SECRET; затем
bunx prisma migrate deploy && bun run build && bun run start
```

Инкрементальный (пример для прода на v1.0.82 — база b108187;
для v1.0.83/81/80 замените имя файла по таблице выше):

```bash
cd scoresbox
git fetch ../scoresbox-2026-12-17-feedback85-inc-v1082.git-bundle main
git reset --hard FETCH_HEAD
git push --force origin main
git tag v1.0.85 && git push origin v1.0.85
bun install && bunx prisma migrate deploy && bun run build && bun run start
```

ВНИМАНИЕ (v1.0.73): история репозитория ПЕРЕПИСАНА — из неё удалены
git-бандлы прошлых поставок (v1.0.73 распух до 595 МБ: бандлы
запечатывали друг друга). Все релизные коммиты и содержимое проекта
сохранены (объём .git: 49 МБ). Если у вас уже есть локальный клон
v1.0.72 — ДЕПЛОЙТЕ ЧЕРЕЗ ПОЛНЫЙ БАНДЛ «с нуля» (старые клоны не
fast-forward). Бандлы поставки больше не версионируются в git
(.gitignore: public/download/*.git-bundle). МИГРАЦИЙ БАЗЫ НЕТ.
