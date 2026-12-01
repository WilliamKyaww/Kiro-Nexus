// The side panel: the selected node's kind, where it is, what it is linked with, and an Open
// action (wireframe features, Requirement 12.3). It is a polite live region, so a change of
// selection is read out. In the wireframe's style since the UI port: each link is a compact row
// with the note or board icon, and Open is a secondary button.
import { useLayoutEffect, useRef } from "react";
import { Link } from "react-router";
import type { IssueStatus } from "@nexus/schema";
import "./graph.css";
import { Icon } from "../components/Icon";
import { statusLabel } from "../format";
import { kindWord, type GraphItem, type GraphModel } from "./model";

export const describeItem = (item: GraphItem) => (item.kind === "note" ? `Note · ${item.path ?? ""}` : `Issue · ${item.status ? statusLabel[item.status as IssueStatus] : "Unknown status"}`);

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
            <Link className="mini-row" to={other.href} title={other.label}><Icon name={other.kind === "note" ? "note" : "board"} /><span className="mini-title">{other.label}</span></Link>{" "}
            <span className="graph-relation">{item.relations.get(id)?.join(", ")}</span>
          </li>
        );
      })}
    </ul>
  );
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
          <h3>{item.neighbours.length ? `Linked with ${item.neighbours.length}` : "No links yet"}</h3>
          {item.neighbours.length ? (
            <NeighbourList item={item} model={model} label={`Links of ${item.label}`} />
          ) : (
            <p className="muted">{item.kind === "note" ? "Link it from another note with [[double brackets]], or from an issue." : "Link it to a note from the issue page, or write its key in a note."}</p>
          )}
          <Link className="btn graph-open" to={item.href}>{item.kind === "note" ? "Open note" : "Open issue"}</Link>
        </>
      )}
    </aside>
  );
}
