// The graph layout (wireframe features, task 5.2): deterministic, inside its box, linked nodes
// drawn closer together, and fast enough for 500 nodes.
import { describe, expect, it } from "vitest";
import { LAYOUT_DEFAULTS, layoutGraph, layoutSize } from "./layout";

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
});
