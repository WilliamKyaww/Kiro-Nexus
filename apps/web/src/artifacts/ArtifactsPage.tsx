import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ArtifactId, MEDIA_PREVIEW_BYTES, TEXT_PREVIEW_BYTES, type AddArtifact, type ArtifactEntry } from "@nexus/schema";
import { api } from "../api";
import { ConfirmDelete } from "../components/ConfirmDelete";
import { ErrorNote } from "../components/ErrorNote";
import { Icon } from "../components/Icon";
import { TextFilePreview } from "../notes/TextFilePreview";
import "./artifacts.css";
import { notify } from "../shell/actionCards";

const PdfPreview = lazy(() => import("../notes/PdfPreview"));
const originName = { generated: "Generated report", workspace: "Workspace file", link: "HTTPS link" };
const textTypes = ["csv", "txt", "json", "html", "htm", "py", "ts", "css"];

function Detail({ item, query, onRemoved }: { item: ArtifactEntry; query: string; onRemoved: () => Promise<void> }) {
  const client = useQueryClient();
  const endpoint = `/artifacts/${item.id}`;
  const availability = useQuery({ queryKey: ["artefact-availability", item.id, query], queryFn: () => api.get<{ status: "available" | "changed" | "missing" }>(`${endpoint}/availability?${query}`), retry: false });
  const extension = item.location.type === "file" ? item.location.extension : item.location.type === "managed" ? "md" : "";
  const tooLarge = (item.bytes ?? 0) > (extension === "pdf" ? MEDIA_PREVIEW_BYTES : TEXT_PREVIEW_BYTES);
  const available = availability.data?.status === "available";
  const content = useQuery({ queryKey: ["artefact-content", item.id, query], enabled: available && !tooLarge && (extension === "md" || textTypes.includes(extension)),
    queryFn: async () => new TextDecoder("utf-8", { fatal: true }).decode(await (await api.file(`${endpoint}/content?${query}`)).arrayBuffer()), retry: false });
  const download = useMutation({ mutationFn: async () => {
    const blob = await api.file(`${endpoint}/download?${query}`);
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url; anchor.download = item.location.type === "file" ? item.location.path.split("/").at(-1)! : "Morning brief.md";
    anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  } });
  const [removing, setRemoving] = useState(false);
  const remove = useMutation({ mutationFn: () => api.del(`${endpoint}?${query}`), onSuccess: async () => { setRemoving(false); await onRemoved(); notify(`Removed “${item.title}” from Artefacts`); } });
  return <>
    <h2>{item.title}</h2>
    <dl className="artefact-meta"><dt>Origin</dt><dd>{originName[item.origin]}</dd><dt>Created</dt><dd>{new Date(item.createdAt).toLocaleString("en-GB")}</dd>
      {item.location.type === "file" ? <><dt>Source</dt><dd>{item.location.path}</dd></> : null}
      {item.bytes === null ? null : <><dt>Size</dt><dd>{item.bytes.toLocaleString("en-GB")} bytes</dd></>}
      {item.digest ? <><dt>Digest</dt><dd><code>{item.digest}</code></dd></> : null}</dl>
    {/* Opening a run, a job or a link keeps its words; Download, Check source and Remove are icons. */}
    <div className="row artefact-actions">
      {item.conversationId ? <Link className="btn btn-sm" to={`/c/${item.conversationId}`}>Open source run</Link> : null}
      {item.jobId ? <Link className="btn btn-sm" to={`/scheduled-jobs?job=${item.jobId}`}>Open scheduled job</Link> : null}
      {item.location.type === "link" ? <a className="btn btn-sm" href={item.location.url} target="_blank" rel="noreferrer">Open link</a>
        : <button className="icon-btn icon-btn-line" type="button" aria-label="Download" disabled={!available || download.isPending} onClick={() => download.mutate()}><Icon name="download" /></button>}
      {item.location.type === "file" ? <button className="icon-btn icon-btn-line" type="button" aria-label="Check source" onClick={async () => {
        const result = await availability.refetch();
        if (result.data?.status === "available") await client.invalidateQueries({ queryKey: ["artefact-content", item.id] });
      }}><Icon name="refresh" /></button> : null}
      {item.location.type !== "managed" ? <button className="icon-btn icon-btn-line is-delete" type="button" aria-label="Remove reference" disabled={remove.isPending} onClick={() => { remove.reset(); setRemoving(true); }}><Icon name="trash" /></button> : null}
    </div>
    <ConfirmDelete open={removing} title={`Remove ${item.title}?`} action="Remove reference" busy={remove.isPending} error={remove.error}
      onConfirm={() => remove.mutate()} onClose={() => setRemoving(false)}>
      <p>The reference leaves Artefacts. {item.location.type === "link" ? "The page it links to is not touched." : "The file stays in the workspace."}</p>
    </ConfirmDelete>
    {item.location.type === "link" ? <p className="artefact-url">{item.location.url}</p> : null}
    {availability.isPending ? <p role="status">Checking artefact…</p> : null}
    {availability.data?.status === "missing" ? <p role="alert">The source file is missing.</p> : null}
    {availability.data?.status === "changed" ? <p role="alert">The source has changed. Add a new reference to use the current file.</p> : null}
    {availability.error || (available && content.error) || download.error ? <ErrorNote error={availability.error ?? (available ? content.error : null) ?? download.error} /> : null}
    {available && tooLarge ? <p>This file is too large to preview.</p> : null}
    {available && !tooLarge && extension === "pdf" ? <Suspense fallback={<p role="status">Loading PDF reader…</p>}><PdfPreview previewPath={`${endpoint}/content?${query}`} /></Suspense> : null}
    {available && !tooLarge && extension === "md" && content.data !== undefined ? <div className="md artefact-markdown" aria-label="Markdown preview">
      <ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml components={{ img: () => null, a: ({ children }) => <span>{children}</span> }}>{content.data}</ReactMarkdown>
    </div> : null}
    {available && content.data !== undefined && textTypes.includes(extension) ? <TextFilePreview extension={extension} source={content.data} /> : null}
    {available && !tooLarge && extension && extension !== "pdf" && extension !== "md" && !textTypes.includes(extension) ? <p>Preview unavailable for this file type.</p> : null}
  </>;
}

