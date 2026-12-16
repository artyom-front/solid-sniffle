#!/usr/bin/env bash
# feedback84: разбиение полного бандла v1.0.83 на части ≤3.5МБ + sha256
set -euo pipefail

SRC=/tmp/fb84-full.git-bundle
OUT=/home/z/my-project/download
NAME=scoresbox-2026-12-16-feedback84.git-bundle
PART=4

cd "$OUT"
rm -f ${NAME}.part0* ${NAME}.sha256
split -n ${PART} -d -a 2 --additional-suffix ".part0" "$SRC" /tmp/fb83-split-
i=1
for f in /tmp/fb83-split-*; do
  cp "$f" "${NAME}.part0${i}"
  i=$((i+1))
done
rm -f /tmp/fb83-split-*
ls -la ${NAME}.part0* | awk '{printf "%.2fMB %s\n", $5/1048576, $9}'
sha256sum "$SRC" > ${NAME}.sha256
for i in $(seq 1 $PART); do
  sha256sum "${NAME}.part0${i}" >> ${NAME}.sha256
done
cat ${NAME}.part0{1,2,3,4} > /tmp/fb83-check.git-bundle
cmp "$SRC" /tmp/fb83-check.git-bundle && echo "PARTS_OK"
