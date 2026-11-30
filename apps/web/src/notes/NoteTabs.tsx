import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { useLocation, useNavigate } from "react-router";
import { notePathParam } from "../api";
import { drafts } from "./drafts";

interface TabState { open: string[]; closed: string[] }
const prefix = "nexus.note-tabs.v1:";
function read(workspace: string): TabState {
  const paths = (value: unknown) => Array.isArray(value) ? [...new Set(value.filter((p): p is string => typeof p === "string" && p.length <= 512 && /\.md$/i.test(p)))] : [];
  try { const data = JSON.parse(sessionStorage.getItem(prefix + workspace) ?? "{}"); return { open: paths(data.open), closed: paths(data.closed) }; }
  catch { return { open: [], closed: [] }; }
}

export function NoteTabs({ workspace, current, notes }: { workspace: string; current: string | null; notes: string[] }) {
  const [tabs, setTabs] = useState(() => read(workspace));
  const nav = useNavigate(), location = useLocation();
  const group = useRef<HTMLDivElement>(null);
  const available = (p: string) => notes.includes(p) || !!drafts.get(workspace, p);
  const open = tabs.open.filter(available), closed = tabs.closed.filter(available);
  const update = (value: TabState) => {
    setTabs(value);
    try { sessionStorage.setItem(prefix + workspace, JSON.stringify(value)); } catch { /* Keep this view usable without storage. */ }
  };
  const selected = current && available(current) ? current : null;
  useLayoutEffect(() => {
    if (selected && !tabs.open.includes(selected)) update({ open: [...open, selected], closed: closed.filter(p => p !== selected) });
  }, [selected]);
  useLayoutEffect(() => {
    if (location.state?.focusNoteTab) group.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus({ preventScroll: true });
  }, [location.key, tabs.open]);
  const choose = (path: string | null, focus = true) => nav(path ? notePathParam(path) : "/notes", { state: { focusNoteTab: focus } });
  const close = (path: string) => {
    const index = open.indexOf(path), remaining = open.filter(p => p !== path);
    update({ open: remaining, closed: [path, ...closed.filter(p => p !== path)].slice(0, 40) });
    if (path === current) choose(remaining[Math.min(index, remaining.length - 1)] ?? null);
  };
  const keyboard = (e: KeyboardEvent<HTMLButtonElement>, path: string, i: number) => {
    if (e.key === "Delete") close(path);
    else if (e.key === "Home") choose(open[0]!);
    else if (e.key === "End") choose(open.at(-1)!);
    else if (e.key === "ArrowRight") choose(open[(i + 1) % open.length]!);
    else if (e.key === "ArrowLeft") choose(open[(i + open.length - 1) % open.length]!);
    else return;
    e.preventDefault();
  };
  if (!open.length && !closed.length) return null;
  return <div className="note-tabs" ref={group}>
    {open.length > 0 && <div role="tablist" aria-label="Open notes">{open.map((path, i) => {
      const name = path.split("/").pop()!;
      const duplicate = open.some(other => other !== path && other.split("/").pop() === name);
      return <button key={path} type="button" role="tab" aria-label={path} aria-selected={current === path}
        tabIndex={path === current || (!selected && i === 0) ? 0 : -1} onKeyDown={e => keyboard(e, path, i)} onClick={() => choose(path)}>
        {duplicate ? path : name}{drafts.get(workspace, path) && <span aria-label="Unsaved draft"> •</span>}
      </button>;
    })}</div>}
    {selected && <button className="link-button" onClick={() => close(selected)}>Close note tab</button>}
    {closed.length > 0 && <button className="link-button" onClick={() => choose(closed[0]!)}>Reopen closed tab</button>}
  </div>;
}
