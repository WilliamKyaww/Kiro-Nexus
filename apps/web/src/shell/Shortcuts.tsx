// The keyboard shortcuts sheet (nexus-refresh, after Manuscript's): "?" outside a text field, or
// the command palette's "Keyboard shortcuts".
import { useEffect, useState } from "react";
import { Modal } from "../components/Modal";

const GROUPS: Array<[string, Array<[string, string]>]> = [
  ["Anywhere", [["Ctrl K", "Search pages, notes and issues, or run an action"], ["/", "Search, outside a text field"], ["1–9", "Go to a section of the side bar, in order"], ["Ctrl J", "Chat beside the page"], ["Ctrl \\", "Collapse or expand the side bar"], ["Ctrl Z", "Undo the last action, outside a text field"], ["Ctrl Shift Z", "Redo it (or Ctrl Y)"], ["?", "This list"]]],
  ["Notes", [["Ctrl O", "Go to a note"], ["Ctrl S", "Save now (and keep a version)"], ["[[", "Link to a note or heading"], ["F2", "Rename the selected note"], ["Shift F10", "Actions for the selection or the file"]]],
  ["Board", [["Alt ↑ ↓", "Move a card within its column"], ["Alt ← →", "Move a card to the next column"]]],
  ["Calendar", [["M W D", "Month, week or day"], ["T", "Today"], ["E", "Add event"], ["← →", "Previous or next period"]]],
  ["Chat", [["Enter", "Send (Shift Enter for a new line)"], ["Ctrl Enter", "Send from any composer"]]],
];

export const SHORTCUTS_EVENT = "nexus:shortcuts";

export function ShortcutsSheet() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
      if (e.key === "?" && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); setOpen(true); }
    };
    const onAsk = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(SHORTCUTS_EVENT, onAsk);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener(SHORTCUTS_EVENT, onAsk); };
  }, []);
  return (
    <Modal open={open} onClose={() => setOpen(false)} title="Keyboard shortcuts" wide>
      <div className="shortcuts">
        {GROUPS.map(([name, rows]) => (
          <section key={name} aria-label={name}>
            <h3>{name}</h3>
            <dl>
              {rows.map(([keys, what]) => (
                <div key={keys}><dt>{keys.split(" ").map((k) => <kbd key={k}>{k}</kbd>)}</dt><dd>{what}</dd></div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Modal>
  );
}
