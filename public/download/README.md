# Поставка SCORESBOX — v1.0.62 «auditfix62» (02.12.2026)

**Что это:** хотфикс упавшего пуша v1.0.61 — CI упал на гейте
`bun audit --audit-level=critical`: критический advisory
**GHSA-ghv9-86vm-4v8m** (`cross-spawn` >=7.0.0 <7.1.0 — command
injection на Windows при запуске batch-файлов), путь
`eslint › cross-spawn` (в lockfile стояла 7.0.6).
**МИГРАЦИЙ БД НЕТ**; вся функция v1.0.61 (импорт матча с Наградиона)
внутри и не тронута.

## Почему упало именно сейчас

Advisory опубликован ПОСЛЕ последних зелёных пайплайнов: lockfile не
менялся, а база уязвимостей `bun audit` обновилась — гейт честно
покраснел на том же самом lockfile, который раньше проходил.

## Что сделано (хирургически, без ломки)

В `package.json` добавлен npm-совместимый override:

```json
"overrides": { "cross-spawn": "7.1.2" }
```

- **7.1.2 существует в реестре и удовлетворяет диапазону eslint
  `^7.0.6`** — тот же мажор, API не менялся, ничего не ломается;
- `bun update cross-spawn` не годился: ставит 8.0.0 (вне диапазона
  eslint) + добавляет лишнюю прямую зависимость в package.json —
  проверено и откачено;
- в lockfile после `bun install` остался единственный
  `cross-spawn@7.1.2` (вложенный резолв eslint схлопнулся в общий).

Код приложения не тронут: меняются только `bun.lock` + `package.json`
(override + версия) + worklog/README.

## Верификация (= шаги CI, локально на чистом клоне бандла)

- `bun audit --audit-level=critical` → **exit 0** (0 vulnerabilities);
- `python3 scripts/check-deps.py` — exit 0, MISSING/DEAD нет;
- `bun run typecheck` — 0; `bun run lint` — 0;
- `bun test tests/unit` — 164 pass;
- `bash -n scripts/deploy.sh` — OK.

## Применить и задеплоить (PowerShell, папка вашего клона)

```bash
git fetch "$HOME\Downloads\scoresbox-2026-12-02-auditfix62.git-bundle" main
git log --oneline -3 FETCH_HEAD   # «SCORESBOX 2026-12-02 auditfix62: …»
git log FETCH_HEAD..main          # ПУСТО = терять нечего, безопасно
git reset --hard FETCH_HEAD && git push --force origin main
git tag v1.0.62 && git push origin v1.0.62
```

⚠️ Перед `reset --hard`: если `git log FETCH_HEAD..main` НЕ пуст —
спрячьте свои коммиты: `git branch backup/pre-v1062 main`, потом reset.

После деплоя: Actions → джоба должна пройти `bun audit` (0
vulnerabilities); `/api/health` → `"version":"1.0.62"`. Миграций в логе
быть не должно.

## Что проверить на проде

1. пайплайн GitHub Actions зелёный до конца (audit теперь проходит);
2. `/api/health` → версия 1.0.62;
3. функция v1.0.61 на месте: Панель → «Импорт матча (Наградион)» →
   вставьте ссылку на матч → «Проверить» → превью без записи.

## Архив поставок (ссылки действуют всегда)

| Версия | Бандл | Что внутри |
|---|---|---|
| **v1.0.62** (текущая) | `scoresbox-2026-12-02-auditfix62.git-bundle` | фикс CI: override cross-spawn 7.1.2 (GHSA-ghv9-86vm-4v8m, критический) |
| v1.0.61 | `scoresbox-2026-12-02-nagradion61.git-bundle` | фича: импорт протокола матча с Наградиона по ссылке (составы/номера/штаб/события/судьи/стадион), dryRun-превью, идемпотентно |
| v1.0.60 | `scoresbox-2026-11-20-cifix60.git-bundle` | фикс CI: deps-гейт — из scripts/ убраны старые копии генераторов гайда (docx); внутри деплой-фикс v1.0.59 pull_resilient |
| v1.0.58 | `scoresbox-2026-11-18-feedback58.git-bundle` | фикс CI: deps-гейт — генераторы гайдов в tools/docs/, devDep tailwindcss-animate |

**Прямые ссылки (панель /download/):**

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
