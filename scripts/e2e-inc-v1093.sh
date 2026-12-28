#!/usr/bin/env bash
# E2E: оригинальный inc-v1093 в репозитории с базой 77ccc94 (как у пользователя).
# Воспроизводит ПРОВЕРКУ ПОЛЬЗОВАТЕЛЬСКОГО СЦЕНАРИЯ: репозиторий уже стоит на
# v1.0.92 (77ccc94), затем git fetch <инк-бандл> main.
set -uo pipefail
cd /home/z/my-project
INC="public/download/scoresbox-2026-12-24-feedback93-inc-v1093.git-bundle"

git branch -qf tmp-e2e92b 77ccc94
rm -rf /tmp/ince2e && git init -q /tmp/ince2e
git bundle create /tmp/ince2e/state92.git-bundle tmp-e2e92b 2>/dev/null
cd /tmp/ince2e
git fetch -q /tmp/ince2e/state92.git-bundle "refs/heads/tmp-e2e92b:refs/heads/main"
git checkout -q main
echo "база (ожидаем 77ccc94 feedback92): $(git log --oneline -1 | cut -c1-46)"

echo "--- fetch inc-v1093, как у пользователя ---"
if git fetch "/home/z/my-project/$INC" main; then
  echo "FETCH_OK"
  echo "tip:   $(git log --oneline -1 FETCH_HEAD | cut -c1-46)"
  git reset -q --hard FETCH_HEAD
  grep '"version"' package.json | head -1 | tr -d ' ,'
else
  echo "FETCH_FAIL (код выше)"
fi

cd /home/z/my-project && git branch -qD tmp-e2e92b
