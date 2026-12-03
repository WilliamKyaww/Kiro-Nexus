import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { useLocation, useNavigate } from "react-router";
import { notePathParam } from "../api";
import { Icon } from "../components/Icon";
import { drafts } from "./drafts";

interface TabState { open: string[]; closed: string[] }
const prefix = "nexus.note-tabs.v1:";
function read(workspace: string): TabState {
  const paths = (value: unknown) => Array.isArray(value) ? [...new Set(value.filter((p): p is string => typeof p === "string" && p.length <= 512 && /\.md$/i.test(p)))] : [];
  try { const data = JSON.parse(sessionStorage.getItem(prefix + workspace) ?? "{}"); return { open: paths(data.open), closed: paths(data.closed) }; }
  catch { return { open: [], closed: [] }; }
}

export function NoteTabs({ workspace, current, notes, onNew }: { workspace: string; current: string | null; notes: string[]; onNew: () => void }) {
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
    const active = group.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (location.state?.focusNoteTab) active?.focus({ preventScroll: true });
    const list = active?.closest<HTMLDivElement>('[role="tablist"]');
    if (active && list) {
      const row = active.parentElement!.getBoundingClientRect(), rail = list.getBoundingClientRect();
      if (row.right > rail.right) list.scrollLeft += row.right - rail.right;
      else if (row.left < rail.left) list.scrollLeft += row.left - rail.left;
    }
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
  return <div className="note-tabs" ref={group}>
    {open.length > 0 && <div role="tablist" aria-label="Open notes">{open.map((path, i) => {
      const name = path.split("/").pop()!;
      const duplicate = open.some(other => other !== path && other.split("/").pop() === name);
      const dirty = !!drafts.get(workspace, path);
      return <div key={path} className="note-tab" data-active={current === path}>
        <button type="button" role="tab" aria-label={path} aria-selected={current === path}
        tabIndex={path === current || (!selected && i === 0) ? 0 : -1} onKeyDown={e => keyboard(e, path, i)} onClick={() => choose(path)}>
          <Icon name="note" /><span>{(duplicate ? path : name).replace(/\.md$/i, "")}</span>
          {dirty && <span className="draft-dot" title="Unsaved draft" />}
        </button>
        <button className="note-icon close-tab" type="button" aria-label={current === path ? "Close note tab" : `Close ${path}`}
          title="Close note tab" tabIndex={current === path ? 0 : -1} onClick={() => close(path)}><Icon name="x" /></button>
      </div>;
    })}</div>}
    {closed.length > 0 && <button type="button" className="note-icon" aria-label="Reopen closed tab" title="Reopen closed tab"
      onClick={() => choose(closed[0]!)}><Icon name="clock" /></button>}
    <button type="button" className="note-icon is-add" aria-label="New note tab" title="New note" onClick={onNew}><Icon name="plus" /></button>
  </div>;
}
