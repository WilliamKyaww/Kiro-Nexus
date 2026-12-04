// Clusters and insights for the graph (Will, 3 December 2026, DEC-126), after Manuscript's graph.
// The notes and issues fall into clusters: groups linked more among themselves than with the
// rest, found by Louvain community detection, run in a fixed order so the same graph always gives
// the same clusters. Each cluster is named after its hub, the member with the most links inside
// it. From the clusters come a few suggestions: an item that bridges clusters, two items that
// share links but do not link to each other, and a large cluster whose members are loosely
// joined. Only notes and issues take part, so the filters never change a cluster or its colour.
// Pure, so it is tested in Node.
import type { GraphItem, GraphModel } from "./model";

export interface Cluster {
  /** Its place in size order, from 0. */
  index: number;
  /** Node ids, in the graph's order. */
  members: string[];
  /** The member with the most links inside the cluster. */
  hub: string;
  /** The hub's short name: a note's title or an issue's key. */
  name: string;
  /** Links between members. */
  internal: number;
  /** Internal links as a share of all the pairs the members could make, from 0 to 1. */
  cohesion: number;
}
export interface Clustering {
  /** Largest first. Notes and issues with no links to each other are in none. */
  clusters: Cluster[];
  /** Each clustered node's cluster index. */
  of: Map<string, number>;
}

export type InsightKind = "bridge" | "connection" | "cluster";
export interface Insight {
  /** Stable across renders: the kind and the nodes it is about. */
  id: string;
  kind: InsightKind;
  title: string;
  detail: string;
  /** The node to select and centre on. */
  focus: string;
  /** The nodes to light up in the drawing; the rest step back. */
  nodes: string[];
  /** The node Open goes to, when there is one. */
  open?: string;
}

/** A node's short name, as the drawing labels it. */
export const shortName = (item: Pick<GraphItem, "kind" | "label" | "key">) => (item.kind === "issue" ? item.key ?? item.label : item.label);

interface Graph { adj: Array<Map<number, number>>; self: number[] }

/** One level of Louvain: each node in turn joins the neighbouring community that most raises modularity, until none moves. */
function localMoves(g: Graph): number[] {
  const n = g.adj.length;
  const k = g.adj.map((links, i) => { let d = 2 * g.self[i]!; for (const w of links.values()) d += w; return d; });
  const twoM = k.reduce((a, b) => a + b, 0);
  const comm = Array.from({ length: n }, (_, i) => i);
  if (twoM === 0) return comm;
  const tot = k.slice();
  for (let pass = 0; pass < 50; pass++) {
    let moved = false;
    for (let i = 0; i < n; i++) {
      const own = comm[i]!;
      tot[own]! -= k[i]!;
      // The weight of i's links into each neighbouring community, in the order the links were made.
      const into = new Map<number, number>();
      for (const [j, w] of g.adj[i]!) into.set(comm[j]!, (into.get(comm[j]!) ?? 0) + w);
      let best = own;
      let bestGain = (into.get(own) ?? 0) - (tot[own]! * k[i]!) / twoM;
      for (const [c, w] of into) {
        const gain = w - (tot[c]! * k[i]!) / twoM;
        if (gain > bestGain + 1e-9) { best = c; bestGain = gain; }
      }
      tot[best]! += k[i]!;
      if (best !== own) { comm[i] = best; moved = true; }
    }
    if (!moved) break;
  }
  return comm;
}

/** The graph of communities: one node each, its internal links as a self-loop. */
function aggregate(g: Graph, comm: number[]): { graph: Graph; index: number[] } {
  const ids = new Map<number, number>();
  const index = comm.map((c) => { if (!ids.has(c)) ids.set(c, ids.size); return ids.get(c)!; });
  const adj = Array.from({ length: ids.size }, () => new Map<number, number>());
  const self = new Array<number>(ids.size).fill(0);
  g.adj.forEach((links, i) => {
    const ci = index[i]!;
    self[ci]! += g.self[i]!;
    for (const [j, w] of links) {
      if (j < i) continue;
      const cj = index[j]!;
      if (ci === cj) self[ci]! += w;
      else { adj[ci]!.set(cj, (adj[ci]!.get(cj) ?? 0) + w); adj[cj]!.set(ci, (adj[cj]!.get(ci) ?? 0) + w); }
    }
  });
  return { graph: { adj, self }, index };
}

