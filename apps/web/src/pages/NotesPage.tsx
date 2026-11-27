// The Notes page in the wireframe's three panes (UI port, phase 2): the files, the note under a
// sticky note bar, and the note's details. Its behaviour is unchanged; notes/notes.css lays it out.
import { Fragment, useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useSearchParams } from "react-router";
import type { BacklinkView, Issue, IssueStatus, NoteView, WorkspaceView } from "@nexus/schema";
import { lineInDraft } from "@nexus/markdown";
import { ApiError, api, notePathParam } from "../api";
import { MarkdownPreview } from "../components/MarkdownPreview";
import { ErrorNote } from "../components/ErrorNote";
import { Icon, StatusIcon } from "../components/Icon";
import { statusLabel } from "../format";
import "../notes/notes.css";
import { extraNotes } from "../noteSlots";
import { useOpenChanges } from "../review/review";
import { NoteSearch } from "../components/NoteSearch";
import { drafts } from "../notes/drafts";
import { WikilinkEditor } from "../notes/WikilinkEditor";
import { revealAboveBar } from "../review/reveal";
import { BackToConversation } from "../ask/BackToConversation";
import { checkCitedSection, resolveHeadingParam, type HeadingAlias, type HeadingRef } from "../notes/headings";
import { NoteEdited } from "../shell/NoteEdited";

/** Workspace identity that scopes drafts; "none" before a workspace is known. */
function useWorkspaceId(): string {
  const workspace = useQuery({ queryKey: ["workspace"], queryFn: () => api.get<WorkspaceView>("/workspace") });
  return workspace.data?.workspace?.workspaceId ?? "none";
}

export function NotesPage() {
  const [params] = useSearchParams();
  const path = params.get("path");
  const heading = params.get("heading");
  const notes = useQuery({ queryKey: ["notes"], queryFn: () => api.get<{ notes: string[] }>("/notes") });
  const wsId = useWorkspaceId();
  useSyncExternalStore(drafts.subscribe, drafts.version);
  const withDrafts = new Set(drafts.paths(wsId));

  return (
    <div className={path ? "notes view-flush has-note" : "notes view-flush"}>
      <aside className="files" aria-label="Notes">
        <h1 className="pane-title">Notes</h1>
        <NoteSearch />
        {extraNotes.sidebarTop.map((Slot, i) => <Slot key={i} />)}
        {notes.error ? <ErrorNote error={notes.error} /> : null}
        <FileTree paths={notes.data?.notes ?? []} current={path} withDrafts={withDrafts} />
        {notes.isSuccess && notes.data.notes.length === 0 ? <p className="muted files-empty">No notes yet. Create one below.</p> : null}
        <NewNoteForm existing={notes.data?.notes ?? []} />
      </aside>
      {path ? <NoteEditor key={`${wsId}:${path}`} wsId={wsId} path={path} heading={heading} allNotes={notes.data?.notes ?? []} /> : (
        <section className="note-empty"><Icon name="note" /><p>Choose a note, or create one.</p></section>
      )}
    </div>
  );
}

/**
 * The file tree: notes at the top of the workspace first, then one group per folder, in the
 * order the service lists them. An unsaved draft is a dot after the name, and its words for
 * assistive technology (" · unsaved draft") are part of the link's name.
 */
