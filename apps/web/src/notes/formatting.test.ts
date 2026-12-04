import { describe, expect, it } from "vitest";
import { extractName, formatSelection } from "./formatting";

it("converts selected lines, keeping surrounding text, indentation and a trailing unselected line", () => {
  const text = "Keep\n  - One\n  - Two\nUnchanged";
  const e = formatSelection(text, text.indexOf("One"), text.indexOf("Unchanged"), "Task list");
  expect(text.slice(0, e.from) + e.insert + text.slice(e.to)).toBe("Keep\n  - [ ] One\n  - [ ] Two\nUnchanged");
  expect(formatSelection("a`b", 0, 3, "Inline code").insert).toBe("``a`b``");
  expect(formatSelection("name", 0, 4, "Link", "https://example.org/a(b)").insert).toBe("[name](https://example.org/a%28b%29)");
  expect(formatSelection("x", 0, 1, "Heading 3").insert).toBe("### x");
});

describe("extractName (Extract selection to a new note, DEC-125)", () => {
  it("takes the first line without Markdown marks or characters a file name cannot hold", () => {
    expect(extractName("## Tide tables: *spring*\nMore below")).toBe("Tide tables spring");
    expect(extractName("- [Harbour](https://example.org) notes")).toBe("Harbour (https example.org) notes");
    expect(extractName("> Quoted line")).toBe("Quoted line");
  });
  it("cuts a long first line at a word, within sixty characters", () => {
    const name = extractName("The fictional harbour survey team met on the pier to compare the tide tables they had kept");
    expect(name).toBe("The fictional harbour survey team met on the pier to");
    expect(name.length).toBeLessThanOrEqual(60);
  });
});
