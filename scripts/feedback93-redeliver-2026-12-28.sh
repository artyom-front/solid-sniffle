#!/usr/bin/env bash
# Повторная поставка feedback93 (v1.0.93) от 28.12.2026.
#
# Диагноз (28.12.2026): бандлы в песочнице ВАЛИДНЫ (git bundle verify ок,
# контрольный fetch в репо с базой 77ccc94 проходит для обоих вариантов),
# копии у пользователя искажены при скачивании: файл «раздувался» в 1,81 раза
# (текстовая перекодировка бинарного содержимого — браузер открыл бандл как
# текст и сохранил превью). Отсюда «pack has bad object at offset 12».
#
# Решение: новый набор с бинарно-безопасной доставкой:
#   1) копии сертифицированных инкрементов (inc + nodelta) под датой 2026-12-28;
#   2) полный бандл @653c3b6, разрезанный ровно на 15 частей (part01-15);
#   3) ZIP-контейнер (бразуер скачивает ZIP как файл и никогда не открывает
#      как текст) + манифест SHA256 + пошаговая инструкция;
#   4) зеркало всего набора в панель public/download;
#   5) E2E-проверки каждой позиции набора.
set -euo pipefail
cd /home/z/my-project

DATE=2026-12-28
OUT=/home/z/my-project/download
PANEL=/home/z/my-project/public/download
INC_SRC=public/download/scoresbox-2026-12-24-feedback93-inc-v1093.git-bundle
ND_SRC=public/download/scoresbox-2026-12-24-feedback93-inc-v1093-nodelta.git-bundle
INC="$OUT/scoresbox-$DATE-feedback93-inc-v1093.git-bundle"
ND="$OUT/scoresbox-$DATE-feedback93-inc-v1093-nodelta.git-bundle"
FULL="$OUT/scoresbox-$DATE-feedback93.git-bundle"
ZIPF="$OUT/scoresbox-$DATE-feedback93-delivery.zip"
HOWTO="$OUT/scoresbox-$DATE-deploy-instructions.txt"
PARTS=15
TIP=653c3b65712d23112088157a7a1b64a336d4a8ea
BASE=77ccc94fa13315ee94b25d020e85d682fc721c94
INC_SHA=9f3f9310beab2610e4a220bc9203200010a3deede12fec2a192f964109cf95a4
ND_SHA=f79c9ac563f60b7fc40eba3a747dcc6636898646c3c9d6f7ce4bd0cdf2f2fa4d

mkdir -p "$OUT" "$PANEL"
rm -f "$OUT"/scoresbox-$DATE* "$PANEL"/scoresbox-$DATE* 2>/dev/null || true

echo "== 1/6. Копии сертифицированных инкрементов =="
cp "$INC_SRC" "$INC"
cp "$ND_SRC" "$ND"
# копия побайтовая — сверяем эталонные хэши
[ "$(sha256sum "$INC" | cut -d' ' -f1)" = "$INC_SHA" ] || { echo "INC_HASH_MISMATCH"; exit 1; }
[ "$(sha256sum "$ND" | cut -d' ' -f1)" = "$ND_SHA" ] || { echo "ND_HASH_MISMATCH"; exit 1; }
git bundle verify "$INC" 2>&1 | tail -2
git bundle verify "$ND" 2>&1 | tail -2

echo "== 2/6. Полный бандл @653c3b6 (из временного клона, main песочницы не трогаем) =="
rm -rf /tmp/redeliver93
git clone -q --no-local /home/z/my-project /tmp/redeliver93 -b main
git -C /tmp/redeliver93 reset -q --hard "$TIP"
git -C /tmp/redeliver93 bundle create /tmp/redeliver93-full.git-bundle main >/dev/null 2>&1
git bundle verify /tmp/redeliver93-full.git-bundle 2>&1 | tail -2
cp /tmp/redeliver93-full.git-bundle "$FULL"

