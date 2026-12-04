// Corner cards for note actions (Will, 4 December 2026, DEC-131): each says what was done, and
// Undo takes it back through the same API, from the note's latest revision, so an edit made
// meanwhile is never overwritten. Redo does it again.
import type { QueryClient } from "@tanstack/react-query";
import type { NoteView } from "@nexus/schema";
import { api, notePathParam } from "../api";
import { notify } from "../shell/actionCards";
import { drafts } from "./drafts";

/** A note's name as the tree shows it: the filename without .md. */
export const noteName = (path: string) => path.split("/").pop()!.replace(/\.md$/i, "");
const folderOf = (path: string) => path.split("/").slice(0, -1).join("/");
const revisionOf = async (path: string) => (await api.get<NoteView>(`/notes/content?path=${encodeURIComponent(path)}`)).revision;

export const refreshNotes = (client: QueryClient) => Promise.all([
  client.invalidateQueries({ queryKey: ["notes"] }),
  client.invalidateQueries({ queryKey: ["recent-notes"] }),
  client.invalidateQueries({ queryKey: ["note"] }),
]);

type Bin = "trash" | "archive";

/** Moves a note to Recently deleted or the archive, from its latest revision; answers the entry's id. */
export async function binNote(workspaceId: string, path: string, bin: Bin): Promise<string> {
  if (drafts.get(workspaceId, path)) throw new Error("Save or discard the draft first.");
  return (await api.post<{ id: string }>(`/${bin}`, { workspaceId, path, revision: await revisionOf(path) })).id;
}

/** Says a note went to a bin; Undo restores it, Redo bins it again. */
export function notifyBinned(client: QueryClient, workspaceId: string, path: string, bin: Bin, id: string): void {
  let entry = id;
  const refresh = () => Promise.all([refreshNotes(client), client.invalidateQueries({ queryKey: [bin] })]);
  notify(bin === "trash" ? `Moved “${noteName(path)}” to Recently deleted` : `Archived “${noteName(path)}”`, {
    undo: async () => { await api.post(`/${bin}/restore`, { workspaceId, id: entry }); await refresh(); },
    redo: async () => { entry = await binNote(workspaceId, path, bin); await refresh(); },
  });
}

/**
 * Says a note was renamed or moved to another folder; Undo puts it back, Redo does it again. The
 * open note follows: when it is the one that moved, `go` opens it at its new path.
 */
export function notifyRelocated(client: QueryClient, workspaceId: string, from: string, to: string, go: (url: string) => void): void {
  const moved = folderOf(from) !== folderOf(to);
  const relocate = async (a: string, b: string) => {
    if (drafts.get(workspaceId, a) || drafts.get(workspaceId, b)) throw new Error("Save or discard the draft first.");
    const revision = await revisionOf(a);
    if (moved) await api.post("/notes/move", { workspaceId, path: a, folder: folderOf(b), revision });
    else await api.post("/notes/rename", { workspaceId, path: a, name: b.split("/").pop()!, revision });
    await refreshNotes(client);
    if (location.pathname === "/notes" && new URLSearchParams(location.search).get("path") === a) go(notePathParam(b));
  };
  notify(moved ? `Moved “${noteName(from)}” to ${folderOf(to) ? `“${folderOf(to)}”` : "the workspace root"}` : `Renamed “${noteName(from)}” to “${noteName(to)}”`,
    { undo: () => relocate(to, from), redo: () => relocate(from, to) });
}
