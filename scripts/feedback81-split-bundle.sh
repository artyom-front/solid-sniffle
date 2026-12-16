#!/usr/bin/env bash
# feedback81: разбиение полного бандла v1.0.81 на части ≤3.5МБ
# (панель скачивания не отдаёт ~14МБ файлы — «Failed to download file»).
# Части: scoresbox-2026-12-16-feedback81.git-bundle.part0{1..4} of 4.
# Склейка: cat part0* > scoresbox-2026-12-16-feedback81.git-bundle
# (Windows: copy /b part01+part02+part03+part04 ...feedback81.git-bundle)
set -euo pipefail

SRC=/tmp/fb81-full.git-bundle
OUT=/home/z/my-project/download
NAME=scoresbox-2026-12-16-feedback81.git-bundle
PART=4

cd "$OUT"
rm -f ${NAME}.part0* ${NAME}.sha256
split -n ${PART} -d -a 2 --additional-suffix ".part0" "$SRC" /tmp/fb81-split-
i=1
for f in /tmp/fb81-split-*; do
  cp "$f" "${NAME}.part0${i}"
  i=$((i+1))
done
rm -f /tmp/fb81-split-*
ls -la ${NAME}.part0* | awk '{printf "%.2fMB %s\n", $5/1048576, $9}'
# контрольные суммы: весь файл + каждая часть
sha256sum "$SRC" > ${NAME}.sha256
for i in $(seq 1 $PART); do
  sha256sum "${NAME}.part0${i}" >> ${NAME}.sha256
done
cat ${NAME}.sha256
