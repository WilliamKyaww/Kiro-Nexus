import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router";
import type { WorkspaceView } from "@nexus/schema";
import { api } from "../api";
import { ErrorNote } from "../components/ErrorNote";
import { wantsFirstField } from "../shell/pages";
import "../shell/shell.css";

export function WorkspacePage() {
  const client = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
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
  const ws = workspace.data?.workspace;
  const browse = async () => {
    const picked = await window.nexusNative?.pickWorkspaceFolder();
    if (picked) setPath(picked);
  };
  // An unavailable section, or "Open another folder…", lands here with focus in the first field
  // (Requirements 1.2 and 13.2). Each arrival is a new location, so a second one focuses again.
  const firstField = useRef<HTMLInputElement>(null);
  useEffect(() => { if (wantsFirstField(location.state)) firstField.current?.focus(); }, [location.key, location.state]);

  return (
    <section className="page" aria-labelledby="ws-h">
      <h1 id="ws-h">Workspace</h1>
      {ws ? <p>Open now: <strong>{ws.name}</strong> <span className="muted">({ws.root})</span></p> : <p>No workspace is open. Choose a folder to keep your notes and projects in.</p>}
      {workspace.data?.openError ? <p className="error" role="alert">{workspace.data.openError.message}</p> : null}

      <form className="inline-form" onSubmit={(e: FormEvent) => { e.preventDefault(); open.mutate(path.trim()); }} aria-label="Open a folder">
        <h2>Open a folder</h2>
        <label>Folder path<input ref={firstField} value={path} onChange={(e) => setPath(e.target.value)} placeholder="C:\Users\you\Documents\Nexus" required /></label>
        {window.nexusNative ? <button type="button" onClick={() => void browse()}>Browse…</button> : null}
        <button type="submit" disabled={open.isPending}>Open</button>
        <p className="muted">Nexus stores notes as .md files and project data in a .nexus folder inside it.</p>
        {open.error ? <ErrorNote error={open.error} /> : null}
      </form>

      <form className="inline-form" onSubmit={(e: FormEvent) => { e.preventDefault(); sample.mutate(sampleValue.trim()); }} aria-label="Copy the sample workspace">
        <h2>Try the sample</h2>
        <label>New folder for a copy of the fictional sample<input value={sampleValue} onChange={(e) => setSamplePath(e.target.value)} placeholder="C:\Users\you\Documents\Nexus sample" required className="ws-path-field" size={Math.min(60, Math.max(30, sampleValue.length + 2))} /></label>
        <button type="submit" disabled={sample.isPending}>Copy and open</button>
        {sample.error ? <ErrorNote error={sample.error} /> : null}
      </form>

      {workspace.data?.recent.length ? (
        <>
          <h2>Recent</h2>
          <ul className="plain">
            {workspace.data.recent.map((r) => (
              <li key={r.path}><button type="button" className="link-button" onClick={() => open.mutate(r.path)}>{r.path}</button></li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}
