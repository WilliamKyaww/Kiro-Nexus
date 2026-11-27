// R7-13 and R7-14 (docs/reviews/2026-11-27-r7-review.md). A disposable copy of the fictional
// sample, with fictional notes written on disk.
//
// R7-13: the graph kept a note's edges while its modification time was unchanged, so text
// replaced with the old time restored kept a stale edge.
// R7-14: the preview, the backlinks and the graph read links by different rules. Each sample
// below goes through all three, and they must agree.
import { mkdir, mkdtemp, rm, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { GraphView } from "@nexus/schema";
import { MarkdownPreview } from "../../../apps/web/src/components/MarkdownPreview";
import { backlinksTo } from "../notes/backlinks";
import { WorkspaceService, copySampleWorkspace } from "../workspace/service";
import { buildGraph } from "./build";

let base: string;
let ws: string;
let service: WorkspaceService;
const abs = (rel: string) => join(ws, ...rel.split("/"));
const put = async (rel: string, text: string) => {
  await mkdir(join(ws, ...rel.split("/").slice(0, -1)), { recursive: true });
  await writeFile(abs(rel), text);
};
const edges = (g: GraphView) => g.edges.map((e) => `${e.from} ${e.kind} ${e.to}`);

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), "nexus-graph-r7-"));
  ws = await copySampleWorkspace(join(process.cwd(), "samples", "meeting-workspace"), join(base, "ws"));
  service = await WorkspaceService.open(ws, { lock: { pid: process.pid, instanceId: "graph-r7", port: null, startedAt: new Date().toISOString() } });
});
afterEach(async () => { await service.close(); await rm(base, { recursive: true, force: true }); });

describe("R7-13: a note's edges follow its content, not its modification time", () => {
  it("drops the Tour to NEX-1 edge when the text is replaced and the old modification time restored", async () => {
    await put("Tour.md", "# Tour\nSee NEX-1 for the calendar.\n");
    const before = await stat(abs("Tour.md"));
    expect(edges(await buildGraph(service))).toContain("note:Tour.md mention issue:NEX-1");
    await writeFile(abs("Tour.md"), "See lamps\n");
    await utimes(abs("Tour.md"), before.atime, before.mtime);
    expect((await stat(abs("Tour.md"))).mtime.toISOString()).toBe(before.mtime.toISOString());
    expect(edges(await buildGraph(service)).filter((e) => e.startsWith("note:Tour.md"))).toEqual([]);
  });

  it("also when the new text has the same length, so size and time together cannot tell", async () => {
    await put("Tour.md", "# Tour\nSee NEX-1 now, and [[2026-11-24 kickoff]].\n");
    const before = await stat(abs("Tour.md"));
    const first = edges(await buildGraph(service)).filter((e) => e.startsWith("note:Tour.md"));
    expect(first).toEqual(["note:Tour.md mention issue:NEX-1", "note:Tour.md wikilink note:meetings/2026-11-24 kickoff.md"]);
    const same = "# Tour\nSee lamps now, and [[2026-11-24 cables ]].\n";
    expect(same.length).toBe("# Tour\nSee NEX-1 now, and [[2026-11-24 kickoff]].\n".length);
    await writeFile(abs("Tour.md"), same);
    await utimes(abs("Tour.md"), before.atime, before.mtime);
    const after = await stat(abs("Tour.md"));
    expect([after.size, after.mtime.toISOString()]).toEqual([before.size, before.mtime.toISOString()]);
    expect(edges(await buildGraph(service)).filter((e) => e.startsWith("note:Tour.md"))).toEqual([]);
  });
});

// The preview as the Notes page renders it, outside a browser.
const ISSUE_KEYS = new Set(["NEX-1"]);
function preview(path: string, content: string, notes: readonly string[]) {
  const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(MarkdownPreview, { content, notes, issueKeys: ISSUE_KEYS, targetSlug: null, path })));
  const anchors = [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map((m) => ({
    cls: /class="([^"]*)"/.exec(m[1]!)?.[1] ?? "",
    href: (/href="([^"]*)"/.exec(m[1]!)?.[1] ?? "").replace(/&amp;/g, "&"),
    inner: m[2]!,
  }));
  return {
    html,
    notes: anchors.filter((a) => a.cls.split(" ").includes("wikilink")).map((a) => decodeURIComponent(new URLSearchParams(a.href.split("?")[1] ?? "").get("path") ?? "")),
    keys: anchors.filter((a) => a.cls.split(" ").includes("issue-mention")).map((a) => a.href.replace("/issues/", "")),
    anchors,
  };
}

