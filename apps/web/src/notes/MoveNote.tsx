import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { api, notePathParam } from "../api";
import { ErrorNote } from "../components/ErrorNote";
import { drafts } from "./drafts";
import { notifyRelocated } from "./noteActions";

export function MoveNote({ workspaceId, path, revision, folders, dirty }: {
  workspaceId: string; path: string; revision: string; folders: string[]; dirty: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [filter, setFilter] = useState("");
  const [base, setBase] = useState(revision);
  const client = useQueryClient();
  const navigate = useNavigate();
  const parts = path.split("/");
  const filename = parts.pop()!;
  const current = parts.join("/");
  const choices = ["", ...folders].filter(f => f !== current && (f || "Workspace root").toLowerCase().includes(filter.trim().toLowerCase()));
  const move = useMutation({
    mutationFn: (folder: string) => {
      const to = folder ? folder + "/" + filename : filename;
      if (drafts.get(workspaceId, path) || drafts.get(workspaceId, to)) throw new Error("Save or discard the draft before moving.");
      return api.post<{ path: string }>("/notes/move", { workspaceId, path, revision: base, folder });
    },
    onSuccess: result => {
      dialog.current?.close();
      void client.invalidateQueries({ queryKey: ["notes"] });
      notifyRelocated(client, workspaceId, path, result.path, (url) => navigate(url, { replace: true }));
      navigate(notePathParam(result.path), { replace: true });
    },
  });
  return <>
    <button className="link-button" disabled={dirty} onClick={() => {
      move.reset(); setBase(revision); setFilter(""); dialog.current?.showModal();
    }}>Move note</button>
    <dialog className="folder-dialog" ref={dialog} aria-labelledby="move-title" onCancel={e => { if (move.isPending) e.preventDefault(); }}>
      <form onSubmit={e => { e.preventDefault(); if (!move.isPending && choices.length === 1) move.mutate(choices[0]!); }}>
        <h2 id="move-title">Move {filename}</h2>
        <label>Find a folder<input type="search" value={filter} onChange={e => setFilter(e.target.value)} /></label>
        <div className="folder-picker">
          {choices.map(folder => <button type="button" className="btn" key={folder} disabled={dirty || move.isPending}
            onClick={() => move.mutate(folder)}>{folder || "Workspace root"}</button>)}
          {!choices.length && <p className="muted">No matching folders.</p>}
        </div>
        {move.error && <ErrorNote error={move.error} />}
        <button type="button" className="btn" disabled={move.isPending} onClick={() => dialog.current?.close()}>Cancel</button>
      </form>
    </dialog>
  </>;
}
