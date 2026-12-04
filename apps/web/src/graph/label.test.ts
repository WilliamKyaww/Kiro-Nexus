// The graph's labels (DEC-135): long titles are cut at a word boundary.
import { describe, expect, it } from "vitest";
import { graphLabel, LABEL_MAX } from "./label";

describe("graph labels", () => {
  it("keeps a title of up to 28 characters whole", () => {
    expect(graphLabel("Kickoff, 24 November 2026")).toBe("Kickoff, 24 November 2026");
    expect(graphLabel("x".repeat(LABEL_MAX))).toBe("x".repeat(LABEL_MAX));
  });

  it("cuts a longer title after its last whole word, without the punctuation before the cut", () => {
    expect(graphLabel("Personal agent platform design")).toBe("Personal agent platform…");
    expect(graphLabel("Wireframe review, 25 November 2026")).toBe("Wireframe review, 25…");
    expect(graphLabel("Lessons learned: what the overnight run taught")).toBe("Lessons learned: what the…");
    expect(graphLabel("Decisions, reviews and the overnight run")).toBe("Decisions, reviews and the…");
  });

  it("cuts one very long word where it must", () => {
    expect(graphLabel("Supercalifragilisticexpialidocious notes")).toBe("Supercalifragilisticexpiali…");
  });
});
