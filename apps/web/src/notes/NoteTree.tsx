import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation, useNavigate } from "react-router";
import { noteNodeId } from "@nexus/schema";
import { api, notePathParam } from "../api";
import { treeOrder, type TreeOrder, type TreeTimes } from "./tree-sort";
import { Icon } from "../components/Icon";
import { attachmentUrl } from "./attachments";
import { ContextAction, ContextActions, ContextSubmenu, menuPoint, type MenuPoint } from "./ContextActions";
import { notify } from "../shell/actionCards";

interface Folder {
  path: string;
  folders: Map<string, Folder>;
  notes: string[];
}

function buildTree(paths: readonly string[], folders: readonly string[], compare: (a: string, b: string) => number): Folder {
  const root: Folder = { path: "", folders: new Map(), notes: [] };
  function ensureFolder(parts: string[]) {
    let parent = root;
    for (const name of parts) {
      let folder = parent.folders.get(name);
      if (!folder) {
        folder = { path: parent.path ? parent.path + "/" + name : name, folders: new Map(), notes: [] };
        parent.folders.set(name, folder);
      }
      parent = folder;
    }
    return parent;
  }
  for (const folder of folders) ensureFolder(folder.split("/"));
  for (const path of paths) ensureFolder(path.split("/").slice(0, -1)).notes.push(path);
  function sort(branch: Folder) {
    branch.folders = new Map([...branch.folders].sort(([, a], [, b]) => compare(a.path, b.path)));
    branch.notes.sort(compare);
    for (const child of branch.folders.values()) sort(child);
  }
  sort(root);
  return root;
}

// Which folders are open, kept for each workspace (Will, 4 December 2026, DEC-132): a workspace's
// first visit shows its folders folded, and later visits open the tree as it was left. The browser
// tests start with folders open (NEXUS_FOLDERS_START).
const TREE_KEY = "nexus.tree-open.v1:";
interface TreeMemory { open: string[]; known: string[] }
function readMemory(workspace: string): TreeMemory | null {
  try {
    const data = JSON.parse(localStorage.getItem(TREE_KEY + workspace) ?? "null") as Partial<TreeMemory> | null;
    const strings = (v: unknown) => (Array.isArray(v) ? v.filter((p): p is string => typeof p === "string") : []);
    return data && Array.isArray(data.open) ? { open: strings(data.open), known: strings(data.known) } : null;
  } catch { return null; }
}

/** Opens a note in a tab of its own, as Ctrl or the middle button asks (DEC-132). */
export const NEW_TAB = { newTab: true } as const;

const noteName = (path: string) => path.split("/").pop()!.replace(/\.md$/i, "");

/**
 * Renaming a note or a folder in place, in its row (Will, 3 December: the note's own Rename button
 * went, and as in Manuscript the tree renames; folders too since DEC-140, by F2 or the menu). Enter
 * renames and Escape keeps the name; leaving the field renames only when the name changed.
 */
function TreeRename({ path, depth, folder = false, rename, done }: {
  path: string; depth: number; folder?: boolean; rename: (path: string, name: string) => Promise<string>; done: (path: string) => void;
}) {
  const shown = folder ? path.split("/").pop()! : noteName(path);
  const [name, setName] = useState(shown);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    const next = name.trim();
    if (busy) return;
    if (!next || next === shown) { done(path); return; }
    setBusy(true);
    setError("");
    try { done(await rename(path, next)); }
    catch (failure) { setError(failure instanceof Error ? failure.message : `Could not rename the ${folder ? "folder" : "note"}.`); setBusy(false); }
  };
  return <form className="tree-rename" aria-label={`Rename ${shown}`} onSubmit={submit} style={{ "--tree-depth": depth } as CSSProperties}>
    <input autoFocus aria-label={folder ? "New folder name" : "New note name"} value={name} maxLength={255} required disabled={busy} spellCheck={false}
      onFocus={e => e.target.select()} onChange={e => { setName(e.target.value); setError(""); }}
      onKeyDown={e => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); done(path); } }}
      onBlur={() => { if (!busy) { if (error || name.trim() === shown) done(path); else void submit(); } }} />
    {error ? <p className="field-error" role="alert">{error}</p> : null}
  </form>;
}

