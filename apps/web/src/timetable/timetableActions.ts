// Corner cards for the timetable (Will, 4 December 2026, DEC-131): adding, changing, moving and
// deleting an entry say so, with Undo. Undo reads the entry's latest revision first, so it never
// writes over a newer edit without the service's revision check.
import type { QueryClient } from "@tanstack/react-query";
import type { TimetableEntry, TimetableView } from "@nexus/schema";
import { api } from "../api";
import { notify } from "../shell/actionCards";

export const timetableKey = ["timetable"] as const;

type Fields = Omit<TimetableEntry, "id" | "revision" | "createdAt" | "updatedAt">;

/** The fields that add an entry again, or put a changed one back. */
export const entryFields = (e: TimetableEntry): Fields => ({
  title: e.title, kind: e.kind, moduleId: e.moduleId, owner: e.owner, weekday: e.weekday, start: e.start, end: e.end,
  location: e.location, notes: e.notes, from: e.from, until: e.until, hue: e.hue, typeId: e.typeId ?? null, weeks: e.weeks ?? null,
});

async function latest(id: string): Promise<TimetableEntry> {
  const entry = (await api.get<TimetableView>("/timetable")).entries.find((e) => e.id === id);
  if (!entry) throw new Error("That entry is no longer in the timetable.");
  return entry;
}

export function timetableCards(client: QueryClient) {
  const refresh = () => client.invalidateQueries({ queryKey: timetableKey });
  const add = async (fields: Fields) => { try { return (await api.post<TimetableEntry>("/timetable/entries", fields)).id; } finally { await refresh(); } };
  const remove = async (id: string) => {
    try { const now = await latest(id); await api.del(`/timetable/entries/${id}?baseRevision=${now.revision}`); } finally { await refresh(); }
  };
  const patch = async (id: string, fields: Partial<Fields>) => {
    try { const now = await latest(id); await api.patch(`/timetable/entries/${id}`, { baseRevision: now.revision, patch: fields }); } finally { await refresh(); }
  };
  return {
    /** An entry was added: Undo deletes it, Redo adds it again. */
    added(entry: TimetableEntry) {
      let id = entry.id;
      notify(`Added “${entry.title}”`, { undo: () => remove(id), redo: async () => { id = await add(entryFields(entry)); } });
    },
    /** An entry changed (`text`) from `before` to `after`: Undo and Redo switch between them. */
    changed(id: string, text: string, before: Partial<Fields>, after: Partial<Fields>) {
      notify(text, { undo: () => patch(id, before), redo: () => patch(id, after) });
    },
    /** An entry was deleted: Undo adds it again, Redo deletes that. */
    deleted(entry: TimetableEntry) {
      let id = entry.id;
      notify(`Deleted “${entry.title}”`, { undo: async () => { id = await add(entryFields(entry)); }, redo: () => remove(id) });
    },
  };
}
