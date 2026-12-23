#!/usr/bin/env bash
# feedback90: полный бандл v1.0.88 → РОВНО 15 частей (динамический
# размер части) + sha256. Фиксированное число частей = команда склейки
# в README панели всегда совпадает с реальными файлами (в feedback87
# части получились 9, а команда была на 15 — copy /b падал бы).
set -euo pipefail
SRC=/tmp/fb90-full.git-bundle
OUT=/home/z/my-project/download
PANEL=/home/z/my-project/public/download
NAME=scoresbox-2026-12-22-feedback90.git-bundle
PARTS=15
mkdir -p "$OUT" "$PANEL"
rm -f "$OUT/$NAME.part"* "$OUT/$NAME.sha256" "$PANEL/$NAME.part"* "$PANEL/$NAME.sha256"

SIZE=$(stat -c%s "$SRC")
CHUNK=$(( (SIZE + PARTS - 1) / PARTS ))
echo "bundle: $SIZE bytes → $PARTS частей по ~$((CHUNK/1024)) КБ"
split -b "$CHUNK" -d -a 2 --numeric-suffixes=1 "$SRC" "$OUT/$NAME.part"
ACTUAL=$(ls "$OUT/$NAME".part* | wc -l)
[ "$ACTUAL" -eq "$PARTS" ] || { echo "PARTS_MISMATCH: $ACTUAL != $PARTS"; exit 1; }

cp "$SRC" "$OUT/$NAME"
( cd "$OUT" && sha256sum "$NAME" "$NAME".part* > "$NAME.sha256" )
# склейка побайтово совпадает?
cat "$OUT/$NAME".part* > /tmp/glue-check88.bundle
cmp -s /tmp/glue-check88.bundle "$SRC" || { echo "GLUE_MISMATCH"; exit 1; }
rm -f /tmp/glue-check88.bundle
cp "$OUT/$NAME".part* "$OUT/$NAME.sha256" "$PANEL/"
echo PARTS_OK
ls "$PANEL/$NAME".part* | wc -l
