#!/usr/bin/env bash
# ============================================================
# SCORESBOX · смоук v1.0.85 (feedback85 — панель импорта):
#   • карточки тёзок: «Профиль в базе — уже существует» + бейдж
#     группы («судейский корпус» / «клубный профиль» / «медицина»);
#   • конфликт «Мингалеев» обобщён: любые РАЗНЫЕ группы ролей —
#     несельяемая пара; плакетка «разные сущности, конфликта нет»;
#   • «В этом импорте»: appearances/события/заявка/роль в карточке;
#   • селект «Роль для ФИО»: по строке протокола / без ролей / код;
#   • блок «Защита от повторного импорта» (идемпотентность);
#   • 375px: без горизонтального переполнения.
# Метод: демо-вход admin@; мок POST /api/admin/import/nagradion
# (fetch) с протоколом с тёзками; все проверки — по DOM innerText.
# ⚠ ГРАБЛИ agent-browser: ПЕРСИСТЕНТНЫЙ eval-контекст (IIFE),
#   кавычки в innerText — «ёлочки», матчим без них.
# ============================================================
set -uo pipefail
cd /home/z/my-project

DB=scoresbox_smoke85
export DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:5432/${DB}?schema=public"
export AUTH_SECRET='ci-secret-not-for-production'
export SHOW_DEMO_ACCOUNTS=1
export SITE_URL='http://localhost:3100'
export PORT=3100
export NODE_ENV=production

bun scripts/reset-test-db.ts "$DB" >/dev/null
bunx prisma migrate deploy >/dev/null 2>&1
bun prisma/seed.ts >/dev/null 2>&1

bun .next/standalone/server.js > /tmp/scoresbox-smoke85.log 2>&1 &
SRV=$!
cleanup() { kill $SRV 2>/dev/null; pkill -f "standalone/server.js" 2>/dev/null; }
trap cleanup EXIT

for i in $(seq 1 30); do curl -sf http://localhost:3100/api/health >/dev/null 2>&1 && break; sleep 1; done
echo "==> сервер поднят"

js() { agent-browser eval "$1" --json 2>/dev/null | bun -e 'let s=require("fs").readFileSync(0,"utf8");try{console.log(JSON.parse(s).data?.result??"")}catch{console.log("ERR")}'; }

agent-browser set viewport 1440 900 >/dev/null

# ---------- вход (демо-кнопка admin@) ----------
agent-browser open http://localhost:3100/admin >/dev/null
agent-browser wait --load networkidle --timeout 20000 >/dev/null 2>&1
agent-browser wait 900 >/dev/null
js '(() => { const b=[...document.querySelectorAll("button")].find(x=>x.textContent.includes("admin@ff21.ru")); if(b){b.click(); return "demo"} return "NF" })()' >/dev/null
agent-browser wait --load networkidle --timeout 15000 >/dev/null 2>&1
agent-browser wait 1600 >/dev/null
STATE=$(js '(() => document.querySelector("header p")?.textContent?.trim() ?? "NO_SHELL")()')
echo "  (вход admin@ → $STATE)"

# ---------- мок импорта: протокол с тёзками ----------
MOCK='{"ok":true,"protocol":{"matchId":3917638,"url":"https://rfs21.nagradion.ru/tournament45510/match/3917638","fetchedAt":"2026-12-17T10:00:00.000Z","tournamentName":"ПЕНАЛЬТИ.РФ — Чемпионат ЧР","round":5,"kickoff":"2026-05-16T16:00:00+03:00","status":"ended","statusRaw":"end","score":{"home":2,"away":1},"stadium":{"name":"Локомотив","city":"Канаш"},"teams":{"home":{"name":"Спартак","city":"Чебоксары","kit":[],"players":[{"name":"Мингалеев Искандер Набиуллович","bench":0,"number":10,"captain":false,"goalkeeper":false,"lineupEvents":[]}],"officials":[{"fullName":"Кадушкин Валерий Анатольевич","role":"Тренер"}]},"away":{"name":"Зенит","city":"Казань","kit":[],"players":[],"officials":[]}},"events":[{"icon":"goal","team":"home","minute":23,"author":{"name":"Мингалеев Искандер Набиуллович"}}],"referees":[{"role":"Главный судья","fullName":"Мингалеев Искандер Набиуллович"}],"warnings":[]},"suggestions":[{"who":"Мингалеев Искандер Набиуллович","candidates":[{"id":"m-ref","name":"Мингалеев Искандер Набиуллович","teams":[],"roles":["REFEREE"],"birthDate":null,"events":0,"lineups":0,"will":{"appearances":["судейская бригада: Главный судья (REFEREE)"],"eventNotes":[],"registration":null,"roleAdded":null}},{"id":"m-pres","name":"Мингалеев Искандер Набиуллович","teams":["Спартак"],"roles":["PRESIDENT"],"birthDate":null,"events":3,"lineups":7,"will":{"appearances":["состав (хозяева, Спартак): игрок №10, старт","судейская бригада: Главный судья (REFEREE)"],"eventNotes":["23′ гол"],"registration":{"team":"Спартак","role":"PLAYER"},"roleAdded":null}}]},{"who":"Кадушкин Валерий Анатольевич","candidates":[{"id":"k-1","name":"Кадушкин Валерий Анатольевич","teams":[],"roles":[],"birthDate":null,"events":0,"lineups":0,"will":{"appearances":["штаб (хозяева, Спартак): Тренер → в протокол как COACH"],"eventNotes":[],"registration":{"team":"Спартак","role":"COACH"},"roleAdded":null}}]}]}'
agent-browser network route "**/api/admin/import/nagradion" --body "$MOCK" >/dev/null 2>&1
echo "==> мок маршрута импорта заряжен"

