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
export function neighbourhood(model: GraphModel, root: string, depth: number): Visit[] {
  if (!model.byId.has(root)) return [];
  const seen = new Set([root]);
  const visits: Visit[] = [{ id: root, depth: 0, via: null }];
  for (let i = 0; i < visits.length; i++) {
    const at = visits[i]!;
    if (at.depth >= depth) continue;
    for (const id of model.byId.get(at.id)!.neighbours) {
      if (seen.has(id)) continue;
      seen.add(id); visits.push({ id, depth: at.depth + 1, via: at.id });
    }
  }
  return visits;
}
