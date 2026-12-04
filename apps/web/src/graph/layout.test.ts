// The graph layout (wireframe features, task 5.2; DEC-135, DEC-136): deterministic, inside its box, linked nodes
// drawn closer together, and fast enough for 500 nodes.
import { describe, expect, it } from "vitest";
import { DEFAULT_FORCES, LAYOUT_DEFAULTS, layoutGraph, layoutSize, PLANE, Simulation } from "./layout";

/** A fixed pseudo-random graph: `nodes` ids and `edges` distinct links between them. */
function fixture(nodes: number, edges: number, seed = 7) {
  let s = seed;
  const next = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  const ids = Array.from({ length: nodes }, (_, i) => (i % 3 === 0 ? `issue:NEX-${i + 1}` : `note:folder ${i % 7}/Note ${i}.md`));
  const set = new Map<string, [string, string]>();
  while (set.size < edges) {
    const a = ids[Math.floor(next() * nodes)]!, b = ids[Math.floor(next() * nodes)]!;
    if (a !== b) set.set([a, b].sort().join("|"), [a, b]);
  }
  return { ids, edges: [...set.values()] };
}
const distance = (p: { x: number; y: number }, q: { x: number; y: number }) => Math.hypot(p.x - q.x, p.y - q.y);

describe("the graph layout", () => {
  it("gives the same positions for the same graph, whatever order the nodes and links come in", () => {
    const { ids, edges } = fixture(60, 80);
    const first = layoutGraph(ids, edges);
    const again = layoutGraph(ids, edges);
    const shuffled = layoutGraph([...ids].reverse(), [...edges].reverse().map(([a, b]) => [b, a] as const));
    expect([...again.positions]).toEqual([...first.positions]);
    expect([...shuffled.positions].sort()).toEqual([...first.positions].sort());
    expect(first.positions.size).toBe(60);
  });

  it("keeps every node inside the box and its padding, unlinked nodes included", () => {
    for (const [nodes, edges] of [[1, 0], [2, 1], [12, 0], [40, 30], [200, 400]] as const) {
      const g = fixture(nodes, edges);
      const { width, height, positions } = layoutGraph([...g.ids, "note:alone.md"], g.edges);
      const pad = Math.min(LAYOUT_DEFAULTS.padding, width / 4, height / 4);
      for (const [id, p] of positions) {
        expect(Number.isFinite(p.x) && Number.isFinite(p.y), id).toBe(true);
        expect(p.x, id).toBeGreaterThanOrEqual(pad);
        expect(p.x, id).toBeLessThanOrEqual(width - pad);
        expect(p.y, id).toBeGreaterThanOrEqual(pad);
        expect(p.y, id).toBeLessThanOrEqual(height - pad);
      }
    }
    const custom = layoutGraph(["a", "b", "c"], [["a", "b"]], { width: 300, height: 200, padding: 20 });
    expect([custom.width, custom.height]).toEqual([300, 200]);
    for (const p of custom.positions.values()) expect(p.x >= 20 && p.x <= 280 && p.y >= 20 && p.y <= 180).toBe(true);
  });

  it("draws linked nodes closer together on average than nodes with no link between them", () => {
    const { ids, edges } = fixture(80, 90);
    const { positions } = layoutGraph(ids, edges);
    const linked = new Set(edges.map(([a, b]) => [a, b].sort().join("|")));
    let near = 0, nearCount = 0, far = 0, farCount = 0;
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const d = distance(positions.get(ids[i]!)!, positions.get(ids[j]!)!);
        if (linked.has([ids[i]!, ids[j]!].sort().join("|"))) { near += d; nearCount++; } else { far += d; farCount++; }
      }
    }
    expect(near / nearCount).toBeLessThan(0.6 * (far / farCount));
  });

  it("ignores repeated ids, self-links and links to unknown ids", () => {
    const { positions } = layoutGraph(["a", "a", "b"], [["a", "a"], ["a", "zzz"], ["a", "b"]], { width: 400, height: 300 });
    expect(positions.size).toBe(2);
    expect(distance(positions.get("a")!, positions.get("b")!)).toBeGreaterThan(10);
  });

  it("grows the box with the number of nodes, from 880 × 540", () => {
    expect(layoutSize(11)).toEqual({ width: 880, height: 540 });
    expect(layoutSize(500).width).toBeGreaterThan(2000);
    expect(layoutGraph([], []).positions.size).toBe(0);
  });

  it("lays out 500 nodes and 1,000 links in under 1.5 s", () => {
    const { ids, edges } = fixture(500, 1000, 11);
    const started = performance.now();
    const { positions } = layoutGraph(ids, edges);
    const took = performance.now() - started;
    expect(positions.size).toBe(500);
    expect(took).toBeLessThan(1500);
  });

  it("steps to the same drawing as the one-shot layout, so an animated settle ends where a still one does", () => {
    const { ids, edges } = fixture(40, 50);
    const simulation = new Simulation(ids, edges);
    let frames = 0;
    while (simulation.tick()) frames++;
    expect(frames).toBe(LAYOUT_DEFAULTS.iterations - 1);
    expect([...simulation.positions()]).toEqual([...layoutGraph(ids, edges).positions]);
  });

  it("cools part of the way before the page shows it, ending where a full layout does, a few pixels on", () => {
    const { ids, edges } = fixture(40, 50);
    const simulation = new Simulation(ids, edges).coolTo(0.05);
    expect(simulation.done).toBe(false);
    const shown = simulation.positions();
    let left = 0;
    while (simulation.tick()) left++;
    expect(left).toBe(Math.round(LAYOUT_DEFAULTS.iterations * 0.05) - 1);
    const settled = simulation.positions();
    expect([...settled]).toEqual([...layoutGraph(ids, edges).positions]);
    const moves = ids.map((id) => Math.hypot(settled.get(id)!.x - shown.get(id)!.x, settled.get(id)!.y - shown.get(id)!.y));
    expect(Math.max(...moves)).toBeLessThan(40);
  });

  it("follows the forces: more repulsion or longer links spread linked nodes, more centre force pulls loners in", () => {
    const { ids, edges } = fixture(60, 70);
    const spread = (forces = DEFAULT_FORCES) => {
      const raw = new Simulation(ids, edges, { forces }).settle().raw();
      return edges.reduce((sum, [a, b]) => sum + distance(raw.get(a)!, raw.get(b)!), 0) / edges.length;
    };
    expect(spread({ ...DEFAULT_FORCES, repel: 20 })).toBeGreaterThan(spread());
    expect(spread({ ...DEFAULT_FORCES, distance: 500 })).toBeGreaterThan(spread());
    expect(spread({ ...DEFAULT_FORCES, link: 0.1 })).toBeGreaterThan(spread());
    const loner = (centre: number) => {
      const s = new Simulation([...ids, "note:loner.md"], edges, { forces: { ...DEFAULT_FORCES, centre } }).settle();
      const p = s.raw().get("note:loner.md")!;
      return distance(p, { x: s.width / 2, y: s.height / 2 });
    };
    expect(loner(1)).toBeLessThan(loner(0.1));
  });

  it("holds a dragged node where it is put, keeps the drawing's scale meanwhile, and lets it go", () => {
    const { ids, edges } = fixture(30, 40);
    const simulation = new Simulation(ids, edges).settle();
    const before = simulation.positions();
    const id = ids[0]!, at = { x: before.get(id)!.x + 60, y: before.get(id)!.y - 40 };
    simulation.pin(id, at);
    simulation.heat(0.3);
    while (simulation.tick());
    const after = simulation.positions().get(id)!;
    expect(after.x).toBeCloseTo(at.x, 0);
    expect(after.y).toBeCloseTo(at.y, 0);
    simulation.unpin(id);
    simulation.thaw();
    expect(simulation.done).toBe(true);
  });

  it("draws a second cluster linked to a hub beside the hub's notes, not on the hub with its notes in a ring round it (DEC-135)", () => {
    // A hub with 40 notes of its own, and a cluster of 15 that link to each other, to the hub and to some of its notes.
    const leaves = Array.from({ length: 40 }, (_, i) => `note:leaf ${i}.md`);
    const map = Array.from({ length: 15 }, (_, i) => `note:map/${i}.md`);
    const edges: Array<readonly [string, string]> = leaves.map((leaf) => ["note:hub.md", leaf] as const);
    map.forEach((m, i) => edges.push(["note:hub.md", m], [m, map[(i + 1) % 15]!], [m, map[(i + 4) % 15]!], [m, leaves[(i * 3) % 40]!]));
    const groups = new Map<string, number>([["note:hub.md", 0], ...leaves.map((l) => [l, 0] as const), ...map.map((m) => [m, 1] as const)]);
    const positions = new Simulation(["note:hub.md", ...leaves, ...map], edges, { groups }).settle().positions();
    const hub = positions.get("note:hub.md")!;
    const middle = (ids: string[]) => ({ x: ids.reduce((a, id) => a + positions.get(id)!.x, 0) / ids.length, y: ids.reduce((a, id) => a + positions.get(id)!.y, 0) / ids.length });
    const reach = leaves.map((leaf) => distance(positions.get(leaf)!, hub)).sort((a, b) => a - b);
    const median = reach[reach.length / 2]!;
    expect(distance(middle(map), hub)).toBeGreaterThan(median);
    expect(distance(middle(map), middle(leaves))).toBeGreaterThan(median);
  });

  it("draws each cluster's members together, apart from the other clusters (DEC-135)", () => {
    // Three groups of 12, each linked within itself and to the next by a single link.
    const ids = Array.from({ length: 36 }, (_, i) => `note:${Math.floor(i / 12)}/${i}.md`);
    const edges: Array<readonly [string, string]> = [];
    for (let g = 0; g < 3; g++) {
      for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j += 3) edges.push([ids[12 * g + i]!, ids[12 * g + j]!]);
      if (g < 2) edges.push([ids[12 * g]!, ids[12 * (g + 1)]!]);
    }
    const groups = new Map(ids.map((id, i) => [id, Math.floor(i / 12)]));
    const positions = new Simulation(ids, edges, { groups }).settle().positions();
    const middle = (g: number) => {
      const own = ids.slice(12 * g, 12 * g + 12).map((id) => positions.get(id)!);
      return { x: own.reduce((a, p) => a + p.x, 0) / 12, y: own.reduce((a, p) => a + p.y, 0) / 12 };
    };
    const middles = [0, 1, 2].map(middle);
    ids.forEach((id, i) => {
      const own = Math.floor(i / 12), p = positions.get(id)!;
      for (let g = 0; g < 3; g++) if (g !== own) expect(distance(p, middles[own]!), id).toBeLessThan(distance(p, middles[g]!));
    });
  });

  it("draws the graph as one round ball, a separate part against the rest rather than pushed off (DEC-136)", () => {
    // A main part of three clusters of 20, each linked within itself and to the next, and a
    // separate part: a hub with 15 notes of its own.
    const main = Array.from({ length: 60 }, (_, i) => `note:${Math.floor(i / 20)}/${i}.md`);
    const side = Array.from({ length: 16 }, (_, i) => `note:side/${i}.md`);
    const edges: Array<readonly [string, string]> = [];
    for (let g = 0; g < 3; g++) {
      for (let i = 0; i < 20; i++) for (let j = i + 1; j < 20; j += 4) edges.push([main[20 * g + i]!, main[20 * g + j]!]);
      edges.push([main[20 * g]!, main[20 * ((g + 1) % 3)]!]);
    }
    for (const leaf of side.slice(1)) edges.push([side[0]!, leaf]);
    const raw = new Simulation([...main, ...side], edges).settle().raw();
    const xs = [...raw.values()].map((p) => p.x), ys = [...raw.values()].map((p) => p.y);
    const wide = Math.max(...xs) - Math.min(...xs), tall = Math.max(...ys) - Math.min(...ys);
    expect(wide / tall).toBeGreaterThan(0.75);
    expect(wide / tall).toBeLessThan(1.33);
    const gap = Math.min(...side.map((s) => Math.min(...main.map((m) => distance(raw.get(s)!, raw.get(m)!)))));
    expect(gap).toBeLessThan(2 * PLANE.distance);
  });

  it("keeps a held node where it is through a warm start", () => {
    const { ids, edges } = fixture(30, 40);
    const first = new Simulation(ids, edges).settle();
    const warm = new Simulation(ids, edges, { from: first.raw(), heat: 0.5 });
    warm.hold(ids[3]!);
    warm.settle();
    expect(warm.raw().get(ids[3]!)).toEqual(first.raw().get(ids[3]!));
  });

  it("starts warm from earlier positions, placing a new node beside its neighbour", () => {
    const { ids, edges } = fixture(30, 40);
    const first = new Simulation(ids, edges).settle();
    const warm = new Simulation([...ids, "note:new.md"], [...edges, ["note:new.md", ids[1]!]], { from: first.raw(), heat: 0.1 });
    expect(warm.done).toBe(false);
    const start = warm.raw();
    expect(start.get(ids[2]!)).toEqual(first.raw().get(ids[2]!));
    expect(distance(start.get("note:new.md")!, start.get(ids[1]!)!)).toBeLessThan(150);
    warm.settle();
    expect(warm.positions().size).toBe(31);
  });
});
