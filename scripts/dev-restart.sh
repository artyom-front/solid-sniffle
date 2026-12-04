#!/usr/bin/env bash
# scripts/dev-restart.sh — перезапуск dev-сервера песочницы SCORESBOX.
# Убивает ТОЛЬКО процессы Next на порту 3000 (встроенная БД в .zscripts/pg
# не трогается), стартует detached и ждёт /api/health.
# Использование: bash scripts/dev-restart.sh
set -u
cd "$(dirname "$0")/.."

# 1. остановить текущие процессы Next (pgrep по образцу не задевает
#    сам скрипт: cmdline этого bash — «bash scripts/dev-restart.sh»)
for p in $(ps -eo pid,args | grep -E "[n]ext dev|[n]ext-server" | awk '{print $1}'); do
  [ "$p" = "$$" ] && continue
  kill -TERM "$p" 2>/dev/null || true
done

# 2. дождаться, пока освободится порт
for _ in $(seq 1 10); do
  sleep 1
  if ! ps -eo args | grep -q "[n]ext-server"; then break; fi
done

# 3. стартовать detached (лог — dev.log в корне проекта)
setsid nohup "$PWD/node_modules/.bin/next" dev -p 3000 >> dev.log 2>&1 < /dev/null &

# 4. дождаться health (первая компиляция маршрута занимает секунды)
sleep 5
code=000
for _ in $(seq 1 30); do
  code=$(curl -s -m 5 -o /dev/null -w "%{http_code}" http://localhost:3000/api/health || true)
  [ "$code" = "200" ] && break
  sleep 3
done
echo "health HTTP $code"
curl -s -m 5 http://localhost:3000/api/health || true
echo
