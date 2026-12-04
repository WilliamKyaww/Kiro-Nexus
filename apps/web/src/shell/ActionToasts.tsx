// The corner cards for actions (DEC-131): each says what was done, with Undo or Redo where the
// action can be reversed, and goes after a few seconds unless the pointer or focus is on it.
import { useEffect, useState } from "react";
import { Icon } from "../components/Icon";
import { dismissToast, useActionToasts, type ActionToast } from "./actionCards";

export function ActionToasts() {
  const toasts = useActionToasts();
  if (!toasts.length) return null;
  return (
    <section className="action-toasts" aria-label="Updates">
      {toasts.map((toast) => <ToastCard key={toast.id} toast={toast} />)}
    </section>
  );
}

function ToastCard({ toast }: { toast: ActionToast }) {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (held) return;
    const timer = window.setTimeout(() => dismissToast(toast.id), toast.ttl);
    return () => window.clearTimeout(timer);
  }, [held, toast.id, toast.ttl]);
  const icon = toast.tone === "error" ? "alert" : toast.tone === "info" ? "info" : "check-circle";
  return (
    <div className={`action-toast is-${toast.tone}`} role={toast.tone === "error" ? "alert" : "status"} data-testid="action-toast"
      onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHeld(false); }}>
      <Icon name={icon} className="action-toast-icon" />
      <p className="action-toast-text">{toast.text}</p>
      {toast.action ? (
        <button type="button" className="action-toast-act" onClick={toast.action.run}
          aria-keyshortcuts={toast.action.label === "Undo" ? "Control+Z" : toast.action.label === "Redo" ? "Control+Shift+Z" : undefined}>
          {toast.action.label}
        </button>
      ) : null}
      <button type="button" className="icon-btn action-toast-close" aria-label="Dismiss" onClick={() => dismissToast(toast.id)}><Icon name="x" /></button>
    </div>
  );
}
