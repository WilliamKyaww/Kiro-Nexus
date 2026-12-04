// The corner cards for actions (Will, 4 December 2026, DEC-131). After something is added,
// deleted, changed, undone or redone, a card says so in the bottom right for a few seconds, as
// Temporal's do. An action that can be reversed offers Undo, and once undone the card offers
// Redo. Ctrl+Z and Ctrl+Shift+Z (or Ctrl+Y) outside a text field undo and redo the latest one.
// The history lasts as long as the page: it is a convenience, never the only way back.
import { useSyncExternalStore } from "react";

export type ToastTone = "done" | "info" | "error";

export interface ActionToast {
  id: number;
  text: string;
  tone: ToastTone;
  /** Undo, Redo, or another follow-up such as Open. */
  action?: { label: string; run: () => void };
  /** How long it stays, in milliseconds, while not hovered or focused. */
  ttl: number;
}

/** An action that can be taken back, and done again. */
export interface Reversible {
  /** What was done, as a sentence: "Deleted “Harbour notes”". */
  text: string;
  undo: () => unknown;
  /** Does it again after an Undo. Without it, an undone action cannot be redone. */
  redo?: () => unknown;
}

/** At most this many cards at once; the oldest goes first. */
const MAX_SHOWN = 3;
/** Plain cards stay this long; cards with a button longer. */
const TTL = { plain: 5000, action: 9000 };
const HISTORY = 30;

let shown: ActionToast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => { for (const listener of listeners) listener(); };
/** Done actions, newest last, and undone ones that can be redone. */
const done: Reversible[] = [];
const undone: Reversible[] = [];

function show(toast: Omit<ActionToast, "id" | "ttl">): number {
  const id = nextId++;
  shown = [...shown, { ...toast, id, ttl: toast.action ? TTL.action : TTL.plain }].slice(-MAX_SHOWN);
  emit();
  return id;
}

export function dismissToast(id: number): void {
  if (!shown.some((t) => t.id === id)) return;
  shown = shown.filter((t) => t.id !== id);
  emit();
}

const reason = (e: unknown) => (e instanceof Error && e.message ? e.message : "Something went wrong.");

/**
 * Says what was done. With `undo`, the card offers Undo and Ctrl+Z can take it back; with
 * `redo` as well, an undone action can be done again. Errors say so in red.
 */
export function notify(text: string, options: { tone?: ToastTone; undo?: () => unknown; redo?: () => unknown; action?: ActionToast["action"] } = {}): void {
  if (!options.undo) { show({ text, tone: options.tone ?? "done", action: options.action }); return; }
  const entry: Reversible = { text, undo: options.undo, redo: options.redo };
  done.push(entry);
  if (done.length > HISTORY) done.shift();
  undone.length = 0;
  offerUndo(entry, text);
}

function offerUndo(entry: Reversible, text: string, tone: ToastTone = "done") {
  const id: number = show({ text, tone, action: { label: "Undo", run: () => { dismissToast(id); void undoEntry(entry); } } });
}

async function undoEntry(entry: Reversible): Promise<void> {
  const at = done.lastIndexOf(entry);
  if (at < 0) return;
  done.splice(at, 1);
  try { await entry.undo(); } catch (e) {
    show({ text: `Could not undo: ${reason(e)}`, tone: "error" });
    return;
  }
  if (!entry.redo) { show({ text: `Undone: ${entry.text}`, tone: "info" }); return; }
  undone.push(entry);
  const id: number = show({ text: `Undone: ${entry.text}`, tone: "info", action: { label: "Redo", run: () => { dismissToast(id); void redoEntry(entry); } } });
}

async function redoEntry(entry: Reversible): Promise<void> {
  const at = undone.lastIndexOf(entry);
  if (at < 0 || !entry.redo) return;
  undone.splice(at, 1);
  try { await entry.redo(); } catch (e) {
    show({ text: `Could not redo: ${reason(e)}`, tone: "error" });
    return;
  }
  done.push(entry);
  offerUndo(entry, `Redone: ${entry.text}`);
}

/** Ctrl+Z: takes back the latest action. False when there is none. */
export function undoLatest(): boolean {
  const entry = done[done.length - 1];
  if (!entry) return false;
  void undoEntry(entry);
  return true;
}

/** Ctrl+Shift+Z or Ctrl+Y: does the latest undone action again. False when there is none. */
export function redoLatest(): boolean {
  const entry = undone[undone.length - 1];
  if (!entry) return false;
  void redoEntry(entry);
  return true;
}

/** For tests: forgets every card and the history. */
export function resetToasts(): void {
  shown = [];
  done.length = 0;
  undone.length = 0;
  emit();
}

export function useActionToasts(): ActionToast[] {
  return useSyncExternalStore(
    (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
    () => shown,
    () => shown,
  );
}

/** Ctrl+Z, Ctrl+Shift+Z and Ctrl+Y belong to a text field, an open dialog or a menu first. */
export function historyKey(e: KeyboardEvent): "undo" | "redo" | null {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.defaultPrevented) return null;
  const key = e.key.toLowerCase();
  const kind = key === "z" ? (e.shiftKey ? "redo" : "undo") : key === "y" && !e.shiftKey ? "redo" : null;
  if (!kind) return null;
  const t = e.target as HTMLElement | null;
  if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.closest(".cm-editor, dialog[open], [role='menu']"))) return null;
  if (document.querySelector("dialog[open]")) return null;
  return kind;
}
