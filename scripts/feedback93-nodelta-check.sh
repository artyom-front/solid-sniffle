#!/usr/bin/env bash
# Проверка no-delta инкремента feedback93 (план Б для git пользователя,
# который падает на «delta base offset is out of bound»):
# (1) пакет самодостаточен — index-pack standalone без доступа к репо;
# (2) ноль дельта-объектов;
# (3) E2E: репозиторий на 77ccc94 (v1.0.92) → fetch → tip, версия, файлы.
set -uo pipefail
ND="public/download/scoresbox-2026-12-24-feedback93-inc-v1093-nodelta.git-bundle"
cd /home/z/my-project

# (1) извлекаем пакет из бандла и индексируем standalone
OFF=$(python3 - <<'PY'
data = open('public/download/scoresbox-2026-12-24-feedback93-inc-v1093-nodelta.git-bundle','rb').read()
i = data.find(b'PACK\x00\x00\x00\x02')
print(i)
PY
)
dd if="$ND" of=/tmp/nd93.pack bs=1 skip="$OFF" status=none
rm -rf /tmp/ndtest && git init -q /tmp/ndtest && cd /tmp/ndtest
git index-pack --stdin < /tmp/nd93.pack && echo "STANDALONE_OK (пакет самодостаточен)" || { echo "STANDALONE_FAIL"; exit 1; }
D=$(git verify-pack -v .git/objects/pack/*.idx | grep -c delta || true)
echo "дельта-объектов: $D"

# (2) E2E: прод на v1.0.92 → fetch no-delta → reset
cd /home/z/my-project
git branch -qf tmp-e2e92 77ccc94
rm -rf /tmp/nde2e && git init -q /tmp/nde2e
git bundle create /tmp/nde2e/state92.git-bundle tmp-e2e92 2>/dev/null
cd /tmp/nde2e
git fetch /tmp/nde2e/state92.git-bundle "refs/heads/tmp-e2e92:refs/heads/main"
git checkout -q main
echo "прод до:    $(git log --oneline -1 | cut -c1-40)"
git fetch "/home/z/my-project/$ND" main
git reset -q --hard FETCH_HEAD
echo "прод после: $(git log --oneline -1 | cut -c1-40)"
echo "версия:     $(grep '\"version\"' package.json | head -1 | tr -d ' ,')"
ls src/components/portal/MatchLineupsTab.tsx >/dev/null && echo "файлы кода: OK"
cd /home/z/my-project && git branch -qD tmp-e2e92
