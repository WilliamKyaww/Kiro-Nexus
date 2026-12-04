import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { api, notePathParam } from "../api";
import { ErrorNote } from "../components/ErrorNote";
import { drafts } from "./drafts";
import { notify } from "../shell/actionCards";
import { noteName } from "./noteActions";

interface Preview { id: string; from: string; to: string; appended: string; merged: string; backlinks: string[]; records: string[]; files: string[] }
export function MergeNote({ workspaceId, path, notes, disabled }: { workspaceId: string; path: string; notes: string[]; disabled: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [target, setTarget] = useState(""), [plan, setPlan] = useState<Preview | null>(null);
  const client = useQueryClient(), navigate = useNavigate();
  const checkDrafts = (paths: string[]) => {
    const dirty = paths.find(p => drafts.get(workspaceId, p));
    if (dirty) throw new Error("Save or discard the draft in " + dirty + " before merging.");
  };
  const preview = useMutation({ mutationFn: async () => {
    checkDrafts([path, target]);
    const result = await api.post<Preview>("/notes/merge/preview", { workspaceId, from: path, to: target });
    checkDrafts(result.files); return result;
  }, onSuccess: setPlan });
  const confirm = useMutation({ mutationFn: async (result: Preview) => {
    checkDrafts([path, ...result.files]);
    return api.post<{ path: string }>("/notes/merge/confirm", { workspaceId, id: result.id });
  }, onSuccess: async result => {
    await Promise.all([["notes"], ["note", result.path], ["backlinks"], ["graph"], ["versions"], ["trash"]].map(queryKey => client.invalidateQueries({ queryKey })));
    dialog.current?.close(); navigate(notePathParam(result.path), { replace: true });
    notify(`Merged “${noteName(path)}” into “${noteName(result.path)}”. The source is in Recently deleted.`);
  } });
  const busy = confirm.isPending || preview.isPending;
  return <>
    <button className="link-button" disabled={disabled || notes.length < 2} onClick={() => {
      setTarget(""); setPlan(null); preview.reset(); confirm.reset(); dialog.current?.showModal();
    }}>Merge note</button>
    <dialog ref={dialog} aria-label="Merge notes" className="folder-dialog history-dialog" onCancel={e => { if (busy) e.preventDefault(); }}>
      <h2>Merge notes</h2><p>Source: {path}</p>
      <label>Destination note<select value={target} disabled={busy} onChange={e => { setTarget(e.target.value); setPlan(null); }}>
        <option value="">Choose a note</option>{notes.filter(p => p !== path).map(p => <option key={p}>{p}</option>)}
      </select></label>
      {plan && <section aria-label="Merge preview">
        <p>{plan.from} will move to trash. The previous version of {plan.to} will be available in Version history.</p>
        <h3>Links to update</h3>{plan.backlinks.length || plan.records.length ? <ul>
          {[...plan.backlinks, ...plan.records].map((label, i) => <li key={i}>{label}</li>)}</ul> : <p>No references need changing.</p>}
        <details><summary>Text to append</summary><pre className="file-source">{plan.appended}</pre></details>
        <details><summary>Result in destination</summary><pre className="file-source">{plan.merged}</pre></details>
      </section>}
      {preview.error && <ErrorNote error={preview.error} />}{confirm.error && <ErrorNote error={confirm.error} />}
      <div className="folder-actions"><button className="btn" disabled={busy} onClick={() => dialog.current?.close()}>Cancel</button>
        <button className="btn" disabled={busy || !target || disabled} onClick={() => { confirm.reset(); setPlan(null); preview.mutate(); }}>Preview merge</button>
        {plan && <button className="btn btn-primary" disabled={busy || disabled} onClick={() => confirm.mutate(plan)}>Confirm merge</button>}</div>
    </dialog>
  </>;
}
