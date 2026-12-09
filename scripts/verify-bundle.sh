#!/usr/bin/env bash
# scripts/verify-bundle.sh — проверка поставочного бандла в чистом клоне
# (те же шаги, что CI): install → prisma generate → audit → check-deps →
# typecheck → lint → unit-тесты. Миграции не применяются (нет БД):
# проверяем только, что в релизе нет новых миграций относительно
# предыдущего тега.
#
#   bash scripts/verify-bundle.sh <бандл> <тег> <предыдущий тег> [каталог]
set -euo pipefail

BUNDLE="$1"; TAG="$2"; PREV="$3"; DIR="${4:-/tmp/verify-bundle}"
rm -rf "$DIR"
git clone -q --branch main "$BUNDLE" "$DIR"
cd "$DIR"

echo "== коммит и тег"
git log --oneline -3 | cut -c1-110
git fetch -q "$OLDPWD" "refs/tags/$TAG:refs/tags/$TAG" 2>/dev/null || true
test -f "$BUNDLE"

echo "== миграции относительно $PREV (ожидание: пусто)"
git diff --stat "$PREV" HEAD -- prisma/ || true
CHANGED=$(git diff --name-only "$PREV" HEAD -- prisma/ | wc -l)
echo "изменённых файлов prisma/: $CHANGED"

echo "== bun install --frozen-lockfile"
bun install --frozen-lockfile 2>&1 | tail -2
echo "== prisma generate"
bunx prisma generate 2>&1 | tail -2
echo "== audit"
bun audit --audit-level=critical 2>&1 | tail -2
echo "== check-deps"
python3 scripts/check-deps.py 2>&1 | tail -2
echo "== typecheck"
bunx tsc --noEmit 2>&1 | tail -5
echo "typecheck exit: ${PIPESTATUS[0]}"
echo "== lint"
bun run lint 2>&1 | tail -3
echo "lint exit: ${PIPESTATUS[0]}"
echo "== unit"
bun test tests/unit 2>&1 | tail -4
echo "test exit: ${PIPESTATUS[0]}"
echo "== version"
grep '"version"' package.json
