// R7-14: the preview links exactly the [[links]] and mentions that the shared rule finds, which
// the backlinks and the graph count. Rendered outside a browser, with the preview's own parser.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Markdown from "react-markdown";
import { MemoryRouter } from "react-router";
import remarkGfm from "remark-gfm";
import type { Root } from "mdast";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { placePreviewLinks, previewLinks } from "@nexus/markdown";
import { MarkdownPreview } from "./MarkdownPreview";

const NOTES = ["Target.md", "Lamps.md"];
const KEYS: ReadonlySet<string> = new Set(["NEX-1"]);
const render = (content: string) =>
  renderToStaticMarkup(createElement(MemoryRouter, null, createElement(MarkdownPreview, { content, notes: NOTES, issueKeys: KEYS, targetSlug: null, path: "Test.md" })));
/** The preview's note links and mentions, as "class href text" in document order. */
const links = (html: string) => [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)]
  .map((m) => `${/class="([^"]*)"/.exec(m[1]!)?.[1] ?? "-"} ${(/href="([^"]*)"/.exec(m[1]!)?.[1] ?? "").replace(/&amp;/g, "&")} ${m[2]!.replace(/<svg[\s\S]*?<\/svg>/g, "")}`);

describe("R7-14: the preview places the shared rule's links", () => {
  it("renders a formatted alias as one link with its formatting, and an address as an address", () => {
    expect(links(render("See [[Target|*meeting*]] and write to NEX-1@example.org."))).toEqual([
      "wikilink /notes?path=Target.md <em>meeting</em>",
      "- mailto:NEX-1@example.org NEX-1@example.org",
    ]);
    expect(links(render("Read [[Target#Part|the `code` and **bold** part]]."))).toEqual(["wikilink /notes?path=Target.md&heading=part the <code>code</code> and <strong>bold</strong> part"]);
  });

  it("shows #tags as pills that open the graph on the tag, and leaves # in code, links and numbers", () => {
    expect(links(render("# Plan #project\n\nSee #idea/later, `#code`, [#not](https://example.test/x), #2026 and a#b."))).toEqual([
      "tag-pill /graph?search=tag%3Aproject #project",
      "tag-pill /graph?search=tag%3Aidea%2Flater #idea/later",
      "- https://example.test/x #not",
    ]);
  });

  it("links in headings, quotes, lists, emphasis, table cells written with \\| and after escapes", () => {
    const text = [
      "\uFEFF# About [[Lamps]]",
      "",
      "> a &amp; b",
      "> [[Target]] and NEX-1",
      "",
      "- *see [[Target|the plan]] now*",
      "",
      "| Link | Issue |",
      "| --- | --- |",
      "| [[Target\\|shown]] | NEX-1 |",
      "",
      "\\*not emphasis\\* NEX-1\\_x and \\[[Lamps]]",
    ].join("\r\n");
    expect(links(render(text)).map((l) => l.replace(/ aria-label="[^"]*"/, ""))).toEqual([
      "wikilink /notes?path=Lamps.md Lamps",
      "wikilink /notes?path=Target.md Target",
      "mention issue-mention /issues/NEX-1 NEX-1",
      "wikilink /notes?path=Target.md the plan",
      "wikilink /notes?path=Target.md shown",
      "mention issue-mention /issues/NEX-1 NEX-1",
      "mention issue-mention /issues/NEX-1 NEX-1",
      "wikilink /notes?path=Lamps.md Lamps",
    ]);
  });

  it("places a mention beside links that remark-gfm made after parsing, which have no source position", () => {
    expect(links(render("[[www.example.test]] and [[riley@example.org]] then NEX-1"))).toEqual([
      "- http://www.example.test www.example.test",
      "- mailto:riley@example.org riley@example.org",
      "mention issue-mention /issues/NEX-1 NEX-1",
    ]);
  });

  it("links nothing in code, in a link's text, in a URL or in an address", () => {
    const html = render("`[[Target]] NEX-1` and [NEX-1 [[Target]]](https://example.test/a) and https://example.test/NEX-1 and <NEX-1@example.org>");
    expect(links(html).filter((l) => l.startsWith("wikilink") || l.startsWith("mention"))).toEqual([]);
  });
});