export function NoteTree({ workspace, workspaceRoot, foldersStart, paths, folders, current, withDrafts, files, bookmarks, bookmarksBusy, setBookmark, toolbarStart, toolbarEnd, aboveTree, onNewNote, onNewFolder, onRename, onArchive, onDelete, onRenameFolder, onMoveFolder, onDeleteFolder }: {
  /** The workspace's id, under which the open folders are remembered. */
  workspace: string;
  /** The workspace's folder on disk, for Copy path's full path and Show in system explorer. */
  workspaceRoot?: string | null;
  /** Whether a workspace's folders start open or folded on its first visit; unknown while loading. */
  foldersStart: "open" | "closed" | undefined;
  paths: readonly string[];
  folders: readonly string[];
  files: readonly string[];
  current: string | null;
  withDrafts: ReadonlySet<string>;
  bookmarks: readonly string[];
  bookmarksBusy: boolean;
  setBookmark: (path: string, checked: boolean) => void;
  toolbarStart: ReactNode;
  toolbarEnd: ReactNode;
  aboveTree: ReactNode;
  onNewNote: (folder: string) => void;
  onNewFolder: (parent: string) => void;
  /** Rename a note in its folder; rejects with the reason when it cannot. */
  onRename?: (path: string, name: string) => Promise<string>;
  /** Archive a note, or ask before moving it to Recently deleted (2 December). */
  onArchive?: (path: string) => void;
  onDelete?: (path: string) => void;
  /** A folder's Rename, Move folder to and Delete, as Manuscript's folder menu (DEC-140). */
  onRenameFolder?: (path: string, name: string) => Promise<string>;
  onMoveFolder?: (path: string) => void;
  onDeleteFolder?: (path: string) => void;
}) {
  const [order, setOrder] = useState<TreeOrder>("name-asc"), [options, setOptions] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const memory = useRef<TreeMemory | null | undefined>(undefined);
  if (memory.current === undefined) memory.current = readMemory(workspace);
  // One stable ref for each folder, so a list refresh leaves its open state as the user left it.
  const folderRefs = useRef(new Map<string, (el: HTMLDetailsElement | null) => void>());
  const folderRef = (path: string) => {
    let ref = folderRefs.current.get(path);
    if (!ref) {
      ref = (el) => {
        if (!el) return;
        const m = memory.current;
        el.open = m ? m.open.includes(path) || (foldersStart === "open" && !m.known.includes(path)) : foldersStart === "open";
      };
      folderRefs.current.set(path, ref);
    }
    return ref;
  };
  const [context, setContext] = useState<{ at: MenuPoint; path: string; folder: boolean } | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [copyOpen, setCopyOpen] = useState(false);
  // Whether the folder being renamed was open, so it opens again under its new name.
  const renamedOpen = useRef(false);
  const [feedback, setFeedback] = useState("");
  const includeFiles = files.length > 0;
  const times = useQuery({ queryKey: ["tree-times", includeFiles], enabled: options || !order.startsWith("name"),
    queryFn: () => api.get<TreeTimes>("/notes/tree-times?files=" + Number(includeFiles)) });
  const root = useMemo(() => buildTree([...paths, ...files], folders, treeOrder(order, times.data?.times)), [paths, files, folders, order, times.data]);
  const tree = useRef<HTMLUListElement>(null);
  const currentLink = useRef<HTMLAnchorElement>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const listed = current !== null && (paths.includes(current) || files.includes(current));
  const remember = () => {
    const list = tree.current;
    if (!list) return;
    const folderOf = (s: HTMLElement) => s.dataset.folder!;
    const open = Array.from(list.querySelectorAll<HTMLElement>("details[open] > summary[data-folder]"), folderOf);
    memory.current = { open, known: Array.from(list.querySelectorAll<HTMLElement>("summary[data-folder]"), folderOf) };
    try { localStorage.setItem(TREE_KEY + workspace, JSON.stringify(memory.current)); } catch { /* The tree still works without storage. */ }
    setCollapsed(open.length === 0);
  };
  useLayoutEffect(() => { setCollapsed(!tree.current?.querySelector("details[open]")); }, [foldersStart]);
  // Ctrl, Cmd or the middle button opens a note in a new tab; a plain click reuses the tab.
  const openInNewTab = (event: MouseEvent<HTMLAnchorElement>, path: string) => {
    const wants = event.type === "auxclick" ? event.button === 1 : event.ctrlKey || event.metaKey;
    if (!wants || !/\.md$/i.test(path)) return;
    event.preventDefault();
    navigate(notePathParam(path), { state: NEW_TAB });
  };

  useLayoutEffect(() => {
    const list = tree.current;
    const link = currentLink.current;
    if (!list || !link) return;
    for (let folder = link.closest("details"); folder; folder = folder.parentElement?.closest("details") ?? null) {
      folder.open = true;
      setCollapsed(false);
    }
    // Scroll only the file list, leaving the note's heading and keyboard focus alone.
    const box = list.getBoundingClientRect();
    const row = link.getBoundingClientRect();
    if (row.top < box.top) list.scrollTop += row.top - box.top;
    else if (row.bottom > box.bottom) list.scrollTop += row.bottom - box.bottom;
  }, [current, location.key, listed]);

  const openContext = (event: KeyboardEvent<HTMLElement> | MouseEvent<HTMLElement>, path: string, folder: boolean) => {
    if ("key" in event && event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10")) return;
    event.preventDefault();
    setFeedback("");
    setCopyOpen(false);
    setContext({ at: menuPoint(event), path, folder });
  };
  // What may be renamed and deleted, by the menu or by F2 and Delete on its row (DEC-140).
  const canRename = (path: string, folder: boolean) => folder ? !!onRenameFolder : paths.includes(path) && !!onRename && !withDrafts.has(path);
  const canDelete = (path: string, folder: boolean) => folder ? !!onDeleteFolder : paths.includes(path) && !!onDelete;
  const startRename = (path: string, folder: boolean) => {
    renamedOpen.current = folder && !!tree.current?.querySelector<HTMLElement>(`summary[data-folder="${CSS.escape(path)}"]`)?.closest("details")?.open;
    setRenaming(path);
  };
  const rowKeys = (event: KeyboardEvent<HTMLElement>, path: string, folder: boolean) => {
    if (event.key === "F2" && canRename(path, folder)) { event.preventDefault(); startRename(path, folder); }
    else if (event.key === "Delete" && canDelete(path, folder)) { event.preventDefault(); (folder ? onDeleteFolder : onDelete)?.(path); }
    else openContext(event, path, folder);
  };
  // Copy path's full path, in the system's own form.
  const fullPath = (path: string) => {
    if (!workspaceRoot) return path;
    const sep = workspaceRoot.includes("\\") ? "\\" : "/";
    return workspaceRoot.replace(/[\\/]+$/, "") + sep + path.split("/").join(sep);
  };
  const copy = async (path: string, full: boolean) => {
    const text = full ? fullPath(path) : path;
    setContext(null);
    context?.at.trigger.focus({ preventScroll: true });
    try { await navigator.clipboard.writeText(text); setFeedback(full ? "Full path copied." : "Relative path copied."); }
    catch { setFeedback(`${full ? "Full" : "Relative"} path is ${text}`); }
  };
  const showFolder = async (path: string) => {
    setContext(null);
    if (!(await window.nexusNative?.showFolder(fullPath(path)))) notify("The folder could not be shown.", { tone: "error" });
  };
  // Focus goes back to the note's row, under its new name once the list has it.
  const endRename = (path: string) => {
    setRenaming(null);
    let tries = 20;
    const focusRow = () => {
      const row = tree.current?.querySelector<HTMLElement>(`a[title="${CSS.escape(path)}"]`);
      if (row) row.focus({ preventScroll: true });
      else if (tries-- > 0) requestAnimationFrame(focusRow);
    };
    requestAnimationFrame(focusRow);
  };
  // A renamed folder keeps its focus, and opens again if it was open.
  const endFolderRename = (path: string) => {
    setRenaming(null);
    let tries = 20;
    const focusRow = () => {
      const row = tree.current?.querySelector<HTMLElement>(`summary[data-folder="${CSS.escape(path)}"]`);
      if (!row) { if (tries-- > 0) requestAnimationFrame(focusRow); return; }
      const folder = row.closest("details");
      if (folder && renamedOpen.current) folder.open = true;
      row.focus({ preventScroll: true });
    };
    requestAnimationFrame(focusRow);
  };
  const revealFolder = (path: string) => {
    const summary = tree.current?.querySelector<HTMLElement>(`summary[data-folder="${CSS.escape(path)}"]`);
    for (let target = summary?.closest("details"); target; target = target.parentElement?.closest("details")) target.open = true;
    if (summary) {
      setCollapsed(false);
      summary.scrollIntoView({ block: "nearest" });
      summary.focus({ preventScroll: true });
    }
  };

  function rows(parent: Folder, depth: number) {
    return <>
      {Array.from(parent.folders, ([name, folder]) => (
        <li key={folder.path}>
          {renaming === folder.path && onRenameFolder ? <TreeRename path={folder.path} depth={depth} folder rename={onRenameFolder} done={endFolderRename} /> : null}
          <details ref={folderRef(folder.path)} onToggle={remember} className={renaming === folder.path ? "is-renaming" : undefined}>
            <summary className="folder" title={folder.path} data-folder={folder.path}
              onContextMenu={e => openContext(e, folder.path, true)} onKeyDown={e => rowKeys(e, folder.path, true)}>
              <Icon name="chevron-right" /><span className="folder-name">{name}</span>
            </summary>
            <ul aria-label={folder.path} style={{ "--tree-depth": depth + 1 } as CSSProperties}>
              {rows(folder, depth + 1)}
            </ul>
          </details>
        </li>
      ))}
      {parent.notes.map(path => (
        <li key={path}>
          {renaming === path && onRename ? <TreeRename path={path} depth={depth} rename={onRename} done={endRename} /> : (
            <Link ref={current === path ? currentLink : undefined} to={/\.md$/i.test(path) ? notePathParam(path) : attachmentUrl(path)}
              aria-current={current === path ? "page" : undefined} title={path}
              onClick={e => openInNewTab(e, path)} onAuxClick={e => openInNewTab(e, path)}
              onContextMenu={e => openContext(e, path, false)} onKeyDown={e => rowKeys(e, path, false)}>
              {/* No file icon, as Manuscript's quieter tree (Will, 3 December). */}
              <span className="tree-name">{noteName(path)}</span>
              {withDrafts.has(path) && <span className="draft-dot" title="Unsaved draft"><span className="visually-hidden"> · unsaved draft</span></span>}
            </Link>
          )}
        </li>
      ))}
    </>;
  }

  const expand = () => {
    tree.current?.querySelectorAll("details").forEach(d => { d.open = collapsed; });
    setCollapsed(value => !value);
  };
  const hasFolders = root.folders.size > 0;
  return <>
    <div className="files-toolbar" role="group" aria-label="File actions">
      {toolbarStart}
      <button type="button" className="note-icon" title="Change sort order" aria-label="Change sort order"
        aria-expanded={options} aria-controls="tree-options" onClick={() => setOptions(value => !value)}><Icon name="sort" /></button>
      <button type="button" className="note-icon" title={collapsed ? "Expand all" : "Collapse all"}
        aria-label={collapsed ? "Expand all" : "Collapse all"} disabled={!hasFolders} onClick={expand}><Icon name={collapsed ? "expand" : "collapse"} /></button>
      {toolbarEnd}
    </div>
    <div className="tree-options" id="tree-options" hidden={!options}>
      <label>Sort files<select value={order} onChange={e => setOrder(e.target.value as TreeOrder)}>
        <option value="name-asc">Name A–Z</option><option value="name-desc">Name Z–A</option>
        <option value="modified-desc">Modified newest first</option><option value="modified-asc">Modified oldest first</option>
        {times.data?.hasCreation && <><option value="created-desc">File created newest first</option><option value="created-asc">File created oldest first</option></>}
      </select></label>
    </div>
    {aboveTree}
    {/* Bookmarks, as Manuscript's: a quiet heading that folds, each item by its name (its path in the tip). */}
    {bookmarks.some(path => paths.includes(path) || folders.includes(path) || files.includes(path)) && <details className="file-bookmarks" open>
      <summary><Icon name="chevron-right" />Bookmarks</summary>
      <ul>{bookmarks.filter(path => paths.includes(path) || folders.includes(path) || files.includes(path)).map(path =>
        <li key={path}><button type="button" className="bookmark-row" title={path} aria-current={current === path ? "page" : undefined} onClick={() => {
          if (folders.includes(path)) revealFolder(path);
          else navigate(paths.includes(path) ? notePathParam(path) : attachmentUrl(path));
        }}>{folders.includes(path) ? <Icon name="folder" /> : null}<span className="tree-name">{noteName(path)}</span></button></li>)}</ul>
    </details>}
    {foldersStart !== undefined && (paths.length > 0 || files.length > 0 || hasFolders) && <ul ref={tree} className="tree" aria-label="Note files">{rows(root, 0)}</ul>}
    {feedback && <p className="file-feedback" role="status">{feedback}</p>}
    {context && <ContextActions at={context.at} label={context.folder ? "Folder actions" : "File actions"} dismiss={() => setContext(null)}>
      {/* A folder's menu, as Manuscript's (Will, 4 December 2026, DEC-140): add in it, move it,
          bookmark it, copy its path, show it in the system's file manager, rename, delete. */}
      {context.folder ? <>
        <ContextAction icon="plus" onClick={() => { setContext(null); onNewNote(context.path); }}>Add note</ContextAction>
        <ContextAction icon="folder-plus" onClick={() => { setContext(null); onNewFolder(context.path); }}>Add folder</ContextAction>
        {onMoveFolder ? <ContextAction icon="folder" onClick={() => { setContext(null); onMoveFolder(context.path); }}>Move folder to</ContextAction> : null}
      </> : <>
        <ContextAction icon="note" onClick={() => {
          setContext(null);
          navigate(paths.includes(context.path) ? notePathParam(context.path) : attachmentUrl(context.path));
        }}>Open file</ContextAction>
        {paths.includes(context.path) && <ContextAction icon="plus" onClick={() => {
          setContext(null);
          navigate(notePathParam(context.path), { state: NEW_TAB });
        }}>Open in new tab</ContextAction>}
        {paths.includes(context.path) && <ContextAction icon="graph" onClick={() => {
          setContext(null);
          navigate("/graph?focus=" + encodeURIComponent(noteNodeId(context.path)));
        }}>Show in graph</ContextAction>}
        {paths.includes(context.path) && onRename ? <ContextAction icon="edit" disabled={withDrafts.has(context.path)}
          hint={withDrafts.has(context.path) ? "Unsaved" : undefined} keys={{ label: "F2", key: "F2" }} onClick={() => { setContext(null); startRename(context.path, false); }}>Rename</ContextAction> : null}
      </>}
      <hr />
      {/* Removing a bookmark removes something, so it is red with the bin (DEC-138). */}
      <ContextAction icon={bookmarks.includes(context.path) ? "trash" : "bookmark"} danger={bookmarks.includes(context.path)} disabled={bookmarksBusy} onClick={() => {
        setBookmark(context.path, !bookmarks.includes(context.path));
        setContext(null);
        context.at.trigger.focus({ preventScroll: true });
      }}>{bookmarks.includes(context.path) ? "Remove bookmark" : "Bookmark"}</ContextAction>
      {/* Copy path opens beside its row: the path in the workspace, or the whole path on disk. */}
      <ContextSubmenu icon="copy" label="Copy path" open={copyOpen} onOpen={() => setCopyOpen(true)} onClose={() => setCopyOpen(false)}>
        <ContextAction onClick={() => void copy(context.path, false)}>Relative path</ContextAction>
        <ContextAction disabled={!workspaceRoot} onClick={() => void copy(context.path, true)}>Full path</ContextAction>
      </ContextSubmenu>
      {context.folder && workspaceRoot && window.nexusNative?.showFolder
        ? <ContextAction icon="folder-open" onClick={() => void showFolder(context.path)}>Show in system explorer</ContextAction> : null}
      {context.folder && (onRenameFolder || onDeleteFolder) ? <>
        <hr />
        {onRenameFolder ? <ContextAction icon="edit" keys={{ label: "F2", key: "F2" }} onClick={() => { setContext(null); startRename(context.path, true); }}>Rename</ContextAction> : null}
        {onDeleteFolder ? <ContextAction icon="trash" danger keys={{ label: "Del", key: "Delete" }} onClick={() => { setContext(null); onDeleteFolder(context.path); }}>Delete</ContextAction> : null}
      </> : null}
      {!context.folder && paths.includes(context.path) && (onArchive || onDelete) ? <>
        <hr />
        {onArchive ? <ContextAction icon="archive" onClick={() => { setContext(null); onArchive(context.path); }}>Archive</ContextAction> : null}
        {onDelete ? <ContextAction icon="trash" danger keys={{ label: "Del", key: "Delete" }} onClick={() => { setContext(null); onDelete(context.path); }}>Delete</ContextAction> : null}
      </> : null}
    </ContextActions>}
  </>;
}