/** Each node's community, by Louvain's method; nodes are taken in index order, so the result is fixed. */
export function louvain(n: number, edges: ReadonlyArray<readonly [number, number]>): number[] {
  let g: Graph = { adj: Array.from({ length: n }, () => new Map<number, number>()), self: new Array<number>(n).fill(0) };
  for (const [a, b] of edges) {
    if (a === b) continue;
    g.adj[a]!.set(b, (g.adj[a]!.get(b) ?? 0) + 1);
    g.adj[b]!.set(a, (g.adj[b]!.get(a) ?? 0) + 1);
  }
  let membership = Array.from({ length: n }, (_, i) => i);
  for (let level = 0; level < 20; level++) {
    const { graph, index } = aggregate(g, localMoves(g));
    membership = membership.map((c) => index[c]!);
    if (graph.adj.length === g.adj.length) break;
    g = graph;
  }
  return membership;
}

const clustered = (item: GraphItem | undefined) => item?.kind === "note" || item?.kind === "issue";

/** The clusters of the notes and issues, largest first, each named after its hub. */
export function clusterGraph(model: Pick<GraphModel, "items" | "pairs">): Clustering {
  const ids: string[] = [];
  const at = new Map<string, number>();
  for (const item of model.items) if (clustered(item)) { at.set(item.id, ids.length); ids.push(item.id); }
  const edges: Array<readonly [number, number]> = [];
  for (const [a, b] of model.pairs) {
    const i = at.get(a), j = at.get(b);
    if (i !== undefined && j !== undefined && i !== j) edges.push([i, j]);
  }
  const membership = louvain(ids.length, edges);
  const degree = new Array<number>(ids.length).fill(0);
  const inner = new Array<number>(ids.length).fill(0);
  const internal = new Map<number, number>();
  for (const [i, j] of edges) {
    degree[i]!++; degree[j]!++;
    if (membership[i] === membership[j]) {
      inner[i]!++; inner[j]!++;
      internal.set(membership[i]!, (internal.get(membership[i]!) ?? 0) + 1);
    }
  }
  const groups = new Map<number, number[]>();
  ids.forEach((_, i) => {
    if (!degree[i]) return;
    const list = groups.get(membership[i]!);
    if (list) list.push(i); else groups.set(membership[i]!, [i]);
  });
  const byId = new Map(model.items.map((item) => [item.id, item]));
  const clusters = [...groups].map(([c, members]): Cluster => {
    const hub = members.reduce((best, m) => (inner[m]! > inner[best]! || (inner[m] === inner[best] && degree[m]! > degree[best]!) ? m : best), members[0]!);
    const n = members.length, links = internal.get(c) ?? 0;
    return { index: 0, members: members.map((m) => ids[m]!), hub: ids[hub]!, name: shortName(byId.get(ids[hub]!)!), internal: links, cohesion: n > 1 ? (2 * links) / (n * (n - 1)) : 0 };
  }).sort((a, b) => b.members.length - a.members.length || a.name.localeCompare(b.name, "en-GB") || a.hub.localeCompare(b.hub));
  const of = new Map<string, number>();
  clusters.forEach((cluster, index) => { cluster.index = index; for (const id of cluster.members) of.set(id, index); });
  return { clusters, of };
}

