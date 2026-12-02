// The side panel: the selected node's kind, where it is, what it is linked with, and an Open
// action (wireframe features, Requirement 12.3). It is a polite live region, so a change of
// selection is read out. In the wireframe's style since the UI port: each link is a compact row
// with the note or board icon, and Open is a secondary button.
import { useLayoutEffect, useMemo, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import type { IssueStatus, NoteView } from "@nexus/schema";
import "./graph.css";
import { api } from "../api";
import { Icon } from "../components/Icon";
import { statusLabel } from "../format";
import { excerpt } from "./excerpt";
import { kindWord, type GraphItem, type GraphModel } from "./model";

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function describeItem(item: GraphItem): string {
  switch (item.kind) {
    case "note": return `Note · ${item.path ?? ""}`;
    case "issue": return `Issue · ${item.status ? statusLabel[item.status as IssueStatus] : "Unknown status"}`;
    case "tag": {
      // Notes have tags, and an issue's labels are its tags.
      const issues = item.neighbours.filter((id) => id.startsWith("issue:")).length;
      const notes = item.neighbours.length - issues;
      return `Tag · on ${[notes ? count(notes, "note", "notes") : null, issues ? count(issues, "issue", "issues") : null].filter(Boolean).join(" and ") || "nothing"}`;
    }
    case "file": return `Attachment · ${item.path ?? ""}`;
    default: return "A note that links here has not been written yet";
  }
}
const ICONS = { note: "note", issue: "board", tag: "bookmark", file: "paperclip", missing: "edit" } as const;
export const iconOf = (item: GraphItem) => ICONS[item.kind];
const OPEN_WORDS = { note: "Open note", issue: "Open issue", tag: "Show its notes", file: "Open file", missing: "Write this note" } as const;

/** The kind is drawn as an icon and said in words for assistive technology ("Note", "Issue"). */
export function NeighbourList({ item, model, label }: { item: GraphItem; model: GraphModel; label: string }) {
  return (
    <ul className="mini graph-links" aria-label={label}>
      {item.neighbours.map((id) => {
        const other = model.byId.get(id);
        if (!other) return null;
        return (
          <li key={id}>
            <span className="visually-hidden">{kindWord(other)} </span>
            <Link className="mini-row" to={other.href} title={other.label}><Icon name={iconOf(other)} /><span className="mini-title">{other.label}</span></Link>{" "}
            <span className="graph-relation">{item.relations.get(id)?.join(", ")}</span>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * A note's opening words (after Obsidian's page preview on hover). They are not read out when
 * the selection changes, as the live region's other content is; the excerpt is there to look at.
 */
function NoteExcerpt({ path }: { path: string }) {
  // The Notes page's own query, so an open note and its excerpt share one copy.
  const note = useQuery({ queryKey: ["note", path], queryFn: () => api.get<NoteView>(`/notes/content?path=${encodeURIComponent(path)}`), staleTime: 10_000 });
  const text = useMemo(() => (note.data ? excerpt(note.data.content) : ""), [note.data]);
  if (!text) return null;
  return <p className="graph-excerpt" aria-live="off">{text}</p>;
}

export function GraphSide({ item, model, hiddenByFilter }: { item: GraphItem | null; model: GraphModel; hiddenByFilter: boolean }) {
  const panel = useRef<HTMLElement>(null);
  useLayoutEffect(() => { if (panel.current) panel.current.scrollTop = 0; }, [item?.id]);
  return (
    <aside ref={panel} className="graph-side" aria-label="Selected item" aria-live="polite">
      {!item ? (
        <p className="muted">Hover over or focus an item in the graph to see its links here.</p>
      ) : (
        <>
          <h2>{item.label}</h2>
          <p className="graph-where">{describeItem(item)}</p>
          {hiddenByFilter ? <p className="muted graph-hidden">The filters hide this item in the drawing.</p> : null}
          {item.kind === "note" && item.path ? <NoteExcerpt key={item.path} path={item.path} /> : null}
          <h3>{item.neighbours.length ? `Linked with ${item.neighbours.length}` : "No links yet"}</h3>
          {item.neighbours.length ? (
            <NeighbourList item={item} model={model} label={`Links of ${item.label}`} />
          ) : (
            <p className="muted">{item.kind === "issue" ? "Link it to a note from the issue page, or write its key in a note." : "Link it from another note with [[double brackets]], or from an issue."}</p>
          )}
          <Link className="btn graph-open" to={item.href}>{OPEN_WORDS[item.kind]}</Link>
        </>
      )}
    </aside>
  );
}