export function ArtifactsPage({ workspaceId, workspaceRoot }: { workspaceId: string; workspaceRoot: string }) {
  const client = useQueryClient();
  const [params, setParams] = useSearchParams();
  const requested = ArtifactId.safeParse(params.get("id"));
  const selected = requested.success ? requested.data : null;
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("");
  const [origin, setOrigin] = useState("");
  const [sort, setSort] = useState("recent");
  const [adding, add] = useState<"file" | "link" | null>(null);
  const [title, setTitle] = useState("");
  const [source, setSource] = useState("");
  const detail = useRef<HTMLElement>(null);
  const originButton = useRef<HTMLButtonElement>(null);
  const query = new URLSearchParams({ workspaceId, workspaceRoot }).toString();
  const filters = new URLSearchParams({ q: search, sort, ...(kind ? { kind } : {}), ...(origin ? { origin } : {}) });
  const listKey = ["artefacts", query] as const;
  const list = useQuery({ queryKey: [...listKey, filters.toString()], queryFn: () => api.get<{ entries: ArtifactEntry[] }>(`/artifacts?${query}&${filters}`), retry: false });
  const item = useQuery({ queryKey: ["artefact", query, selected], enabled: !!selected, queryFn: () => api.get<ArtifactEntry>(`/artifacts/${selected}?${query}`), retry: false });
  const refresh = () => client.invalidateQueries({ queryKey: listKey });
  const create = useMutation({ mutationFn: (input: AddArtifact) => api.post<ArtifactEntry>(`/artifacts?${query}`, input), onSuccess: async saved => {
    await refresh(); add(null); setTitle(""); setSource(""); setParams({ id: saved.id }); notify(`Added “${saved.title}” to Artefacts`);
  } });
  useEffect(() => { if (item.data) detail.current?.focus(); }, [item.data?.id]);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (adding === "file") create.mutate({ type: "file", title, path: source });
    if (adding === "link") create.mutate({ type: "link", title, url: source });
  };
  const back = () => { setParams({}); requestAnimationFrame(() => originButton.current?.focus()); };
  return <section className="page artefacts-page" aria-labelledby="artefacts-title">
    <header className="page-head"><div><h1 id="artefacts-title">Artefacts</h1><p className="sub">Open reports and reference files or links from this workspace.</p></div>
      <div className="row"><button className="btn btn-primary" type="button" data-tip="Keep a reference to a file in this workspace" onClick={() => { add("file"); setSource(""); }}><Icon name="plus" />Add workspace file</button><button className="btn btn-primary" type="button" data-tip="Keep a link to a web page" onClick={() => { add("link"); setSource(""); }}><Icon name="plus" />Add HTTPS link</button></div></header>
    {adding ? <form className="artefact-form" onSubmit={submit}>
      <label>Title<input className="input" required maxLength={160} value={title} onChange={event => setTitle(event.target.value)} /></label>
      <label>{adding === "file" ? "Workspace file path" : "HTTPS URL"}<input className="input" required type={adding === "link" ? "url" : "text"} value={source} onChange={event => setSource(event.target.value)} /></label>
      <div className="row"><button className="btn btn-primary" type="submit" disabled={create.isPending}><Icon name="plus" />Add reference</button><button className="btn" type="button" onClick={() => add(null)}>Cancel</button></div>
      {create.error ? <ErrorNote error={create.error} /> : null}
    </form> : null}
    <div className="artefact-filters row">
      <input className="input" type="search" aria-label="Search artefacts" placeholder="Search artefacts" value={search} onChange={event => setSearch(event.target.value)} />
      <select className="input" aria-label="File type" value={kind} onChange={event => setKind(event.target.value)}><option value="">All types</option><option value="markdown">Markdown</option><option value="pdf">PDF</option><option value="csv">CSV</option><option value="file">Files</option><option value="link">Links</option></select>
      <select className="input" aria-label="Origin" value={origin} onChange={event => setOrigin(event.target.value)}><option value="">All origins</option><option value="generated">Generated</option><option value="workspace">Workspace</option><option value="link">Links</option></select>
      <select className="input" aria-label="Sort artefacts" value={sort} onChange={event => setSort(event.target.value)}><option value="recent">Newest first</option><option value="title">Title</option></select>
    </div>
    <div className={`artefact-layout${selected ? " has-selection" : ""}`}>
      <section className="artefact-list" aria-label="Artefact library">
        {list.isPending ? <p role="status">Loading artefacts…</p> : null}
        {list.error ? <ErrorNote error={list.error} /> : null}
        {list.data && !list.data.entries.length ? <p>No matching artefacts. <Link to="/scheduled-jobs">Open scheduled jobs</Link></p> : null}
        <ul>{list.data?.entries.map(entry => <li key={entry.id}><button className="btn artefact-row" type="button" aria-pressed={selected === entry.id} onClick={event => { originButton.current = event.currentTarget; setParams({ id: entry.id }); }}>
          <strong>{entry.title}</strong><small>{originName[entry.origin]}{entry.location.type === "file" ? ` · ${entry.location.path}` : ""}</small>
        </button></li>)}</ul>
      </section>
      <section className="artefact-detail" aria-label="Artefact details" tabIndex={-1} ref={detail}>
        {selected ? <button type="button" className="icon-btn icon-btn-line artefact-back" aria-label="Back to artefacts" onClick={back}><Icon name="chevron-left" /></button> : <p className="muted">Choose an artefact to inspect it.</p>}
        {item.error ? <ErrorNote error={item.error} /> : null}
        {item.data ? <Detail key={item.data.id} item={item.data} query={query} onRemoved={async () => { await refresh(); back(); }} /> : null}
      </section>
    </div>
  </section>;
}
