#!/usr/bin/env bash
# feedback85: разбиение полного бандла v1.0.85 на части + sha256.
# Части 1 МБ (панель отдаёт стабильнее), пересоздаются скриптом
# после рестартов песочницы; инк-бандлы версионируются в git.
set -euo pipefail
SRC=/tmp/fb85-full.git-bundle
OUT=/home/z/my-project/download
PANEL=/home/z/my-project/public/download
NAME=scoresbox-2026-12-17-feedback85.git-bundle
CHUNK=1m
cd "$OUT"
rm -f ${NAME}.part* ${NAME}.sha256
split -b $CHUNK -d -a 2 --additional-suffix ".part" "$SRC" /tmp/fb85-split-
i=1
for f in /tmp/fb85-split-*; do
  cp "$f" "${NAME}.part$(printf '%02d' $i)"; i=$((i+1))
done
rm -f /tmp/fb85-split-*
N=$((i-1))
ls -la ${NAME}.part* | awk '{printf "%.2fMB %s\n", $5/1048576, $9}'
sha256sum "$SRC" | sed "s|/tmp/fb85-full.git-bundle|${NAME}|" > ${NAME}.sha256
for p in ${NAME}.part*; do sha256sum "$p" >> ${NAME}.sha256; done
cat $(ls ${NAME}.part* | sort) > /tmp/fb85-check.git-bundle
cmp "$SRC" /tmp/fb85-check.git-bundle && echo PARTS_OK
cp ${NAME}.part* ${NAME}.sha256 "$PANEL/"
echo "COPIED_TO_PANEL: $N parts"
