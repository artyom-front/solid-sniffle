# Поставка SCORESBOX — v1.0.77 «feedback77» (10.12.2026)

**Что это:** автогол в протоколе матча отображается на стороне
СОПЕРНИКА — команды, в чью пользу гол засчитан (как на futbol24).
Пример из фидбека: автогол Куракова (ФК Чебоксары) теперь стоит
на стороне СШ по футболу-2009. Счёт и так считался верно —
исправлена только сторона строки в тайм-оси.

> ✅ **МИГРАЦИЙ НЕТ.** Деплой — обычный `git push`, ничего применять
> не нужно.

## 1. Автогол — на стороне соперника

Раньше (feedback73) событие OWN_GOAL рендерилось на стороне команды
автора, а очко — сопернику (Кураков/ФК Чебоксары оказывался слева).
Теперь голы кладутся на сторону «кому засчитан»: новая
goalBenefitsHome() повторяет XOR-правило computeScore. Карточки,
замены и VAR не переворачиваются. Хранение не меняется: teamId
события = команда автора. Правит сразу обе оси: вкладку «Протокол»
матча и редактор протокола в админке.

## 2. Не тронуто (и так корректно)

Бомбардиры: автоголы идут отдельной графой ownGoals, в счёт голов
не попадают. Счёт матча (computeScore, Наградион scoreFromEvents)
переворачивал автогол всегда. Тесты own-goal.test.ts переписаны
под новое правило, добавлены 3 (180 → 183).

## Верификация (чистый клон бандла = шаги CI)

`bun install --frozen-lockfile` OK · `bunx prisma generate` OK ·
`prisma migrate deploy` — без новых миграций · `bun audit
--audit-level=critical` → 0 · check-deps 0 · typecheck 0 · lint 0 ·
**bun test 180 pass**.

Гейты: typecheck 0, eslint 0, bun test **183 pass / 0 fail** в
чистом клоне из бандла; браузерная приёмка (живой матч с автоголом
хозяев): строка автогола — на стороне гостей («0:2»), гол/пенальти —
на стороне автора, ЖК — по команде события; **375px и 393px — ноль
переполнений**; главная / матч / admin — HTTP 200.

## Скачать (важно: полный бандл разбит на 4 части)

Целый файл ~14 МБ панель скачивания не отдаёт («Failed to download
file»), поэтому полный бандл разбит на **4 части по ~3.5 МБ**:
`...part01 … part04` + `...sha256` (контрольные суммы). Скачайте
все 4 части (и .sha256 по желанию) в одну папку и склейте:

```bash
# Linux / macOS
cat scoresbox-2026-12-10-feedback77.git-bundle.part0{1,2,3,4} > scoresbox-2026-12-10-feedback77.git-bundle
# проверка целостности (необязательно)
sha256sum -c scoresbox-2026-12-10-feedback77.git-bundle.sha256
```

```bat
:: Windows (cmd)
copy /b scoresbox-2026-12-10-feedback77.git-bundle.part01+scoresbox-2026-12-10-feedback77.git-bundle.part02+scoresbox-2026-12-10-feedback77.git-bundle.part03+scoresbox-2026-12-10-feedback77.git-bundle.part04 scoresbox-2026-12-10-feedback77.git-bundle
```

Склейка проверена: результат побайтово идентичен исходному бандлу
(sha256 `f704c84a…`), из него поднимается чистый клон (180/0, tsc 0).

**Если у вас уже стоит v1.0.76** — качайте только инкрементальный
бандл `scoresbox-2026-12-10-feedback77-inc.git-bundle` (~11 КБ),
полный не нужен.

## Применить и задеплоить

Полный бандл (клон «с нуля», после склейки частей):

```bash
git clone scoresbox-2026-12-10-feedback77.git-bundle scoresbox && cd scoresbox
bun install && bunx prisma generate && bun test tests/unit   # 183 pass
# .env: DATABASE_URL (Postgres 14+), SESSION_SECRET; затем
bunx prisma migrate deploy && bun run build && bun run start
```

Инкрементальный (если на проде стоит v1.0.76 с полным бандлом):

```bash
cd scoresbox && git remote add fb77 ../scoresbox-2026-12-10-feedback77-inc.git-bundle
git fetch fb77 main:main77 && git merge --ff-only main77
git tag v1.0.77 && git push origin v1.0.77
bun install && bunx prisma migrate deploy && bun run build && bun run start
```

ВНИМАНИЕ (v1.0.73): история репозитория ПЕРЕПИСАНА — из неё удалены
git-бандлы прошлых поставок (v1.0.73 распух до 595 МБ: бандлы
запечатывали друг друга). Все релизные коммиты и содержимое проекта
сохранены (объём .git: 49 МБ). Если у вас уже есть локальный клон
v1.0.72 — ДЕПЛОЙТЕ ЧЕРЕЗ ПОЛНЫЙ БАНДЛ «с нуля» (старые клоны не
fast-forward). Бандлы поставки больше не версионируются в git
(.gitignore: public/download/*.git-bundle). МИГРАЦИЙ БАЗЫ НЕТ.
