import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { DescriptionDiff, NoteView } from "@nexus/schema";
import { api } from "../api";
import { ErrorNote } from "../components/ErrorNote";
import { drafts } from "./drafts";
import { notify } from "../shell/actionCards";

interface Version { revision: string; at: string; bytes: number; reason: string }
export function NoteHistory({ path, workspaceId, disabled }: { path: string; workspaceId: string; disabled: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false), [chosen, setChosen] = useState("");
  const client = useQueryClient();
  const endpoint = "/notes/history?path=" + encodeURIComponent(path);
  const list = useQuery({ queryKey: ["versions", workspaceId, path], enabled: open, queryFn: () => api.get<{ versions: Version[] }>(endpoint) });
  const version = chosen || list.data?.versions[0]?.revision || "";
  const compare = useQuery({ queryKey: ["version", workspaceId, path, version], enabled: open && !!version, staleTime: 0,
    queryFn: () => api.get<{ content: string; baseRevision: string; diff: DescriptionDiff }>(endpoint + "&version=" + encodeURIComponent(version)) });
  const restore = useMutation({ mutationFn: () => {
    if (!compare.data || disabled || drafts.get(workspaceId, path)) throw new Error("Resolve open edits before restoring.");
    return api.post<NoteView>("/notes/history/restore", { workspaceId, path, base: compare.data.baseRevision, version });
  }, onSuccess: note => {
    client.setQueryData(["note", path], note); void client.invalidateQueries({ queryKey: ["versions"] }); dialog.current?.close();
    // The version it replaced is kept in Version history, so this is undone from there.
    notify("Restored the earlier version. The text it replaced is in Version history.");
  } });
  return <>
    <button className="link-button" onClick={() => { setOpen(true); setChosen(""); restore.reset(); dialog.current?.showModal(); }}>Version history</button>
    <dialog className="folder-dialog history-dialog" ref={dialog} aria-label="Version history" onClose={() => setOpen(false)}>
      <h2>Version history</h2><p>{path}</p>
      {list.isPending && <p role="status">Loading versions…</p>}{list.error && <ErrorNote error={list.error} />}
      {list.data?.versions.length === 0 && <p>No earlier versions for this path.</p>}
      {!!list.data?.versions.length && <label>Saved version<select value={version} onChange={e => { setChosen(e.target.value); restore.reset(); }}>
        {list.data.versions.map(v => <option key={v.revision} value={v.revision}>{new Date(v.at).toLocaleString("en-GB")} · before {v.reason} · {v.bytes} bytes · {v.revision.slice(7, 15)}</option>)}
      </select></label>}
      {compare.error && <ErrorNote error={compare.error} />}
      {compare.data && version && <><h3>Changes since this version</h3>
        <pre className="file-source">{[...compare.data.diff.removed.map(s => "− " + s), ...compare.data.diff.added.map(s => "+ " + s)].join("\n") || "No line changes."}</pre>
        {compare.data.diff.truncated && <p>Showing a shortened diff.</p>}
        <details><summary>Version text</summary><pre className="file-source">{compare.data.content}</pre></details></>}
      {restore.error && <ErrorNote error={restore.error} />}
      <div className="folder-actions"><button className="btn" onClick={() => dialog.current?.close()}>Close</button>
        <button className="btn btn-primary" disabled={disabled || restore.isPending || !version || !compare.data || compare.isFetching} onClick={() => restore.mutate()}>Restore this version</button></div>
    </dialog>
  </>;
}