function FileTree({ paths, current, withDrafts }: { paths: readonly string[]; current: string | null; withDrafts: ReadonlySet<string> }) {
  const groups = new Map<string, string[]>();
  for (const p of paths) {
    const folder = p.split("/").slice(0, -1).join(" / ");
    groups.set(folder, [...(groups.get(folder) ?? []), p]);
  }
  const top = groups.get("") ?? [];
  const folders = [...groups].filter(([folder]) => folder !== "");
  const noteLink = (p: string) => {
    const name = (p.split("/").pop() ?? p).replace(/\.md$/i, "");
    return (
      <li key={p}>
        <Link to={notePathParam(p)} aria-current={p === current ? "page" : undefined} title={p}>
          <Icon name="note" /><span className="tree-name">{name}</span>
          {withDrafts.has(p) ? <span className="draft-dot" title="Unsaved draft"><span className="visually-hidden"> · unsaved draft</span></span> : null}
        </Link>
      </li>
    );
  };
  // On narrow screens the tree is a row of chips that scrolls sideways: bring the open note's chip
  // into the row's view. Only the row scrolls, never the page.
  const tree = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const row = tree.current;
    const chip = row?.querySelector<HTMLElement>('a[aria-current="page"]');
    if (!row || !chip || row.scrollWidth <= row.clientWidth) return;
    const box = row.getBoundingClientRect();
    const at = chip.getBoundingClientRect();
    if (at.left < box.left || at.right > box.right) row.scrollLeft += at.left - box.left - 16;
  }, [current, paths.length]);
  if (paths.length === 0) return null;
  return (
    <ul className="tree" ref={tree}>
      {top.map(noteLink)}
      {folders.map(([folder, inside]) => (
        <li key={`folder:${folder}`} className="tree-folder">
          <span className="folder"><Icon name="folder" /><span className="folder-name">{folder}</span></span>
          <ul>{inside.map(noteLink)}</ul>
        </li>
      ))}
    </ul>
  );
}

