import { Fragment, lazy, Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useSearchParams } from "react-router";
import { WorkspaceMenu } from "../shell/WorkspaceMenu";
import type { BacklinkView, Issue, IssueStatus, NoteView, WorkspaceView } from "@nexus/schema";
import { lineInDraft, parseHeadings } from "@nexus/markdown";
import { ApiError, api, notePathParam } from "../api";
import { MarkdownPreview } from "../components/MarkdownPreview";
import { ErrorNote } from "../components/ErrorNote";
import { Modal } from "../components/Modal";
import { Icon, StatusIcon } from "../components/Icon";
import { statusLabel } from "../format";
import "../notes/notes.css";
import { extraNotes } from "../noteSlots";
import { useOpenChanges } from "../review/review";
import { NoteSearch } from "../components/NoteSearch";
import { NoteTree } from "../notes/NoteTree";
import { NoteTabs } from "../notes/NoteTabs";
import { NoteHistory } from "../notes/NoteHistory";
import { MergeNote } from "../notes/MergeNote";
import { LocalGraph } from "../graph/LocalGraph";
import { FileViewer } from "../notes/FileViewer";
import { NewFolder } from "../notes/NewFolder";
import { useFolderActions } from "../notes/FolderActions";
import { OutgoingLinks } from "../notes/OutgoingLinks";
import { MoveNote } from "../notes/MoveNote";
import { TrashList, TrashNote, useNoteBins } from "../notes/Trash";
import { drafts } from "../notes/drafts";
import { noteName, notifyRelocated } from "../notes/noteActions";
import { notify } from "../shell/actionCards";
import { dailyTemplate, fillTemplate, templateName, templatePaths, templateValues } from "../notes/templates";
import { maskFrontMatter, readFrontMatter } from "../notes/frontMatter";
import { NoteProperties } from "../notes/Properties";
import { WikilinkEditor } from "../notes/WikilinkEditor";
import { revealAboveBar } from "../review/reveal";
import { BackToConversation } from "../ask/BackToConversation";
import { checkCitedSection, resolveHeadingParam, type HeadingAlias, type HeadingRef } from "../notes/headings";
import { NoteEdited } from "../shell/NoteEdited";
import { ChatBesidePage } from "../ask/chatSlot";
const LiveMarkdownEditor = lazy(() => import("../notes/LiveMarkdownEditor"));

const EMPTY_PATHS: string[] = [];
interface NotesPreferences { live: boolean; bookmarks: string[]; autosave?: boolean; opensIn?: "edit" | "preview"; foldersStart?: "open" | "closed" }
type PreferenceChange = { kind: "editor"; live: boolean } | { kind: "bookmark"; path: string; checked: boolean };

