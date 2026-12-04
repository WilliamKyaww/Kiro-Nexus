// The popup every delete asks in (Will, 4 December 2026: "All delete confirmations should be a
// popup across the whole app as a standard", DEC-138). Cancel, and a solid red button with the
// bin that names the action. Focus starts on Cancel, so Enter does not delete. An error from the
// delete shows in the popup, which stays open.
import { useEffect, useRef, type ReactNode } from "react";
import { ErrorNote } from "./ErrorNote";
import { Icon } from "./Icon";
import { Modal } from "./Modal";

export function ConfirmDelete({ open, title, action = "Delete", busy = false, error, onConfirm, onClose, children }: {
  open: boolean;
  /** A question, such as "Delete Weekly review?". */
  title: string;
  /** The red button's words, such as "Delete" or "Remove provider". */
  action?: string;
  busy?: boolean;
  error?: unknown;
  onConfirm: () => void;
  onClose: () => void;
  /** What goes, and whether it can be brought back. */
  children: ReactNode;
}) {
  const cancel = useRef<HTMLButtonElement>(null);
  // After the Modal's own effect has opened the dialog, which focuses its first control.
  useEffect(() => { if (open) cancel.current?.focus(); }, [open]);
  return (
    <Modal open={open} onClose={onClose} title={title} className="danger-dialog"
      footer={<>
        <button type="button" className="btn btn-ghost" ref={cancel} onClick={onClose}>Cancel</button>
        <button type="button" className="btn btn-danger" disabled={busy} onClick={onConfirm}><Icon name="trash" />{action}</button>
      </>}>
      {children}
      {error ? <ErrorNote error={error} /> : null}
    </Modal>
  );
}
