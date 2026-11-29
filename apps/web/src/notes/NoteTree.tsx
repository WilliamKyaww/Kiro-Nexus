import { useLayoutEffect, useMemo, useRef, type CSSProperties } from "react";
import { Link, useLocation } from "react-router";
import { notePathParam } from "../api";
import { Icon } from "../components/Icon";
import { attachmentUrl } from "./attachments";

interface Folder {
  path: string;
  folders: Map<string, Folder>;
  notes: string[];
}

function buildTree(paths: readonly string[], folders: readonly string[]): Folder {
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
  return root;
}

// Set the initial disclosure once. Subsequent draft edits and list refreshes
// leave the browser's keyboard, focus and open/closed state intact.
function initiallyOpen(folder: HTMLDetailsElement | null) {
  if (folder) folder.open = true;
}

export function NoteTree({ paths, folders, current, withDrafts, files }: {
  paths: readonly string[];
  folders: readonly string[];
  files: readonly string[];
  current: string | null;
  withDrafts: ReadonlySet<string>;
}) {
  const root = useMemo(() => buildTree([...paths, ...files], folders), [paths, files, folders]);
  const tree = useRef<HTMLUListElement>(null);
  const currentLink = useRef<HTMLAnchorElement>(null);
  const location = useLocation();
  const listed = current !== null && (paths.includes(current) || files.includes(current));

  useLayoutEffect(() => {
    const list = tree.current;
    const link = currentLink.current;
    if (!list || !link) return;
    for (let folder = link.closest("details"); folder; folder = folder.parentElement?.closest("details") ?? null) {
      folder.open = true;
    }
    // Scroll only the file list, leaving the note's heading and keyboard focus alone.
    const box = list.getBoundingClientRect();
    const row = link.getBoundingClientRect();
    if (row.top < box.top) list.scrollTop += row.top - box.top;
    else if (row.bottom > box.bottom) list.scrollTop += row.bottom - box.bottom;
  }, [current, location.key, listed]);

  function rows(parent: Folder, depth: number) {
    return <>
      {Array.from(parent.folders, ([name, folder]) => (
        <li key={folder.path}>
          <details ref={initiallyOpen}>
            <summary className="folder" title={folder.path}>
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
            aria-current={current === path ? "page" : undefined} title={path}>
            <Icon name="note" /><span className="tree-name">{path.split("/").pop()!.replace(/\.md$/i, "")}</span>
            {withDrafts.has(path) && <span className="draft-dot" title="Unsaved draft"><span className="visually-hidden"> · unsaved draft</span></span>}
          </Link>
        </li>
      ))}
    </>;
  }

  return paths.length || files.length || folders.length ? <ul ref={tree} className="tree" aria-label="Note files">{rows(root, 0)}</ul> : null;
}
