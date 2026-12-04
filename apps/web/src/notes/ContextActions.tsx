import { useEffect, useLayoutEffect, useRef, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { Icon, type IconName } from "../components/Icon";

export type MenuPoint = { x: number; y: number; trigger: HTMLElement };
export function menuPoint(event: MouseEvent<HTMLElement> | KeyboardEvent<HTMLElement>): MenuPoint {
  const trigger = event.currentTarget;
  const bounds = trigger.getBoundingClientRect();
  return "clientX" in event && (event.clientX || event.clientY)
    ? { x: event.clientX, y: event.clientY, trigger }
    : { x: bounds.left, y: Math.min(bounds.bottom, bounds.top + 28), trigger };
}

export function ContextActions({ at, label, dismiss, children }: {
  at: MenuPoint;
  label: string;
  dismiss: () => void;
  children: ReactNode;
}) {
  const popup = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = popup.current!;
    el.showPopover();
    const position = () => {
      const { width, height } = el.getBoundingClientRect();
      el.style.left = Math.max(8, Math.min(at.x, window.innerWidth - width - 8)) + "px";
      el.style.top = Math.max(8, Math.min(at.y, window.innerHeight - height - 8)) + "px";
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(el);
    window.addEventListener("resize", position);
    el.querySelector<HTMLElement>("button:not(:disabled)")?.focus({ preventScroll: true });
    return () => { observer.disconnect(); window.removeEventListener("resize", position); };
  }, [at]);

  return <div ref={popup} popover="auto" className="note-context" role="menu" aria-label={label}
    onToggle={event => { if (event.target === event.currentTarget && event.newState === "closed" && !event.currentTarget.matches(":popover-open")) dismiss(); }}
    onContextMenu={event => event.preventDefault()}
    onKeyDown={event => {
      const el = event.currentTarget;
      if (event.key === "Escape" || event.key === "Tab") {
        if (event.key === "Escape") event.preventDefault();
        el.hidePopover();
        at.trigger.focus({ preventScroll: true });
        return;
      }
      // This menu's own items: a group's flyout handles its own keys.
      const buttons = [...el.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')].filter(b => b.closest(".note-context") === el);
      const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const last = buttons.length - 1;
      const next = event.key === "ArrowDown" ? (index + 1) % buttons.length
        : event.key === "ArrowUp" ? (index + last) % buttons.length
        : event.key === "Home" ? 0 : event.key === "End" ? last : -1;
      if (next < 0) return;
      event.preventDefault();
      buttons[next]?.focus();
    }}>
    {children}
  </div>;
}

/**
 * A group of items that opens beside its row when the pointer rests on it, as Manuscript's menus
 * do (Will, 4 December 2026, DEC-132). The row itself does nothing else: a click, → or Enter opens
 * the group and moves into it, and ← or Escape comes back. The group opens to the right, or to
 * the left where the window ends, and moves up where it would run off the bottom.
 */
export function ContextSubmenu({ icon, label, open, onOpen, onClose, children }: {
  icon?: IconName; label: string; open: boolean; onOpen: () => void; onClose: () => void; children: ReactNode;
}) {
  const row = useRef<HTMLButtonElement>(null);
  const flyout = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const later = (run: () => void, ms: number) => { window.clearTimeout(timer.current); timer.current = window.setTimeout(run, ms); };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useLayoutEffect(() => {
    const el = flyout.current, anchor = row.current;
    if (!open || !el || !anchor) return;
    el.showPopover();
    const place = () => {
      const a = anchor.getBoundingClientRect();
      const { width, height } = el.getBoundingClientRect();
      const right = a.right + 4;
      el.style.left = (right + width <= window.innerWidth - 8 ? right : Math.max(8, a.left - width - 4)) + "px";
      el.style.top = Math.max(8, Math.min(a.top - 6, window.innerHeight - height - 8)) + "px";
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(el);
    return () => { observer.disconnect(); if (el.matches(":popover-open")) el.hidePopover(); };
  }, [open]);
  const enter = () => { window.clearTimeout(timer.current); onOpen(); requestAnimationFrame(() => flyout.current?.querySelector<HTMLElement>("button:not(:disabled)")?.focus({ preventScroll: true })); };
  return <>
    <button ref={row} type="button" role="menuitem" tabIndex={-1} aria-haspopup="menu" aria-expanded={open} className={open ? "is-open" : undefined}
      onPointerEnter={() => later(onOpen, 90)} onPointerLeave={() => later(onClose, 260)} onClick={enter}
      onKeyDown={event => { if (event.key === "ArrowRight" || event.key === "Enter" || event.key === " ") { event.preventDefault(); event.stopPropagation(); enter(); } }}>
      {icon && <Icon name={icon} />}<span>{label}</span><Icon name="chevron-right" className="ctx-more" />
    </button>
    {open && <div ref={flyout} popover="auto" className="note-context ctx-flyout" role="menu" aria-label={label}
      onPointerEnter={() => window.clearTimeout(timer.current)} onPointerLeave={() => later(onClose, 260)}
      onToggle={event => { if (event.target === event.currentTarget && event.newState === "closed") onClose(); }}
      onKeyDown={event => {
        event.stopPropagation();
        if (event.key === "ArrowLeft" || event.key === "Escape") { event.preventDefault(); onClose(); row.current?.focus({ preventScroll: true }); return; }
        if (event.key === "Tab") { event.preventDefault(); return; }
        const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement), last = buttons.length - 1;
        const next = event.key === "ArrowDown" ? (index + 1) % buttons.length : event.key === "ArrowUp" ? (index + last) % buttons.length
          : event.key === "Home" ? 0 : event.key === "End" ? last : -1;
        if (next < 0) return;
        event.preventDefault();
        buttons[next]?.focus();
      }}>
      {children}
    </div>}
  </>;
}

/**
 * One item: its icon, its name, then its shortcut, or a chevron when it opens a group (`more`).
 * `keys` is a key that does the same on the focused row (F2, Del, DEC-140): shown like a hint, and
 * given as the item's `aria-keyshortcuts`, so it is not part of the item's name.
 */
export function ContextAction({ children, icon, hint, keys, disabled, danger, more, onClick }: {
  children: ReactNode; icon?: IconName; hint?: string; keys?: { label: string; key: string }; disabled?: boolean; danger?: boolean; more?: boolean; onClick: () => void;
}) {
  return <button type="button" role="menuitem" tabIndex={-1} disabled={disabled} onClick={onClick} className={danger ? "is-danger" : undefined} aria-haspopup={more ? "menu" : undefined}
    aria-keyshortcuts={keys?.key}>
    {icon && <Icon name={icon} />}<span>{children}</span>{hint ? <kbd>{hint}</kbd> : keys ? <kbd aria-hidden="true">{keys.label}</kbd> : null}
    {more && <Icon name="chevron-right" className="ctx-more" />}
  </button>;
}
