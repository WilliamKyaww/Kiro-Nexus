import { useLayoutEffect, useRef, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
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
    onToggle={event => { if (event.newState === "closed" && !event.currentTarget.matches(":popover-open")) dismiss(); }}
    onContextMenu={event => event.preventDefault()}
    onKeyDown={event => {
      const el = event.currentTarget;
      if (event.key === "Escape" || event.key === "Tab") {
        if (event.key === "Escape") event.preventDefault();
        el.hidePopover();
        at.trigger.focus({ preventScroll: true });
        return;
      }
      const buttons = [...el.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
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

/** One item: its icon, its name, then its shortcut, or a chevron when it opens a group (`more`). */
export function ContextAction({ children, icon, hint, disabled, danger, more, onClick }: {
  children: ReactNode; icon?: IconName; hint?: string; disabled?: boolean; danger?: boolean; more?: boolean; onClick: () => void;
}) {
  return <button type="button" role="menuitem" tabIndex={-1} disabled={disabled} onClick={onClick} className={danger ? "is-danger" : undefined} aria-haspopup={more ? "menu" : undefined}>
    {icon && <Icon name={icon} />}<span>{children}</span>{hint && <kbd>{hint}</kbd>}{more && <Icon name="chevron-right" className="ctx-more" />}
  </button>;
}
