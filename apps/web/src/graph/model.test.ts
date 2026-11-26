// What the Graph page shows (wireframe features, task 5.3): names, neighbours, filters and the
// arrow-key moves, from a fictional graph.
import { describe, expect, it } from "vitest";
import type { GraphView } from "@nexus/schema";
import { buildModel, neighbourTowards, summary, visibleItems } from "./model";

const KICKOFF = "note:meetings/2026-11-24 kickoff.md";
const view: GraphView = {
  nodes: [
    { id: KICKOFF, kind: "note", label: "Kickoff, 24 November 2026", path: "meetings/2026-11-24 kickoff.md" },
    { id: "note:planning/demo script.md", kind: "note", label: "Demo script", path: "planning/demo script.md" },
    { id: "note:ideas/graph.md", kind: "note", label: "Graph idea", path: "ideas/graph.md" },
    { id: "issue:NEX-1", kind: "issue", label: "NEX-1 Build calendar view", key: "NEX-1", status: "in_progress" },
    { id: "issue:NEX-2", kind: "issue", label: "NEX-2 Write the judge instructions", key: "NEX-2", status: "todo" },
  ],
  edges: [
    { from: "issue:NEX-1", to: KICKOFF, kind: "note-link" },
    { from: KICKOFF, to: "issue:NEX-1", kind: "mention" },
    { from: "note:planning/demo script.md", to: KICKOFF, kind: "wikilink" },
    { from: KICKOFF, to: "note:planning/demo script.md", kind: "wikilink" },
  ],
};

describe("the graph model", () => {
  it("names each node with its kind, label and number of distinct links, and knows where it opens", () => {
    const model = buildModel(view);
    expect(model.items.map((i) => i.name)).toEqual([
      "Note: Kickoff, 24 November 2026, 2 links",
      "Note: Demo script, 1 link",
      "Note: Graph idea, no links",
      "Issue: NEX-1 Build calendar view, 1 link",
      "Issue: NEX-2 Write the judge instructions, no links",
    ]);
    expect(model.byId.get(KICKOFF)!.href).toBe("/notes?path=meetings%2F2026-11-24%20kickoff.md");
    expect(model.byId.get("issue:NEX-1")!.href).toBe("/issues/NEX-1");
    expect(summary(model)).toBe("3 notes, 2 issues and 2 links.");
    expect(summary({ notes: 1, issues: 1, pairs: [["a", "b"]] })).toBe("1 note, 1 issue and 1 link.");
  });

  it("says how each neighbour relates, with both directions and kinds of one pair together", () => {
    const model = buildModel(view);
    const kickoff = model.byId.get(KICKOFF)!;
    expect(kickoff.neighbours).toEqual(["note:planning/demo script.md", "issue:NEX-1"]);
    expect(kickoff.relations.get("issue:NEX-1")).toEqual(["linked issue", "mentioned here"]);
    expect(kickoff.relations.get("note:planning/demo script.md")).toEqual(["links here", "linked from here"]);
    expect(model.byId.get("issue:NEX-1")!.relations.get(KICKOFF)).toEqual(["linked note", "mentions this issue"]);
    expect(model.byId.get("note:ideas/graph.md")!.unlinked).toBe(true);
  });

  it("hides issues, or notes with no links, as the filters ask", () => {
    const model = buildModel(view);
    const ids = (issues: boolean, unlinked: boolean) => visibleItems(model, { issues, unlinked }).map((i) => i.id);
    expect(ids(true, true)).toHaveLength(5);
    expect(ids(false, true)).toEqual([KICKOFF, "note:planning/demo script.md", "note:ideas/graph.md"]);
    expect(ids(true, false)).toEqual([KICKOFF, "note:planning/demo script.md", "issue:NEX-1", "issue:NEX-2"]);
  });

  it("moves with the arrow keys only to a linked node in view in that direction", () => {
    const model = buildModel(view);
    const kickoff = model.byId.get(KICKOFF)!;
    const positions = new Map([
      [KICKOFF, { x: 400, y: 300 }],
      ["note:planning/demo script.md", { x: 200, y: 280 }],
      ["issue:NEX-1", { x: 600, y: 360 }],
      ["note:ideas/graph.md", { x: 700, y: 300 }],
      ["issue:NEX-2", { x: 400, y: 100 }],
    ]);
    const all = new Set(positions.keys());
    expect(neighbourTowards(kickoff, "right", positions, all)).toBe("issue:NEX-1");
    expect(neighbourTowards(kickoff, "left", positions, all)).toBe("note:planning/demo script.md");
    expect(neighbourTowards(kickoff, "down", positions, all)).toBe("issue:NEX-1");
    expect(neighbourTowards(kickoff, "up", positions, all)).toBe("note:planning/demo script.md");
    expect(neighbourTowards(kickoff, "right", positions, new Set([KICKOFF, "note:planning/demo script.md"]))).toBeNull();
    expect(neighbourTowards(model.byId.get("note:ideas/graph.md")!, "left", positions, all)).toBeNull();
  });
});
