// A modal dialog on the native <dialog> element (nexus-refresh): focus is trapped by the
// browser, Escape closes, and focus returns to what opened it.
import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "./Icon";

export function Modal({ open, onClose, title, children, footer, wide, className }: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<Element | null>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) { opener.current = document.activeElement; d.showModal(); }
    if (!open && d.open) { d.close(); (opener.current as HTMLElement | null)?.focus?.(); }
  }, [open]);
  return (
    <dialog
      // Named only while open: a closed dialog stays in the page, and its name would otherwise
      // match label lookups such as "Key" against "Keyboard shortcuts".
      ref={ref} className={`modal${wide ? " modal-wide" : ""}${className ? ` ${className}` : ""}`} aria-label={open ? title : undefined}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}
    >
      {open ? (
        <div className="modal-inner">
          <header className="modal-head">
            <h2>{title}</h2>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" /></button>
          </header>
          <div className="modal-body">{children}</div>
          {footer ? <footer className="modal-foot">{footer}</footer> : null}
        </div>
      ) : null}
    </dialog>
  );
}
