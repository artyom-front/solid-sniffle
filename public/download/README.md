# Поставка SCORESBOX — v1.0.85 (17.12.2026)

> ✅ **МИГРАЦИЙ НЕТ** — деплой без применения миграций, обычный `git push`.
> ✅ Гейты релиза: tsc 0 · lint 0 · unit **192/0** · build OK · смоук 16/16.

## Что нового в v1.0.85 (панель «Импорт с Наградиона»)

1. **Тёзки: кейс «Мингалеев» обобщён на все роли.** Профили с разными
   группами ролей (судейский корпус / клубный / медицина) — разные
   сущности, сливать их нельзя: на карточках бейджи групп, плакетка
   «разные сущности, конфликта нет», кнопка Merge спрятана.
2. **Информативные карточки тёзок.** Подпись «Профиль в базе — уже
   существует» + блок «В этом импорте»: строки протокола с ФИО
   (состав/штаб/бригада), события, заявка, которая будет создана,
   роль, которая будет дописана. Видно, кто существует, а кто будет
   создан с нуля.
3. **Человек без роли не теряется.** Селект «Роль для ФИО»: по строке
   протокола / «без ролей» / явная роль из справочника. Новый профиль
   не получает молчаливо PLAYER; существующему «без ролей» роль
   дописывается.
4. **Защита от повторного импорта** — видимый блок в превью: импорт
   идемпотентен, тот же матч не создаёт дубль, протокол перезаписывается.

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
| **v1.0.84 (93ae4ff)** — ваш случай после feedback84 | **`inc-v1084`** | 229 КБ |
| v1.0.83 (c2f0638) | `inc-v1083` | 247 КБ |
| v1.0.82 (b108187) | `inc-v1082` | 279 КБ |
| v1.0.81 (c8e2322) | `inc-v1081` | 287 КБ |
| v1.0.80 (a01342a) | `inc-v1080` | 294 КБ |
| не знаю / старее | полный бандл из 15 частей (ниже) | 14.2 МБ |

Прямые ссылки: `…/download/scoresbox-2026-12-17-feedback85-inc-v1084.git-bundle`
(замените `v1084` на свою версию: `v1083` / `v1082` / `v1081` / `v1080`).

**Шаг 2 — деплой из прод-репозитория** (пример для `inc-v1084`;
бандл лежит рядом, в `D:\project\scoresbox_bundle`):

```powershell
cd D:\project\scoresbox    # прод-репозиторий
git fetch "D:\project\scoresbox_bundle\scoresbox-2026-12-17-feedback85-inc-v1084.git-bundle" main
git log --oneline -1 FETCH_HEAD    # → «feedback85: v1.0.85 …»
git reset --hard FETCH_HEAD
git tag v1.0.85
git push origin main --force    # или ваш обычный способ доставки на сервер
```

**Проверка после деплоя:** `/api/health` покажет `version 1.0.85`;
в панели «Импорт с Наградиона» карточки тёзок подписаны «уже существует»
и блоком «В этом импорте».

> ⚠ Если `git fetch` ответил `Repository lacks these prerequisite
> commits` — версия бандла не совпадает с продом: возьмите из таблицы
> строку с хэшем, который показал Шаг 0, либо полный бандл ниже.

---

## Новый сервер / версия неизвестна — полный бандл (15 частей)

Скачайте `part01 … part15` в одну папку, склейте и поднимите репозиторий:

```powershell
cd D:\project\scoresbox_bundle
cmd /c copy /b "scoresbox-2026-12-17-feedback85.git-bundle.part01+scoresbox-2026-12-17-feedback85.git-bundle.part02+scoresbox-2026-12-17-feedback85.git-bundle.part03+scoresbox-2026-12-17-feedback85.git-bundle.part04+scoresbox-2026-12-17-feedback85.git-bundle.part05+scoresbox-2026-12-17-feedback85.git-bundle.part06+scoresbox-2026-12-17-feedback85.git-bundle.part07+scoresbox-2026-12-17-feedback85.git-bundle.part08+scoresbox-2026-12-17-feedback85.git-bundle.part09+scoresbox-2026-12-17-feedback85.git-bundle.part10+scoresbox-2026-12-17-feedback85.git-bundle.part11+scoresbox-2026-12-17-feedback85.git-bundle.part12+scoresbox-2026-12-17-feedback85.git-bundle.part13+scoresbox-2026-12-17-feedback85.git-bundle.part14+scoresbox-2026-12-17-feedback85.git-bundle.part15" "scoresbox-2026-12-17-feedback85.git-bundle"

git clone -b main "scoresbox-2026-12-17-feedback85.git-bundle" scoresbox
```

Linux/macOS: `cat scoresbox-2026-12-17-feedback85.git-bundle.part* > scoresbox-2026-12-17-feedback85.git-bundle`
и дальше `git clone -b main scoresbox-2026-12-17-feedback85.git-bundle scoresbox`.

Целостность: `sha256sum -c scoresbox-2026-12-17-feedback85.git-bundle.sha256`
(первая строка — итоговый бандл, далее — по частям). Склейка проверена
побайтово (PARTS_OK); из бандла поднимается чистый клон v1.0.85 с веткой
`main` (проверено E2E).

---

## Справочники в этой же панели

| Файл | Что внутри |
|---|---|
| `ADMIN-GUIDE.md` | база знаний администратора: роли, доступы, жизненный цикл турниров, безопасность |
| `DEPLOY-PLAYBOOK.md` | полный путь деплоя Next.js + Prisma + PostgreSQL на VPS с нуля, с разделом «Грабли» |
| `git-bundle-autodeploy-guide.pdf` / `.docx` | как настроить авторазворачивание git-бандлов |
| `players-example-utf8.csv` | пример CSV массового импорта игроков |
