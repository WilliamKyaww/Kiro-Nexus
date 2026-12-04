// A menu button (WAI-ARIA menu button pattern), for the shell's New menu and workspace
// switcher (wireframe features, Requirement 13). The button opens the menu and focuses its
// first item; the arrow keys, Home and End move; Escape closes and returns focus to the button.
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { Icon, type IconName } from "../components/Icon";

export interface MenuItem {
  key: string;
  label: ReactNode;
  /** A second line, such as a folder path. Part of the item's name. */
  detail?: string;
  title?: string;
  icon?: IconName;
  /** Deletes or removes something: red, with the bin (DEC-138). */
  danger?: boolean;
  onSelect: () => void;
}
/** A small heading over the items that follow, and a block of text that is read, not chosen
 *  (the workspace popover's "Open now", DEC-130). Neither takes focus. */
export type MenuEntry = MenuItem | { key: string; separator: true } | { key: string; heading: string } | { key: string; note: ReactNode };

const isSeparator = (e: MenuEntry): e is { key: string; separator: true } => "separator" in e;
const isHeading = (e: MenuEntry): e is { key: string; heading: string } => "heading" in e;
const isNote = (e: MenuEntry): e is { key: string; note: ReactNode } => "note" in e;

export function MenuButton({ label, ariaLabel, items, className, menuClassName, testId }: {
  label: ReactNode;
  /** The button's name, when its visible text needs punctuation it cannot show. */
  ariaLabel?: string;
  items: MenuEntry[];
  className?: string;
  menuClassName?: string;
  testId?: string;
}) {
  const [open, setOpen] = useState<false | "first" | "last">(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLUListElement>(null);
  const buttonId = useId();
  const menuId = useId();
  const menuItems = () => [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];

  // The open menu is placed with fixed coordinates from its button, so a scrolling side bar or a
  // card never clips it (nexus-refresh). It opens below and keeps to the window, flipping above
  // when there is no room below.
  const [place, setPlace] = useState<CSSProperties | null>(null);
  useLayoutEffect(() => {
    if (!open) { setPlace(null); return; }
    const position = () => {
      const b = button.current?.getBoundingClientRect();
      const m = menu.current;
      if (!b || !m) return;
      // Its width once its least width applies; a button near the window's right edge (a page's
      // Add, DEC-139) has its menu end under its own right edge.
      const w = Math.max(m.offsetWidth, b.width, 160), h = m.offsetHeight, gap = 6, edge = 8;
      const left = b.left + w <= window.innerWidth - edge ? b.left : Math.max(edge, Math.min(b.right - w, window.innerWidth - w - edge));
      const below = b.bottom + gap;
      const top = below + h > window.innerHeight - edge && b.top - gap - h >= edge ? b.top - gap - h : below;
      setPlace({ position: "fixed", top, left, right: "auto", minWidth: Math.max(b.width, 160) });
    };
    position();
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => { window.removeEventListener("resize", position); window.removeEventListener("scroll", position, true); };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const all = menuItems();
    (open === "first" ? all[0] : all[all.length - 1])?.focus();
  }, [open]);

  // A press outside closes the menu and leaves focus where the press put it.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  const close = () => { setOpen(false); button.current?.focus(); };

  const onButtonKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(e.key === "ArrowDown" ? "first" : "last");
    }
  };

  const onMenuKey = (e: KeyboardEvent<HTMLUListElement>) => {
    const all = menuItems();
    const at = all.indexOf(document.activeElement as HTMLElement);
    const go = (i: number) => { e.preventDefault(); all[(i + all.length) % all.length]?.focus(); };
    if (e.key === "ArrowDown") go(at + 1);
    else if (e.key === "ArrowUp") go(at < 0 ? all.length - 1 : at - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(all.length - 1);
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === "Tab") setOpen(false);
  };

  return (
    <div className="menu-wrap" ref={wrap}>
      <button
        type="button" ref={button} id={buttonId} className={className} data-testid={testId} aria-label={ariaLabel}
        aria-haspopup="menu" aria-expanded={!!open} aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((o) => (o ? false : "first"))} onKeyDown={onButtonKey}
      >{label}</button>
      {open ? (
        <ul role="menu" id={menuId} aria-labelledby={buttonId} ref={menu} className={menuClassName ? `menu ${menuClassName}` : "menu"} onKeyDown={onMenuKey}
          style={place ?? undefined}>
          {items.map((item) => isSeparator(item) ? <li key={item.key} role="separator" className="menu-separator" />
            : isHeading(item) ? <li key={item.key} role="presentation" className="menu-heading">{item.heading}</li>
            : isNote(item) ? <li key={item.key} role="presentation" className="menu-note">{item.note}</li> : (
            <li key={item.key} role="none">
              <button type="button" role="menuitem" tabIndex={-1} title={item.title} className={[item.icon ? "has-icon" : "", item.danger ? "is-danger" : ""].filter(Boolean).join(" ") || undefined} onClick={() => { close(); item.onSelect(); }}>
                {item.icon ? <Icon name={item.icon} className="menu-icon" /> : null}
                <span className="menu-label">{item.label}</span>
                {item.detail ? <span className="menu-detail">{item.detail}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
