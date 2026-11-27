// R7-17: a description change shows the lines it removed and added under its sentence; an entry
// saved before R7-17 keeps its sentence alone.
import { describe, expect, it } from "vitest";
import type { ActivityEntry } from "@nexus/schema";
import { activitySentence, descriptionChange } from "./activityText";

const base = { id: "x", at: "2026-11-27T10:00:00.000Z", issueId: "iss_01KAR5Y3S2M8Q4K7Y2C9X5V6B3", issueKey: "NEX-1" };
const you = (rest: Partial<ActivityEntry>): ActivityEntry => ({ ...base, actor: { kind: "you" }, action: "changed", field: "description", ...rest });

describe("R7-17: a description change", () => {
  it("keeps its sentence and gives the removed and added lines, in that order", () => {
    const e = you({ diff: { removed: ["Pack the lamps."], added: ["Pack the lamps and cables.", "Label the boxes."], truncated: false } });
    expect(activitySentence(e)).toBe("You edited the description.");
    expect(descriptionChange(e)).toEqual({
      sides: [
        { label: "Removed", text: "Pack the lamps.", blank: false },
        { label: "Added", text: "Pack the lamps and cables.\nLabel the boxes.", blank: false },
      ],
      truncated: false,
    });
  });

  it("leaves out an empty side, marks blank lines and passes on a cut-short record", () => {
    expect(descriptionChange(you({ diff: { removed: [], added: ["Riley checks the cables."], truncated: true } })))
      .toEqual({ sides: [{ label: "Added", text: "Riley checks the cables.", blank: false }], truncated: true });
    expect(descriptionChange(you({ diff: { removed: ["", "  "], added: [], truncated: false } }))?.sides).toEqual([{ label: "Removed", text: "\n  ", blank: true }]);
  });

  it("shows nothing more for an entry saved before R7-17, or for another field", () => {
    expect(descriptionChange(you({}))).toBeNull();
    expect(descriptionChange(you({ field: "title", from: "Old", to: "New" }))).toBeNull();
  });
});
