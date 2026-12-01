// Scroll a change into the part of the viewport that the sticky top bar and the floating review
// bar do not cover, focus it and briefly highlight it (a static outline when reduced motion is
// preferred).

/** How much of the bottom of the viewport the review bar covers, its 10 px gap included. */
export function reviewBarHeight(): number {
  const bar = document.querySelector<HTMLElement>(".review-bar");
  return bar ? Math.max(0, window.innerHeight - bar.getBoundingClientRect().top) : 0;
}

/**
 * Where the viewport stops being covered by the sticky bars at the top: the top bar and, on a
 * note, the note's own bar, which sticks under it once the page scrolls to the target.
 */
function topBarBottom(): number {
  const top = document.querySelector<HTMLElement>(".topbar");
  const bottom = top ? Math.max(0, top.getBoundingClientRect().bottom) : 0;
  const noteBar = document.querySelector<HTMLElement>(".note-chrome");
  return noteBar ? bottom + noteBar.getBoundingClientRect().height : bottom;
}

export function revealAboveBar(el: HTMLElement): void {
  const top = topBarBottom();
  const visible = window.innerHeight - reviewBarHeight() - top;
  const rect = el.getBoundingClientRect();
  const offset = top + Math.max(16, (visible - rect.height) / 3);
  window.scrollTo({ top: Math.max(0, window.scrollY + rect.top - offset), behavior: "auto" });
  el.focus({ preventScroll: true });
  el.classList.remove("flash");
  void el.offsetWidth;
  el.classList.add("flash");
}
