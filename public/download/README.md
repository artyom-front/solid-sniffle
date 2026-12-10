# Поставка SCORESBOX — v1.0.76 «feedback76» (10.12.2026)

**Что это:** под турнирной таблицей больше нет пояснительных
карточек «Технические поражения» и «Тай-брейки» — страница лиги
стала заметно короче. Правила регламента при этом НЕ менялись:
движок расчёта таблицы работает как раньше.

> ✅ **МИГРАЦИЙ НЕТ.** Деплой — обычный `git push`, ничего применять
> не нужно.

## 1. Убраны info-карточки под таблицей

Блоки «Технические поражения» и «Тай-брейки» (StandingsView)
занимали ~150px на каждой странице лиги — удалены целиком, вместе
с мёртвым кодом (import Info, TIE_LABELS, tie). Движок standings.ts
не менялся: техпоражения, тай-брейки и очки считаются как раньше —
убрана только разжёвка в интерфейсе.

## Верификация (чистый клон бандла = шаги CI)

`bun install --frozen-lockfile` OK · `bunx prisma generate` OK ·
`prisma migrate deploy` — без новых миграций · `bun audit
--audit-level=critical` → 0 · check-deps 0 · typecheck 0 · lint 0 ·
**bun test 180 pass**.

Гейты: typecheck 0, eslint 0, bun test **180 pass / 0 fail** в
чистом клоне из бандла; браузерная приёмка: вкладка «Таблица»
лиги — карточек нет в DOM, таблица прежняя # | Команда | М | Г |
О; **375px и 393px — ноль переполнений**; главная / лига / матч /
профиль / admin — HTTP 200.

## Скачать (важно: полный бандл разбит на 4 части)

Целый файл ~14 МБ панель скачивания не отдаёт («Failed to download
file»), поэтому полный бандл разбит на **4 части по ~3.5 МБ**:
`...part01 … part04` + `...sha256` (контрольные суммы). Скачайте
все 4 части (и .sha256 по желанию) в одну папку и склейте:

```bash
# Linux / macOS
cat scoresbox-2026-12-10-feedback76.git-bundle.part0{1,2,3,4} > scoresbox-2026-12-10-feedback76.git-bundle
# проверка целостности (необязательно)
sha256sum -c scoresbox-2026-12-10-feedback76.git-bundle.sha256
```

```bat
:: Windows (cmd)
copy /b scoresbox-2026-12-10-feedback76.git-bundle.part01+scoresbox-2026-12-10-feedback76.git-bundle.part02+scoresbox-2026-12-10-feedback76.git-bundle.part03+scoresbox-2026-12-10-feedback76.git-bundle.part04 scoresbox-2026-12-10-feedback76.git-bundle
```

Склейка проверена: результат побайтово идентичен исходному бандлу
(sha256 `9c925555…`), из него поднимается чистый клон (180/0, tsc 0).

**Если у вас уже стоит v1.0.75** — качайте только инкрементальный
бандл `scoresbox-2026-12-10-feedback76-inc.git-bundle` (~11 КБ),
полный не нужен.

## Применить и задеплоить

Полный бандл (клон «с нуля», после склейки частей):

```bash
git clone scoresbox-2026-12-10-feedback76.git-bundle scoresbox && cd scoresbox
bun install && bunx prisma generate && bun test tests/unit   # 180 pass
# .env: DATABASE_URL (Postgres 14+), SESSION_SECRET; затем
bunx prisma migrate deploy && bun run build && bun run start
```

Инкрементальный (если на проде стоит v1.0.75 с полным бандлом):

```bash
cd scoresbox && git remote add fb76 ../scoresbox-2026-12-10-feedback76-inc.git-bundle
git fetch fb76 main:main76 && git merge --ff-only main76
git tag v1.0.76 && git push origin v1.0.76
bun install && bunx prisma migrate deploy && bun run build && bun run start
```

ВНИМАНИЕ (v1.0.73): история репозитория ПЕРЕПИСАНА — из неё удалены
git-бандлы прошлых поставок (v1.0.73 распух до 595 МБ: бандлы
запечатывали друг друга). Все релизные коммиты и содержимое проекта
сохранены (объём .git: 49 МБ). Если у вас уже есть локальный клон
v1.0.72 — ДЕПЛОЙТЕ ЧЕРЕЗ ПОЛНЫЙ БАНДЛ «с нуля» (старые клоны не
fast-forward). Бандлы поставки больше не версионируются в git
(.gitignore: public/download/*.git-bundle). МИГРАЦИЙ БАЗЫ НЕТ.
