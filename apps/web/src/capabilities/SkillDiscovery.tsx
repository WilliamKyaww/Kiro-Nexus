import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { GitSkillSource, InstalledSkill, SkillCatalogueEntry, SkillPreview } from "@nexus/schema";
import { api } from "../api";
import { ErrorNote } from "../components/ErrorNote";

export type InstalledSkillView = InstalledSkill & { modified: boolean };

function SourceDetails({ source, metadata, commit, digest }: Pick<InstalledSkill, "source" | "metadata" | "commit" | "digest">) {
  const url = `https://github.com/${encodeURIComponent(source.owner)}/${encodeURIComponent(source.repository)}/blob/${commit}/${source.path.split("/").map(encodeURIComponent).join("/")}`;
  return <><dl className="cap-meta">
    <dt>Source</dt><dd><a href={url} target="_blank" rel="noreferrer">{source.owner}/{source.repository}</a></dd>
    <dt>Author</dt><dd>{metadata.author ?? "Unknown"}</dd>
    <dt>Licence</dt><dd>{metadata.licence ?? "Unknown"}</dd>
    <dt>Version</dt><dd>{metadata.version ?? "Unspecified"}</dd>
    <dt>Revision</dt><dd><code>{commit}</code></dd>
    <dt>Digest</dt><dd><code>{digest}</code></dd>
    <dt>Tools requested</dt><dd>{metadata.tools.length ? metadata.tools.join(", ") : "None declared"}</dd>
  </dl>{metadata.licenceNotice ? <details><summary>Licence notice</summary><pre className="cap-skill-text">{metadata.licenceNotice}</pre></details> : null}</>;
}

function SkillDiff({ before, after }: { before: string; after: string }) {
  if (before === after) return <p>The Markdown is identical.</p>;
  const older = before.split(/\r?\n/), newer = after.split(/\r?\n/);
  let first = 0;
  let tail = 0;
  while (first < Math.min(older.length, newer.length) && older[first] === newer[first]) first++;
  while (tail < Math.min(older.length, newer.length) - first && older.at(-1 - tail) === newer.at(-1 - tail)) tail++;
  const changed = (lines: string[]) => lines.slice(first, lines.length - tail).join("\n");
  return <div className="cap-diff"><section><h4>Installed text</h4><pre className="cap-skill-text">{changed(older) || "No lines"}</pre></section>
    <section><h4>Proposed text</h4><pre className="cap-skill-text">{changed(newer) || "No lines"}</pre></section></div>;
}

function Preview({ preview, query, onSaved }: { preview: SkillPreview; query: string; onSaved: (item: InstalledSkill) => Promise<void> }) {
  const install = useMutation({ mutationFn: () => api.post<InstalledSkill>(`/skill-installs?${query}`, { previewId: preview.id, digest: preview.digest }), onSuccess: onSaved });
  const panel = useRef<HTMLElement>(null);
  useEffect(() => { panel.current?.focus(); }, [preview.id]);
  return <section className="cap-external" aria-label="Skill preview" tabIndex={-1} ref={panel}>
    <h3>{preview.metadata.name}</h3><p>{preview.metadata.description}</p>
    <SourceDetails {...preview} />
    {preview.optionalAssets ? <p>Other files are present. Nexus imports only this Markdown.</p> : null}
    {preview.previous?.modified ? <p className="notice">The local copy has changed. Its text is preserved.</p> : null}
    {preview.previous ? <SkillDiff before={preview.previous.content} after={preview.content} /> : <pre className="cap-skill-text">{preview.content}</pre>}
    <button type="button" className="btn btn-primary" disabled={install.isPending || preview.previous?.modified === true} onClick={() => install.mutate()}>
      {preview.previous ? "Apply update" : "Install disabled"}
    </button>
    {install.error ? <ErrorNote error={install.error} /> : null}
  </section>;
}