export function NotesPage() {
  const [params, setParams] = useSearchParams();
  const path = params.get("path");
  const heading = params.get("heading");
  const notes = useQuery({ queryKey: ["notes"], queryFn: () => api.get<{ notes: string[]; folders: string[] }>("/notes") });
  const workspace = useQuery({ queryKey: ["workspace"], queryFn: () => api.get<WorkspaceView>("/workspace") });
  const wsId = workspace.data?.workspace?.workspaceId ?? "none";
  const client = useQueryClient();
  const preferences = useQuery({ queryKey: ["notes-ui", wsId], enabled: wsId !== "none",
    queryFn: () => api.get<NotesPreferences>("/notes/ui") });
  const preferenceChange = useMutation({
    mutationFn: (change: PreferenceChange & { workspaceId: string }) => api.patch<NotesPreferences>("/notes/ui", change),
    onSuccess: (ui, { workspaceId }) => { client.setQueryData(["notes-ui", workspaceId], ui); },
  });
  // The Live Markdown switch shows the new state in the same event, not when the mutation's own
  // state next renders: a controlled checkbox otherwise snaps back for a moment (nexus-refresh).
  const [liveNow, setLiveNow] = useState<{ workspaceId: string; live: boolean } | null>(null);
  const savePreference = (change: PreferenceChange) => {
    if (change.kind === "editor") setLiveNow({ workspaceId: wsId, live: change.live });
    preferenceChange.mutate({ ...change, workspaceId: wsId }, { onSettled: () => { if (change.kind === "editor") setLiveNow(null); } });
  };
  const pendingEditor = liveNow?.workspaceId === wsId ? liveNow : preferenceChange.isPending && preferenceChange.variables?.workspaceId === wsId
    && preferenceChange.variables.kind === "editor" ? preferenceChange.variables : null;
  const preferencesBusy = !preferences.data || preferenceChange.isPending;
  const file = params.get("file");
  // Today's note (nexus-refresh, after Obsidian's daily notes): journal/YYYY-MM-DD.md in the
  // workspace zone, created from a small plan template the first time.
  const dailyAsked = useRef(false);
  useEffect(() => {
    const zone = workspace.data?.workspace?.timeZone;
    if (params.get("daily") !== "1" || dailyAsked.current || !zone || !notes.data) return;
    dailyAsked.current = true;
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    const target = `journal/${today}.md`;
    const open = () => setParams({ path: target, edit: "1" }, { replace: true });
    if (notes.data.notes.includes(target)) { open(); return; }
    const title = new Intl.DateTimeFormat("en-GB", { timeZone: zone, weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date());
    // templates/daily.md, when the workspace has one, replaces the built-in plan (D5).
    const fromTemplate = dailyTemplate(notes.data.notes);
    const content = fromTemplate
      ? api.get<NoteView>(`/notes/content?path=${encodeURIComponent(fromTemplate)}`).then((t) => fillTemplate(t.content, templateValues(title, zone)))
      : Promise.resolve(`# ${title}\n\n## Plan\n\n- [ ] \n\n## Notes\n\n`);
    void content.then((text) => api.post("/notes", { path: target, content: text }))
      .catch(() => undefined).then(() => { void client.invalidateQueries({ queryKey: ["notes"] }); open(); });
  }, [params, workspace.data, notes.data, setParams, client]);
  const [showFiles, setShowFiles] = useState(!!file);
  const [showDetails, setShowDetails] = useState(false);
  const [focusNote, setFocusNote] = useState(false);
  const [folderRequest, setFolderRequest] = useState<{ parent: string; workspaceId: string }>();
  const attachments = useQuery({ queryKey: ["attachments", wsId], enabled: wsId !== "none" && showFiles,
    queryFn: () => api.get<{ files: string[]; truncated: boolean }>("/files") });
  useEffect(() => { if (file) setShowFiles(true); }, [file]);
  useSyncExternalStore(drafts.subscribe, drafts.version);
  const withDrafts = new Set(drafts.paths(wsId));
  const folders = notes.data?.folders ?? EMPTY_PATHS;
  const paths = notes.data?.notes ?? EMPTY_PATHS;
  const newNote = (folder?: string) => {
    const next = new URLSearchParams(params);
    next.set("new", "note");
    if (folder !== undefined) next.set("folder", folder);
    setParams(next, { replace: true });
  };

  const bins = useNoteBins(wsId, path);
  // A folder's Rename, Move folder to and Delete from the tree (DEC-140).
  const folderActions = useFolderActions({ workspaceId: wsId, current: path, folders, notes: paths });
  const navigate = useNavigate();
  // Rename from the file tree (Will, 3 December: the note's own Rename button went). A note with
  // an unsaved draft keeps its name; the rename checks the revision it read just before.
  const renameNote = async (from: string, name: string) => {
    const target = [...from.split("/").slice(0, -1), /\.md$/i.test(name) ? name : name + ".md"].join("/");
    if (drafts.get(wsId, from) || drafts.get(wsId, target)) throw new Error("Save or discard the draft before renaming.");
    const note = await api.get<NoteView>(`/notes/content?path=${encodeURIComponent(from)}`);
    const result = await api.post<{ path: string }>("/notes/rename", { workspaceId: wsId, path: from, name, revision: note.revision });
    await client.invalidateQueries({ queryKey: ["notes"] });
    if (path === from) navigate(notePathParam(result.path), { replace: true });
    if (result.path !== from) notifyRelocated(client, wsId, from, result.path, (url) => navigate(url, { replace: true }));
    return result.path;
  };
  return (
    <div className={`notes view-flush${path || file ? " has-note" : ""}${path && !file && showDetails ? " has-details" : ""}${path && !file && focusNote ? " note-focus" : ""}`}>
      {/* Rendered here, not in the keyed file tree: the tree remounts when the workspace loads,
          which closed a dialog that ?new=note had just opened. */}
      <NewNoteForm folders={folders} templates={templatePaths(paths)} zone={workspace.data?.workspace?.timeZone ?? null} />
      <aside className="files" aria-label="Notes">
        <h1 className="visually-hidden">Notes</h1>
        <NoteTree key={wsId} workspace={wsId} workspaceRoot={workspace.data?.workspace?.root ?? null} foldersStart={preferences.data ? preferences.data.foldersStart ?? "closed" : preferences.error ? "closed" : undefined} paths={paths} files={showFiles ? attachments.data?.files ?? EMPTY_PATHS : EMPTY_PATHS}
          folders={folders} current={file || path} withDrafts={withDrafts} onNewNote={newNote}
          bookmarks={preferences.data?.bookmarks ?? EMPTY_PATHS} bookmarksBusy={preferencesBusy}
          setBookmark={(path, checked) => {
            savePreference({ kind: "bookmark", path, checked });
            notify(checked ? `Bookmarked “${noteName(path)}”` : `Removed “${noteName(path)}” from bookmarks`, {
              undo: () => savePreference({ kind: "bookmark", path, checked: !checked }),
              redo: () => savePreference({ kind: "bookmark", path, checked }),
            });
          }}
          onRename={renameNote} onArchive={bins.archive} onDelete={bins.askDelete}
          onRenameFolder={folderActions.rename} onMoveFolder={folderActions.askMove} onDeleteFolder={folderActions.askDelete}
          onNewFolder={parent => setFolderRequest({ parent, workspaceId: wsId })} toolbarStart={<>
            <button className="note-icon is-add" type="button" aria-label="Add note" title="Add note" onClick={() => newNote()}><Icon name="plus" /></button>
            <NewFolder key={wsId} workspaceId={wsId} current={path} folders={folders}
              request={folderRequest?.workspaceId === wsId ? folderRequest : undefined} />
          </>} toolbarEnd={<>
            <label className="note-icon file-attachments" title="Attachments"><input type="checkbox" checked={showFiles}
              onChange={e => setShowFiles(e.target.checked)} /><Icon name="paperclip" /><span className="visually-hidden">Attachments</span></label>
            <TrashList key={`archive:${wsId}`} workspaceId={wsId} bin="archive" />
            <TrashList key={`trash:${wsId}`} workspaceId={wsId} />
          </>} aboveTree={<>
            <NoteSearch />
            {notes.isSuccess && paths.length === 0 && <p className="files-empty">No notes yet. Add one below.</p>}
          </>} />
        {bins.confirmDialog}
        {folderActions.dialogs}
        {extraNotes.sidebarTop.map((Slot, i) => <Slot key={i} />)}
        {notes.error ? <ErrorNote error={notes.error} /> : null}
        {(preferenceChange.error || preferences.error) && <ErrorNote error={preferenceChange.error ?? preferences.error} />}
        {showFiles && attachments.error && <ErrorNote error={attachments.error} />}
        {showFiles && attachments.data?.truncated && <p>Showing the first 10,000 attachments.</p>}
        {/* As Manuscript's vault switcher: switch workspace from here (Will, 4 December, DEC-130). */}
        {workspace.data?.workspace && <WorkspaceMenu view={workspace.data} variant="foot" />}
      </aside>
      {file ? <FileViewer key={`${wsId}:${file}`} path={file} workspaceId={wsId} /> : path ? <NoteEditor key={`${wsId}:${path}`} wsId={wsId} path={path} heading={heading} allNotes={paths} folders={folders}
        showDetails={showDetails} toggleDetails={() => setShowDetails(value => !value)} newNote={newNote}
        focusNote={focusNote} toggleFocus={() => setFocusNote(value => !value)}
        live={pendingEditor?.live ?? preferences.data?.live ?? false} liveBusy={preferencesBusy}
        changeLive={value => savePreference({ kind: "editor", live: value })} autosave={preferences.data?.autosave === true}
        opensIn={preferences.data ? preferences.data.opensIn ?? "edit" : undefined} /> : (
        <section className="note-empty">
          <div className="note-tab-bar">
            <NoteTabs key={wsId} workspace={wsId} current={null} notes={paths} onNew={() => newNote()} />
            <div className="note-tab-actions"><ChatBesidePage /></div>
          </div>
          {/* As Manuscript's empty editor: what to do next, as two quiet actions. */}
          <div className="note-empty-body">
            <h2>No note is open</h2>
            <p>Choose one in the file list, or find it by name.</p>
            <div className="note-empty-actions">
              <button type="button" className="btn btn-primary" onClick={() => newNote()}><Icon name="plus" />Add a note</button>
              <button type="button" onClick={() => window.dispatchEvent(new Event("nexus:palette"))} aria-keyshortcuts="Control+O">
                <Icon name="search" />Go to a note<span className="kbd-pair"><kbd>Ctrl</kbd><kbd>O</kbd></span></button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

/** The new-note form, in a dialog (nexus-refresh, 2 December: Manuscript's empty state opens it). */
function NewNoteForm({ folders, templates, zone }: {
  folders: string[];
  /** Notes under templates/ (D5); a new note can start from one. */
  templates: string[];
  /** The workspace zone, for {{date}} and {{time}}. */
  zone: string | null;
}) {
  const navigate = useNavigate();
  const client = useQueryClient();
  const [title, setTitle] = useState("");
  const [folder, setFolder] = useState("");
  const [template, setTemplate] = useState("");
  // The shell's Add note opens /notes?new=note: focus the title, then drop the flag so that a
  // reload or Back does not take focus again (wireframe features, Requirement 13.1).
  const [params, setParams] = useSearchParams();
  const titleField = useRef<HTMLInputElement>(null);
  const wantsNew = params.get("new") === "note";
  const [open, setOpen] = useState(false);
  const focusTitle = useRef(false);
  useEffect(() => {
    if (!wantsNew) return;
    setFolder(params.get("folder") ?? "");
    // The graph's "not yet written" nodes ask for the note by its title.
    const asked = params.get("title");
    if (asked !== null) setTitle(asked);
    if (open) titleField.current?.focus();
    else { focusTitle.current = true; setOpen(true); }
    const next = new URLSearchParams(params);
    next.delete("new");
    next.delete("folder");
    next.delete("title");
    setParams(next, { replace: true });
  }, [wantsNew, params, setParams, open]);
  useEffect(() => {
    if (open && focusTitle.current) { focusTitle.current = false; titleField.current?.focus(); }
  }, [open]);
  const create = useMutation({
    mutationFn: async (input: { path: string; title: string; template: string }) => {
      const content = input.template
        ? fillTemplate((await api.get<NoteView>(`/notes/content?path=${encodeURIComponent(input.template)}`)).content,
          templateValues(input.title, zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone))
        : `# ${input.title}\n\n`;
      return api.post<NoteView>("/notes", { path: input.path, content });
    },
    onSuccess: (note, input) => {
      void client.invalidateQueries({ queryKey: ["notes"] });
      setTitle("");
      setFolder("");
      setTemplate("");
      setOpen(false);
      notify(`Added “${input.title}”${input.path.includes("/") ? ` in “${input.path.split("/").slice(0, -1).join("/")}”` : ""}`);
      // A new note opens in a tab of its own (W16): clicking in the tree reuses the tab.
      navigate(notePathParam(note.path) + "&edit=1", { state: { newTab: true } });
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const clean = title.trim();
    if (!clean) return;
    const dir = folder.trim().replace(/^[/\\]+|[/\\]+$/g, "");
    create.mutate({ path: `${dir ? dir + "/" : ""}${clean}.md`, title: clean, template: templates.includes(template) ? template : "" });
  };
  return (
    <Modal open={open} onClose={() => setOpen(false)} title="Add note" className="new-note-dialog">
    <form className="new-note" onSubmit={submit} aria-label="Add a note">
      <label>Title<input ref={titleField} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Meeting notes" required /></label>
      <label>Folder (optional)<input value={folder} onChange={(e) => setFolder(e.target.value)} placeholder="meetings" list="known-folders" /></label>
      <datalist id="known-folders">
        {folders.map((f) => <option key={f} value={f} />)}
      </datalist>
      <label>Template<select value={template} onChange={(e) => setTemplate(e.target.value)}>
        <option value="">Blank note</option>
        {templates.map((t) => <option key={t} value={t}>{templateName(t)}</option>)}
        {templates.length === 0 ? <option value="" disabled>Notes in templates/ appear here</option> : null}
      </select></label>
      <div className="row new-note-actions"><button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={create.isPending}><Icon name="plus" />Add note</button></div>
      {create.error ? <ErrorNote error={create.error} /> : null}
    </form>
    </Modal>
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
function NoteEditor({ wsId, path, heading, allNotes, folders, showDetails, toggleDetails, newNote, focusNote, toggleFocus, live, liveBusy, changeLive, autosave, opensIn }: {
  wsId: string; path: string; heading: string | null; allNotes: string[]; folders: string[];
  showDetails: boolean; toggleDetails: () => void; newNote: () => void;
  focusNote: boolean; toggleFocus: () => void;
  live: boolean; liveBusy: boolean; changeLive: (value: boolean) => void;
  /** Save about 1.5 s after typing stops (DEC-048). */
  autosave: boolean;
  /** How a note opens: in Edit, with live preview when it is on (DEC-132). Unknown while loading. */
  opensIn: "edit" | "preview" | undefined;
}) {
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
  // The "Add a property" form above the preview (D5), for a note with or without properties.
  const [addingProperty, setAddingProperty] = useState(false);
  // A note opens in Edit (Will, 4 December 2026, DEC-132), except at a heading, a line or a
  // change under review, which Preview shows in place.
  const jumping = !!heading || !!changeParam || lineParam !== null;
  const wantsEdit = params.get("edit") === "1" || stored !== null;
  const [mode, setMode] = useState<"preview" | "edit" | "split">(!jumping && (wantsEdit || opensIn !== "preview") ? "edit" : "preview");
  // The preference may arrive after the note: a profile that opens notes in Preview applies once.
  const opensKnown = useRef(opensIn !== undefined);
  useEffect(() => {
    if (opensKnown.current || opensIn === undefined) return;
    opensKnown.current = true;
    if (opensIn === "preview" && !wantsEdit) setMode((m) => (m === "edit" ? "preview" : m));
  }, [opensIn, wantsEdit]);
  const [restored] = useState(stored !== null);
  const duplicate = useMutation({ mutationFn: (revision: string) => api.post<{ path: string }>("/notes/duplicate", { path, workspaceId: wsId, revision }),
    onSuccess: (copy) => { void client.invalidateQueries({ queryKey: ["notes"] }); notify(`Duplicated “${noteName(path)}” as “${noteName(copy.path)}”`); } });
  const openChanges = useOpenChanges().filter((c) => c.kind === "note.replaceSpan" && c.file === path);
  const pendingBlocks = openChanges.flatMap((c) => (c.lines ? [{ start: c.lines.start, end: c.lines.end, changeId: c.changeId, state: c.state }] : []));
  const [conflict, setConflict] = useState<{ content: string; revision: string } | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);

  const base = stored?.base ?? note.data?.revision ?? null;
  // A newer file on disk while a draft is open: keep the draft, flag the difference.
  const diskChanged = !!(note.data && stored && note.data.revision !== stored.base && !conflict);

  const save = useMutation({
    mutationFn: (body: { content: string; baseRevision: string; autosave?: boolean }) => api.put<NoteView>("/notes/content", { path, ...body }),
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
  const outline = useMemo(() => dirty && !showSaved ? parseHeadings(text) : note.data?.headings ?? [], [dirty, showSaved, text, note.data]);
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
  const targetSlug = params.get("outline") === "1" ? outline.find(h => h.slug === heading)?.slug ?? null : resolved?.slug ?? null;
  useEffect(() => {
    if (mode === "edit" || !targetSlug) return;
    const el = previewRef.current?.querySelector<HTMLElement>(`#h-${CSS.escape(targetSlug)}`);
    if (!el) return;
    revealAboveBar(el);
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
    if (mode === "edit" || key === null || revealedLine.current === key) return;
    const el = previewRef.current?.querySelector<HTMLElement>(".line-target");
    if (!el) return;
    revealedLine.current = key;
    requestAnimationFrame(() => revealAboveBar(el));
  }, [lineParam, passageLine, showSaved, path, mode, note.dataUpdatedAt]);

  // Reaching a change: switch to preview, scroll to and briefly highlight the exact block.
  useEffect(() => { if (changeParam) setMode("preview"); }, [changeParam]);
  const revealedChange = useRef<string | null>(null);
  useEffect(() => {
    if (mode === "edit" || !changeParam || revealedChange.current === changeParam) return;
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
  // Autosave (DEC-048): the draft is saved 1.5 s after typing stops, through the same
  // revision-checked save. A conflict, a newer file on disk or a failed save stops it until the
  // user resolves it; Ctrl+S still saves at once and always records a version.
  const autosaveReady = autosave && dirty && draft !== null && !!base && !conflict && !diskChanged && !save.isPending && !save.isError;
  useEffect(() => {
    if (!autosaveReady) return;
    const t = setTimeout(() => { if (draft !== null && base) save.mutate({ content: draft, baseRevision: base, autosave: true }); }, 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autosaveReady, draft, base]);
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
  const status = save.isPending ? "Saving…" : dirty ? (autosave && !conflict && !diskChanged ? "Editing…" : "Unsaved changes") : "Saved";
  const words = text.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)?.length ?? 0;

  return (
    <>
      <section className="note-main" aria-labelledby="note-title">
        <div className="note-chrome">
          <div className="note-tab-bar">
            <NoteTabs workspace={wsId} current={path} notes={allNotes} onNew={newNote} />
            <div className="note-tab-actions">
              <ChatBesidePage />
              <button type="button" className="note-icon note-focus-toggle" aria-label="Focus on note" title="Focus on note"
                aria-pressed={focusNote} aria-controls="sidebar" onClick={toggleFocus}><Icon name="fit" /></button>
              <button type="button" className="note-icon" aria-label="Note details" title="Note details"
                aria-expanded={showDetails} aria-controls="note-details" onClick={toggleDetails}><Icon name="split" /></button>
            </div>
          </div>
          <div className="note-bar">
            <p className="crumbs note-path" id="note-title"><PathCrumbs path={n.path} /></p>
            <div className="note-bar-actions">
              {/* Live preview, as Manuscript's pilcrow: a checkbox named Live Markdown laid over the icon. */}
              {mode !== "preview" ? (
                <label className={`note-icon live-toggle${live ? " is-on" : ""}`} data-tip="Live preview: hide Markdown marks away from the cursor">
                  <input type="checkbox" checked={live} disabled={liveBusy} onChange={e => changeLive(e.target.checked)} />
                  <Icon name="pilcrow" /><span className="visually-hidden">Live Markdown</span>
                </label>
              ) : null}
              <div className="seg" role="group" aria-label="View">
                <button type="button" data-tip="Write the note" aria-pressed={mode === "edit"} onClick={() => { setMode("edit"); setShowSaved(false); if (heading) setParams({ path }); }}><Icon name="edit" />Edit</button>
                <button type="button" data-tip="Markdown beside its preview" aria-pressed={mode === "split"} onClick={() => { setMode("split"); setShowSaved(false); }}><Icon name="split" />Split</button>
                <button type="button" data-tip="The note as it reads" aria-pressed={mode === "preview"} onClick={() => setMode("preview")}><Icon name="eye" />Preview</button>
              </div>
              {/* With autosave on there is nothing to press: the note saves as you pause, and Ctrl+S still
                  keeps a version (Will, 2 December). The button returns when autosave is off. */}
              {!autosave ? <button type="button" className={dirty ? "btn btn-primary note-save" : "btn note-save"} data-tip="Save now and keep a version (Ctrl+S)" onClick={doSave} disabled={!dirty || save.isPending}>{save.isPending ? "Saving" : "Save"}</button> : null}
            </div>
          </div>
        </div>
        <div className={mode === "split" ? "doc-wrap split-view" : "doc-wrap"}>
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
            {mode !== "edit" && passageUncertain ? (
              <div className="notice" role="status" data-testid="passage-uncertain">
                <p>Your unsaved draft of this note differs from the saved version, and Nexus cannot tell where the link is in the draft, so nothing is marked.</p>
                <button type="button" className="link-button" ref={showSavedButton} onClick={() => setShowSaved(true)}>Show the saved version</button>
              </div>
            ) : null}
            {mode !== "edit" && showSaved && lineParam !== null ? (
              <div className="notice" role="status" data-testid="passage-saved">
                <p>This is the saved version, with the linked passage marked. Your unsaved draft is kept.</p>
                <button type="button" className="link-button" onClick={() => { backToDraft.current = true; setShowSaved(false); }}>Back to my draft</button>
              </div>
            ) : null}
            {extraNotes.aboveContent.map((Slot, i) => <Slot key={i} path={n.path} />)}
            <div className="note-panes">
              {mode !== "preview" && (
                <div className="note-source">
                  <label htmlFor="note-editor" className="visually-hidden">Markdown for {n.path}</label>
                  {live ? <Suspense fallback={<p role="status">Opening editor…</p>}><LiveMarkdownEditor value={text} onChange={setText} notes={allNotes} path={n.path} /></Suspense>
                    : <WikilinkEditor id="note-editor" value={text} onChange={setText} notes={allNotes} path={n.path} describedBy="save-help" />}
                  <p id="save-help" className="visually-hidden">Ctrl+S saves. Type [[ to link a note, then # for one of its headings.</p>
                </div>
              )}
              {mode !== "edit" && (() => {
                // Properties show above the preview, and their lines are blank in it, so every
                // other line keeps its number for highlights and linked passages (D5).
                const shown = showSaved ? n.content : text;
                const fm = readFrontMatter(shown);
                return (
                  <div ref={previewRef} className="note-doc">
                    {fm || addingProperty ? <NoteProperties fm={fm} text={text} onChange={setText} readOnly={showSaved}
                      adding={addingProperty} onAdding={setAddingProperty} /> : null}
                    <MarkdownPreview content={fm ? maskFrontMatter(shown, fm) : shown} notes={allNotes} issueKeys={issueKeys} issueStatus={issueStatus} targetSlug={targetSlug} pending={draft === null || showSaved ? pendingBlocks : []} path={n.path} targetLine={passageLine} />
                  </div>
                );
              })()}
            </div>
            {save.error && !(save.error instanceof ApiError && save.error.code === "REVISION_MISMATCH") ? <ErrorNote error={save.error} /> : null}
          </div>
        </div>
        <footer className="note-status"><NoteEdited modifiedAt={n.modifiedAt} /><span className="save-state" role="status">{status}</span>
          <span>{words} {words === 1 ? "word" : "words"}</span></footer>
      </section>
      <aside className="details note-side" id="note-details" aria-label="About this note" hidden={!showDetails}>
        <section className="details-group">
          <h2>File</h2>
          <div className="file-actions">
            <button type="button" className="btn btn-primary btn-sm" disabled={showSaved}
              onClick={() => { if (mode === "edit") setMode("split"); setAddingProperty(true); }}><Icon name="plus" />Add a property</button>
            <NoteHistory workspaceId={wsId} path={path} disabled={dirty || save.isPending || openChanges.length > 0} />
            <MergeNote workspaceId={wsId} path={path} notes={allNotes} disabled={dirty || save.isPending || openChanges.length > 0} />
            <button className="link-button" disabled={duplicate.isPending} onClick={() => duplicate.mutate(n.revision)}>Duplicate saved note</button>
            {duplicate.data && <p role="status">Copy created. <Link to={notePathParam(duplicate.data.path)}>Open {duplicate.data.path}</Link></p>}
            {duplicate.error && <ErrorNote error={duplicate.error} />}
            <MoveNote workspaceId={wsId} path={path} revision={n.revision} folders={folders} dirty={dirty || save.isPending} />
            <TrashNote workspaceId={wsId} path={path} revision={n.revision} disabled={dirty || save.isPending || openChanges.length > 0} />
          </div>
        </section>
        <section className="details-group" aria-label="Note outline">
          <h2>Outline</h2>
          {outline.length === 0 ? <p className="muted">No headings.</p> : (
            <ol className="outline">
              {outline.map((h) => (
                <li key={h.slug} data-depth={Math.min(h.depth, 4)}>
                  <Link to={notePathParam(n.path, h.slug) + (dirty && !showSaved ? "&outline=1" : "")} onClick={() => setMode("preview")}>{h.text || "(untitled)"}</Link>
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
        <OutgoingLinks text={showSaved ? n.content : text} from={n.path} notes={allNotes} />
        <Backlinks path={n.path} />
        <LocalGraph path={n.path} />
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
      <strong>{name.replace(/\.md$/i, "")}<span className="visually-hidden">{name.match(/\.md$/i)?.[0]}</span></strong>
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
