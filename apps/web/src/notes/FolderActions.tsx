// A folder's Rename, Move folder to and Delete, from the notes tree's folder menu, as Manuscript's
// (Will, 4 December 2026, DEC-140). Each says what it did in a corner card with Undo (DEC-131):
// a rename or a move puts the folder back, and a delete restores each of its notes, which brings
// the folder back with them. The open note, its bookmarks and the folder's drafts keep in step.
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { api, notePathParam } from "../api";
import { ConfirmDelete } from "../components/ConfirmDelete";
import { ErrorNote } from "../components/ErrorNote";
import { Modal } from "../components/Modal";
import { notify } from "../shell/actionCards";
import { drafts } from "./drafts";
import { refreshNotes } from "./noteActions";

export const folderName = (path: string) => path.split("/").pop()!;
const parentOf = (path: string) => path.split("/").slice(0, -1).join("/");
const inside = (folder: string, path: string) => path.toLowerCase().startsWith(folder.toLowerCase() + "/");
const where = (folder: string) => folder ? `“${folder}”` : "the workspace root";

export function useFolderActions({ workspaceId, current, folders, notes }: {
  workspaceId: string; current: string | null; folders: readonly string[]; notes: readonly string[];
}) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const [moving, setMoving] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [filter, setFilter] = useState("");

  const refresh = () => Promise.all([refreshNotes(client), client.invalidateQueries({ queryKey: ["trash"] })]);
  const unsaved = (folder: string) => {
    if (drafts.paths(workspaceId).some(path => inside(folder, path))) throw new Error("Save or discard the drafts in this folder first.");
  };
  /** Moves a folder to a full path; its bookmarks and the open note follow. Answers where it went. */
  const relocate = async (from: string, to: string) => {
    unsaved(from);
    const { path } = await api.post<{ path: string }>("/folders/move", { workspaceId, path: from, parent: parentOf(to), name: folderName(to) });
    const marks = client.getQueryData<{ bookmarks: string[] }>(["notes-ui", workspaceId])?.bookmarks ?? [];
    for (const mark of marks.filter(mark => mark === from || inside(from, mark))) {
      await api.patch("/notes/ui", { kind: "bookmark", path: mark, checked: false, workspaceId });
      await api.patch("/notes/ui", { kind: "bookmark", path: path + mark.slice(from.length), checked: true, workspaceId });
    }
    await Promise.all([refresh(), client.invalidateQueries({ queryKey: ["notes-ui", workspaceId] })]);
    const open = new URLSearchParams(location.search).get("path");
    if (location.pathname === "/notes" && open && inside(from, open)) navigate(notePathParam(path + open.slice(from.length)), { replace: true });
    return path;
  };
  const relocated = (from: string, to: string) => {
    const renamed = parentOf(from) === parentOf(to);
    notify(renamed ? `Renamed the folder “${folderName(from)}” to “${folderName(to)}”` : `Moved the folder “${folderName(from)}” to ${where(parentOf(to))}`,
      { undo: () => relocate(to, from), redo: () => relocate(from, to) });
  };

  /** The tree's Rename (F2): the folder keeps its place and takes the new name. */
  const rename = async (path: string, name: string) => {
    const parent = parentOf(path);
    const to = await relocate(path, parent ? `${parent}/${name.trim()}` : name.trim());
    if (to !== path) relocated(path, to);
    return to;
  };

  const move = useMutation({
    mutationFn: async ({ from, parent }: { from: string; parent: string }) => ({ from, to: await relocate(from, parent ? `${parent}/${folderName(from)}` : folderName(from)) }),
    onSuccess: ({ from, to }) => { setMoving(null); relocated(from, to); },
  });
  const remove = useMutation({
    mutationFn: async (path: string) => {
      unsaved(path);
      return { path, entries: (await api.post<{ entries: { id: string }[] }>("/folders/trash", { workspaceId, path })).entries };
    },
    onSuccess: ({ path, entries }) => {
      setDeleting(null);
      void refresh();
      if (current && inside(path, current)) navigate("/notes", { replace: true });
      let ids = entries.map(entry => entry.id);
      notify(`Moved the folder “${folderName(path)}” to Recently deleted`, {
        undo: async () => {
          for (const id of ids) await api.post("/trash/restore", { workspaceId, id });
          // An empty folder has no notes to bring it back, so it is made again.
          if (!ids.length) await api.post("/folders", { workspaceId, parent: parentOf(path), name: folderName(path) });
          await refresh();
        },
        redo: async () => {
          ids = (await api.post<{ entries: { id: string }[] }>("/folders/trash", { workspaceId, path })).entries.map(entry => entry.id);
          await refresh();
        },
      });
    },
  });

  const from = moving ?? "";
  const choices = ["", ...folders].filter(folder => folder !== parentOf(from) && folder !== from && !inside(from, folder)
    && (folder || "Workspace root").toLowerCase().includes(filter.trim().toLowerCase()));
  const count = deleting ? notes.filter(path => inside(deleting, path)).length : 0;
  const dialogs = <>
    <Modal open={!!moving} onClose={() => setMoving(null)} title={`Move ${folderName(from)}`} className="move-folder-dialog"
      footer={<button type="button" className="btn btn-ghost" onClick={() => setMoving(null)}>Cancel</button>}>
      <form className="form-stack" aria-label="Choose where the folder goes" onSubmit={event => {
        event.preventDefault();
        if (!move.isPending && choices.length === 1) move.mutate({ from, parent: choices[0]! });
      }}>
        <label>Find a folder<input type="search" autoComplete="off" value={filter} onChange={event => setFilter(event.target.value)} /></label>
        <div className="folder-picker" role="group" aria-label="Folders">
          {choices.map(folder => <button type="button" className="btn" key={folder} disabled={move.isPending}
            onClick={() => move.mutate({ from, parent: folder })}>{folder || "Workspace root"}</button>)}
          {!choices.length && <p className="muted">No matching folders.</p>}
        </div>
        {move.error ? <ErrorNote error={move.error} /> : null}
      </form>
    </Modal>
    <ConfirmDelete open={!!deleting} title={deleting ? `Delete ${folderName(deleting)}?` : "Delete folder"} action="Delete folder"
      busy={remove.isPending} error={remove.error} onConfirm={() => { if (deleting) remove.mutate(deleting); }} onClose={() => setDeleting(null)}>
      <p><strong>{deleting}</strong>{count ? ` and ${count === 1 ? "the note" : `the ${count} notes`} in it move to Recently deleted, where you can restore them for 30 days.`
        : " is empty, and goes."} You can undo it straight after.</p>
    </ConfirmDelete>
  </>;
  return {
    rename,
    askMove: (path: string) => { move.reset(); setFilter(""); setMoving(path); },
    askDelete: (path: string) => { remove.reset(); setDeleting(path); },
    dialogs,
  };
}
