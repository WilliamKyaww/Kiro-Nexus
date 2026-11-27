// R7-12: Enter (or a click) opens only a result that belongs to the text now in the search
// field. The previous query's results may stay on screen while the new search runs.
import { describe, expect, it } from "vitest";
import type { SearchAllView } from "@nexus/schema";
import { belongsToText, paletteGroups } from "./palette";

const previous: SearchAllView = {
  issues: [{ key: "NEX-1", title: "Build calendar view", status: "in_progress", projectKey: "NEX", snippet: "" }],
  notes: [],
};

describe("R7-12: which results the field's text can open", () => {
  it("does not open the previous query's issue once the text has changed", () => {
    // The field says "nosuchfictionalitem"; the results on screen were fetched for "NEX-1".
    const [issues] = paletteGroups("nosuchfictionalitem", previous, true);
    const nex1 = issues!.options[0]!;
    expect(nex1.label).toBe("NEX-1 Build calendar view");
    expect(belongsToText(nex1, "nosuchfictionalitem", "NEX-1")).toBe(false);
    // While the new query's results load, the old ones are only kept for display.
    expect(belongsToText(nex1, "nosuchfictionalitem", null)).toBe(false);
  });

  it("opens a result fetched for the same text, ignoring the spaces around it", () => {
    const nex1 = paletteGroups("NEX-1", previous, true)[0]!.options[0]!;
    expect(belongsToText(nex1, "  NEX-1 ", "NEX-1")).toBe(true);
  });

  it("always opens a page, which follows the text as it is typed", () => {
    const calendar = paletteGroups("cal", previous, true)[0]!.options[0]!;
    expect(calendar).toMatchObject({ kind: "page", label: "Calendar" });
    expect(belongsToText(calendar, "cal", null)).toBe(true);
  });
});
