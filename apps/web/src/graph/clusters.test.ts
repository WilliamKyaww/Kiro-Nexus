// The graph's clusters and insights (Will, 3 December 2026, DEC-126), from fictional graphs.
import { describe, expect, it } from "vitest";
import type { GraphView } from "@nexus/schema";
import { clusterGraph, insights, listOf, louvain } from "./clusters";
import { buildModel } from "./model";

const id = (name: string) => `note:${name}.md`;
const clique = (names: string[]) => names.flatMap((a, i) => names.slice(i + 1).map((b): [string, string] => [a, b]));
function graph(names: string[], links: Array<[string, string]>, extra: Partial<GraphView> = {}): GraphView {
  return {
    nodes: [...names.map((name) => ({ id: id(name), kind: "note" as const, label: name, path: `${name}.md`, tags: ["sample"] })), ...(extra.nodes ?? [])],
    edges: [...links.map(([a, b]) => ({ from: id(a), to: id(b), kind: "wikilink" as const })), ...(extra.edges ?? [])],
  };
}

describe("clusters", () => {
  it("finds two tight groups joined by a single link", () => {
    const edges: Array<[number, number]> = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3], [4, 5], [4, 6], [4, 7], [5, 6], [5, 7], [6, 7], [3, 4]];
    const groups = louvain(8, edges);
    expect(new Set(groups.slice(0, 4)).size).toBe(1);
    expect(new Set(groups.slice(4)).size).toBe(1);
    expect(groups[0]).not.toBe(groups[4]);
    expect(louvain(3, [])).toEqual([0, 1, 2]);
  });

  it("names each cluster after its hub, largest first, and leaves out tags and notes with no links", () => {
    const harbour = ["Tide", "Quay", "Buoy", "Harbour index"];
    const view = graph([...harbour, "Pier", "Heather", "Moor path", "Cairn", "Loose thought"], [
      ...clique(harbour), ["Harbour index", "Pier"], ...clique(["Heather", "Moor path", "Cairn"]), ["Quay", "Heather"],
    ]);
    // Tags as nodes do not change the clusters.
    for (const model of [buildModel(view), buildModel(view, { tags: true })]) {
      const { clusters, of } = clusterGraph(model);
      expect(clusters.map((c) => [c.name, c.members.length, c.internal])).toEqual([["Harbour index", 5, 7], ["Heather", 3, 3]]);
      expect(clusters[0]!.cohesion).toBeCloseTo(0.7);
      expect(clusters[1]!.cohesion).toBe(1);
      expect(of.has(id("Loose thought"))).toBe(false);
      expect(of.has("tag:sample")).toBe(false);
      expect(of.get(id("Pier"))).toBe(0);
    }
    expect(clusterGraph(buildModel(view))).toEqual(clusterGraph(buildModel(view)));
  });
});

describe("insights", () => {
  const a = ["A1", "A2", "A3", "A4"], b = ["B1", "B2", "B3", "B4"], c = ["C1", "C2", "C3", "C4"];
  const leaves = Array.from({ length: 9 }, (_, i) => `Leaf ${i + 1}`);
  const view = graph(["Draft", "Outline", ...a, ...b, ...c, "Overview", "Index", ...leaves], [
    ...clique(a), ...clique(b), ...clique(c),
    ["Overview", "A1"], ["Overview", "B1"], ["Overview", "C1"],
    ["Draft", "B2"], ["Draft", "B3"], ["Outline", "B2"], ["Outline", "B3"],
    ...leaves.map((leaf): [string, string] => ["Index", leaf]),
  ]);
  const model = buildModel(view);
  const found = insights(model, clusterGraph(model));

  it("suggests a bridge, a missed connection and a loose cluster, in turn", () => {
    expect(found.map((i) => i.kind)).toEqual(["bridge", "connection", "cluster"]);
    const [bridge, connection, cluster] = found as [typeof found[0], typeof found[0], typeof found[0]];
    expect(bridge.title).toMatch(/^Explain how “Overview” connects its cluster with the “[A-C]\d” and “[A-C]\d” clusters$/);
    expect(bridge.detail).toBe("2 of its 3 links go to other clusters, so it is a good place to write down how they relate.");
    expect(bridge).toMatchObject({ focus: id("Overview"), open: id("Overview") });
    expect(bridge.nodes).toEqual([id("Overview"), id("A1"), id("B1"), id("C1")]);

    expect(connection.title).toBe("A connection you might have missed: “Draft” and “Outline”");
    expect(connection.detail).toBe("Both link with “B2” and “B3”, but not with each other.");
    expect(connection.nodes).toEqual([id("Draft"), id("Outline"), id("B2"), id("B3")]);

    expect(cluster.title).toBe("Tie together the “Index” cluster");
    expect(cluster.detail).toBe("Its 10 members are loosely connected (cohesion 0.20). Link the ones that belong together, or write a note that sums them up.");
    expect(cluster.open).toBeUndefined();
    expect(cluster.nodes).toHaveLength(10);
  });

  it("leaves an index, linked with a quarter of everything, out of the bridges", () => {
    const notes = Array.from({ length: 40 }, (_, i) => `Note ${i + 1}`);
    const indexed = buildModel(graph(["Map", ...notes], [
      ...notes.map((note): [string, string] => ["Map", note]),
      ...clique(notes.slice(0, 4)), ...clique(notes.slice(4, 8)), ...clique(notes.slice(8, 12)),
    ]));
    const suggested = insights(indexed, clusterGraph(indexed));
    expect(suggested.some((i) => i.kind === "bridge" && i.focus === id("Map"))).toBe(false);
    // The same map with fewer notes is no index, and bridges its clusters.
    const small = buildModel(graph(["Map", ...notes.slice(0, 12)], [
      ...notes.slice(0, 12).map((note): [string, string] => ["Map", note]),
      ...clique(notes.slice(0, 4)), ...clique(notes.slice(4, 8)), ...clique(notes.slice(8, 12)),
    ]));
    expect(insights(small, clusterGraph(small)).some((i) => i.kind === "bridge" && i.focus === id("Map"))).toBe(true);
  });

  it("has nothing to suggest in a graph with no links", () => {
    const empty = buildModel(graph(["One", "Two"], []));
    expect(clusterGraph(empty).clusters).toEqual([]);
    expect(insights(empty, clusterGraph(empty))).toEqual([]);
  });

  it("lists names as a sentence does", () => {
    expect(listOf([])).toBe("");
    expect(listOf(["“A”"])).toBe("“A”");
    expect(listOf(["“A”", "“B”", "“C”"])).toBe("“A”, “B” and “C”");
  });
});
