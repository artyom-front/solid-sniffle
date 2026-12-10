// feedback77 приёмка: клик «Протокол» → найти строку Степанова (OWN_GOAL, 30')
// и определить сторону рендера: у гостей блок прижат ВПРАВО (justify-end /
// col-start-4), у хозяев — ВЛЕВО. Автогол хозяев должен быть СПРАВА.
export {};

const tabs = Array.from(document.querySelectorAll("button"));
const btn = tabs.find((b) => b.textContent.trim() === "Протокол") as HTMLButtonElement | undefined;
if (!btn) throw new Error("нет вкладки Протокол");
btn.click();
await new Promise((r) => setTimeout(r, 3500));

const evs = Array.from(document.querySelectorAll("[data-timeline-event]"));
const own = evs.filter((el) => el.textContent && el.textContent.indexOf("Степанов") >= 0);
if (own.length === 0) {
  console.log(JSON.stringify({ error: "строка Степанова не найдена", n: evs.length }));
} else {
  const el = own[0] as HTMLElement;
  const block = el.children[1] as HTMLElement;
  const cls = block ? block.className : "";
  const just = block ? getComputedStyle(block).justifyContent : null;
  console.log(JSON.stringify({
    n: evs.length,
    txt: el.textContent!.trim().replace(/\s+/g, " ").slice(0, 60),
    // сторона: col-start-4 (гости) или justify flex-end → ВПРАВО = сторона гостей
    onAwaySide: cls.indexOf("col-start-4") >= 0 || just === "flex-end",
    blockCls: cls.slice(0, 80),
  }));
}