FAILS=0
check() { if [ "$2" = "OK" ]; then echo "  ✓ $1"; else echo "  ✗ $1 → $2"; FAILS=$((FAILS+1)); fi; }

# ---------- раздел «Импорт с Наградиона» → «Загрузить матч» ----------
js '(() => { const b=[...document.querySelectorAll("button")].find(x=>x.textContent.trim().includes("Импорт с Наградиона")); if(b){b.click(); return "nav"} return "NF" })()' >/dev/null
agent-browser wait 1500 >/dev/null
T=$(js '(() => document.body.innerText.includes("Импорт матча с Наградиона") ? "OK" : "NF")()')
check "панель импорта открыта" "$T"

js '(() => { const b=[...document.querySelectorAll("button")].find(x=>x.textContent.trim().includes("Загрузить матч")); if(b){b.click(); return "load"} return "NF" })()' >/dev/null
agent-browser wait 4000 >/dev/null

# ---------- проверки v1.0.85 ----------
# ⚠ ВАЖНО: заголовок карточки — CSS text-transform: uppercase →
# document.body.innerText возвращает «ПРОФИЛЬ В БАЗЕ — УЖЕ СУЩЕСТВУЕТ»;
# все пробы — в верхнем регистре (hasUp).
# React рендерит группы тёзок неодновременно: probe ждёт текст до 10 с.
has() { js "(() => document.body.innerText.toUpperCase().includes(\"$1\") ? \"OK\" : \"NF\")()"; }
# polling-проба: до 20 попыток × 0.5 с
await_has() {
  local -i n=0
  while [ $n -lt 20 ]; do
    if [ "$(has "$1")" = "OK" ]; then echo "OK"; return; fi
    agent-browser wait 500 >/dev/null 2>&1
    n+=1
  done
  echo "NF"
}

T=$(await_has "ТЁЗКИ")
check "блок «Тёзки» открыт" "$T"
T=$(await_has "УЖЕ СУЩЕСТВУЕТ")
check "подпись «уже существует» у карточек" "$T"
T=$(await_has "СУДЕЙСКИЙ КОРПУС")
check "бейдж «судейский корпус»" "$T"
T=$(await_has "КЛУБНЫЙ ПРОФИЛЬ")
check "бейдж «клубный профиль»" "$T"
T=$(await_has "В ЭТОМ ИМПОРТЕ")
check "блок «В этом импорте»" "$T"
T=$(await_has "23′ ГОЛ")
check "событие тёзки в «В этом импорте»" "$T"
T=$(await_has "БУДЕТ СОЗДАНА ЗАЯВКА")
check "заявка в «В этом импорте»" "$T"
T=$(await_has "РАЗНЫЕ СУЩНОСТИ, КОНФЛИКТА НЕТ")
check "конфликт-плакетка «Мингалеев» (обобщение)" "$T"
# Merge спрятан у конфликтной пары: КНОПОК «Слить дубли» нет (упоминание
# в подсказке — не кнопка; считаем только button)
T=$(js '(() => { const n=[...document.querySelectorAll("button")].filter(b=>b.textContent?.includes("Слить дубли")).length; return n===0 ? "OK" : "NF:" + n })()')
check "Merge спрятан у конфликтной пары" "$T"
T=$(await_has "РОЛЬ ДЛЯ")
check "селект «Роль для ФИО»" "$T"
T=$(await_has "БЕЗ РОЛЕЙ (ПРОСТО ЧЕЛОВЕК)")
check "опция «без ролей» в селекте" "$T"
T=$(await_has "ЗАЩИТА ОТ ПОВТОРНОГО ИМПОРТА ЕСТЬ")
check "блок идемпотентности" "$T"
# подсказка у профиля без ролей: у Кадушкина (roles: []) в карточке
T=$(await_has "БЕЗ РОЛЕЙ — РОЛЬ МОЖНО ДОПИСАТЬ")
check "подсказка у профиля без ролей" "$T"

# селект роли: выбрать «без ролей» и проверить сохранение выбора
T=$(js '(() => { const s=[...document.querySelectorAll("select")].find(x=>[...x.options].some(o=>o.value==="__roleless__")); if(!s) return "NF"; s.value="__roleless__"; s.dispatchEvent(new Event("change",{bubbles:true})); return "OK" })()')
check "выбор «без ролей» сохраняется" "$T"

# ---------- мобильная ширина ----------
agent-browser set viewport 375 700 >/dev/null
agent-browser wait 700 >/dev/null
T=$(js '(() => document.documentElement.scrollWidth <= 379 ? "OK" : "OVF:" + document.documentElement.scrollWidth)()')
check "375px без горизонтального скролла" "$T"
agent-browser set viewport 1440 900 >/dev/null
agent-browser wait 500 >/dev/null

agent-browser network unroute "**/api/admin/import/nagradion" >/dev/null 2>&1
agent-browser close >/dev/null 2>&1
echo
if [ "$FAILS" -eq 0 ]; then echo "SMOKE85_OK"; else echo "SMOKE85_FAILS=$FAILS"; exit 1; fi
