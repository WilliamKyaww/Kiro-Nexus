// What the Graph page shows, from `GET /graph` (wireframe features, Requirement 12): each node's
// distinct neighbours, how it relates to them, its accessible name and where it opens. Pure, so
// the drawing, the side panel and the list view agree, and it can be tested in Node.
import type { GraphEdgeKind, GraphNode, GraphView } from "@nexus/schema";
import { notePathParam } from "../api";
import type { Point } from "./layout";

export interface GraphItem extends GraphNode {
  /** Distinct nodes joined to this one by any edge, in node order. */
  neighbours: string[];
  /** For each neighbour, how it relates to this node, in words ("links here"). */
  relations: Map<string, string[]>;
  unlinked: boolean;
  href: string;
  /** The node's accessible name: "Note: Kickoff, 24 November 2026, 3 links". */
  name: string;
}
export interface GraphModel {
  items: GraphItem[];
  byId: Map<string, GraphItem>;
  /** Each linked pair once, whatever the number and kinds of edges between them. */
  pairs: Array<readonly [string, string]>;
  notes: number;
  issues: number;
}
export interface GraphFilters { issues: boolean; unlinked: boolean }

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
export const linkCount = (n: number) => (n === 0 ? "no links" : plural(n, "link", "links"));
export const kindWord = (node: Pick<GraphNode, "kind">) => (node.kind === "note" ? "Note" : "Issue");
export const accessibleName = (node: Pick<GraphNode, "kind" | "label">, links: number) => `${kindWord(node)}: ${node.label}, ${linkCount(links)}`;

// How the neighbour relates to the node being described: [the edge leaves the node, the edge arrives].
const PHRASES: Record<GraphEdgeKind, [string, string]> = {
  wikilink: ["linked from here", "links here"],
  mention: ["mentioned here", "mentions this issue"],
  "note-link": ["linked note", "linked issue"],
};

export function hrefOf(node: GraphNode): string {
  if (node.kind === "note" && node.path) return notePathParam(node.path);
  return `/issues/${encodeURIComponent(node.key ?? node.id.replace(/^issue:/, ""))}`;
}

export function buildModel(view: GraphView): GraphModel {
  const order = new Map(view.nodes.map((n, i) => [n.id, i]));
  const relations = new Map<string, Map<string, string[]>>(view.nodes.map((n) => [n.id, new Map()]));
  const pairs = new Map<string, readonly [string, string]>();
  const relate = (node: string, other: string, phrase: string) => {
    const map = relations.get(node)!;
    const list = map.get(other) ?? [];
    if (!list.includes(phrase)) list.push(phrase);
    map.set(other, list);
  };
  for (const e of view.edges) {
    if (e.from === e.to || !order.has(e.from) || !order.has(e.to)) continue;
    const [out, back] = PHRASES[e.kind];
    relate(e.from, e.to, out);
    relate(e.to, e.from, back);
    const [a, b] = order.get(e.from)! < order.get(e.to)! ? [e.from, e.to] : [e.to, e.from];
    pairs.set(`${a}\u0000${b}`, [a, b]);
  }
  const items = view.nodes.map((n): GraphItem => {
    const rel = relations.get(n.id)!;
    const neighbours = [...rel.keys()].sort((a, b) => order.get(a)! - order.get(b)!);
    return { ...n, neighbours, relations: rel, unlinked: neighbours.length === 0, href: hrefOf(n), name: accessibleName(n, neighbours.length) };
  });
  return {
    items,
    byId: new Map(items.map((i) => [i.id, i])),
    pairs: [...pairs.values()],
    notes: items.filter((i) => i.kind === "note").length,
    issues: items.filter((i) => i.kind === "issue").length,
  };
}

/** "5 notes, 2 issues and 4 links." */
export function summary(model: Pick<GraphModel, "notes" | "issues" | "pairs">): string {
  return `${plural(model.notes, "note", "notes")}, ${plural(model.issues, "issue", "issues")} and ${plural(model.pairs.length, "link", "links")}.`;
}

/** The items the filters leave in view: issues can be hidden, and so can notes with no links. */
export function visibleItems(model: GraphModel, filters: GraphFilters): GraphItem[] {
  return model.items.filter((i) => (i.kind === "issue" ? filters.issues : filters.unlinked || !i.unlinked));
}

export type Direction = "left" | "right" | "up" | "down";
const VECTORS: Record<Direction, Point> = { left: { x: -1, y: 0 }, right: { x: 1, y: 0 }, up: { x: 0, y: -1 }, down: { x: 0, y: 1 } };

/**
 * The linked node to move to with an arrow key: among the neighbours in view that lie in that
 * direction, the one with the least distance along it plus twice the distance across it.
 */
export function neighbourTowards(item: GraphItem, direction: Direction, positions: ReadonlyMap<string, Point>, visible: ReadonlySet<string>): string | null {
  const from = positions.get(item.id);
  if (!from) return null;
  const v = VECTORS[direction];
  let best: string | null = null;
  let bestScore = Infinity;
  for (const id of item.neighbours) {
    const p = positions.get(id);
    if (!p || !visible.has(id)) continue;
    const ex = p.x - from.x, ey = p.y - from.y;
    const along = ex * v.x + ey * v.y;
    if (along <= 0) continue;
    const score = along + 2 * Math.abs(ex * v.y - ey * v.x);
    if (score < bestScore) { best = id; bestScore = score; }
  }
  return best;
}
