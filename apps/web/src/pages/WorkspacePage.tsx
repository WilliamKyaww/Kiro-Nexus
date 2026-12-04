import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Navigate, useLocation, useNavigate } from "react-router";
import type { WorkspaceView } from "@nexus/schema";
import { api } from "../api";
import { examplePath } from "../format";
import { ErrorNote } from "../components/ErrorNote";
import { Icon } from "../components/Icon";
import { wantsFirstField } from "../shell/pages";
import { exactTime, relativeTime, useNow } from "../shell/time";
import "../shell/shell.css";
import { FolderBrowser } from "../shell/OpenFolderDialog";
import { MANAGE_WORKSPACES, folderName } from "../shell/WorkspaceMenu";
import { Modal } from "../components/Modal";
import { notify } from "../shell/actionCards";

/** The old Workspace page's address, and every link to it, open Settings' Workspace (DEC-130). */
export function WorkspaceRedirect() {
  const location = useLocation();
  return <Navigate to={MANAGE_WORKSPACES} replace state={location.state} />;
}

/**
 * Settings' Workspace (Will, 4 December 2026, DEC-130): the open workspace's name, folder and
 * time zone, then Open a folder, Try the sample and Recent, in Settings' groups. It replaced the
 * separate Workspace page, whose address now leads here.
 */
export function WorkspaceSettings() {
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
  const done = async (path: string) => {
    await client.invalidateQueries({ queryKey: ["workspace"] });
    void client.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "workspace" });
    notify(`Opened “${folderName(path)}”`);
    navigate("/notes");
  };
  const open = useMutation({ mutationFn: (p: string) => api.post("/workspace/open", { path: p }), onSuccess: (_, p) => done(p) });
  const sample = useMutation({ mutationFn: (p: string) => api.post("/workspace/sample", { targetPath: p }), onSuccess: (_, p) => done(p) });
  // Remove from the list (Will, 3 December, DEC-122): only the list changes; the folder stays.
  // A corner card says so, with Undo, which puts it back in its place (DEC-131).
  const forget = useMutation({
    mutationFn: (p: string) => api.post("/workspace/forget", { path: p }),
    onSuccess: async (_, p) => {
      const entry = workspace.data?.recent.find((r) => r.path === p);
      const refresh = () => client.invalidateQueries({ queryKey: ["workspace"] });
      await refresh();
      notify(`Removed “${folderName(p)}” from the list. The folder is still on disk.`, entry ? {
        undo: async () => { await api.post("/workspace/remember", entry); await refresh(); },
        redo: async () => { await api.post("/workspace/forget", { path: p }); await refresh(); },
      } : {});
    },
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
  // An unavailable section lands here with focus in the first field (Requirements 1.2 and
  // 13.2). Each arrival is a new location, so a second one focuses again.
  const firstField = useRef<HTMLInputElement>(null);
  useEffect(() => { if (wantsFirstField(location.state)) firstField.current?.focus(); }, [location.key, location.state]);

  return (
    <div className="workspace-view">
      <section className="set-group" aria-labelledby="settings-workspace-h" id="settings-workspace">
        <h2 id="settings-workspace-h">Workspace</h2>
        {ws ? (
          <dl className="set-list">
            <div><dt>Name</dt><dd>{ws.name}</dd></div>
            <div><dt>Folder</dt><dd><code>{ws.root}</code></dd></div>
            <div><dt>Time zone</dt><dd>{ws.timeZone}</dd></div>
          </dl>
        ) : <p className="set-intro">No workspace is open. Choose a folder to keep your notes and projects in.</p>}
        {workspace.data?.openError ? <p className="error" role="alert">{workspace.data.openError.message}</p> : null}
      </section>

      <section className="set-group" aria-labelledby="ws-open-h">
        <form className="ws-form" onSubmit={(e: FormEvent) => { e.preventDefault(); open.mutate(path.trim()); }} aria-label="Open a folder">
          <h2 id="ws-open-h">Open a folder</h2>
          <label>Folder path<input ref={firstField} value={path} onChange={(e) => setPath(e.target.value)} placeholder={examplePath("Nexus")} required /></label>
          <p className="set-hint">Nexus stores notes as .md files and project data in a .nexus folder inside it.</p>
          <div className="ws-actions">
            <button type="button" className="btn" onClick={() => void browse()}><Icon name="folder" />Browse</button>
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
          <label>New folder for a copy of the fictional sample<input value={sampleValue} onChange={(e) => setSamplePath(e.target.value)} placeholder={examplePath("Nexus sample")} required className="ws-path-field" size={Math.min(60, Math.max(30, sampleValue.length + 2))} /></label>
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
                {ws?.root !== r.path ? <button type="button" className="icon-btn is-delete ws-forget" aria-label={`Remove ${r.path} from the list`}
                  data-tip="Remove from the list. The folder stays on disk." disabled={forget.isPending} onClick={() => forget.mutate(r.path)}><Icon name="trash" /></button> : null}
              </li>
            ))}
          </ul>
          {forget.error ? <ErrorNote error={forget.error} /> : null}
        </section>
      ) : null}
    </div>
  );
}