export function SkillDiscovery({ query, onSaved }: { query: string; onSaved: (item: InstalledSkill) => Promise<void> }) {
  const [search, setSearch] = useState("");
  const [repository, setRepository] = useState("");
  const [ref, setRef] = useState("main");
  const [path, setPath] = useState("");
  const catalogue = useQuery({ queryKey: ["skill-catalogue"], queryFn: () => api.get<{ entries: SkillCatalogueEntry[] }>("/skills/catalogue"), retry: false });
  const preview = useMutation({ mutationFn: (source: GitSkillSource) => api.post<SkillPreview>(`/skill-installs/preview?${query}`, source) });
  const [message, setMessage] = useState("");
  const results = catalogue.data?.entries.filter(item => `${item.title} ${item.description} ${item.source.owner}`.toLowerCase().includes(search.trim().toLowerCase())) ?? [];
  const manual = (event: FormEvent) => {
    event.preventDefault();
    const segments = repository.trim().split("/");
    if (segments.length !== 2 || !segments[0] || !segments[1]) { setMessage("Enter a public repository as owner/repository."); return; }
    setMessage("");
    preview.mutate({ owner: segments[0], repository: segments[1], ref: ref.trim(), path: path.trim() });
  };
  return <div className="cap-discovery">
    <section aria-label="Skill catalogue">
      <label className="cap-agent">Search catalogue<input className="input" type="search" value={search} onChange={event => setSearch(event.target.value)} /></label>
      {catalogue.isPending ? <p role="status">Loading catalogue…</p> : null}
      {catalogue.error ? <><ErrorNote error={catalogue.error} /><button className="btn" type="button" onClick={() => void catalogue.refetch()}>Retry discovery</button></> : null}
      {catalogue.isSuccess && !results.length ? <p>No catalogue skills match your search.</p> : null}
      {results.length ? <ul className="cap-operations">{results.map(item => <li key={item.id}>
        <div><h3>{item.title}</h3><p>{item.description}</p><p>{item.source.owner} · {item.licence}</p></div>
        <button className="btn btn-sm" type="button" disabled={preview.isPending} onClick={() => { setMessage(""); preview.mutate(item.source); }}>Preview {item.title}</button>
      </li>)}</ul> : null}
    </section>
    <form className="cap-git-form" onSubmit={manual}>
      <h2>Preview from GitHub</h2>
      <label>Repository<input className="input" required placeholder="owner/repository" value={repository} onChange={event => setRepository(event.target.value)} /></label>
      <label>Branch, tag or commit<input className="input" required value={ref} onChange={event => setRef(event.target.value)} /></label>
      <label>Path to SKILL.md<input className="input" required placeholder="skills/meeting-notes/SKILL.md" value={path} onChange={event => setPath(event.target.value)} /></label>
      <button className="btn" type="submit" disabled={preview.isPending}>Preview GitHub skill</button>
      {message ? <p className="error" role="alert">{message}</p> : null}
    </form>
    {preview.isPending ? <p role="status">Verifying source and revision…</p> : null}
    {preview.error ? <ErrorNote error={preview.error} /> : null}
    {preview.data ? <Preview key={preview.data.id} preview={preview.data} query={query} onSaved={onSaved} /> : null}
  </div>;
}

export function InstalledExternalSkill({ item, query, onSaved, onRemoved }: {
  item: InstalledSkillView; query: string; onSaved: (item: InstalledSkill) => Promise<void>; onRemoved: (preserved: boolean) => Promise<void>;
}) {
  const update = useMutation({ mutationFn: () => api.post<SkillPreview>(`/skill-installs/${item.id}/update-preview?${query}`, {}) });
  const remove = useMutation({ mutationFn: () => api.del<{ preserved: boolean }>(`/skill-installs/${item.id}?${query}`), onSuccess: result => onRemoved(result.preserved) });
  return <div className="cap-external">
    <SourceDetails {...item} />
    {item.modified ? <p className="notice">Locally edited or missing. Uninstall keeps any changed Markdown.</p> : null}
    <div className="row"><button className="btn btn-sm" type="button" disabled={update.isPending || remove.isPending} onClick={() => update.mutate()}>Preview update</button>
      <button className="btn btn-sm" type="button" disabled={remove.isPending || update.isPending} onClick={() => remove.mutate()}>Uninstall skill</button></div>
    {update.error || remove.error ? <ErrorNote error={update.error ?? remove.error} /> : null}
    {update.data ? <Preview key={update.data.id} preview={update.data} query={query} onSaved={async item => { update.reset(); await onSaved(item); }} /> : null}
  </div>;
}
