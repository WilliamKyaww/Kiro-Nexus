// The local graph's neighbourhood (after Obsidian's local graph): depth, the directions it
// follows, and which lines it draws, on a fictional graph.
import { describe, expect, it } from "vitest";
import type { GraphView } from "@nexus/schema";
import { buildModel } from "./model";
import { localPairs, neighbourhood } from "./traversal";

// A → B → C, D → A, B → D, E alone.
const note = (name: string) => ({ id: `note:${name}.md`, kind: "note" as const, label: name, path: `${name}.md` });
const link = (from: string, to: string) => ({ from: `note:${from}.md`, to: `note:${to}.md`, kind: "wikilink" as const });
const view: GraphView = { nodes: ["A", "B", "C", "D", "E"].map(note), edges: [link("A", "B"), link("B", "C"), link("D", "A"), link("B", "D")] };
const model = buildModel(view);
const ids = (visits: Array<{ id: string }>) => visits.map((v) => v.id.replace(/^note:|\.md$/g, ""));
const pairs = (list: Array<readonly [string, string]>) => list.map(([a, b]) => `${a}-${b}`.replace(/note:|\.md/g, "")).sort();

describe("the local graph", () => {
  it("goes as many steps out as asked, each node once", () => {
    expect(ids(neighbourhood(model, "note:A.md", 1))).toEqual(["A", "B", "D"]);
    expect(ids(neighbourhood(model, "note:A.md", 2))).toEqual(["A", "B", "D", "C"]);
    expect(ids(neighbourhood(model, "note:A.md", 5))).toEqual(["A", "B", "D", "C"]);
    expect(neighbourhood(model, "note:nowhere.md", 1)).toEqual([]);
  });

  it("follows only outgoing or only incoming links when asked", () => {
    expect(ids(neighbourhood(model, "note:A.md", 2, { incoming: false, outgoing: true }))).toEqual(["A", "B", "C", "D"]);
    expect(ids(neighbourhood(model, "note:A.md", 1, { incoming: true, outgoing: false }))).toEqual(["A", "D"]);
    expect(ids(neighbourhood(model, "note:A.md", 2, { incoming: true, outgoing: false }))).toEqual(["A", "D", "B"]);
    expect(ids(neighbourhood(model, "note:A.md", 2, { incoming: false, outgoing: false }))).toEqual(["A"]);
  });

  it("draws the links between steps, and the links among neighbours only when asked", () => {
    const one = neighbourhood(model, "note:A.md", 1);
    expect(pairs(localPairs(model, one))).toEqual(["A-B", "A-D"]);
    expect(pairs(localPairs(model, one, undefined, true))).toEqual(["A-B", "A-D", "B-D"]);
    const out = { incoming: false, outgoing: true };
    expect(pairs(localPairs(model, neighbourhood(model, "note:A.md", 2, out), out))).toEqual(["A-B", "B-C", "B-D"]);
  });

  it("takes a note's tags, and a tag's notes, whichever links it follows", () => {
    const tagged = buildModel({ ...view, nodes: view.nodes.map((n) => (n.label === "A" || n.label === "E" ? { ...n, tags: ["moor"] } : n)) }, { tags: true });
    const none = { incoming: false, outgoing: false };
    const visits = neighbourhood(tagged, "note:A.md", 2, none);
    expect(visits.map((v) => v.id)).toEqual(["note:A.md", "tag:moor", "note:E.md"]);
    expect(pairs(localPairs(tagged, visits, none))).toEqual(["A-tag:moor", "E-tag:moor"]);
    expect(ids(neighbourhood(tagged, "note:A.md", 1, { incoming: true, outgoing: false }))).toEqual(["A", "D", "tag:moor"]);
  });
});
