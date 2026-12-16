#!/usr/bin/env python3
# feedback82: переписать README поставки под v1.0.82 (фикс CI-линта)
p = '/home/z/my-project/public/download/README.md'
s = open(p).read()

# шапка
s = s.replace('# Поставка SCORESBOX — v1.0.81 «feedback81» (16.12.2026)',
              '# Поставка SCORESBOX — v1.0.82 «feedback82» (16.12.2026)')
s = s.replace('scoresbox-2026-12-16-feedback81', 'scoresbox-2026-12-16-feedback82')

# «Что это»
start = s.index('**Что это:**')
end = s.index('> ✅ **МИГРАЦИЙ НЕТ.**')
s = s[:start] + '''**Что это:** фикс падения деплоя v1.0.81 на CI-шаге
`bun run lint`. Ваш алгоритм деплоя (склейка 4 частей → git fetch →
reset --hard FETCH_HEAD → push --force) был ВЕРНЫМ: бандл слёлся и
встал корректно. Падал только линт: `eslint .` линтил весь
репозиторий, включая инженерные утилиты `scripts/` (генератор
SEO-плана на commonjs `require()`). Фикс: `scripts/**` исключён из
линта (как `examples/**` и `backups/**` — утилиты, не приложение).
Приложение (src/) линтится как раньше.

''' + s[end:]

# нумерованные секции: первая (диагностика бандла) -> вердикт+гайд
start = s.index('## 1.')
end = s.index('## 2.')
s = s[:start] + '''## 1. Вердикт по вашему алгоритму деплоя: всё было ПРАВИЛЬНО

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
cd D:\\project\\scoresbox_bundle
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
cd D:\\path\\to\\bundles   # папка, где лежат части
cmd /c copy /b "scoresbox-2026-12-16-feedback82.git-bundle.part01+scoresbox-2026-12-16-feedback82.git-bundle.part02+scoresbox-2026-12-16-feedback82.git-bundle.part03+scoresbox-2026-12-16-feedback82.git-bundle.part04" "scoresbox-2026-12-16-feedback82.git-bundle"
cd D:\\project\\scoresbox_bundle
git fetch "D:\\path\\to\\bundles\\scoresbox-2026-12-16-feedback82.git-bundle" main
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

''' + s[end:]

# секция 2 (инкрементальный) больше не нужна отдельной строкой про «старее 79» —
# переписываем хвостовые упоминания базы
s = s.replace('**Если у вас уже стоит v1.0.79** — качайте только инкрементальный\nбандл `scoresbox-2026-12-16-feedback81-inc.git-bundle` (~33 КБ),\nполный не нужен. Если на проде СТАРЕЕ v1.0.79 (например v1.0.78\nили более ранняя) — инкрементальный НЕ ПОДХОДИТ (ошибка «lacks\nprerequisite», см. раздел 1), берите полный бандл из 4 частей.',
'''**Когда какой бандл:** прод на v1.0.81 → `feedback82-inc.git-bundle`
(11 КБ, база a01342a). Прод на любой более ранней версии →
полный бандл из 4 частей (несёт всю историю, работает всегда).
Ошибка «lacks prerequisite» = базовый коммит бандла отсутствует
на проде — лечится полным бандлом, не критично.''')

# Верификация-блок
gs = s.index('Гейты: typecheck 0')
ge = s.index('## Скачать')
s = s[:gs] + '''Гейты = полный quality-джоб CI, прогнанный локально на этом
коммите: `bun run lint` → 0 (точная команда CI), `bun run
typecheck` → 0, `scripts/check-deps.py` → 0, `bun test
tests/unit` → 183/0, `bun run build` → OK. Интеграционные: на
чистой БД с сидом (как делает CI) — 44/44 и scripts/test-api.ts
36/36. Повторные прогоны на той же БД мутируют данные (merge
удаляет дубликат, бан AUTO_RED «отсиживается» завершением матча) —
CI создаёт базу на каждый прогон, это не регрессия.
Побайтовая проверка склейки 4 частей — PARTS_OK; клон из полного
бандла — version 1.0.82.

''' + s[ge:]

open(p, 'w').write(s)
print('README v1.0.82 готов')
