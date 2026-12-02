// The order Animate builds the drawing in, on fictional ids.
import { describe, expect, it } from "vitest";
import { creationOrder, revealOrder } from "./useSimulation";

const ids = ["note:a.md", "note:b.md", "note:c.md", "issue:NEX-1", "tag:plan", "missing:later", "tag:alone"];
const pairs = [["note:a.md", "note:b.md"], ["note:b.md", "note:c.md"], ["issue:NEX-1", "note:a.md"], ["note:c.md", "tag:plan"], ["note:b.md", "tag:plan"], ["note:c.md", "missing:later"]] as const;

describe("Animate's order", () => {
  it("without times, builds outward from the most linked node", () => {
    expect(revealOrder(ids, pairs)).toEqual(["note:b.md", "note:a.md", "note:c.md", "tag:plan", "issue:NEX-1", "missing:later", "tag:alone"]);
  });

  it("with times, plays the notes and issues oldest first, each untimed node with its first linked one", () => {
    const created = {
      "note:c.md": "2026-11-24T09:00:00.000Z",
      "issue:NEX-1": "2026-11-25T09:00:00.000Z",
      "note:a.md": "2026-11-26T09:00:00.000Z",
      "note:b.md": "2026-11-26T09:00:00.000Z",
    };
    expect(creationOrder(ids, pairs, created)).toEqual(["note:c.md", "tag:plan", "missing:later", "issue:NEX-1", "note:b.md", "note:a.md", "tag:alone"]);
  });

  it("falls back to the links' order when no time is known or a time cannot be read", () => {
    expect(creationOrder(ids, pairs, {})).toEqual(revealOrder(ids, pairs));
    expect(creationOrder(ids, pairs, { "note:a.md": "not a time" })).toEqual(revealOrder(ids, pairs));
  });
});
