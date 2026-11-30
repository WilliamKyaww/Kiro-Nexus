import type { GraphModel } from "./model";

export interface Visit { id: string; depth: number; via: string | null }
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
