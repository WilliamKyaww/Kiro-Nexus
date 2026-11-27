// "Saved · edited <time>" in the note bar (wireframe features, Requirement 2.2). It sits beside
// the save status, which keeps its own text, with the exact time on hover and in words for
// assistive technology. Its rules are in notes/notes.css since the UI port.
import { exactTime, relativeTime, useNow } from "./time";
import "../notes/notes.css";

export function NoteEdited({ modifiedAt }: { modifiedAt: string | undefined }) {
  const now = useNow(30_000);
  if (!modifiedAt) return null;
  const relative = relativeTime(modifiedAt, now);
  if (!relative) return null;
  const exact = exactTime(modifiedAt);
  return (
    <span className="note-edited" data-testid="note-edited">
      <span aria-hidden="true">· </span>edited <time dateTime={modifiedAt} title={exact}>{relative}</time>
      <span className="visually-hidden">, on {exact}</span>
    </span>
  );
}