function NewNoteForm({ existing }: { existing: string[] }) {
  const navigate = useNavigate();
  const client = useQueryClient();
  const [title, setTitle] = useState("");
  const [folder, setFolder] = useState("");
  // The shell's New note opens /notes?new=note: focus the title, then drop the flag so that a
  // reload or Back does not take focus again (wireframe features, Requirement 13.1).
  const [params, setParams] = useSearchParams();
  const titleField = useRef<HTMLInputElement>(null);
  const wantsNew = params.get("new") === "note";
  // At 900 px and below, while a note is open, the fields wait behind a "New note" button so the
  // note starts near the top (notes.css); on wider screens, or with no note open, they always show.
  const [open, setOpen] = useState(false);
  const focusTitle = useRef(false);
  useEffect(() => {
    if (!wantsNew) return;
    if (open) titleField.current?.focus();
    else { focusTitle.current = true; setOpen(true); }
    const next = new URLSearchParams(params);
    next.delete("new");
    setParams(next, { replace: true });
  }, [wantsNew, params, setParams, open]);
  useEffect(() => {
    if (open && focusTitle.current) { focusTitle.current = false; titleField.current?.focus(); }
  }, [open]);
  const create = useMutation({
    mutationFn: (input: { path: string; content: string }) => api.post<NoteView>("/notes", input),
    onSuccess: (note) => {
      void client.invalidateQueries({ queryKey: ["notes"] });
      setTitle("");
      setOpen(false);
      navigate(notePathParam(note.path) + "&edit=1");
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const clean = title.trim();
    if (!clean) return;
    const dir = folder.trim().replace(/^[/\\]+|[/\\]+$/g, "");
    create.mutate({ path: `${dir ? dir + "/" : ""}${clean}.md`, content: `# ${clean}\n\n` });
  };
  return (
    <form className={open ? "new-note is-open" : "new-note"} onSubmit={submit} aria-label="Create a note">
      <p className="pane-title">New note</p>
      {/* Shown only on narrow screens with a note open: it reveals the fields and moves focus to the title. */}
      <button type="button" className="btn new-note-toggle" onClick={() => { focusTitle.current = true; setOpen(true); }}>
        <Icon name="plus" />New note
      </button>
      <label>Title<input ref={titleField} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Meeting notes" required /></label>
      <label>Folder (optional)<input value={folder} onChange={(e) => setFolder(e.target.value)} placeholder="meetings" list="known-folders" /></label>
      <datalist id="known-folders">
        {[...new Set(existing.map((p) => p.split("/").slice(0, -1).join("/")).filter(Boolean))].map((f) => <option key={f} value={f} />)}
      </datalist>
      <button type="submit" className="btn" disabled={create.isPending}><Icon name="plus" />Create note</button>
      {create.error ? <ErrorNote error={create.error} /> : null}
    </form>
  );
}

/**
 * Save behaviour (documented in docs/data-format.md "Drafts and saving"):
 * - Typing creates a draft in the tab's draft store, keyed by workspace and note,
 *   with the note revision at the moment the draft began as its editing base.
 * - Save submits the current text with that base. On success only the submitted
 *   text is cleared; text typed while the save was in flight stays as a draft.
 * - A stale base (the file changed) never overwrites: both texts are shown and the
 *   user chooses.
 */
function NoteEditor({ wsId, path, heading, allNotes }: { wsId: string; path: string; heading: string | null; allNotes: string[] }) {
  const client = useQueryClient();
  const [params, setParams] = useSearchParams();
  const note = useQuery({ queryKey: ["note", path], queryFn: () => api.get<NoteView>(`/notes/content?path=${encodeURIComponent(path)}`) });
  const issues = useQuery({ queryKey: ["issues", "all"], queryFn: () => api.get<{ issues: Issue[] }>("/issues") });
  const issueKeys = useMemo(() => new Set((issues.data?.issues ?? []).map((i) => i.key)), [issues.data]);
  const issueStatus = useMemo(() => new Map<string, IssueStatus>((issues.data?.issues ?? []).map((i) => [i.key, i.status])), [issues.data]);
  const stored = useSyncExternalStore(drafts.subscribe, () => drafts.get(wsId, path));
  const draft = stored?.text ?? null;
  const changeParam = params.get("change");
  // A backlink opens its source at the line of the link (backlinks-completion 2.2), and names
  // the link so the line can be found again in an unsaved draft (R6-13).
  const lineParam = /^\d{1,6}$/.test(params.get("line") ?? "") ? Number(params.get("line")) : null;
  const linkParam = params.get("link");
  const [showSaved, setShowSaved] = useState(false);
  const [mode, setMode] = useState<"preview" | "edit">(
    (params.get("edit") === "1" || stored !== null) && !heading && !changeParam && lineParam === null ? "edit" : "preview",
  );
  const [restored] = useState(stored !== null);
  const openChanges = useOpenChanges().filter((c) => c.kind === "note.replaceSpan" && c.file === path);
  const pendingBlocks = openChanges.flatMap((c) => (c.lines ? [{ start: c.lines.start, end: c.lines.end, changeId: c.changeId, state: c.state }] : []));
  const [conflict, setConflict] = useState<{ content: string; revision: string } | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);

  const base = stored?.base ?? note.data?.revision ?? null;
  // A newer file on disk while a draft is open: keep the draft, flag the difference.
  const diskChanged = !!(note.data && stored && note.data.revision !== stored.base && !conflict);

  const save = useMutation({
    mutationFn: (body: { content: string; baseRevision: string }) => api.put<NoteView>("/notes/content", { path, ...body }),
    onSuccess: (saved, submitted) => {
      client.setQueryData(["note", path], saved);
      drafts.acknowledgeSave(wsId, path, submitted.content, saved.revision);
      setConflict(null);
      void client.invalidateQueries({ queryKey: ["backlinks"] }); // this note's links may point elsewhere now
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === "REVISION_MISMATCH") {
        setConflict((error.details as { current: { content: string; revision: string } }).current);
      }
    },
  });

  const text = draft ?? note.data?.content ?? "";
  const dirty = draft !== null && draft !== note.data?.content;
  const setText = (value: string) => {
    if (!note.data) return;
    drafts.set(wsId, path, value, stored?.base ?? note.data.revision);
  };
  const discardDraft = () => { drafts.clear(wsId, path); setConflict(null); };
  const doSave = () => { if (draft !== null && base && !save.isPending) save.mutate({ content: draft, baseRevision: base }); };

  // Scroll to and indicate the linked heading. A heading moved by a reviewed change (pending,
  // accepted or rejected) is found by following the move. An Ask citation names a heading of
  // the accepted text at the time of the answer, so it always consults the moves: its slug may
  // exist on disk as a different section (R4-8).
  const ref: HeadingRef = params.get("ref") === "accepted" ? { ref: "accepted", at: params.get("at") } : {};
  const headingMissing = !!(heading && note.data && !note.data.headings.some((h) => h.slug === heading));
  const aliases = useQuery({
    queryKey: ["review", "heading-aliases", path],
    enabled: headingMissing || (!!heading && ref.ref === "accepted"),
    queryFn: () => api.get<{ aliases: HeadingAlias[] }>(`/review/heading-aliases?path=${encodeURIComponent(path)}`),
  });
  const aliasesReady = !(ref.ref === "accepted" && heading) || aliases.isSuccess || aliases.isError;
  const excerpt = ref.ref === "accepted" ? params.get("excerpt") : null;
  const resolved = useMemo(() => {
    if (!(heading && note.data && aliasesReady)) return null;
    const r = resolveHeadingParam(heading, note.data.headings.map((h) => h.slug), aliases.data?.aliases ?? [], ref);
    if (!r) return null;
    // A citation also checks the text it read, so a heading of the same name added above the
    // cited one does not take its place (R5-10).
    const checked = checkCitedSection(note.data.content, note.data.headings, r.slug, excerpt);
    return { ...r, slug: checked.slug, moved: checked.moved, uncertain: checked.uncertain || r.via?.reason === "uncertain" };
  }, [heading, note.data, aliases.data, aliasesReady, ref.ref, ref.at, excerpt]);
  const targetSlug = resolved?.slug ?? null;
  useEffect(() => {
    if (mode !== "preview" || !targetSlug) return;
    const el = previewRef.current?.querySelector<HTMLElement>(`#h-${CSS.escape(targetSlug)}`);
    if (!el) return;
    el.scrollIntoView({ block: "start" });
    el.focus({ preventScroll: true });
    el.classList.remove("flash");
    void el.offsetWidth;
    el.classList.add("flash");
  }, [targetSlug, mode, note.dataUpdatedAt]);

  // Reaching a linked passage: the same, once per line asked for. The line is of the saved file;
  // when an unsaved draft is shown, it is followed into the draft, and when that cannot be done
  // with certainty nothing is marked and the saved version is offered instead (R6-13).
  useEffect(() => { if (lineParam !== null) setMode("preview"); }, [lineParam]);
  useEffect(() => { setShowSaved(false); }, [lineParam, linkParam]);
  const draftShown = draft !== null && !!note.data && draft !== note.data.content && !showSaved;
  const passageLine = useMemo(() => {
    if (lineParam === null || !note.data) return null;
    return draftShown ? lineInDraft(note.data.content, draft!, lineParam, linkParam) : lineParam;
  }, [lineParam, linkParam, note.data, draft, draftShown]);
  const passageUncertain = lineParam !== null && draftShown && passageLine === null;
  // "Back to my draft" removes the button that had focus: give it to the other choice.
  const showSavedButton = useRef<HTMLButtonElement>(null);
  const backToDraft = useRef(false);
  useEffect(() => { if (backToDraft.current && !showSaved) { backToDraft.current = false; showSavedButton.current?.focus(); } }, [showSaved]);
  const revealedLine = useRef<string | null>(null);
  useEffect(() => {
    const key = passageLine === null ? null : `${path}:${lineParam}:${showSaved ? "saved" : passageLine}`;
    if (mode !== "preview" || key === null || revealedLine.current === key) return;
    const el = previewRef.current?.querySelector<HTMLElement>(".line-target");
    if (!el) return;
    revealedLine.current = key;
    requestAnimationFrame(() => revealAboveBar(el));
  }, [lineParam, passageLine, showSaved, path, mode, note.dataUpdatedAt]);

  // Reaching a change: switch to preview, scroll to and briefly highlight the exact block.
  useEffect(() => { if (changeParam) setMode("preview"); }, [changeParam]);
  const revealedChange = useRef<string | null>(null);
  useEffect(() => {
    if (mode !== "preview" || !changeParam || revealedChange.current === changeParam) return;
    const el = previewRef.current?.querySelector<HTMLElement>(`[data-change-id="${CSS.escape(changeParam)}"]`);
    if (!el) return;
    revealedChange.current = changeParam;
    // Wait a frame so the review bar has its final height before measuring.
    requestAnimationFrame(() => revealAboveBar(el));
  }, [changeParam, mode, note.dataUpdatedAt, pendingBlocks.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); doSave(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  useEffect(() => {
    // Drafts survive navigation and reloads in this tab, but not closing it.
    const warn = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const deletedOutside = note.error instanceof ApiError && note.error.code === "NOT_FOUND" && draft !== null;
  const recreate = async () => {
    if (draft === null) return;
    await api.post<NoteView>("/notes", { path, content: draft });
    drafts.clear(wsId, path);
    await client.invalidateQueries({ queryKey: ["note", path] });
    await client.invalidateQueries({ queryKey: ["notes"] });
  };
  if (note.error && !deletedOutside) return <section className="note-main note-state"><ErrorNote error={note.error} /></section>;
  if (!note.data) return <section className="note-main note-state" aria-busy="true"><p className="muted">Loading note…</p></section>;
  const n = note.data;
  const status = save.isPending ? "Saving…" : dirty ? "Unsaved changes" : "Saved";

  return (
    <>
      <section className="note-main" aria-labelledby="note-title">
        <div className="note-bar">
          <p className="crumbs note-path" id="note-title"><PathCrumbs path={n.path} /></p>
          <div className="note-bar-actions">
            <span className="saved"><span className="save-state" role="status">{status}</span><NoteEdited modifiedAt={n.modifiedAt} /></span>
            <div className="seg" role="group" aria-label="View">
              <button type="button" aria-pressed={mode === "preview"} onClick={() => setMode("preview")}>Preview</button>
              <button type="button" aria-pressed={mode === "edit"} onClick={() => { setMode("edit"); setShowSaved(false); if (heading) setParams({ path }); }}>Edit</button>
            </div>
            {/* Primary only while there is something to save; otherwise a quiet, disabled button. */}
            <button type="button" className={dirty ? "btn btn-primary note-save" : "btn note-save"} onClick={doSave} disabled={!dirty || save.isPending}>{save.isPending ? "Saving…" : "Save"}</button>
          </div>
        </div>
        <div className="doc-wrap">
          <div className="doc-col">
            <BackToConversation />
            {restored && draft !== null && !conflict && !diskChanged ? (
              <div className="notice" role="note" data-testid="draft-restored">
                <p>Your unsaved draft of this note is restored. Save it, or discard it to see the file.</p>
                <button type="button" className="link-button" onClick={discardDraft}>Discard draft</button>
              </div>
            ) : null}
            {heading && !targetSlug && (!headingMissing || !aliases.isPending) ? <p className="notice">The linked heading was not found in this note. It may have been renamed.</p> : null}
            {resolved?.moved ? (
              <p className="notice" role="status" data-testid="heading-moved">Another heading with the same name was added above this section since the answer was given. This is the section the answer read.</p>
            ) : resolved?.uncertain ? (
              <p className="notice" role="status" data-testid="heading-uncertain">This note has more than one heading with this name, and Nexus cannot tell which one the answer read. Check the others with the same name too.</p>
            ) : resolved?.via ? (
              <p className="notice" role="status" data-testid="heading-alias">
                {resolved.via.reason === "pending-rename"
                  ? <>This heading has a rename awaiting review. It now reads “{resolved.via.toText}”.</>
                  : resolved.via.reason === "renamed"
                    ? <>This heading was renamed to “{resolved.via.toText}” by an accepted change.</>
                    : <>A proposed rename of this heading was rejected, so it reads “{resolved.via.toText}” again.</>}
              </p>
            ) : null}
            {conflict ? (
              <div className="conflict" role="alert" data-testid="compare">
                <p><strong>The file and your draft differ.</strong> Compare them, then choose which to keep. Nothing is overwritten until you choose.</p>
                <div className="compare">
                  <section aria-label="On disk now">
                    <h3>On disk now</h3>
                    <pre data-testid="compare-disk">{conflict.content}</pre>
                  </section>
                  <section aria-label="Your draft">
                    <h3>Your draft</h3>
                    <pre data-testid="compare-draft">{draft ?? ""}</pre>
                  </section>
                </div>
                <div className="row">
                  <button type="button" onClick={() => { discardDraft(); void client.invalidateQueries({ queryKey: ["note", path] }); }}>Load latest (discard mine)</button>
                  <button type="button" onClick={() => { if (draft !== null) save.mutate({ content: draft, baseRevision: conflict.revision }); }}>Overwrite with mine</button>
                  <button type="button" className="link-button" onClick={() => setConflict(null)}>Keep editing</button>
                </div>
              </div>
            ) : null}
            {deletedOutside ? (
              <div className="conflict" role="alert" data-testid="deleted-outside">
                <p><strong>This note was deleted outside the editor.</strong> Your unsaved text is kept here.</p>
                <div className="row"><button type="button" onClick={() => void recreate()}>Recreate with my text</button></div>
              </div>
            ) : null}
            {diskChanged && !deletedOutside ? (
              <div className="conflict" role="alert" data-testid="disk-changed">
                <p><strong>This note was changed outside the editor.</strong> Your unsaved text is kept. Compare to see both versions.</p>
                <div className="row">
                  <button type="button" onClick={discardDraft}>Load the new version (discard mine)</button>
                  <button type="button" onClick={() => setConflict({ content: n.content, revision: n.revision })}>Compare and choose</button>
                </div>
              </div>
            ) : null}
            {openChanges.length > 0 ? (
              <p className="notice" role="note">
                {openChanges.length === 1 ? "1 change in this note is" : `${openChanges.length} changes in this note are`} awaiting review
                {mode === "edit" ? ". Switch to Preview to see where." : ". Use the review bar to accept or reject."}
              </p>
            ) : null}
            {mode === "preview" && passageUncertain ? (
              <div className="notice" role="status" data-testid="passage-uncertain">
                <p>Your unsaved draft of this note differs from the saved version, and Nexus cannot tell where the link is in the draft, so nothing is marked.</p>
                <button type="button" className="link-button" ref={showSavedButton} onClick={() => setShowSaved(true)}>Show the saved version</button>
              </div>
            ) : null}
            {mode === "preview" && showSaved && lineParam !== null ? (
              <div className="notice" role="status" data-testid="passage-saved">
                <p>This is the saved version, with the linked passage marked. Your unsaved draft is kept.</p>
                <button type="button" className="link-button" onClick={() => { backToDraft.current = true; setShowSaved(false); }}>Back to my draft</button>
              </div>
            ) : null}
            {extraNotes.aboveContent.map((Slot, i) => <Slot key={i} path={n.path} />)}
            {mode === "edit" ? (
              <div className="note-source">
                <label htmlFor="note-editor" className="visually-hidden">Markdown for {n.path}</label>
                <WikilinkEditor id="note-editor" value={text} onChange={setText} notes={allNotes} path={n.path} describedBy="save-help" />
                <p id="save-help" className="note-source-help">Ctrl+S saves. Type [[ to link a note, then # for one of its headings. Nexus writes exactly this text to the .md file. Unsaved drafts stay in this tab when you switch pages.</p>
              </div>
            ) : (
              <div ref={previewRef} className="note-doc">
                <MarkdownPreview content={showSaved ? n.content : text} notes={allNotes} issueKeys={issueKeys} issueStatus={issueStatus} targetSlug={targetSlug} pending={draft === null || showSaved ? pendingBlocks : []} path={n.path} targetLine={passageLine} />
              </div>
            )}
            {save.error && !(save.error instanceof ApiError && save.error.code === "REVISION_MISMATCH") ? <ErrorNote error={save.error} /> : null}
          </div>
        </div>
      </section>
      <aside className="details note-side" aria-label="About this note">
        <section className="details-group">
          <h2>Outline</h2>
          {n.headings.length === 0 ? <p className="muted">No headings.</p> : (
            <ol className="outline">
              {n.headings.map((h) => (
                <li key={h.slug} data-depth={Math.min(h.depth, 4)}>
                  <Link to={notePathParam(n.path, h.slug)}>{h.text || "(untitled)"}</Link>
                </li>
              ))}
            </ol>
          )}
        </section>
        <section className="details-group">
          <div className="details-head"><h2>Linked issues</h2>{n.linkedIssues.length ? <span className="count">{n.linkedIssues.length}</span> : null}</div>
          {n.linkedIssues.length === 0 ? <p className="muted">No issues link to this note yet. Link one from an issue page.</p> : (
            <ul className="mini mini-issues">
              {n.linkedIssues.map((l) => (
                <li key={`${l.key}-${l.headingSlug}`}>
                  <Link className="mini-issue" to={`/issues/${l.key}`}>
                    <span className="mini-issue-top"><StatusIcon status={l.status} decorative /><span><span className="key">{l.key}</span> {l.title}</span></span>
                    <span className="mini-issue-meta">
                      <span>{statusLabel[l.status]}</span>
                      <span aria-hidden="true">·</span>
                      <span>{l.headingText ? `to ${l.headingText}` : "whole note"}</span>
                      {l.linkStatus !== "ok" ? <span className="mini-issue-flag">heading not found</span> : null}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <Backlinks path={n.path} />
        <p className="details-group note-graph">
          <Link className="mini-graph" to={`/graph?focus=${encodeURIComponent(`note:${n.path}`)}`}><Icon name="graph" />Show in graph</Link>
        </p>
      </aside>
    </>
  );
}

/** The note's path as breadcrumbs. Its text is exactly the path, so the separators are a drawn
 * chevron with a hidden slash. */
function PathCrumbs({ path }: { path: string }) {
  const parts = path.split("/");
  const name = parts.pop() ?? path;
  return (
    <>
      {parts.map((folder, i) => (
        <Fragment key={i}>
          <span className="crumb">{folder}</span><Icon name="chevron-right" /><span className="visually-hidden">/</span>
        </Fragment>
      ))}
      <strong>{name}</strong>
    </>
  );
}

const shortName = (p: string) => p.replace(/\.md$/i, "").split("/").pop() ?? p;

/**
 * Notes that link here, each with its section and line (backlinks-completion 2). A link opens
 * the source at that passage. A missing heading and an ambiguous name are said, not hidden.
 */
function Backlinks({ path }: { path: string }) {
  const q = useQuery({ queryKey: ["backlinks", path], queryFn: () => api.get<{ backlinks: BacklinkView[] }>(`/notes/backlinks?path=${encodeURIComponent(path)}`) });
  const list = q.data?.backlinks ?? [];
  return (
    <section className="details-group" aria-labelledby="backlinks-h">
      <div className="details-head"><h2 id="backlinks-h">Backlinks</h2>{list.length ? <span className="count">{list.length}</span> : null}</div>
      {q.error ? <ErrorNote error={q.error} /> : q.isPending ? <p className="muted">Looking for links…</p> : list.length === 0 ? (
        <p className="muted">No notes link here yet. Type [[ in a note to link this one.</p>
      ) : (
        <ul className="backlinks">
          {list.map((b) => {
            const others = b.candidates.filter((c) => c !== path).map(shortName);
            return (
              <li key={`${b.source}:${b.line}:${b.heading ?? ""}`}>
                <Link to={`${notePathParam(b.source)}&line=${b.line}&link=${encodeURIComponent(b.raw)}`} className="mini-row backlink-source">
                  <Icon name="note" /><span className="backlink-title">{shortName(b.source)}{b.sectionText ? <span className="backlink-section"> › {b.sectionText}</span> : null}</span>
                </Link>
                <p className="backlink-context">{b.context}</p>
                {b.headingStatus === "missing" ? <p className="backlink-flag">It asks for the heading “{b.heading}”, which this note does not have.</p> : null}
                {others.length ? <p className="backlink-flag">Ambiguous: {others.join(", ")} {others.length === 1 ? "has" : "have"} the same name, so the link may mean {others.length === 1 ? "that note" : "one of those"}.</p> : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
