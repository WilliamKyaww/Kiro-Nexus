// R7-14: the shared rule finds [[links]] and issue-key mentions only where the preview renders
// them, so the backlinks and the graph count what the preview shows.
import { describe, expect, it } from "vitest";
import { linkDisplay, linksIn, mentionsIn, noteLinks } from "./links";

const keys = (md: string) => mentionsIn(md).map((m) => m.key);
const targets = (md: string) => linksIn(md).map((l) => l.target);

describe("R7-14: links and mentions where the preview renders them", () => {
  it("finds the reviewer's formatted alias, with the alias's place in the line, and no mention in the address", () => {
    const line = "See [[Target|*meeting*]] and write to NEX-1@example.org.";
    expect(noteLinks(line)).toEqual({
      links: [{ target: "Target", heading: null, alias: "*meeting*", line: 0, column: 4, lineText: line, raw: "[[Target|*meeting*]]", aliasSpan: [13, 22] }],
      mentions: [],
    });
  });

  it("counts no key inside an email address, an autolink, a URL or a Markdown link", () => {
    expect(keys("NEX-1@example.org, <NEX-1@example.org>, mailto:NEX-1@example.org and xmpp:NEX-1@example.org")).toEqual([]);
    expect(keys("https://example.test/NEX-1, <https://example.test/NEX-1>, www.example.test/NEX-1 and (www.example.test/NEX-1)")).toEqual([]);
    expect(keys("[the NEX-1 page](https://example.test/a) and ![NEX-1](lamps.png)")).toEqual([]);
    expect(keys("<span title=\"NEX-1\">inline HTML</span> and <NEX-1>")).toEqual([]);
  });

  it("still counts a key next to those, at the end of a sentence, in emphasis and in HTML's text", () => {
    expect(mentionsIn("**NEX-1** is due, see https://example.test/a. NEX-2.").map((m) => [m.key, m.column])).toEqual([["NEX-1", 2], ["NEX-2", 46]]);
    expect(keys("Mail riley@example.org about NEX-1@ and NEX-2.")).toEqual(["NEX-1", "NEX-2"]);
    expect(keys("<b>NEX-1</b>, and a < b > NEX-2 comparison")).toEqual(["NEX-1", "NEX-2"]);
    // GFM leaves these as text, so they are mentions: no domain dot, and a label ending in a digit.
    expect(keys("NEX-1@localhost and NEX-2@example.org1")).toEqual(["NEX-1", "NEX-2"]);
  });

  it("counts no [[link]] inside a URL or a Markdown link's text, and keeps the ones beside them", () => {
    expect(targets("https://example.test/[[Target]] and [see [[Target]]](https://example.test/b)")).toEqual([]);
    expect(targets("[[Target]](draft) is a Markdown link to draft")).toEqual([]);
    expect(targets("[[Target]] and [a link](https://example.test) and [[Other]].")).toEqual(["Target", "Other"]);
    expect(targets("[[Target|see https://example.test]] holds a URL")).toEqual([]);
  });

  it("reads an alias after \\|, as a table cell needs it, and keeps code in the alias as written", () => {
    const row = "| [[Target\\|shown]] | NEX-1 |";
    expect(linksIn(row).map((l) => [l.target, l.alias, l.raw])).toEqual([["Target", "shown", "[[Target\\|shown]]"]]);
    expect(keys(row)).toEqual(["NEX-1"]);
    expect(linkDisplay(row)).toBe("| shown | NEX-1 |");
    expect(linksIn("Read [[Target#Part|the `code` part]].").map((l) => [l.target, l.heading, l.alias, l.raw, l.aliasSpan])).toEqual([
      ["Target", "Part", "the `code` part", "[[Target#Part|the `code` part]]", [19, 34]],
    ]);
  });

  it("gives no mention for a key inside a [[link]], and keeps the code rules", () => {
    expect(noteLinks("[[NEX-1]] and [[Plan|NEX-2 notes]], then NEX-3")).toMatchObject({ mentions: [{ key: "NEX-3", column: 41 }] });
    expect(noteLinks("`NEX-1 [[Target]]`\n\n    NEX-2 [[Target]]\n\n```\nNEX-3\n```")).toEqual({ links: [], mentions: [] });
  });
});
