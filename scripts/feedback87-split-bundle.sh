#!/usr/bin/env bash
# feedback87: разбиение полного бандла v1.0.87 на части + sha256.
# Части 1 МБ (панель отдаёт стабильнее), пересоздаются скриптом
# после рестартов песочницы; инк-бандлы версионируются в git.
set -euo pipefail
SRC=/tmp/fb87-full.git-bundle
OUT=/home/z/my-project/download
PANEL=/home/z/my-project/public/download
NAME=scoresbox-2026-12-22-feedback87.git-bundle
mkdir -p "$OUT" "$PANEL"
rm -f "$OUT/$NAME.part"* "$OUT/$NAME.sha256" "$PANEL/$NAME.part"* "$PANEL/$NAME.sha256"
split -b 1048576 -d -a 2 --numeric-suffixes=1 "$SRC" "$OUT/$NAME.part"
cp "$SRC" "$OUT/$NAME"
( cd "$OUT" && sha256sum "$NAME" "$NAME".part* > "$NAME.sha256" )
# проверка склейки побайтово
cat "$OUT/$NAME".part* > /tmp/glue-check87.bundle
cmp -s /tmp/glue-check87.bundle "$SRC" || { echo "GLUE_MISMATCH"; exit 1; }
rm -f /tmp/glue-check87.bundle
cp "$OUT/$NAME".part* "$OUT/$NAME.sha256" "$PANEL/"
echo PARTS_OK
du -sh "$OUT/$NAME".part* | tail -1
echo COPIED_TO_PANEL: $(ls "$PANEL/$NAME".part* | wc -l) parts