const quote = (text: string) => `“${text}”`;
/** “A”, “B” and “C”. */
export function listOf(names: string[]): string {
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
/** Up to three names in full; past that, two and how many more. */
const someOf = (names: string[]) => listOf(names.length > 3 ? [...names.slice(0, 2), `${names.length - 2} more`] : names);

/** A cluster large enough to name in a suggestion. */
const MIN_CLUSTER = 3;
/** A cluster this large, joined this loosely, is worth tying together. */
const LOOSE = { members: 6, cohesion: 0.25 } as const;
/** Hubs with more links than this say little about what their neighbours have in common. */
const MAX_SHARED_DEGREE = 200;
/**
 * An item linked with more than this share of the clustered items, and with at least `min`
 * links, is an index: it joins everything by design, so it is no bridge and needs no more links.
 */
const INDEX = { share: 0.25, min: 30 } as const;

/**
 * Suggestions from the clusters, in turn: an item that bridges clusters, a connection that may
 * be missing, a loosely joined cluster, and round again, up to `limit`.
 */
export function insights(model: Pick<GraphModel, "items" | "byId">, clustering: Clustering, limit = 8): Insight[] {
  const { clusters, of } = clustering;
  const order = new Map(model.items.map((item, i) => [item.id, i]));
  const name = (id: string) => shortName(model.byId.get(id)!);
  const linksOf = (id: string) => (model.byId.get(id)?.neighbours ?? []).filter((n) => of.has(n));
  const degree = new Map([...of.keys()].map((id) => [id, linksOf(id).length]));
  const isIndex = (id: string) => degree.get(id)! >= INDEX.min && degree.get(id)! > INDEX.share * of.size;

  // Bridges: items, not indexes, whose links reach two or more other clusters of some size.
  const bridges = [...of.keys()].filter((id) => !isIndex(id)).flatMap((id) => {
    const own = of.get(id)!;
    const reach = new Map<number, number>();
    const links = linksOf(id);
    for (const n of links) {
      const c = of.get(n)!;
      if (c !== own && clusters[c]!.members.length >= MIN_CLUSTER) reach.set(c, (reach.get(c) ?? 0) + 1);
    }
    if (reach.size < 2) return [];
    const outside = [...reach.values()].reduce((a, b) => a + b, 0);
    const others = [...reach].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([c]) => c);
    return [{ id, others, outside, degree: links.length }];
  }).sort((a, b) => b.others.length - a.others.length || b.outside - a.outside || b.degree - a.degree || order.get(a.id)! - order.get(b.id)!)
    .slice(0, 3).map((b): Insight => ({
      id: `bridge:${b.id}`,
      kind: "bridge",
      title: `Explain how ${quote(name(b.id))} connects its cluster with the ${someOf(b.others.map((c) => quote(clusters[c]!.name)))} clusters`,
      detail: `${b.outside === b.degree ? `All ${b.degree}` : `${b.outside}`} of its ${b.outside === b.degree ? "" : `${b.degree} `}links go to other clusters, so it is a good place to write down how they relate.`,
      focus: b.id,
      nodes: [b.id, ...linksOf(b.id)],
      open: b.id,
    }));

  // Missed connections: two items, not both issues nor an index, that share links but not a link.
  // Each shared link counts for less the more links it has (Adamic and Adar's score), and the
  // sum is weighed by how much of the two items' links they share (the cosine of their links).
  const scores = new Map<string, { a: string; b: string; shared: string[]; score: number }>();
  for (const w of of.keys()) {
    const links = linksOf(w);
    if (links.length < 2 || links.length > MAX_SHARED_DEGREE) continue;
    const weight = 1 / Math.log(links.length);
    for (let x = 0; x < links.length; x++) {
      for (let y = x + 1; y < links.length; y++) {
        let a = links[x]!, b = links[y]!;
        if (order.get(a)! > order.get(b)!) [a, b] = [b, a];
        const ia = model.byId.get(a)!, ib = model.byId.get(b)!;
        if ((ia.kind === "issue" && ib.kind === "issue") || ia.relations.has(b) || isIndex(a) || isIndex(b)) continue;
        const key = `${a}\u0000${b}`;
        const entry = scores.get(key) ?? { a, b, shared: [], score: 0 };
        entry.shared.push(w);
        entry.score += weight;
        scores.set(key, entry);
      }
    }
  }
  for (const s of scores.values()) s.score *= s.shared.length / Math.sqrt(degree.get(s.a)! * degree.get(s.b)!);
  const used = new Set<string>();
  const connections = [...scores.values()].filter((s) => s.shared.length >= 2)
    .sort((p, q) => q.score - p.score || q.shared.length - p.shared.length || order.get(p.a)! - order.get(q.a)! || order.get(p.b)! - order.get(q.b)!)
    .filter((s) => { if (used.has(s.a) || used.has(s.b)) return false; used.add(s.a); used.add(s.b); return true; })
    .slice(0, 3).map((s): Insight => {
      const shared = [...s.shared].sort((p, q) => order.get(p)! - order.get(q)!);
      const ca = of.get(s.a)!, cb = of.get(s.b)!;
      const join = ca !== cb ? ` A link would join the ${quote(clusters[ca]!.name)} and ${quote(clusters[cb]!.name)} clusters.` : "";
      return {
        id: `connection:${s.a}\u0000${s.b}`,
        kind: "connection",
        title: `A connection you might have missed: ${quote(name(s.a))} and ${quote(name(s.b))}`,
        detail: `Both link with ${someOf(shared.map((id) => quote(name(id))))}, but not with each other.${join}`,
        focus: s.a,
        nodes: [s.a, s.b, ...shared],
        open: s.a,
      };
    });

  // Loose clusters: large ones whose members are joined by few of the links they could have.
  const loose = clusters.filter((c) => c.members.length >= LOOSE.members && c.cohesion < LOOSE.cohesion)
    .sort((a, b) => a.cohesion - b.cohesion || b.members.length - a.members.length || a.index - b.index)
    .slice(0, 2).map((c): Insight => ({
      id: `cluster:${c.hub}`,
      kind: "cluster",
      title: `Tie together the ${quote(c.name)} cluster`,
      detail: `Its ${c.members.length} members are loosely connected (cohesion ${c.cohesion.toFixed(2)}). Link the ones that belong together, or write a note that sums them up.`,
      focus: c.hub,
      nodes: c.members,
    }));

  const out: Insight[] = [];
  for (let i = 0; out.length < limit && i < 3; i++) {
    for (const list of [bridges, connections, loose]) if (list[i] && out.length < limit) out.push(list[i]!);
  }
  return out;
}