/** One sample per note: what it should link, by every reader. */
const SAMPLES: Array<{ text: string; target: boolean; mention: boolean }> = [
  // The reviewer's case, in two parts.
  { text: "See [[Target|*meeting*]].", target: true, mention: false },
  { text: "Write to NEX-1@example.org about it.", target: false, mention: false },
  // Formatted aliases are links too.
  { text: "Read [[Target|**bold** notes]] first.", target: true, mention: false },
  { text: "Read [[Target#Part|the `code` part]].", target: true, mention: false },
  { text: "*See [[Target]] and NEX-1 together.*", target: true, mention: true },
  // An issue key inside an address, a URL or a link is part of that link, not a mention.
  { text: "Mail <NEX-1@example.org> or mailto:NEX-1@example.org.", target: false, mention: false },
  { text: "Open https://example.test/NEX-1 and <https://example.test/NEX-1>.", target: false, mention: false },
  { text: "Open www.example.test/NEX-1 today.", target: false, mention: false },
  { text: "Open [the NEX-1 page](https://example.test/a) now.", target: false, mention: false },
  { text: "Open https://example.test/[[Target]] now.", target: false, mention: false },
  { text: "Open [see [[Target]]](https://example.test/b) now.", target: false, mention: false },
  // Ordinary mentions and links still count.
  { text: "**NEX-1** is due. NEX-1.", target: false, mention: true },
  { text: "Plain [[Target]], then NEX-1 at the end", target: true, mention: true },
  { text: "| Link | Issue |\n| --- | --- |\n| [[Target]] | NEX-1 |", target: true, mention: true },
  { text: "Code `[[Target]] NEX-1` is not a link.", target: false, mention: false },
];

describe("R7-14: the preview, the backlinks and the graph agree about links", () => {
  it("renders the reviewer's formatted alias as a link to Target, and NEX-1@example.org as an address, not a mention", async () => {
    await put("Target.md", "# Target\n");
    await put("Test.md", "# Test\n\nSee [[Target|*meeting*]] and write to NEX-1@example.org.\n");
    const notes = await service.listNotes();
    const shown = preview("Test.md", "# Test\n\nSee [[Target|*meeting*]] and write to NEX-1@example.org.\n", notes);
    expect(shown.notes).toEqual(["Target.md"]);
    expect(shown.anchors.find((a) => a.cls.includes("wikilink"))?.inner).toBe("<em>meeting</em>");
    expect(shown.keys).toEqual([]);
    expect(shown.anchors.filter((a) => a.href.startsWith("mailto:")).map((a) => a.href)).toEqual(["mailto:NEX-1@example.org"]);
    expect((await backlinksTo(service, "Target.md")).map((b) => b.source)).toEqual(["Test.md"]);
    expect(edges(await buildGraph(service)).filter((e) => e.startsWith("note:Test.md"))).toEqual(["note:Test.md wikilink note:Target.md"]);
  });

  it("gives the same links and mentions for every sample, by all three readers", async () => {
    await put("Target.md", "# Target\n\n## Part\n");
    for (const [i, s] of SAMPLES.entries()) await put(`samples/s${String(i).padStart(2, "0")}.md`, `# Sample ${i}\n\n${s.text}\n`);
    const notes = await service.listNotes();
    const backlinks = new Set((await backlinksTo(service, "Target.md")).map((b) => b.source));
    const graph = await buildGraph(service);
    const rows = SAMPLES.map((s, i) => {
      const path = `samples/s${String(i).padStart(2, "0")}.md`;
      const shown = preview(path, `# Sample ${i}\n\n${s.text}\n`, notes);
      const from = graph.edges.filter((e) => e.from === `note:${path}`);
      return {
        text: s.text,
        preview: [shown.notes.includes("Target.md"), shown.keys.includes("NEX-1")],
        backlink: backlinks.has(path),
        graph: [from.some((e) => e.kind === "wikilink" && e.to === "note:Target.md"), from.some((e) => e.kind === "mention" && e.to === "issue:NEX-1")],
      };
    });
    expect(rows).toEqual(SAMPLES.map((s) => ({ text: s.text, preview: [s.target, s.mention], backlink: s.target, graph: [s.target, s.mention] })));
  });
});
