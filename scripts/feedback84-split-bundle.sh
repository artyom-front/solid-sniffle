#!/usr/bin/env bash
# feedback84: разбиение полного бандла v1.0.84 на части + sha256.
# Части 1 МБ (не 3.5 МБ): песочница перезапускается и gitignored-части
# стираются — пересоздаются этим скриптом; маленькие части панель
# отдаёт стабильнее. Инк-бандлы версионируются в git и не требуют
# пересоздания.
set -euo pipefail
SRC=/tmp/fb84-full.git-bundle
OUT=/home/z/my-project/download
PANEL=/home/z/my-project/public/download
NAME=scoresbox-2026-12-16-feedback84.git-bundle
CHUNK=1m
# split -b 1m даёт N частей по 1 МБ: 14.07 МБ -> 15 частей (последняя короче)
cd "$OUT"
rm -f ${NAME}.part* ${NAME}.sha256
split -b $CHUNK -d -a 2 --additional-suffix ".part" "$SRC" /tmp/fb84-split-
i=1
for f in /tmp/fb84-split-*; do
  cp "$f" "${NAME}.part$(printf '%02d' $i)"; i=$((i+1))
done
rm -f /tmp/fb84-split-*
N=$((i-1))
ls -la ${NAME}.part* | awk '{printf "%.2fMB %s\n", $5/1048576, $9}'
sha256sum "$SRC" | sed "s|/tmp/fb84-full.git-bundle|${NAME}|" > ${NAME}.sha256
for p in ${NAME}.part*; do sha256sum "$p" >> ${NAME}.sha256; done
# склейка-проверка + копирование в панель
cat $(ls ${NAME}.part* | sort) > /tmp/fb84-check.git-bundle
cmp "$SRC" /tmp/fb84-check.git-bundle && echo PARTS_OK
cp ${NAME}.part* ${NAME}.sha256 "$PANEL/"
echo "COPIED_TO_PANEL: $N parts"
