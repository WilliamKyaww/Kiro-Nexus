// "Open folder as workspace" (Will, 2 December; DEC-054), as Manuscript's "Open folder as vault":
// choose a folder, or type its path, then open it where it is. On the desktop, Choose a folder
// is the system's folder picker. In a browser tab, which cannot learn a picked folder's path, it
// opens a small folder browser fed by the service: the usual places, then one folder's subfolders.
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { api } from "../api";
import { examplePath } from "../format";
import { ErrorNote } from "../components/ErrorNote";
import { Icon } from "../components/Icon";
import { Modal } from "../components/Modal";

interface FolderEntry { name: string; path: string; kind: "nexus" | "obsidian" | null }
interface FolderListing { path: string | null; parent: string | null; folders: FolderEntry[]; places: Array<{ label: string; path: string }>; truncated: boolean }

/** The folder browser on its own: places, the current folder with Up, and its subfolders. */
export function FolderBrowser({ start, onPick }: { start: string | null; onPick: (path: string) => void }) {
  const [at, setAt] = useState<string | null>(start);
  const listing = useQuery({ queryKey: ["folders", at ?? ""], queryFn: () => api.get<FolderListing>(`/folders${at ? `?path=${encodeURIComponent(at)}` : ""}`) });
  const data = listing.data;
  return (
    <div className="folder-browser">
      <div className="fb-places" role="group" aria-label="Places">
        {(data?.places ?? []).map((p) => (
          <button key={p.path} type="button" className={`fchip${at === p.path ? " is-on" : ""}`} onClick={() => setAt(p.path)}>{p.label}</button>
        ))}
      </div>
      {at ? (
        <div className="fb-here">
          <button type="button" className="icon-btn" aria-label="Up one folder" disabled={!data?.parent} onClick={() => data?.parent && setAt(data.parent)}><Icon name="chevron-left" /></button>
          <span className="fb-path" title={data?.path ?? at}>{data?.path ?? at}</span>
          <button type="button" className="btn btn-primary btn-sm" disabled={!data?.path} onClick={() => data?.path && onPick(data.path)}>Use this folder</button>
        </div>
      ) : <p className="fb-hint">Start from a place above.</p>}
      {listing.error ? <ErrorNote error={listing.error} /> : null}
      {at && data?.path ? (
        <ul className="fb-list" aria-label={`Folders in ${data.path}`}>
          {data.folders.length === 0 ? <li className="fb-empty">No folders here.</li> : null}
          {data.folders.map((f) => (
            <li key={f.path}>
              <button type="button" onClick={() => setAt(f.path)} onDoubleClick={() => onPick(f.path)} title={f.path}>
                <Icon name="folder" /><span className="fb-name">{f.name}</span>
                {f.kind ? <span className={`fb-kind fb-${f.kind}`}>{f.kind === "nexus" ? "Nexus workspace" : "Obsidian vault"}</span> : null}
                <Icon name="chevron-right" className="fb-go" />
              </button>
            </li>
          ))}
          {data.truncated ? <li className="fb-empty">Showing the first 500 folders.</li> : null}
        </ul>
      ) : null}
    </div>
  );
}

export function OpenFolderDialog({ open, onClose, initialPath }: { open: boolean; onClose: () => void; initialPath?: string | null }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const [path, setPath] = useState("");
  const [browsing, setBrowsing] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const openFolder = useMutation({
    mutationFn: (p: string) => api.post("/workspace/open", { path: p }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["workspace"] });
      void client.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "workspace" });
      onClose();
      navigate("/");
    },
  });
  const { reset } = openFolder;
  useEffect(() => { if (open) { setPath(""); setBrowsing(false); reset(); requestAnimationFrame(() => field.current?.focus()); } }, [open, reset]);
  const choose = async () => {
    if (window.nexusNative) {
      const picked = await window.nexusNative.pickWorkspaceFolder();
      if (picked) setPath(picked);
      return;
    }
    setBrowsing((b) => !b);
  };
  const submit = (e: FormEvent) => { e.preventDefault(); if (path.trim()) openFolder.mutate(path.trim()); };
  return (
    <Modal open={open} onClose={onClose} title="Open folder as workspace" className="open-folder-dialog"
      footer={<>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button type="submit" form="open-folder-form" className="btn btn-primary" disabled={!path.trim() || openFolder.isPending}>{openFolder.isPending ? "Opening" : "Open"}</button>
      </>}>
      <form id="open-folder-form" className="open-folder" onSubmit={submit} aria-label="Open folder as workspace">
        <p className="open-folder-lede">A workspace is a folder of Markdown notes, opened where it is. Obsidian vaults work as they are; Nexus adds a <code>.nexus</code> folder for its projects.</p>
        <button type="button" className="btn open-folder-choose" aria-expanded={window.nexusNative ? undefined : browsing} onClick={() => void choose()}><Icon name="folder" />Choose a folder</button>
        {browsing ? <FolderBrowser start={initialPath ?? null} onPick={(p) => { setPath(p); setBrowsing(false); }} /> : null}
        <label className="open-folder-path">Or type its path
          <input ref={field} value={path} onChange={(e) => setPath(e.target.value)} placeholder={examplePath("Notes")} spellCheck={false} autoComplete="off" />
        </label>
        {openFolder.error ? <ErrorNote error={openFolder.error} /> : null}
      </form>
    </Modal>
  );
}