/** The nexus: links the preview's parser ends up with, in document order. */
function placed(markdown: string): string[] {
  const urls: string[] = [];
  const walk = (n: { type: string; url?: string; children?: unknown[] }) => {
    if (n.type === "link" && n.url?.startsWith("nexus-")) urls.push(n.url);
    for (const c of n.children ?? []) walk(c as typeof n);
  };
  const capture = () => (tree: Root, file: { value?: unknown }) => { placePreviewLinks(tree, String(file.value), KEYS); walk(tree); };
  renderToStaticMarkup(createElement(Markdown, { remarkPlugins: [remarkGfm, capture] }, markdown));
  return urls;
}

// Fragments a note is built from: links, mentions, formatting, code, URLs, addresses, escapes.
// Left out are the known limits (an unescaped | in a table, HTML blocks, reference definitions).
const FRAGMENTS = [
  "word", "Riley", "cables,", "[[Target]]", "[[Lamps]]", "[[Target|*meeting*]]", "[[Target#Part|**bold** text]]",
  "[[Target|the `code` part]]", "[[Nowhere]]", "NEX-1", "NEX-2", "**NEX-1**", "*NEX-1*", "_cables_", "~~NEX-1~~", "(NEX-1)",
  "NEX-1.", "`code NEX-1`", "`[[Target]]`", "https://example.test/NEX-1", "www.example.test", "NEX-1@example.org",
  "<https://example.test/NEX-1>", "<NEX-1@example.org>", "[a NEX-1 link](https://example.test/x)", "&amp;", "\\*", "\\[[Target]]",
  "<b>NEX-1</b>", "[[www.example.test]]", "mailto:NEX-1@example.org", "[[Target]](draft)", "😀",
  // #tags (after Obsidian), and # where it is no tag.
  "#plan", "#project/nexus", "*#idea*", "`#code`", "[see #not](https://example.test/x)", "https://example.test/#anchor", "a#b", "#2026",
];
const LINE = fc.tuple(fc.constantFrom("", "> ", "- ", "1. ", "## ", "  ", "    "), fc.array(fc.constantFrom(...FRAGMENTS), { minLength: 1, maxLength: 8 }))
  .map(([lead, words]) => lead + words.join(" "));
const NOTE = fc.array(fc.oneof(LINE, LINE, LINE, fc.constant(""), fc.constant("```")), { minLength: 1, maxLength: 10 })
  .map((lines) => lines.join("\n"));
// A table's cells, from the fragments without a | (an unescaped one splits a cell).
const CELL = fc.array(fc.constantFrom(...FRAGMENTS.filter((f) => !f.includes("|"))), { minLength: 1, maxLength: 4 }).map((w) => w.join(" "));
const TABLE = fc.array(fc.tuple(CELL, CELL), { minLength: 1, maxLength: 4 })
  .map((rows) => ["| One | Two |", "| --- | --- |", ...rows.map(([a, b]) => `| ${a} | ${b} |`)].join("\n"));

describe("R7-14: every link the shared rule finds is placed in the preview", () => {
  it("places the same links, in the same order, for generated notes", () => {
    fc.assert(fc.property(NOTE, (note) => {
      expect(placed(note)).toEqual(previewLinks(note, KEYS).map((l) => l.url));
    }), { numRuns: 400 });
  });

  it("and in the cells of generated tables", () => {
    fc.assert(fc.property(TABLE, (table) => {
      expect(placed(table)).toEqual(previewLinks(table, KEYS).map((l) => l.url));
    }), { numRuns: 150 });
  });
});
