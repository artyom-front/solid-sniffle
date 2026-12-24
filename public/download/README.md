# Поставка SCORESBOX — v1.0.93 (24.12.2026)

> ✅ **МИГРАЦИЙ НЕТ** — деплой без применения миграций, обычной доставки кода.
> ✅ Гейты релиза: tsc 0 · lint 0 · unit **209/209** · build OK ·
> смоук **12/12** (штаб без заявки — не игрок; «играющий сотрудник» —
> игрок с должностью в штабе; персонал в составе команды — отдельно).

## Что нового в v1.0.93 (feedback93 — «штаб не игроки», по практикам Flashscore)

1. **Представители больше не «запасные игроки».** Персона штаба без
   заявки (специальности «Президент», «Вице-президент» из импорта)
   раньше попадала в секцию «Запасные» на вкладке «Составы» — теперь
   только в «Штаб» со своей должностью.
2. **У штаба нет номеров.** Секция «Штаб» — персона клуба: имя +
   должность, без номеров и игровой атрибутики (как у Flashscore).
   «Играющий сотрудник» (Орлов №97 — игрок и начальник команды)
   носит номер только в составе; в штабе он — персона с должностью.
3. **Состав команды на её странице.** Персонал заявки (официальные
   представители, врачи, начальники) больше не всплывает в списке
   игроков группой «Без позиции» — отдельная группа «Штаб» с подписью
   должности; в списке игроков — только игроки, счётчик «в заявке» —
   по игрокам.

---

## Деплой на прод — 5 минут (Windows / PowerShell)

**Шаг 0 — узнайте версию прода:**

```powershell
cd D:\project\scoresbox     # ваш прод-репозиторий
git log --oneline -1        # хэш последнего коммита
```

**Шаг 1 — скачайте ОДИН инкремент по вашей версии** (если браузер
показывает превью вместо скачивания — «Сохранить как» / Ctrl+S):

| Прод на версии | Скачайте | Размер |
|---|---|---|
| **v1.0.92, коммит «SCORESBOX 2026-12-24 feedback92…» (77ccc94)** — вы применили inc-v1092 | **`inc-v1093`** | ~446 КБ |
| v1.0.91 (86b5be2) | `inc-v1092` | ~439 КБ |
| v1.0.90 (9e40645) и старее | полный бандл из 15 частей (ниже) | ~16 МБ |

Как узнать свою строку: `git log --oneline -1` в прод-репозитории
даёт хэш («SCORESBOX … feedback92: v1.0.92 …» → `inc-v1093`;
старее — полный бандл).

**Шаг 2 — деплой из прод-репозитория** (пример для `inc-v1093`;
бандл лежит рядом, в `D:\project\scoresbox_bundle`):

```powershell
cd D:\project\scoresbox    # ПРОД-РЕПОЗИТОРИЙ — fetch выполняется ЗДЕСЬ,
                           # а не в папке с бандлами (scoresbox_bundle)!
git fetch "D:\project\scoresbox_bundle\scoresbox-2026-12-24-feedback93-inc-v1093.git-bundle" main
git log --oneline -1 FETCH_HEAD    # → «SCORESBOX 2026-12-24 feedback93: v1.0.93 …»
git reset --hard FETCH_HEAD
git tag v1.0.93
git push origin main --force    # или ваш обычный способ доставки на сервер
```

> ⚠ **`Repository lacks these prerequisite commits`** — сверьте хэш из
> сообщения ошибки с хэшем вашего последнего коммита
> (`git log --oneline -1`) и возьмите из таблицы строку с этим хэшем.
> Если хэша нет — полный бандл ниже. Вторая причина — fetch запущен
> в папке с бандлами: выполните его в прод-репозитории.

**Проверка после деплоя:** `/api/health` покажет `version 1.0.93`.
Перезаимпортировать матч не нужно — правки только отображения,
строки штаба в базе корректны с v1.0.92.

---

## Новый сервер / версия неизвестна — полный бандл (15 частей)

Скачайте `part01 … part15` в одну папку, склейте и поднимите репозиторий:

```powershell
cd D:\project\scoresbox_bundle
cmd /c copy /b "scoresbox-2026-12-24-feedback93.git-bundle.part01+scoresbox-2026-12-24-feedback93.git-bundle.part02+scoresbox-2026-12-24-feedback93.git-bundle.part03+scoresbox-2026-12-24-feedback93.git-bundle.part04+scoresbox-2026-12-24-feedback93.git-bundle.part05+scoresbox-2026-12-24-feedback93.git-bundle.part06+scoresbox-2026-12-24-feedback93.git-bundle.part07+scoresbox-2026-12-24-feedback93.git-bundle.part08+scoresbox-2026-12-24-feedback93.git-bundle.part09+scoresbox-2026-12-24-feedback93.git-bundle.part10+scoresbox-2026-12-24-feedback93.git-bundle.part11+scoresbox-2026-12-24-feedback93.git-bundle.part12+scoresbox-2026-12-24-feedback93.git-bundle.part13+scoresbox-2026-12-24-feedback93.git-bundle.part14+scoresbox-2026-12-24-feedback93.git-bundle.part15" "scoresbox-2026-12-24-feedback93.git-bundle"

git clone -b main "scoresbox-2026-12-24-feedback93.git-bundle" scoresbox
```

Linux/macOS: `cat scoresbox-2026-12-24-feedback93.git-bundle.part* > scoresbox-2026-12-24-feedback93.git-bundle`
и дальше `git clone -b main scoresbox-2026-12-24-feedback93.git-bundle scoresbox`.

Целостность: `sha256sum -c scoresbox-2026-12-24-feedback93.git-bundle.sha256`
(первая строка — итоговый бандл, далее — по частям). Склейка проверена
побайтово (PARTS_OK); из бандла поднимается чистый клон v1.0.93 с
веткой `main` (проверено E2E).

---

## Справочники в этой же панели

| Файл | Что внутри |
|---|---|
| `scoresbox-audit-2026.docx` / `.pdf` | аудит по лучшим практикам 2026: стратегия импорта, UX-стандарт, gap-анализ и дорожная карта I кв. 2027 |
| `ADMIN-GUIDE.md` | база знаний администратора: роли, доступы, жизненный цикл турниров, безопасность |
| `DEPLOY-PLAYBOOK.md` | полный путь деплоя Next.js + Prisma + PostgreSQL на VPS с нуля, с разделом «Грабли» |
| `git-bundle-autodeploy-guide.pdf` / `.docx` | как настроить авторазворачивание git-бандлов |
| `players-example-utf8.csv` | пример CSV массового импорта игроков |
