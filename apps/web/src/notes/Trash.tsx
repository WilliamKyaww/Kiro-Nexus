import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { api, notePathParam } from "../api";
import { ErrorNote } from "../components/ErrorNote";
import { drafts } from "./drafts";
import { Icon } from "../components/Icon";

export function TrashNote({ workspaceId, path, revision, disabled }: { workspaceId: string; path: string; revision: string; disabled: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [base, setBase] = useState(revision);
  const navigate = useNavigate();
  const client = useQueryClient();
  const trash = useMutation({
    mutationFn: () => {
      if (drafts.get(workspaceId, path)) throw new Error("Save or discard the draft first.");
      return api.post("/trash", { workspaceId, path, revision: base });
    },
    onSuccess: () => {
      dialog.current?.close();
      void client.invalidateQueries({ queryKey: ["notes"] });
      void client.invalidateQueries({ queryKey: ["trash"] });
      navigate("/notes", { replace: true });
    },
  });
  return <>
    <button className="link-button" disabled={disabled} onClick={() => { trash.reset(); setBase(revision); dialog.current?.showModal(); }}>Move to trash</button>
    <dialog ref={dialog} className="folder-dialog" aria-labelledby="trash-confirm-title" onCancel={e => { if (trash.isPending) e.preventDefault(); }}>
      <h2 id="trash-confirm-title">Move to trash?</h2>
      <p>{path} will leave the note tree. You can restore it from Trash.</p>
      {trash.error && <ErrorNote error={trash.error} />}
      <div className="folder-actions">
        <button className="btn" disabled={trash.isPending} onClick={() => dialog.current?.close()}>Cancel</button>
        <button className="btn" disabled={disabled || trash.isPending} onClick={() => trash.mutate()}>Move to trash</button>
      </div>
    </dialog>
  </>;
}

interface TrashEntry { id: string; path: string; deletedAt: string }
export function TrashList({ workspaceId }: { workspaceId: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const client = useQueryClient();
  const list = useQuery({ queryKey: ["trash", workspaceId], enabled: open, queryFn: () => api.get<{ entries: TrashEntry[] }>("/trash") });
  const restore = useMutation({
    mutationFn: (entry: TrashEntry) => {
      if (drafts.get(workspaceId, entry.path)) throw new Error("A draft still uses this path. Resolve it before restoring.");
      return api.post<{ path: string }>("/trash/restore", { workspaceId, id: entry.id });
    },
    onSuccess: result => {
      dialog.current?.close();
      void client.invalidateQueries({ queryKey: ["trash"] });
      void client.invalidateQueries({ queryKey: ["notes"] });
      navigate(notePathParam(result.path));
    },
  });
  return <>
    <button type="button" className="note-icon" aria-label="Trash" title="Trash" disabled={workspaceId === "none"} onClick={() => {
      restore.reset(); setOpen(true); dialog.current?.showModal();
    }}><Icon name="trash" /></button>
    <dialog ref={dialog} className="folder-dialog" aria-labelledby="trash-list-title" onClose={() => setOpen(false)}>
      <h2 id="trash-list-title">Trash</h2>
      {list.isPending && <p role="status">Loading trash…</p>}
      {list.error && <ErrorNote error={list.error} />}
      {list.data?.entries.length === 0 && <p>The trash is empty.</p>}
      {list.data?.entries.map(entry => <div className="trash-entry" key={entry.id}>
        <span>{entry.path}</span><small>{new Date(entry.deletedAt).toLocaleString("en-GB")}</small>
        <button className="btn" disabled={restore.isPending} aria-label={`Restore ${entry.path}`} onClick={() => restore.mutate(entry)}>Restore</button>
      </div>)}
      {restore.error && <ErrorNote error={restore.error} />}
      <button className="btn" disabled={restore.isPending} onClick={() => dialog.current?.close()}>Close</button>
    </dialog>
  </>;
}
