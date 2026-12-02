// The side panel's excerpt of a note, on fictional notes.
import { describe, expect, it } from "vitest";
import { excerpt } from "./excerpt";

describe("a note's excerpt for the graph's side panel", () => {
  it("drops the properties, the title, code and Markdown marks, and keeps link text", () => {
    const note = [
      "---", "tags: [harbour]", "---", "# Tide table", "",
      "See **[[Ferry times]]**, [[Lighthouse log|the log]] and [the chart](charts/tide.png).", "",
      "```", "const hidden = true;", "```", "",
      "## Actions", "- [ ] Check the *spring* tides", "> Quoted `note`", "---", "| A | B |", "| --- | --- |", "| one | two |",
    ].join("\n");
    expect(excerpt(note)).toBe("See Ferry times, the log and the chart. Actions Check the spring tides Quoted note A B one two");
  });

  it("cuts a long note at a word, with an ellipsis", () => {
    const long = `# Log\n\n${"harbour ".repeat(60)}`;
    const text = excerpt(long, 50);
    expect(text.endsWith("…")).toBe(true);
    expect(text.length).toBeLessThanOrEqual(51);
    expect(text).toBe(`${"harbour ".repeat(6).trim()}…`);
  });

  it("is empty for a note with only a title", () => {
    expect(excerpt("# Empty\n")).toBe("");
  });
});
