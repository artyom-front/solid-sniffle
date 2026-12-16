#!/usr/bin/env bash
# feedback82: разбиение полного бандла v1.0.82 на части ≤3.5МБ
# (панель скачивания не отдаёт ~14МБ файлы). Проверка склейки включена.
set -euo pipefail

SRC=/tmp/fb82-full.git-bundle
OUT=/home/z/my-project/download
NAME=scoresbox-2026-12-16-feedback82.git-bundle
PART=4

cd "$OUT"
rm -f ${NAME}.part0* ${NAME}.sha256
split -n ${PART} -d -a 2 --additional-suffix ".part0" "$SRC" /tmp/fb82-split-
i=1
for f in /tmp/fb82-split-*; do
  cp "$f" "${NAME}.part0${i}"
  i=$((i+1))
done
rm -f /tmp/fb82-split-*
ls -la ${NAME}.part0* | awk '{printf "%.2fMB %s\n", $5/1048576, $9}'
sha256sum "$SRC" > ${NAME}.sha256
for i in $(seq 1 $PART); do
  sha256sum "${NAME}.part0${i}" >> ${NAME}.sha256
done
# побайтовая проверка склейки
cat ${NAME}.part0{1,2,3,4} > /tmp/fb82-check.git-bundle
cmp "$SRC" /tmp/fb82-check.git-bundle && echo "PARTS_OK"
cat ${NAME}.sha256
