import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router";
import type { WorkspaceView } from "@nexus/schema";
import { api } from "../api";
import { ErrorNote } from "../components/ErrorNote";
import { Icon } from "../components/Icon";
import { wantsFirstField } from "../shell/pages";
import { exactTime, relativeTime, useNow } from "../shell/time";
import "../shell/shell.css";
import { FolderBrowser } from "../shell/OpenFolderDialog";
import { folderName } from "../shell/WorkspaceMenu";
import { Modal } from "../components/Modal";

/** Open a folder, copy the sample or reopen a recent one, in Settings-like groups (UI port, stream E). */
export function WorkspacePage() {
  const client = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const now = useNow();
  const workspace = useQuery({ queryKey: ["workspace"], queryFn: () => api.get<WorkspaceView>("/workspace") });
  const [path, setPath] = useState("");
  // Starts as the service's suggestion, a free folder in Documents, until the user edits it
  // (wireframe features, Requirement 1.4).
  const [samplePath, setSamplePath] = useState<string | null>(null);
  const sampleValue = samplePath ?? workspace.data?.suggestedSamplePath ?? "";
  // The shell sends every page that needs a workspace back here until it knows one is open, so
  // wait for the workspace to be read again before leaving (found by wf-shell.spec.ts).
  const done = async () => {
    await client.invalidateQueries({ queryKey: ["workspace"] });
    void client.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "workspace" });
    navigate("/notes");
  };
  const open = useMutation({ mutationFn: (p: string) => api.post("/workspace/open", { path: p }), onSuccess: done });
  const sample = useMutation({ mutationFn: (p: string) => api.post("/workspace/sample", { targetPath: p }), onSuccess: done });
  // Remove from the list (Will, 3 December, DEC-122): only the list changes; the folder stays.
  const [removed, setRemoved] = useState<string | null>(null);
  const forget = useMutation({
    mutationFn: (p: string) => api.post("/workspace/forget", { path: p }),
    onSuccess: async (_, p) => { setRemoved(folderName(p)); await client.invalidateQueries({ queryKey: ["workspace"] }); },
  });
  const ws = workspace.data?.workspace;
  // Browse: the system's folder picker on the desktop; in a browser tab, Nexus's own folder
  // browser, since a page cannot learn a picked folder's path (DEC-054).
  const [browsing, setBrowsing] = useState(false);
  const browse = async () => {
    if (!window.nexusNative) { setBrowsing(true); return; }
    const picked = await window.nexusNative.pickWorkspaceFolder();
    if (picked) setPath(picked);
  };
  // An unavailable section, or "Open another folder…", lands here with focus in the first field
  // (Requirements 1.2 and 13.2). Each arrival is a new location, so a second one focuses again.
  const firstField = useRef<HTMLInputElement>(null);
  useEffect(() => { if (wantsFirstField(location.state)) firstField.current?.focus(); }, [location.key, location.state]);

  return (
    <section className="page set-view workspace-view" aria-labelledby="ws-h">
      <header className="view-head">
        <div>
          <h1 id="ws-h">Workspace</h1>
          {ws
            ? <p className="sub">Open now: <strong>{ws.name}</strong> <span className="ws-root">({ws.root})</span></p>
            : <p className="sub">No workspace is open. Choose a folder to keep your notes and projects in.</p>}
        </div>
      </header>
      {workspace.data?.openError ? <p className="error" role="alert">{workspace.data.openError.message}</p> : null}

      <section className="set-group" aria-labelledby="ws-open-h">
        <form className="ws-form" onSubmit={(e: FormEvent) => { e.preventDefault(); open.mutate(path.trim()); }} aria-label="Open a folder">
          <h2 id="ws-open-h">Open a folder</h2>
          <label>Folder path<input ref={firstField} value={path} onChange={(e) => setPath(e.target.value)} placeholder="C:\Users\you\Documents\Nexus" required /></label>
          <p className="set-hint">Nexus stores notes as .md files and project data in a .nexus folder inside it.</p>
          <div className="ws-actions">
            <button type="button" className="btn" onClick={() => void browse()}><Icon name="folder" />Browse…</button>
            <button type="submit" className="btn btn-primary" disabled={open.isPending}>Open</button>
          </div>
          {open.error ? <ErrorNote error={open.error} /> : null}
        </form>
      </section>

      <Modal open={browsing} onClose={() => setBrowsing(false)} title="Choose a folder" className="open-folder-dialog">
        <FolderBrowser start={ws?.root ?? null} onPick={(p) => { setPath(p); setBrowsing(false); }} />
      </Modal>

      <section className="set-group" aria-labelledby="ws-sample-h">
        <form className="ws-form" onSubmit={(e: FormEvent) => { e.preventDefault(); sample.mutate(sampleValue.trim()); }} aria-label="Copy the sample workspace">
          <h2 id="ws-sample-h">Try the sample</h2>
          <label>New folder for a copy of the fictional sample<input value={sampleValue} onChange={(e) => setSamplePath(e.target.value)} placeholder="C:\Users\you\Documents\Nexus sample" required className="ws-path-field" size={Math.min(60, Math.max(30, sampleValue.length + 2))} /></label>
          <div className="ws-actions">
            <button type="submit" className="btn btn-primary" disabled={sample.isPending}>Copy and open</button>
          </div>
          {sample.error ? <ErrorNote error={sample.error} /> : null}
        </form>
      </section>

      {workspace.data?.recent.length ? (
        <section className="set-group" aria-labelledby="ws-recent-h">
          <h2 id="ws-recent-h">Recent</h2>
          <ul className="rows-boxed ws-recent" aria-label="Recent workspaces">
            {workspace.data.recent.map((r) => (
              <li key={r.path}>
                <button type="button" className="row" onClick={() => open.mutate(r.path)}>
                  <Icon name="folder" className="row-icon" />
                  <span className="row-main">
                    <span className="ws-recent-path">{r.path}</span>
                    <small>Opened <time dateTime={r.openedAt} title={exactTime(r.openedAt)}>{relativeTime(r.openedAt, now)}</time></small>
                  </span>
                  {ws?.root === r.path ? <span className="row-meta">Open now</span> : <Icon name="chevron-right" className="row-go" />}
                </button>
                {ws?.root !== r.path ? <button type="button" className="icon-btn ws-forget" aria-label={`Remove ${r.path} from the list`}
                  data-tip="Remove from the list. The folder stays on disk." disabled={forget.isPending} onClick={() => forget.mutate(r.path)}><Icon name="x" /></button> : null}
              </li>
            ))}
          </ul>
          {removed ? <p className="set-hint" role="status">Removed {removed} from the list. The folder is still on disk, and Open a folder brings it back.</p> : null}
          {forget.error ? <ErrorNote error={forget.error} /> : null}
        </section>
      ) : null}
    </section>
  );
}
