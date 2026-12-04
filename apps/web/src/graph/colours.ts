// Each node's colour, shared by the graph and the local graph beside a note: the first colour
// group whose search finds it; otherwise, as Colour by says (DEC-126, after Manuscript's graph),
// its cluster's hue, its top-level folder's hue (notes only), or its type's own colour.
import type { Clustering } from "./clusters";
import type { GraphModel } from "./model";
import { matchesQuery, parseQuery } from "./query";
import { HUES, type GraphSettings, type Hue } from "./settings";

/** A node's colour: a data hue, and what gave it (a colour group, its folder or its cluster). */
export interface NodeColour { hue: Hue; source: "group" | "folder" | "cluster" }
/** The class that says where a node's colour came from. */
export const COLOUR_CLASS: Record<NodeColour["source"], string> = { group: "is-grouped", folder: "is-foldered", cluster: "is-clustered" };

/** A note's folder colour: its top-level folder, hashed to one of the data hues (nexus-refresh). */
export function folderHue(path: string | null | undefined): Hue | null {
  if (!path || !path.includes("/")) return null;
  const folder = path.split("/")[0]!.toLowerCase();
  let h = 0;
  for (const ch of folder) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return HUES[h % HUES.length]!;
}

/** The clusters' hues, largest cluster first, each unlike the one before; slate for the rest. */
export const CLUSTER_HUES = ["teal", "gold", "iris", "rose", "green", "violet", "sky"] as const satisfies readonly Hue[];
export const clusterHue = (index: number): Hue => CLUSTER_HUES[index] ?? "slate";

export function nodeColours(model: GraphModel | null | undefined, settings: Pick<GraphSettings, "groups" | "colourBy">,
  textOf?: (id: string) => string | undefined, clustering?: Clustering | null): Map<string, NodeColour> {
  const out = new Map<string, NodeColour>();
  if (!model) return out;
  const groups = settings.groups.flatMap((g) => { const q = parseQuery(g.query); return q ? [{ q, hue: g.hue }] : []; });
  for (const item of model.items) {
    const group = groups.find((g) => matchesQuery(g.q, item, textOf?.(item.id)));
    if (group) { out.set(item.id, { hue: group.hue, source: "group" }); continue; }
    if (settings.colourBy === "folder" && item.kind === "note") {
      const hue = folderHue(item.path);
      if (hue) out.set(item.id, { hue, source: "folder" });
    } else if (settings.colourBy === "cluster") {
      const index = clustering?.of.get(item.id);
      if (index !== undefined) out.set(item.id, { hue: clusterHue(index), source: "cluster" });
    }
  }
  return out;
}
