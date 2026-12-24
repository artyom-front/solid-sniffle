#!/usr/bin/env bash
# Диагностика feedback93: почему у пользователя fetch inc-v1093 падает с
# «pack has bad object at offset 12: delta base offset is out of bound»
# в репозитории, где prerequisite 77ccc94 ЕСТЬ. Вскрываем пакет бандла:
# (1) самодостаточен ли он (index-pack без доступа к репозиторию);
# (2) что за объект на offset 12; (3) есть ли OFS_DELTA с внешней базой.
set -uo pipefail
F="public/download/scoresbox-2026-12-24-feedback93-inc-v1093.git-bundle"

# --- смещение пакета внутри бандла (сигнатура "PACK" + версия 2) ---
OFF=$(python3 - <<'PY'
data = open('public/download/scoresbox-2026-12-24-feedback93-inc-v1093.git-bundle','rb').read()
i = data.find(b'PACK\x00\x00\x00\x02')
print(i if i > 0 else -1)
PY
)
echo "pack offset in bundle: $OFF"
[ "$OFF" -lt 0 ] && { echo "PACK not found"; exit 1; }
dd if="$F" of=/tmp/pack93.pack bs=1 skip="$OFF" status=none

# --- index-pack в ПУСТОМ репозитории: без --fix-thin пакет обязан быть
#     самодостаточным (все базы дельт внутри пакета) ---
rm -rf /tmp/ptest && git init -q /tmp/ptest && cd /tmp/ptest
if git index-pack --stdin < /tmp/pack93.pack 2>/tmp/ptest.err; then
  echo "index-pack standalone: OK (пакет самодостаточен)"
else
  echo "index-pack standalone: FAIL: $(cat /tmp/ptest.err)"
fi

# --- объект на offset 12: тип и база ---
if ls .git/objects/pack/*.idx >/dev/null 2>&1; then
  git verify-pack -v .git/objects/pack/*.idx | awk '$1 !~ /^[-#]/ && NF>=5 {print}' | sort -k5 -n | head -5
  echo "— первые 5 объектов по смещению (колонки: sha type size size-in-pack offset [depth base])"
  DELTAS=$(git verify-pack -v .git/objects/pack/*.idx | grep -cE "delta" || true)
  echo "дельта-объектов в пакете: $DELTAS"
else
  echo "idx не создан — пакет не читается standalone"
fi
