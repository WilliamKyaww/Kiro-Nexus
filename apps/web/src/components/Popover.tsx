// A small anchored popover (nexus-refresh): a trigger button and a non-modal panel that closes on
// Escape, on a click outside, or when its owner says so. Focus moves into the panel on open and
// returns to the trigger on Escape. Used for filters, model scope and property pickers.
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

export function Popover({ trigger, label, children, align = "start", className, triggerClass, triggerTitle, open: controlled, onOpenChange, disabled }: {
  trigger: ReactNode;
  /** The panel's accessible name. */
  label: string;
  children: ReactNode | ((close: () => void) => ReactNode);
  align?: "start" | "end";
  className?: string;
  triggerClass?: string;
  triggerTitle?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  disabled?: boolean;
}) {
  const [own, setOwn] = useState(false);
  const open = controlled ?? own;
  const set = (v: boolean) => { if (controlled === undefined) setOwn(v); onOpenChange?.(v); };
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLElement>("input, button, [tabindex]:not([tabindex='-1']), a[href]")?.focus();
    const onDown = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) set(false); };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      set(false);
      button.current?.focus();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey, true); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const close = () => set(false);
  return (
    <div className={`pop-anchor${className ? ` ${className}` : ""}`} ref={wrap}>
      <button
        ref={button} type="button" className={triggerClass ?? "btn"} aria-expanded={open} aria-controls={open ? id : undefined} title={triggerTitle}
        disabled={disabled} onClick={(e) => { e.stopPropagation(); set(!open); }}
      >{trigger}</button>
      {open ? (
        <div className={`popover popover-${align}`} role="dialog" aria-label={label} id={id} ref={panel} onClick={(e) => e.stopPropagation()}>
          {typeof children === "function" ? children(close) : children}
        </div>
      ) : null}
    </div>
  );
}
