import { describe, expect, it } from "vitest";
import { frontMatterEnd, frontMatterTags, inlineTagsIn, noteTags, parseHeadings, parseWikilinks, resolveHeading } from "./index";

describe("parseHeadings", () => {
  it("returns slugs, depths and zero-based lines, de-duplicating repeats", () => {
    const md = "# Kickoff\n\n## Actions\ntext\n## Actions\n### **Bold** `code`";
    expect(parseHeadings(md)).toEqual([
      { depth: 1, text: "Kickoff", slug: "kickoff", line: 0 },
      { depth: 2, text: "Actions", slug: "actions", line: 2 },
      { depth: 2, text: "Actions", slug: "actions-1", line: 4 },
      { depth: 3, text: "Bold code", slug: "bold-code", line: 5 },
    ]);
  });

  it("ignores headings inside fenced code and handles CRLF", () => {
    const md = "# Real\r\n```md\r\n# Not a heading\r\n```\r\n## After";
    expect(parseHeadings(md).map((h) => h.slug)).toEqual(["real", "after"]);
  });

  it("requires a space after the hashes", () => {
    expect(parseHeadings("#hashtag\n# Heading")).toHaveLength(1);
  });

  it("skips front matter, so a YAML comment is not a heading, and keeps line numbers", () => {
    expect(parseHeadings("---\n# a comment\nstatus: draft\n---\n# Title\n## Part").map((h) => [h.text, h.line]))
      .toEqual([["Title", 4], ["Part", 5]]);
    // A note that starts with a horizontal rule keeps its headings.
    expect(parseHeadings("---\n# Title\n\nText\n---\n## Part").map((h) => h.text)).toEqual(["Title", "Part"]);
    expect(frontMatterEnd(["---", "tags:", "  - a", "- b", "...", "# T"])).toBe(4);
    expect(frontMatterEnd(["# T", "---", "a: b", "---"])).toBe(-1);
  });
});

describe("parseWikilinks", () => {
  it("parses target, heading and alias", () => {
    expect(parseWikilinks("See [[Kickoff#Actions|the actions]] and [[Plan]].")).toMatchObject([
      { target: "Kickoff", heading: "Actions", alias: "the actions" },
      { target: "Plan", heading: null, alias: null },
    ]);
  });
});

describe("resolveHeading", () => {
  const headings = parseHeadings("# A\n## Actions\n## Notes");
  it("prefers the exact slug", () => expect(resolveHeading(headings, "actions", "Old")).toEqual({ slug: "actions", status: "ok" }));
  it("falls back to unique heading text", () => expect(resolveHeading(headings, "gone", "Notes")).toEqual({ slug: "notes", status: "ok" }));
  it("reports a missing heading", () => expect(resolveHeading(headings, "gone", "Gone")).toEqual({ slug: null, status: "heading-missing" }));
});

import { sections } from "./index";

describe("sections", () => {
  it("splits into a preamble and heading sections with heading paths", () => {
    const md = "Intro line\n\n# Kickoff\nOpening\n## Actions\n- [ ] Judge instructions\n```\n# not a heading\n```\n## Notes\nLast\n# Other\n";
    expect(sections(md)).toEqual([
      { headingSlug: null, headingText: null, headingPath: [], startLine: 0, text: "Intro line" },
      { headingSlug: "kickoff", headingText: "Kickoff", headingPath: ["Kickoff"], startLine: 2, text: "Opening" },
      { headingSlug: "actions", headingText: "Actions", headingPath: ["Kickoff", "Actions"], startLine: 4, text: "- [ ] Judge instructions\n```\n# not a heading\n```" },
      { headingSlug: "notes", headingText: "Notes", headingPath: ["Kickoff", "Notes"], startLine: 9, text: "Last" },
      { headingSlug: "other", headingText: "Other", headingPath: ["Other"], startLine: 11, text: "" },
    ]);
  });
  it("returns nothing for an empty note", () => { expect(sections("")).toEqual([]); });
});

describe("frontMatterTags", () => {
  const note = (...lines: string[]) => lines.join("\n");
  it("reads a YAML list, a flow list or words, without # and each once", () => {
    expect(frontMatterTags(note("---", "title: Plan", "tags:", "  - project", '  - "#Meeting"', "- project/nexus", "---", "# Plan")))
      .toEqual(["project", "Meeting", "project/nexus"]);
    expect(frontMatterTags(note("---", 'tags: [howto, planning, "lifetheme"]', "---", ""))).toEqual(["howto", "planning", "lifetheme"]);
    expect(frontMatterTags(note("---", "tag: one, two three # a comment", "---", ""))).toEqual(["one", "two", "three"]);
    expect(frontMatterTags(note("---", "tags: [a, A, 2026, b c]", "---", ""))).toEqual(["a"]);
  });

  it("finds none without front matter, outside it, or under another key", () => {
    expect(frontMatterTags(note("# Note", "", "tags: [a]", ""))).toEqual([]);
    expect(frontMatterTags(note("---", "keywords: [a]", "---", "tags: [b]", ""))).toEqual([]);
    expect(frontMatterTags(note("---", "tags: #a #b", "---", ""))).toEqual([]);
  });
});

describe("inline #tags (after Obsidian)", () => {
  const note = (...lines: string[]) => lines.join("\n");
  it("finds a # at the start of a line or after a space, with tag characters, not only digits", () => {
    expect(inlineTagsIn(note("# Plan #project", "", "#idea first, then #project/nexus and #Ünïcode_2-b.", "Not #2026 or #12/3, nor a#b, \\#escaped or &#35;x"))).toEqual([
      { tag: "project", line: 0, column: 7 },
      { tag: "idea", line: 2, column: 0 },
      { tag: "project/nexus", line: 2, column: 18 },
      { tag: "Ünïcode_2-b", line: 2, column: 37 },
    ]);
    expect(inlineTagsIn(note("## Heading", "#", "# ", "Trailing slash #area/"))).toEqual([{ tag: "area", line: 3, column: 15 }]);
  });

  it("leaves out front matter, code, [[links]] and links of their own", () => {
    expect(inlineTagsIn(note(
      "---", "tags: [kept]", "# comment #no", "---",
      "`#code` and", "```", "#fenced", "```", "    #indented",
      "[[Plan#Heading]] and [[#Local]] and [see #not](x.md) and https://example.org/#anchor",
      "<span>#html</span> and <https://example.org/#auto> then #yes",
    ))).toEqual([{ tag: "yes", line: 10, column: 56 }]);
  });

  it("noteTags joins the property and the text, each once whatever its case", () => {
    expect(noteTags(note("---", "tags: [Plan, idea]", "---", "#plan and #Later and #later"))).toEqual(["Plan", "idea", "Later"]);
    expect(noteTags("Nothing here")).toEqual([]);
  });
});

