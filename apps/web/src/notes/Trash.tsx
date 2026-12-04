import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { api, notePathParam } from "../api";
import { ErrorNote } from "../components/ErrorNote";
import { drafts } from "./drafts";
import { Icon } from "../components/Icon";
import { Modal } from "../components/Modal";
import { notify } from "../shell/actionCards";
import { binNote, noteName, notifyBinned, refreshNotes } from "./noteActions";

export function TrashNote({ workspaceId, path, revision, disabled }: { workspaceId: string; path: string; revision: string; disabled: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [base, setBase] = useState(revision);
  const navigate = useNavigate();
  const client = useQueryClient();
  const trash = useMutation({
    mutationFn: () => {
      if (drafts.get(workspaceId, path)) throw new Error("Save or discard the draft first.");
      return api.post<{ id: string }>("/trash", { workspaceId, path, revision: base });
    },
    onSuccess: (entry) => {
      dialog.current?.close();
      void client.invalidateQueries({ queryKey: ["notes"] });
      void client.invalidateQueries({ queryKey: ["trash"] });
      notifyBinned(client, workspaceId, path, "trash", entry.id);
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
const DAY = 86_400_000;

/**
 * Recently deleted and the archive (Will, 2 December), each a list behind an icon in the file
 * toolbar. A deleted note stays 30 days, then is forgotten; "Delete now" forgets it at once,
 * after asking. An archived note stays until it is restored.
 */
export function TrashList({ workspaceId, bin = "trash" }: { workspaceId: string; bin?: "trash" | "archive" }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null);
  const navigate = useNavigate();
  const client = useQueryClient();
  const title = bin === "trash" ? "Recently deleted" : "Archive";
  const list = useQuery({ queryKey: [bin, workspaceId], enabled: open, queryFn: () => api.get<{ entries: TrashEntry[]; keepDays?: number }>(`/${bin}`) });
  const restore = useMutation({
    mutationFn: (entry: TrashEntry) => {
      if (drafts.get(workspaceId, entry.path)) throw new Error("A draft still uses this path. Resolve it before restoring.");
      return api.post<{ path: string }>(`/${bin}/restore`, { workspaceId, id: entry.id });
    },
    onSuccess: (result, entry) => {
      dialog.current?.close();
      void client.invalidateQueries({ queryKey: [bin] });
      void refreshNotes(client);
      // Undo sends it back where it came from (DEC-131).
      let again = entry.id;
      notify(`Restored “${noteName(result.path)}”`, {
        undo: async () => { again = await binNote(workspaceId, result.path, bin); await Promise.all([refreshNotes(client), client.invalidateQueries({ queryKey: [bin] })]); },
        redo: async () => { await api.post(`/${bin}/restore`, { workspaceId, id: again }); await Promise.all([refreshNotes(client), client.invalidateQueries({ queryKey: [bin] })]); },
      });
      navigate(notePathParam(result.path));
    },
  });
  const purge = useMutation({
    mutationFn: (entry: TrashEntry) => api.post<{ path: string }>("/trash/purge", { workspaceId, id: entry.id }),
    onSuccess: (_, entry) => { setConfirming(null); void client.invalidateQueries({ queryKey: ["trash"] }); notify(`Deleted “${noteName(entry.path)}” for good`); },
  });
  const keep = list.data?.keepDays ?? 30;
  const left = (entry: TrashEntry) => Math.max(1, Math.ceil((Date.parse(entry.deletedAt) + keep * DAY - Date.now()) / DAY));
  return <>
    <button type="button" className="note-icon" aria-label={title} title={title} disabled={workspaceId === "none"} onClick={() => {
      restore.reset(); purge.reset(); setConfirming(null); setOpen(true); dialog.current?.showModal();
    }}><Icon name={bin === "trash" ? "trash" : "archive"} /></button>
    <dialog ref={dialog} className="folder-dialog bin-dialog" aria-labelledby={`${bin}-list-title`} onClose={() => setOpen(false)}>
      <h2 id={`${bin}-list-title`}>{title}</h2>
      <p className="bin-lede">{bin === "trash" ? `Deleted notes stay here for ${keep} days, then are gone for good.` : "Archived notes are out of the file list, search and graph, and stay here until you restore them."}</p>
      {list.isPending && <p role="status">Loading…</p>}
      {list.error && <ErrorNote error={list.error} />}
      {list.data?.entries.length === 0 && <p className="bin-empty">{bin === "trash" ? "Nothing was deleted recently." : "The archive is empty."}</p>}
      {list.data?.entries.length ? <ul className="bin-list">{list.data.entries.map(entry => <li className="trash-entry" key={entry.id}>
        <span className="bin-main"><span className="bin-path">{entry.path}</span>
          <small>{bin === "trash" ? `${left(entry)} day${left(entry) === 1 ? "" : "s"} left` : `Archived ${new Date(entry.deletedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`}</small></span>
        {confirming === entry.id ? <>
          <button className="btn btn-sm btn-danger" disabled={purge.isPending} onClick={() => purge.mutate(entry)}>Delete for good</button>
          <button className="btn btn-sm btn-ghost" onClick={() => setConfirming(null)}>Keep</button>
        </> : <>
          <button className="btn btn-sm" disabled={restore.isPending} aria-label={`Restore ${entry.path}`} onClick={() => restore.mutate(entry)}>Restore</button>
          {bin === "trash" ? <button className="btn btn-sm btn-ghost" aria-label={`Delete ${entry.path} now`} onClick={() => setConfirming(entry.id)}>Delete now</button> : null}
        </>}
      </li>)}</ul> : null}
      {restore.error && <ErrorNote error={restore.error} />}
      {purge.error && <ErrorNote error={purge.error} />}
      <div className="folder-actions"><button className="btn" disabled={restore.isPending} onClick={() => dialog.current?.close()}>Close</button></div>
    </dialog>
  </>;
}

/**
 * Delete or archive a note from the file list's right-click menu (Will, 2 December). Delete asks
 * first and moves the note to Recently deleted; Archive moves it to the archive at once. Both
 * refuse an unsaved draft and a note with a change awaiting review (the server checks that).
 */
export function useNoteBins(workspaceId: string, current: string | null) {
  const navigate = useNavigate();
  const client = useQueryClient();
  const [asking, setAsking] = useState<string | null>(null);
  const move = useMutation({
    mutationFn: async ({ path, bin }: { path: string; bin: "trash" | "archive" }) => ({ path, bin, id: await binNote(workspaceId, path, bin) }),
    // A corner card says so, with Undo (DEC-131); it replaced the line under the tree.
    onSuccess: ({ path, bin, id }) => {
      setAsking(null);
      void client.invalidateQueries({ queryKey: [bin] });
      void refreshNotes(client);
      notifyBinned(client, workspaceId, path, bin, id);
      if (path === current) navigate("/notes", { replace: true });
    },
    onError: (e, { bin }) => { if (bin === "archive") notify(e instanceof Error ? e.message : "That did not work.", { tone: "error" }); },
  });
  const confirmDialog = (
    <Modal open={!!asking} onClose={() => { setAsking(null); move.reset(); }} title={asking ? `Delete ${asking.split("/").pop()!.replace(/.md$/i, "")}?` : "Delete note"} className="danger-dialog"
      footer={<>
        <button type="button" className="btn btn-ghost" onClick={() => { setAsking(null); move.reset(); }}>Cancel</button>
        <button type="button" className="btn btn-danger" disabled={move.isPending} onClick={() => asking && move.mutate({ path: asking, bin: "trash" })}>Delete</button>
      </>}>
      <p><strong>{asking}</strong> moves to Recently deleted, where you can restore it for 30 days.</p>
      {move.error ? <ErrorNote error={move.error} /> : null}
    </Modal>
  );
  return { askDelete: (path: string) => { move.reset(); setAsking(path); }, archive: (path: string) => move.mutate({ path, bin: "archive" }), confirmDialog };
}
