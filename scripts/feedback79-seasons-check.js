// feedback79 приёмка: замер выравнивания таблицы сезонов игрока
// (вкладка «Статистика» профиля) — таблица с «Пен» в шапке.
(() => {
  const tables = document.querySelectorAll("table");
  let table = null;
  for (const t of tables) if (t.textContent.indexOf("Пен") >= 0) table = t;
  if (!table) return JSON.stringify({ error: "no seasons table" });
  const ths = table.querySelectorAll("thead th");
  const tr = table.querySelector("tbody tr");
  if (!tr) return JSON.stringify({ error: "no row" });
  const tds = tr.querySelectorAll("td");
  const out = [];
  const n = Math.min(ths.length, tds.length);
  for (let i = 0; i < n; i++) {
    const a = ths[i].getBoundingClientRect();
    const b = tds[i].getBoundingClientRect();
    out.push({
      th: ths[i].textContent.trim(),
      dx: Math.round(b.left - a.left),
      dCenter: Math.round(b.left + b.width / 2 - (a.left + a.width / 2)),
    });
  }
  return JSON.stringify({ cols: out });
})()
