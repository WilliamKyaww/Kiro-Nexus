import { describe, expect, it } from "vitest";
import { maskFrontMatter, readFrontMatter, withProperties, writeFrontMatter } from "./frontMatter";

const NOTE = [
  "---",
  "status: draft",
  "due: 2026-12-04",
  'owner: "Hein: design"',
  "tags: [sample, fictional]",
  "attendees:",
  "  - Will",
  "  - 'Hein''s team'",
  "empty:",
  "---",
  "# Retro",
  "",
  "Text",
].join("\n");

describe("note properties", () => {
  it("reads scalars, quoted values, flow and block lists, and empty values", () => {
    const fm = readFrontMatter(NOTE)!;
    expect(fm.end).toBe(9);
    expect(fm.properties).toEqual([
      { key: "status", value: "draft" },
      { key: "due", value: "2026-12-04" },
      { key: "owner", value: "Hein: design" },
      { key: "tags", value: ["sample", "fictional"] },
      { key: "attendees", value: ["Will", "Hein's team"] },
      { key: "empty", value: "" },
    ]);
  });

  it("has none without an opening and closing fence at the top", () => {
    expect(readFrontMatter("# Title\n---\na: b\n---")).toBeNull();
    expect(readFrontMatter("---\na: b\n")).toBeNull();
    expect(readFrontMatter("---\n---\nText")).toEqual({ end: 1, properties: [], raw: "" });
    // A note that starts with a horizontal rule is not front matter.
    expect(readFrontMatter("---\n# Title\n\nSome text\n---\nMore")).toBeNull();
    expect(readFrontMatter("---\nJust a line\n---")).toBeNull();
  });

  it("leaves YAML it does not edit as written, read-only", () => {
    for (const inner of ["# a comment\na: b", "a: b # note", "map: {a: 1}", "text: |\n  two", "a: 1\na: 2", "nested: [[1]]", "a: b\n  - stray"]) {
      const fm = readFrontMatter(`---\n${inner}\n---\nBody`)!;
      expect(fm.properties, inner).toBeNull();
      expect(fm.raw).toBe(inner);
    }
  });

  it("writes values back so they read the same", () => {
    const props = [
      { key: "plain", value: "Kickoff notes" },
      { key: "colon", value: "a: b" },
      { key: "bool", value: "yes" },
      { key: "dash", value: "- not a list" },
      { key: "quote", value: 'say "hi"' },
      { key: "list", value: ["one", "two: three"] },
      { key: "none", value: [] },
      { key: "blank", value: "" },
    ];
    const text = writeFrontMatter(props);
    expect(text).toBe('---\nplain: Kickoff notes\ncolon: "a: b"\nbool: "yes"\ndash: "- not a list"\nquote: say "hi"\nlist:\n  - one\n  - "two: three"\nnone: []\nblank:\n---');
    expect(readFrontMatter(`${text}\nBody`)!.properties).toEqual(props);
  });

  it("replaces, adds and removes the block, keeping the body", () => {
    expect(withProperties(NOTE, [{ key: "status", value: "done" }])).toBe("---\nstatus: done\n---\n# Retro\n\nText");
    expect(withProperties("# Plain\n\nText", [{ key: "status", value: "draft" }])).toBe("---\nstatus: draft\n---\n\n# Plain\n\nText");
    expect(withProperties("---\nstatus: draft\n---\n\n# Plain", [])).toBe("# Plain");
  });

  it("blanks the block for the preview without moving other lines", () => {
    const fm = readFrontMatter(NOTE)!;
    const masked = maskFrontMatter(NOTE, fm).split("\n");
    expect(masked).toHaveLength(NOTE.split("\n").length);
    expect(masked.slice(0, 10).every((l) => l === "")).toBe(true);
    expect(masked[10]).toBe("# Retro");
  });
});
