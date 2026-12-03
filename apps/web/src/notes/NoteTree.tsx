import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation, useNavigate } from "react-router";
import { noteNodeId } from "@nexus/schema";
import { api, notePathParam } from "../api";
import { treeOrder, type TreeOrder, type TreeTimes } from "./tree-sort";
import { Icon } from "../components/Icon";
import { attachmentUrl } from "./attachments";
import { ContextAction, ContextActions, menuPoint, type MenuPoint } from "./ContextActions";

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

// Set the initial disclosure once. Subsequent draft edits and list refreshes
// leave the browser's keyboard, focus and open/closed state intact.
function initiallyOpen(folder: HTMLDetailsElement | null) {
  if (folder) folder.open = true;
}

export function NoteTree({ paths, folders, current, withDrafts, files, bookmarks, bookmarksBusy, setBookmark, toolbarStart, toolbarEnd, aboveTree, onNewNote, onNewFolder, onArchive, onDelete }: {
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
  /** Archive a note, or ask before moving it to Recently deleted (2 December). */
  onArchive?: (path: string) => void;
  onDelete?: (path: string) => void;
}) {
  const [order, setOrder] = useState<TreeOrder>("name-asc"), [options, setOptions] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [context, setContext] = useState<{ at: MenuPoint; path: string; folder: boolean } | null>(null);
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
    setContext({ at: menuPoint(event), path, folder });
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
          <details ref={initiallyOpen}>
            <summary className="folder" title={folder.path} data-folder={folder.path}
              onClick={() => requestAnimationFrame(() => setCollapsed(!tree.current?.querySelector("details[open]")))}
              onContextMenu={e => openContext(e, folder.path, true)} onKeyDown={e => openContext(e, folder.path, true)}>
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
          <Link ref={current === path ? currentLink : undefined} to={/\.md$/i.test(path) ? notePathParam(path) : attachmentUrl(path)}
            aria-current={current === path ? "page" : undefined} title={path}
            onContextMenu={e => openContext(e, path, false)} onKeyDown={e => openContext(e, path, false)}>
            <Icon name="note" /><span className="tree-name">{path.split("/").pop()!.replace(/\.md$/i, "")}</span>
            {withDrafts.has(path) && <span className="draft-dot" title="Unsaved draft"><span className="visually-hidden"> · unsaved draft</span></span>}
          </Link>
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
    {bookmarks.some(path => paths.includes(path) || folders.includes(path) || files.includes(path)) && <details className="file-bookmarks">
      <summary><Icon name="bookmark" />Bookmarks</summary>
      <ul>{bookmarks.filter(path => paths.includes(path) || folders.includes(path) || files.includes(path)).map(path =>
        <li key={path}><button type="button" className="link-button" title={path} onClick={() => {
          if (folders.includes(path)) revealFolder(path);
          else navigate(paths.includes(path) ? notePathParam(path) : attachmentUrl(path));
        }}>{path}</button></li>)}</ul>
    </details>}
    {(paths.length > 0 || files.length > 0 || hasFolders) && <ul ref={tree} className="tree" aria-label="Note files">{rows(root, 0)}</ul>}
    {feedback && <p className="file-feedback" role="status">{feedback}</p>}
    {context && <ContextActions at={context.at} label={context.folder ? "Folder actions" : "File actions"} dismiss={() => setContext(null)}>
      {context.folder ? <>
        <ContextAction icon="plus" onClick={() => { setContext(null); onNewNote(context.path); }}>New note</ContextAction>
        <ContextAction icon="folder-plus" onClick={() => { setContext(null); onNewFolder(context.path); }}>New folder</ContextAction>
      </> : <>
        <ContextAction icon="note" onClick={() => {
          setContext(null);
          navigate(paths.includes(context.path) ? notePathParam(context.path) : attachmentUrl(context.path));
        }}>Open file</ContextAction>
        {paths.includes(context.path) && <ContextAction icon="graph" onClick={() => {
          setContext(null);
          navigate("/graph?focus=" + encodeURIComponent(noteNodeId(context.path)));
        }}>Show in graph</ContextAction>}
      </>}
      <hr />
      <ContextAction icon="bookmark" disabled={bookmarksBusy} onClick={() => {
        setBookmark(context.path, !bookmarks.includes(context.path));
        setContext(null);
        context.at.trigger.focus({ preventScroll: true });
      }}>{bookmarks.includes(context.path) ? "Remove bookmark" : "Bookmark"}</ContextAction>
      <ContextAction icon="copy" onClick={async () => {
        setContext(null);
        context.at.trigger.focus({ preventScroll: true });
        try { await navigator.clipboard.writeText(context.path); setFeedback("Relative path copied."); }
        catch { setFeedback(`Relative path is ${context.path}`); }
      }}>Copy relative path</ContextAction>
      {!context.folder && paths.includes(context.path) && (onArchive || onDelete) ? <>
        <hr />
        {onArchive ? <ContextAction icon="archive" onClick={() => { setContext(null); onArchive(context.path); }}>Archive</ContextAction> : null}
        {onDelete ? <ContextAction icon="trash" danger onClick={() => { setContext(null); onDelete(context.path); }}>Delete…</ContextAction> : null}
      </> : null}
    </ContextActions>}
  </>;
}