echo "== 3/6. Разбиение ровно на $PARTS частей =="
SIZE=$(stat -c%s "$FULL")
CHUNK=$(( (SIZE + PARTS - 1) / PARTS ))
echo "полный бандл: $SIZE байт -> $PARTS частей по ~$((CHUNK/1024)) КБ"
split -b "$CHUNK" -d -a 2 --numeric-suffixes=1 "$FULL" "$FULL.part"
ACTUAL=$(ls "$FULL".part* | wc -l)
[ "$ACTUAL" -eq "$PARTS" ] || { echo "PARTS_MISMATCH: $ACTUAL != $PARTS"; exit 1; }
cat "$FULL".part* > /tmp/glue-check93.bundle
cmp -s /tmp/glue-check93.bundle "$FULL" || { echo "GLUE_MISMATCH"; exit 1; }
rm -f /tmp/glue-check93.bundle
( cd "$OUT" && sha256sum "$(basename "$FULL")" "$(basename "$FULL")".part* > "$(basename "$FULL")".sha256 )
FULL_SHA=$(sha256sum "$FULL" | cut -d' ' -f1)

echo "== 4/6. E2E: инкременты в репо с базой 77ccc94 (сценарий пользователя) =="
git branch -qf tmp-redel92 "$BASE"
rm -rf /tmp/redel-e2e && git init -q /tmp/redel-e2e
git bundle create /tmp/redel-e2e/state92.git-bundle tmp-redel92 >/dev/null 2>&1
git -C /tmp/redel-e2e fetch -q /tmp/redel-e2e/state92.git-bundle "refs/heads/tmp-redel92:refs/heads/main"
git -C /tmp/redel-e2e checkout -q main
git -C /tmp/redel-e2e fetch "$INC" main 2>&1 | tail -1
echo "E2E inc : $(git -C /tmp/redel-e2e log --oneline -1 FETCH_HEAD | cut -c1-44)"
git -C /tmp/redel-e2e fetch "$ND" main 2>&1 | tail -1
echo "E2E nd  : $(git -C /tmp/redel-e2e log --oneline -1 FETCH_HEAD | cut -c1-44)"

echo "== 5/6. E2E: полный бандл — чистый клон =="
rm -rf /tmp/redel-full
git clone -q -b main "$FULL" /tmp/redel-full
echo "E2E full: $(git -C /tmp/redel-full log --oneline -1 | cut -c1-44)"
echo "version  : $(grep -m1 '"version"' /tmp/redel-full/package.json | tr -d ' ,')"
ls /tmp/redel-full/src/components/portal/MatchLineupsTab.tsx >/dev/null && echo "файлы кода: OK"
git branch -qD tmp-redel92

echo "== 6/6. Инструкция, ZIP, манифест, зеркало в панель =="
COPYCMD=$(ls "$FULL".part* | sed 's|.*/||' | sort | paste -sd+ -)
cat > "$HOWTO" <<EOF
SCORESBOX — повторная поставка v1.0.93 (feedback93) — 28.12.2026
================================================================

ЧТО ПРОИЗОШЛО
  Бандлы v1093 в песочнице корректны: контрольный fetch 28.12.2026 в
  репозиторий с базой 77ccc94 (v1.0.92) проходит для обоих вариантов.
  Копии у вас были повреждены при скачивании: файл «раздувался» в 1,81 раза
  (1 128 413 -> 2 042 978 байт) — бинарный бандл открыли как текст и сохранили
  превью. Текстовый заголовок выжил, поэтому git bundle verify говорил «okay»,
  а бинарная pack-секция была уже испорчена — отсюда
  «fatal: pack has bad object at offset 12: delta base offset is out of bound».
  Правило: качать ТОЛЬКО ZIP-архивом или curl.exe, перед fetch сверять SHA256.

ЧТО КАЧАТЬ (в порядке приоритета)
  1) scoresbox-2026-12-28-feedback93-delivery.zip — ГЛАВНЫЙ ФАЙЛ. ZIP браузер
     всегда скачивает как файл. Внутри: инкремент + нодельта + контрольные
     суммы + эта инструкция.
  2) scoresbox-2026-12-28-feedback93-inc-v1093.git-bundle — сам инкремент,
     если ZIP по какой-то причине недоступен.
  3) Полный бандл в 15 частях part01-part15 — только для подъёма репозитория
     с нуля (запасной путь Б внизу).

ШАГ 1. РАСПАКОВКА И ПРОВЕРКА (PowerShell)
  cd D:\\project\\scoresbox_bundle
  Expand-Archive .\\scoresbox-2026-12-28-feedback93-delivery.zip -DestinationPath . -Force

  \$B = "D:\\project\\scoresbox_bundle\\scoresbox-2026-12-28-feedback93-inc-v1093.git-bundle"
  (Get-Item \$B).Length
  # -> 465371
  (Get-FileHash \$B -Algorithm SHA256).Hash
  # -> 9F3F9310BEAB2610E4A220BC9203200010A3DEEDE12FEC2A192F964109CF95A4
  git bundle verify \$B
  # -> The bundle contains this ref / ... is okay

  НЕ совпал размер или хэш — файл повреждён, НЕ делайте fetch, скачайте заново.

