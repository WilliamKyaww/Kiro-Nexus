// Each node's colour, shared by the graph and the local graph beside a note: the first colour
// group whose search finds it, otherwise (for a note, with Colour by folder on) its top-level
// folder's hue.
import { folderHue, type NodeColour } from "./GraphDrawing";
import type { GraphModel } from "./model";
import { matchesQuery, parseQuery } from "./query";
import type { GraphSettings } from "./settings";

export function nodeColours(model: GraphModel | null | undefined, settings: Pick<GraphSettings, "groups" | "folderColours">, textOf?: (id: string) => string | undefined): Map<string, NodeColour> {
  const out = new Map<string, NodeColour>();
  if (!model) return out;
  const groups = settings.groups.flatMap((g) => { const q = parseQuery(g.query); return q ? [{ q, hue: g.hue }] : []; });
  for (const item of model.items) {
    const group = groups.find((g) => matchesQuery(g.q, item, textOf?.(item.id)));
    if (group) out.set(item.id, { hue: group.hue, grouped: true });
    else if (settings.folderColours && item.kind === "note") { const hue = folderHue(item.path); if (hue) out.set(item.id, { hue, grouped: false }); }
  }
  return out;
}
