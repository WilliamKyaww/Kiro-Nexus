// What the Graph page shows, from `GET /graph` (wireframe features, Requirement 12): each node's
// distinct neighbours, how it relates to them, its accessible name and where it opens. Pure, so
// the drawing, the side panel and the list view agree, and it can be tested in Node.
// With the settings panel's filters (after Obsidian's graph view) the model can also hold tags,
// attachments and notes that are linked but not yet written, each as a node of its own.
import type { GraphEdgeKind, GraphNode, GraphNodeKind, GraphView } from "@nexus/schema";
import { notePathParam } from "../api";
import type { Point } from "./layout";
import { matchesQuery, type Query } from "./query";

export type ItemKind = GraphNodeKind | "tag" | "file" | "missing";
export type LinkKind = GraphEdgeKind | "tag" | "file" | "missing";
/** Which kind a pair's line is drawn as, when it has several: a link the writer made comes first (DEC-126). */
const KIND_RANK: Record<LinkKind, number> = { wikilink: 0, "note-link": 1, missing: 2, mention: 3, file: 4, tag: 5 };
/** A pair's key in `kinds`: its two ids, in the graph's order. */
export const pairKey = (a: string, b: string) => `${a}\u0000${b}`;

export interface GraphItem extends Omit<GraphNode, "kind"> {
  kind: ItemKind;
  /** Distinct nodes joined to this one by any edge, in node order. */
  neighbours: string[];
  /** For each neighbour, how it relates to this node, in words ("links here"). */
  relations: Map<string, string[]>;
  /** Nodes this one links to, and nodes that link to it, in node order. */
  out: string[];
  in: string[];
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
  /** Each pair's kind of line, by `pairKey`. */
  kinds: Map<string, LinkKind>;
  /** Each direction of each pair once, for arrows: [from, to]. */
  directed: Array<readonly [string, string]>;
  notes: number;
  issues: number;
  /** Links between notes and issues only, without tags, attachments or unwritten notes. */
  links: number;
}
export interface ModelOptions { tags?: boolean; files?: boolean; missing?: boolean }
export interface GraphFilters {
  issues: boolean;
  unlinked: boolean;
  query?: Query | null;
  /** A note's or issue's text for the search, once the page has it. */
  textOf?: (id: string) => string | undefined;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
export const linkCount = (n: number) => (n === 0 ? "no links" : plural(n, "link", "links"));
const KIND_WORDS: Record<ItemKind, string> = { note: "Note", issue: "Issue", tag: "Tag", file: "File", missing: "Note not yet written" };
export const kindWord = (node: { kind: ItemKind }) => KIND_WORDS[node.kind];
export const accessibleName = (node: { kind: ItemKind; label: string }, links: number) => `${kindWord(node)}: ${node.label}, ${linkCount(links)}`;

// How the neighbour relates to the node being described: [the edge leaves the node, the edge arrives].
const PHRASES: Record<LinkKind, [string, string]> = {
  wikilink: ["linked from here", "links here"],
  mention: ["mentioned here", "mentions this issue"],
  "note-link": ["linked note", "linked issue"],
  tag: ["tag", "has this tag"],
  file: ["linked file", "links here"],
  missing: ["not yet written", "links here"],
};

export const tagNodeId = (tag: string) => `tag:${tag.toLocaleLowerCase("en-GB")}`;
export const fileNodeId = (path: string) => `file:${path}`;
export const missingNodeId = (target: string) => `missing:${target.toLocaleLowerCase("en-GB")}`;
const missingLabel = (target: string) => target.replace(/\.md$/i, "");

/** Where a node opens: a note or file in Notes, an issue, a tag's notes in the graph, or a new note. */
export function hrefOf(node: { kind: ItemKind; id: string; path?: string; key?: string; label: string }): string {
  if (node.kind === "note" && node.path) return notePathParam(node.path);
  if (node.kind === "file" && node.path) return "/notes?file=" + encodeURIComponent(node.path);
  if (node.kind === "tag") return "/graph?search=" + encodeURIComponent(`tag:${node.label.replace(/^#/, "")}`);
  if (node.kind === "missing") {
    const parts = node.label.split("/");
    const title = parts.pop() ?? node.label;
    return `/notes?new=note&title=${encodeURIComponent(title)}${parts.length ? `&folder=${encodeURIComponent(parts.join("/"))}` : ""}`;
  }
  return `/issues/${encodeURIComponent(node.key ?? node.id.replace(/^issue:/, ""))}`;
}

interface Link { from: string; to: string; kind: LinkKind }

/** The nodes and links the options ask for, beyond the notes and issues: tags, files, unwritten notes. */
function extras(view: GraphView, options: ModelOptions): { nodes: Array<Omit<GraphNode, "kind"> & { kind: ItemKind }>; links: Link[] } {
  const nodes: Array<Omit<GraphNode, "kind"> & { kind: ItemKind }> = [];
  const links: Link[] = [];
  const notes = new Set(view.nodes.filter((n) => n.kind === "note").map((n) => n.id));
  if (options.tags) {
    const spelling = new Map<string, string>();
    for (const n of view.nodes) {
      for (const tag of n.tags ?? []) {
        const id = tagNodeId(tag);
        if (!spelling.has(id)) spelling.set(id, tag);
        links.push({ from: n.id, to: id, kind: "tag" });
      }
    }
    for (const [id, tag] of [...spelling].sort((a, b) => a[1].localeCompare(b[1], "en-GB"))) nodes.push({ id, kind: "tag", label: `#${tag}`, tags: [tag] });
  }
  if (options.files) {
    const paths = new Set<string>();
    for (const f of view.files ?? []) {
      if (!notes.has(f.from)) continue;
      paths.add(f.path);
      links.push({ from: f.from, to: fileNodeId(f.path), kind: "file" });
    }
    for (const path of [...paths].sort((a, b) => a.localeCompare(b, "en-GB"))) nodes.push({ id: fileNodeId(path), kind: "file", label: path.split("/").pop() ?? path, path });
  }
  if (options.missing) {
    const spelling = new Map<string, string>();
    for (const u of view.unresolved ?? []) {
      if (!notes.has(u.from)) continue;
      const id = missingNodeId(missingLabel(u.target));
      if (!spelling.has(id)) spelling.set(id, missingLabel(u.target));
      links.push({ from: u.from, to: id, kind: "missing" });
    }
    for (const [id, label] of [...spelling].sort((a, b) => a[1].localeCompare(b[1], "en-GB"))) nodes.push({ id, kind: "missing", label });
  }
  return { nodes, links };
}

export function buildModel(view: GraphView, options: ModelOptions = {}): GraphModel {
  const more = extras(view, options);
  const all = [...view.nodes, ...more.nodes];
  const order = new Map(all.map((n, i) => [n.id, i]));
  const relations = new Map<string, Map<string, string[]>>(all.map((n) => [n.id, new Map()]));
  const pairs = new Map<string, readonly [string, string]>();
  const kinds = new Map<string, LinkKind>();
  const directed = new Map<string, readonly [string, string]>();
  let links = 0;
  const relate = (node: string, other: string, phrase: string) => {
    const map = relations.get(node)!;
    const list = map.get(other) ?? [];
    if (!list.includes(phrase)) list.push(phrase);
    map.set(other, list);
  };
  for (const e of [...view.edges as Link[], ...more.links]) {
    if (e.from === e.to || !order.has(e.from) || !order.has(e.to)) continue;
    const [out, back] = PHRASES[e.kind];
    relate(e.from, e.to, out);
    relate(e.to, e.from, back);
    const [a, b] = order.get(e.from)! < order.get(e.to)! ? [e.from, e.to] : [e.to, e.from];
    const key = pairKey(a, b);
    if (!pairs.has(key) && (e.kind === "wikilink" || e.kind === "mention" || e.kind === "note-link")) links++;
    pairs.set(key, [a, b]);
    const had = kinds.get(key);
    if (had === undefined || KIND_RANK[e.kind] < KIND_RANK[had]) kinds.set(key, e.kind);
    directed.set(`${e.from}\u0000${e.to}`, [e.from, e.to]);
  }
  const outOf = new Map<string, Set<string>>(), inOf = new Map<string, Set<string>>();
  for (const [from, to] of directed.values()) {
    if (!outOf.has(from)) outOf.set(from, new Set());
    if (!inOf.has(to)) inOf.set(to, new Set());
    outOf.get(from)!.add(to);
    inOf.get(to)!.add(from);
  }
  const inOrder = (ids: Iterable<string> | undefined) => [...(ids ?? [])].sort((a, b) => order.get(a)! - order.get(b)!);
  const items = all.map((n): GraphItem => {
    const rel = relations.get(n.id)!;
    const neighbours = inOrder(rel.keys());
    return {
      ...n, neighbours, relations: rel, out: inOrder(outOf.get(n.id)), in: inOrder(inOf.get(n.id)),
      unlinked: neighbours.length === 0, href: hrefOf(n), name: accessibleName(n, neighbours.length),
    };
  });
  return {
    items,
    byId: new Map(items.map((i) => [i.id, i])),
    pairs: [...pairs.values()],
    kinds,
    directed: [...directed.values()],
    notes: items.filter((i) => i.kind === "note").length,
    issues: items.filter((i) => i.kind === "issue").length,
    links,
  };
}

/** "5 notes, 2 issues and 4 links." */
export function summary(model: Pick<GraphModel, "notes" | "issues" | "pairs"> & { links?: number }): string {
  const links = model.links ?? model.pairs.length;
  return `${plural(model.notes, "note", "notes")}, ${plural(model.issues, "issue", "issues")} and ${plural(links, "link", "links")}.`;
}

/** The items the filters leave in view: issues can be hidden, so can notes with no links, and a search narrows the rest. */
export function visibleItems(model: GraphModel, filters: GraphFilters): GraphItem[] {
  return model.items.filter((i) =>
    (i.kind === "issue" ? filters.issues : i.kind === "note" ? filters.unlinked || !i.unlinked : true) &&
    (!filters.query || matchesQuery(filters.query, i, filters.textOf?.(i.id))));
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