ШАГ 2. ДЕПЛОЙ (в репозитории, где HEAD = 77ccc94, v1.0.92)
  cd D:\\project\\scoresbox_bundle
  git fetch \$B main
  git log --oneline -1 FETCH_HEAD
  # -> 03640a7 SCORESBOX 2026-12-24 feedback93: v1.0.93 ...
  git reset --hard FETCH_HEAD
  git tag v1.0.93
  git push origin main --force
  git push origin v1.0.93

ШАГ 3. ПРОВЕРКА
  - CI/CD: https://github.com/artyom-front/solid-sniffle/actions
    (CI на push main, CD по тегу v1.0.93 разворачивает на сервер,
    при неудачном health-check — авто-откат)
  - https://scoresbox.ru/api/health -> "version":"1.0.93"
  - Матч cmvfbns4l00a1mn01mio12tnu (ФК Локомотив): «Штаб» без номеров,
    представители не в «Запасных», на странице команды — группа «Штаб».

ЗАПАСНОЙ ПУТЬ А: нодельта-бандл (тот же цикл, другой файл)
  \$B = "D:\\project\\scoresbox_bundle\\scoresbox-2026-12-28-feedback93-inc-v1093-nodelta.git-bundle"
  # размер 1128413, SHA256 F79C9AC563F60B7FC40EBA3A747DCC6636898646C3C9D6F7CE4BD0CDF2F2FA4D
  # tip = 653c3b6 «якорь поставки v1.0.93» — тот же код v1.0.93

ЗАПАСНОЙ ПУТЬ Б: полный бандл (подъём с нуля)
  Скачать part01..part15 в одну папку, склеить и клонировать:
  cd D:\\project\\scoresbox_bundle
  cmd /c copy /b "$COPYCMD" "scoresbox-2026-12-28-feedback93.git-bundle"
  (Get-FileHash .\\scoresbox-2026-12-28-feedback93.git-bundle -Algorithm SHA256).Hash
  # -> $FULL_SHA
  git clone -b main scoresbox-2026-12-28-feedback93.git-bundle scoresbox_new
  cd scoresbox_new
  git tag v1.0.93
  git remote set-url origin https://github.com/artyom-front/solid-sniffle.git
  git push origin main --force
  git push origin v1.0.93

КОНТРОЛЬНЫЕ СУММЫ ВСЕГО НАБОРА — в файле scoresbox-2026-12-28-SHA256SUMS.txt
EOF

( cd "$OUT" && sha256sum "$(basename "$INC")" "$(basename "$ND")" > "$DATE-inner.sha256" )
( cd "$OUT" && zip -q -j "$(basename "$ZIPF")" "$(basename "$INC")" "$(basename "$ND")" "$DATE-inner.sha256" "$(basename "$HOWTO")" )
rm -f "$OUT/$DATE-inner.sha256"

( cd "$OUT" && sha256sum "$(basename "$INC")" "$(basename "$ND")" "$(basename "$FULL")" "$(basename "$FULL")".part* "$(basename "$ZIPF")" "$(basename "$HOWTO")" > "scoresbox-$DATE-SHA256SUMS.txt" )

cp "$INC" "$ND" "$FULL" "$FULL".part* "$FULL".sha256 "$ZIPF" "$HOWTO" "$OUT/scoresbox-$DATE-SHA256SUMS.txt" "$PANEL/"

rm -rf /tmp/redeliver93 /tmp/redel-e2e /tmp/redel-full /tmp/redeliver93-full.git-bundle
echo ""
echo "================ ИТОГ НАБОРА ================"
for f in "$INC" "$ND" "$FULL" "$ZIPF" "$HOWTO"; do
  printf '%-64s %9s байт  %s\n' "$(basename "$f")" "$(stat -c%s "$f")" "$(sha256sum "$f" | cut -d' ' -f1)"
done
echo "частей полного бандла: $(ls "$FULL".part* | wc -l)"
echo "DONE"
