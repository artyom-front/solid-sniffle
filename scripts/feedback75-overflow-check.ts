// feedback75 приёмка: найти элементы, вылезающие за viewport на 393px
const w = document.documentElement.clientWidth;
const bad: { tag: string; cls: string; sw: number }[] = [];
document.querySelectorAll<HTMLElement>("*").forEach((el) => {
  if (el.scrollWidth > w + 1) {
    bad.push({ tag: el.tagName, cls: String(el.className).slice(0, 70), sw: el.scrollWidth });
  }
});
console.log(JSON.stringify({ viewport: w, overflowing: bad.slice(0, 10) }, null, 1));
