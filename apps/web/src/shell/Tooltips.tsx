// Hover tips (nexus-refresh): a short, styled label after a moment's hover on
// - anything with `data-tip`;
// - an icon-only button or link, from its aria-label;
// - each item of the collapsed side bar, from its name, shown to the right.
// Elements with a `title` keep the browser's own tip, so nothing shows twice, and the page is
// never changed: names found by tests and assistive technology stay as they are. Nothing inside
// `[data-no-tip]` shows one: the graph's drawing labels the node under the pointer itself, and a
// tip there covered its neighbours' labels (DEC-135).
// A modal dialog sits in the browser's top layer, above everything else in the page, so the tip
// for something inside one is drawn inside that dialog (3 December: the avatar names were hidden).
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

interface Tip { text: string; x: number; y: number; side: "top" | "bottom" | "right"; host: HTMLDialogElement | null }

function modalAround(el: HTMLElement): HTMLDialogElement | null {
  const dialog = el.closest("dialog");
  if (!dialog?.open) return null;
  try { return dialog.matches(":modal") ? dialog : null; } catch { return dialog; }
}

const CANDIDATES = "[data-tip], button, a[href], [role='switch'], [role='tab']";

function visibleText(el: HTMLElement): string {
  // innerText leaves out display:none text; visually hidden labels are excluded by class.
  const clone = el.cloneNode(true) as HTMLElement;
  clone.querySelectorAll(".visually-hidden, .sr-only, kbd").forEach((n) => n.remove());
  return (clone.textContent ?? "").replace(/\s+/g, " ").trim();
}

function tipFor(el: HTMLElement): { text: string; rail: boolean } | null {
  if (el.closest("[data-no-tip]")) return null;
  if (el.dataset.tip) return { text: el.dataset.tip, rail: false };
  if (el.hasAttribute("title")) return null;
  const rail = !!el.closest(".app.rail .sidebar");
  const name = el.getAttribute("aria-label") ?? "";
  if (rail) {
    const text = name || (el.textContent ?? "").replace(/\s+/g, " ").trim();
    return text ? { text, rail } : null;
  }
  return name && !visibleText(el) ? { text: name, rail } : null;
}

export function Tooltips() {
  const [tip, setTip] = useState<Tip | null>(null);
  useEffect(() => {
    let timer = 0;
    let current: HTMLElement | null = null;
    const hide = () => { window.clearTimeout(timer); current = null; setTip(null); };
    const over = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const el = (e.target as Element | null)?.closest?.<HTMLElement>(CANDIDATES) ?? null;
      if (el === current) return;
      hide();
      if (!el) return;
      const found = tipFor(el);
      if (!found) return;
      current = el;
      timer = window.setTimeout(() => {
        if (!el.isConnected) return;
        const r = el.getBoundingClientRect();
        const host = modalAround(el);
        if (found.rail) setTip({ text: found.text, x: r.right + 10, y: r.top + r.height / 2, side: "right", host });
        else if (r.top < 44) setTip({ text: found.text, x: r.left + r.width / 2, y: r.bottom + 8, side: "bottom", host });
        else setTip({ text: found.text, x: r.left + r.width / 2, y: r.top - 8, side: "top", host });
      }, found.rail ? 120 : 450);
    };
    const out = (e: PointerEvent) => { if (current && !current.contains(e.relatedTarget as Node | null)) hide(); };
    document.addEventListener("pointerover", over);
    document.addEventListener("pointerout", out);
    document.addEventListener("pointerdown", hide, true);
    document.addEventListener("keydown", hide, true);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("blur", hide);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("pointerover", over);
      document.removeEventListener("pointerout", out);
      document.removeEventListener("pointerdown", hide, true);
      document.removeEventListener("keydown", hide, true);
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("blur", hide);
    };
  }, []);
  // A tip centred on a button near the window's edge would run off it (the note's Save button at
  // the right edge, 2 December): measure it before it paints and keep it 8 px inside the window.
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !tip) return;
    const w = el.offsetWidth, edge = 8;
    const wanted = tip.side === "right" ? tip.x : tip.x - w / 2;
    el.style.left = Math.max(edge, Math.min(wanted, window.innerWidth - w - edge)) + "px";
  }, [tip]);
  if (!tip) return null;
  const node = <div ref={box} className={`hover-tip hover-tip-${tip.side}`} style={{ left: tip.x, top: tip.y }} aria-hidden="true">{tip.text}</div>;
  return tip.host?.isConnected ? createPortal(node, tip.host) : node;
}
