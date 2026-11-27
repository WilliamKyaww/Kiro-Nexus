// R7-2 and R7-4 (Astra 6.2's R7 review): the span rules on their own. A deletion is found again
// by the place between its neighbours, or by the blank lines it was anchored on, and its reversal
// puts back exactly what it removed; a sole copy is not taken for the change when a saved
// neighbour it lacks is still elsewhere in its section.
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { anchorDeletion, applyEdits, docLines, foundAgainAt, locate, locateChange, splice, spanLines } from "./spans";

/** Delete `before` from `doc` as a proposal records it: applied, then anchored where it can be. */
function deleteSpan(doc: string, before: string) {
  const applied = applyEdits(doc, [{ before, after: "" }]);
  if (!applied.ok) return null;
  const anchored = anchorDeletion(doc, applied.content, applied.located[0]!, applied.placed[0]!, undefined, []);
  const recorded = anchored ?? { before, after: "", placed: applied.placed[0]!, located: applied.located[0]! };
  return { content: applied.content, ...recorded };
}

describe("a deletion's place", () => {
  it("is between its neighbours when they are adjacent and unique", () => {
    const doc = "Before.\nUnwanted.\nAfter.\n";
    const d = deleteSpan(doc, "Unwanted.\n")!;
    expect(d.after).toBe("");
    expect(d.placed.context).toEqual({ lineBefore: "Before.", lineAfter: "After." });
    expect(locate(d.content, d.after, d.placed.context)).toEqual({ status: "ok", start: 1, length: 0 });
    expect(splice(d.content, 1, 0, d.before)).toBe(doc);
  });

  it("is ambiguous when the same neighbours are adjacent twice, and missing once they are apart", () => {
    const ctx = { lineBefore: "- [ ] A", lineAfter: "- [ ] C" };
    expect(locate("- [ ] A\n- [ ] C\n\n- [ ] A\n- [ ] C\n", "", ctx)).toMatchObject({ status: "ambiguous" });
    expect(locate("- [ ] A\n- [ ] B\n- [ ] C\n", "", ctx)).toEqual({ status: "missing" });
  });

  it("is recorded with the blank lines around it, so the paragraph goes back between the right blank lines", () => {
    const doc = "First.\n\nUnwanted.\n\nLast.\n";
    const d = deleteSpan(doc, "Unwanted.\n")!;
    expect(d.content).toBe("First.\n\n\nLast.\n");
    expect(spanLines(d.before)).toEqual(["", "Unwanted.", ""]);
    expect(spanLines(d.after)).toEqual(["", ""]);
    const loc = locate(d.content, d.after, d.placed.context);
    expect(loc).toEqual({ status: "ok", start: 1, length: 2 });
    if (loc.status === "ok") expect(splice(d.content, loc.start, loc.length, d.before)).toBe(doc);
    // Recorded without the blank lines (as before R7), the place is open.
    expect(locate(d.content, "", d.placed.context)).toMatchObject({ status: "ambiguous" });
  });

  it("is not anchored on blank lines outside the edit's range", () => {
    const doc = "## A\n\nKeep.\nUnwanted.\n\n## B\n";
    const applied = applyEdits(doc, [{ before: "Unwanted.\n", after: "", range: { start: 0, end: 4 } }]);
    if (!applied.ok) throw new Error("not applied");
    expect(anchorDeletion(doc, applied.content, applied.located[0]!, applied.placed[0]!, { start: 0, end: 4 }, [])).toBeNull();
  });

  it("property: whenever a recorded deletion is found again, its reversal restores the note exactly", () => {
    const line = fc.constantFrom("", "", "Alpha.", "Beta.", "- [ ] Lamps", "- [x] Lamps", "## Head", "Gamma.");
    fc.assert(fc.property(fc.array(line, { minLength: 1, maxLength: 14 }), fc.nat(), fc.nat({ max: 3 }), (lines, at, len) => {
      const doc = lines.join("\n") + "\n";
      const all = docLines(doc);
      const start = at % all.length;
      const span = all.slice(start, Math.min(all.length, start + len + 1));
      if (span.every((l) => l.trim() === "")) return; // a proposal deletes text, not only blank lines
      const d = deleteSpan(doc, span.join("\n") + "\n");
      if (!d) return; // not unique: refused at proposal
      const loc = locate(d.content, d.after, d.placed.context);
      if (loc.status !== "ok") return; // a conflict, never a guess
      expect(splice(d.content, loc.start, loc.length, d.before)).toBe(doc);
    }), { numRuns: 2000 });
  });
});

describe("a sole copy in the section (R7-2)", () => {
  const scope = { headingSlug: "actions" };
  const change = { before: "Draft cards.\n", after: "Print cards.\n", context: { lineBefore: "Planning", lineAfter: "Footer: print shop" }, scope };

  it("is missing when a saved neighbour it lacks is still elsewhere in the section", () => {
    const doc = "## Actions\n\nPlanning\nPrint cards by Friday.\nFooter: print shop\n\nPlanning\nPrint cards.\nFooter: venue\n";
    expect(locateChange(doc, change)).toEqual({ status: "missing" });
  });

  it("is the change when both neighbours were edited in place", () => {
    const doc = "## Actions\n\nPlanning (revised)\nPrint cards.\nFooter: print shop (moved)\n";
    expect(locateChange(doc, change)).toEqual({ status: "ok", start: 3, length: 1 });
  });

  it("checklist repeats are found again when their neighbours differ, and refused when they do not", () => {
    const list = "## Actions\n\n- [x] Pack the lamps\n- [ ] Book the hall\n- [x] Pack the lamps\n- [ ] Print the cards\n";
    const tick = { before: "- [ ] Pack the lamps\n", after: "- [x] Pack the lamps\n", context: { lineBefore: "- [ ] Book the hall", lineAfter: "- [ ] Print the cards" }, scope };
    expect(foundAgainAt(list, tick, 4)).toBe(true);
    const twins = "## Actions\n\n- [ ] Book the hall\n- [x] Pack the lamps\n- [ ] Book the hall\n- [x] Pack the lamps\n- [ ] Book the hall\n";
    expect(foundAgainAt(twins, { ...tick, context: { lineBefore: "- [ ] Book the hall", lineAfter: "- [ ] Book the hall" } }, 5)).toBe(false);
  });
});
