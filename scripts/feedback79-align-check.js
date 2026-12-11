// feedback79 приёмка: замер выравнивания шапки ScorersView.
// Для каждой пары th/td одной колонки считаем центр (x + w/2)
// и расхождение. Порог ±1px.
(() => {
  const table = document.querySelector("table");
  if (!table) return JSON.stringify({ error: "no table" });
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
      thW: Math.round(a.width),
      tdW: Math.round(b.width),
    });
  }
  return JSON.stringify({ cols: out });
})()
