import type { GraphModel } from "./model";

export interface Visit { id: string; depth: number; via: string | null }
export function connectionPath(model: GraphModel, visible: ReadonlySet<string>, from: string, to: string, budget = 10000) {
  if (!visible.has(from) || !visible.has(to)) return { path: [], limited: false };
  const prior = new Map<string, string | null>([[from, null]]);
  const queue = [from];
  for (let i = 0; i < queue.length; i++) {
    const current = queue[i]!;
    if (current === to) {
      const path: string[] = [];
      for (let id: string | null = to; id !== null; id = prior.get(id)!) path.push(id);
      return { path: path.reverse(), limited: false };
    }
    if (i >= budget) return { path: [], limited: true };
    for (const id of [...model.byId.get(current)!.neighbours].sort()) {
      if (!visible.has(id) || prior.has(id)) continue;
      prior.set(id, current); queue.push(id);
    }
  }
  return { path: [], limited: false };
}

/** Which links the local graph follows outward (after Obsidian's local graph filters). */
export interface Directions { incoming: boolean; outgoing: boolean }
const BOTH: Directions = { incoming: true, outgoing: true };

/**
 * A node's next steps: the nodes it links to, the nodes that link to it, or both. A tag is not a
 * link, so a note's tags, and a tag's notes, are a step whichever links are followed.
 */
function steps(model: GraphModel, id: string, directions: Directions): string[] {
  const item = model.byId.get(id)!;
  if (directions.incoming && directions.outgoing) return item.neighbours;
  const linked = directions.outgoing ? item.out : directions.incoming ? item.in : [];
  const tagged = item.neighbours.filter((n) => (item.kind === "tag" || model.byId.get(n)?.kind === "tag") && !linked.includes(n));
  return tagged.length ? [...linked, ...tagged] : linked;
}

export function neighbourhood(model: GraphModel, root: string, depth: number, directions: Directions = BOTH): Visit[] {
  if (!model.byId.has(root)) return [];
  const seen = new Set([root]);
  const visits: Visit[] = [{ id: root, depth: 0, via: null }];
  for (let i = 0; i < visits.length; i++) {
    const at = visits[i]!;
    if (at.depth >= depth) continue;
    for (const id of steps(model, at.id, directions)) {
      if (seen.has(id)) continue;
      seen.add(id); visits.push({ id, depth: at.depth + 1, via: at.id });
    }
  }
  return visits;
}

/**
 * The local graph's lines: each link from one step to the next that the directions allow, and,
 * with `neighbourLinks`, the links between nodes the same number of steps out.
 */
export function localPairs(model: GraphModel, visits: readonly Visit[], directions: Directions = BOTH, neighbourLinks = false): Array<readonly [string, string]> {
  const depth = new Map(visits.map((v) => [v.id, v.depth]));
  return model.pairs.filter(([a, b]) => {
    const da = depth.get(a), db = depth.get(b);
    if (da === undefined || db === undefined) return false;
    if (da === db) return neighbourLinks;
    if (Math.abs(da - db) !== 1) return false;
    const [near, far] = da < db ? [a, b] : [b, a];
    return steps(model, near, directions).includes(far);
  });
}
