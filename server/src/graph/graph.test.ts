// The graph of notes and issues (wireframe features, task 5.1). A disposable copy of the
// fictional sample, with fictional notes added on disk.
import { mkdir, mkdtemp, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GraphView } from "@nexus/schema";
import { WorkspaceService, copySampleWorkspace } from "../workspace/service";
import { buildGraph, composeGraph, graphCreated, graphText, issueText, mentionedKeys, noteLabel } from "./build";

const KICKOFF = "meetings/2026-11-24 kickoff.md";
let base: string;
let ws: string;
let service: WorkspaceService;
let clock = Date.parse("2026-11-25T10:00:00Z");
/** Write a note and give it a fresh, distinct modification time, as a later edit would have. */
const put = async (rel: string, text: string) => {
  const abs = join(ws, ...rel.split("/"));
  await mkdir(join(ws, ...rel.split("/").slice(0, -1)), { recursive: true });
  await writeFile(abs, text);
  clock += 60_000;
  await utimes(abs, new Date(clock), new Date(clock));
};
const edges = (g: GraphView) => g.edges.map((e) => `${e.from} ${e.kind} ${e.to}`);

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), "nexus-graph-"));
  ws = await copySampleWorkspace(join(process.cwd(), "samples", "meeting-workspace"), join(base, "ws"));
  service = await WorkspaceService.open(ws, { lock: { pid: process.pid, instanceId: "graph", port: null, startedAt: new Date().toISOString() } });
});
afterEach(async () => { vi.restoreAllMocks(); await service.close(); await rm(base, { recursive: true, force: true }); });

describe("the graph of notes and issues", () => {
  it("has every note and issue as a node, and the sample's note link from NEX-1 to the kickoff note", async () => {
    const g = await buildGraph(service);
    expect(g.nodes).toEqual([
      { id: `note:${KICKOFF}`, kind: "note", label: "Kickoff, 24 November 2026", path: KICKOFF },
      { id: "issue:NEX-1", kind: "issue", label: "NEX-1 Build calendar view", key: "NEX-1", status: "in_progress" },
    ]);
    expect(edges(g)).toEqual([`issue:NEX-1 note-link note:${KICKOFF}`]);
  });

  it("adds a wikilink edge for each resolved link, by the shared rule, and none to itself, a missing note or an ambiguous name", async () => {
    await put("planning/demo script.md", [
      "# Demo script",
      "Open [[2026-11-24 kickoff#Actions|the kickoff actions]], then [[2026-11-24 KICKOFF]] again.",
      "This note is [[demo script]] and [[Nowhere]] does not exist.",
      "Compare [[notes]] with the board.",
    ].join("\n"));
    await put("meetings/notes.md", "# Meeting notes\n");
    await put("ideas/notes.md", "# Idea notes\n");
    await put("meetings/weekly.md", "See [[notes]] from this folder.\n");
    const g = await buildGraph(service);
    expect(edges(g).filter((e) => e.includes("wikilink"))).toEqual([
      "note:meetings/weekly.md wikilink note:meetings/notes.md",
      `note:planning/demo script.md wikilink note:${KICKOFF}`,
    ]);
  });

  it("links notes by Markdown links to their files: from the note's folder, from the top, encoded or not, and not to missing notes", async () => {
    await put("course/week 1/lecture.md", [
      "# Lecture",
      "Before this, [the outline](../outline.md#reading) and [the lab](lab%20sheet.md).",
      "Also [the kickoff](/meetings/2026-11-24%20kickoff.md), [the guide](<course/Guide.md>) and [gone](../missing.md).",
      "[The web](https://example.org/notes.md) is not a note.",
    ].join("\n"));
    await put("course/week 1/lab sheet.md", "# Lab sheet\n\nBack to [the lecture](./lecture.md).\n");
    await put("course/outline.md", "# Outline\n");
    await put("course/guide.md", "# Guide\n");
    const g = await buildGraph(service);
    expect(edges(g).filter((e) => e.includes("wikilink"))).toEqual([
      "note:course/week 1/lab sheet.md wikilink note:course/week 1/lecture.md",
      "note:course/week 1/lecture.md wikilink note:course/guide.md",
      "note:course/week 1/lecture.md wikilink note:course/outline.md",
      "note:course/week 1/lecture.md wikilink note:course/week 1/lab sheet.md",
      `note:course/week 1/lecture.md wikilink note:${KICKOFF}`,
    ]);
    expect(g.unresolved ?? []).toEqual([]);
  });

  it("ignores links and keys in fenced, indented and inline code, including a code span over two lines", async () => {
    await put("Target.md", "# Target\n");
    await put("Source.md", [
      "# Source",
      "",
      "```",
      "[[Target]] and NEX-1 in a fence.",
      "```",
      "",
      "    [[Target]] and NEX-1 indented.",
      "",
      "Inline `[[Target]] NEX-1` and a span `that crosses",
      "NEX-1 a line` here.",
    ].join("\n"));
    const g = await buildGraph(service);
    expect(edges(g).filter((e) => e.startsWith("note:Source.md"))).toEqual([]);
    expect(g.nodes.find((n) => n.id === "note:Source.md")).toMatchObject({ label: "Source" });
  });

  it("adds a mention edge for an existing issue key outside code and links, and none for a key that does not exist", async () => {
    await put("Status.md", [
      "# Status",
      "NEX-1 is in progress, and **NEX-1** is said twice. NEX-9 does not exist.",
      "Not mentions: [NEX-1](https://example.test/NEX-1), <https://example.test/NEX-1>, https://example.test/NEX-1 and [[NEX-1]].",
    ].join("\n"));
    const g = await buildGraph(service);
    expect(edges(g).filter((e) => e.startsWith("note:Status.md"))).toEqual(["note:Status.md mention issue:NEX-1"]);
  });

  it("merges duplicate edges of the same kind and keeps different kinds between the same pair", async () => {
    await put("meetings/follow-up.md", "# Follow-up\n[[2026-11-24 kickoff]], [[2026-11-24 kickoff#Actions]] and [[2026-11-24 kickoff|again]].\nNEX-1, NEX-1.\n");
    const issue = await service.getIssue("NEX-1");
    await service.updateIssue("NEX-1", issue.revision, { noteLinks: [...issue.noteLinks, { notePath: "meetings/follow-up.md", headingSlug: null, headingText: null }, { notePath: "meetings/follow-up.md", headingSlug: "follow-up", headingText: "Follow-up" }] });
    const g = await buildGraph(service);
    expect(edges(g)).toEqual([
      `issue:NEX-1 note-link note:${KICKOFF}`,
      "issue:NEX-1 note-link note:meetings/follow-up.md",
      "note:meetings/follow-up.md mention issue:NEX-1",
      `note:meetings/follow-up.md wikilink note:${KICKOFF}`,
    ]);
  });

  it("adds no note link for a note that does not exist", async () => {
    const issue = await service.getIssue("NEX-1");
    await service.updateIssue("NEX-1", issue.revision, { noteLinks: [{ notePath: "gone/away.md", headingSlug: null, headingText: null }] });
    expect(edges(await buildGraph(service))).toEqual([]);
  });

  it("labels a note by its first level-one heading outside code, otherwise its file name", () => {
    expect(noteLabel("a/b.md", "Intro\n## Part\n# The *title*\n# Second\n")).toBe("The title");
    expect(noteLabel("a/b.md", "```\n# Not a heading\n```\n## Only a level two\n")).toBe("b");
    expect(noteLabel("a/Plan.MD", "#\n")).toBe("Plan");
  });

  it("keeps mentions to the preview's pattern", () => {
    expect(mentionedKeys("NEX-12, AB-3 and nex-4 and NEX-0 and XNEX-1a.")).toEqual(["NEX-12", "AB-3"]);
    expect(mentionedKeys("~~~\nNEX-1\n~~~\n- item\n\n      NEX-2 code in a list\n")).toEqual([]);
    expect(mentionedKeys("- item\n\n    NEX-2 continues the item\n")).toEqual(["NEX-2"]);
  });

  // Changed on purpose for R7-13: every request now reads each note to compare its content, as a
  // modification time can stay the same while the text changes (graph-r7.test.ts). What is reused
  // is the parsed note and, while nothing changed, the whole result.
  it("reuses its result while no note's content and not the issues file changed, reading each note to compare", async () => {
    await put("planning/demo script.md", "# Demo script\n");
    await put("ideas/graph.md", "# Graph idea\nNothing links here.\n");
    const reads = vi.spyOn(service, "readNoteRaw");
    const all = ["ideas/graph.md", KICKOFF, "planning/demo script.md"];
    // The notes read by one request (the issue routes read notes too, to resolve their links).
    const build = async () => {
      const before = reads.mock.calls.length;
      const graph = await buildGraph(service);
      return { graph, read: reads.mock.calls.slice(before).map((c) => c[0]).sort() };
    };
    const first = await build();
    expect(first.read).toEqual(all);
    const again = await build();
    expect(again.graph).toBe(first.graph);
    expect(again.read).toEqual(all);

    await put("ideas/graph.md", "# Graph idea\nNow it links to [[demo script]] and NEX-1.\n");
    const second = await build();
    expect(second.graph).not.toBe(first.graph);
    expect(second.read).toEqual(all);
    expect(edges(second.graph)).toContain("note:ideas/graph.md wikilink note:planning/demo script.md");
    expect(edges(second.graph)).toContain("note:ideas/graph.md mention issue:NEX-1");

    const issue = await service.getIssue("NEX-1");
    await service.updateIssue("NEX-1", issue.revision, { title: "Build the calendar view", status: "done" });
    const third = await build();
    expect(third.read).toEqual(all);
    expect(third.graph).not.toBe(second.graph);
    expect(third.graph.nodes.find((n) => n.id === "issue:NEX-1")).toMatchObject({ label: "NEX-1 Build the calendar view", status: "done" });

    await rm(join(ws, "ideas", "graph.md"));
    const fourth = await buildGraph(service);
    expect(fourth.nodes.map((n) => n.id)).not.toContain("note:ideas/graph.md");
    expect(edges(fourth).some((e) => e.includes("ideas/graph.md"))).toBe(false);
  });

  it("builds a graph of 500 notes and 1,000 links quickly enough to ask for on every change", async () => {
    for (let i = 0; i < 500; i++) {
      const a = `Note ${String((i * 7 + 1) % 500).padStart(3, "0")}`;
      const b = `Note ${String((i * 13 + 5) % 500).padStart(3, "0")}`;
      await put(`bulk/f${i % 10}/Note ${String(i).padStart(3, "0")}.md`, `# Note ${i}\nSee [[${a}]] and [[${b}]], and NEX-1.\n`);
    }
    const started = performance.now();
    const g = await buildGraph(service);
    const cold = performance.now() - started;
    expect(g.nodes).toHaveLength(502);
    expect(g.edges.filter((e) => e.kind === "wikilink").length).toBeGreaterThan(900);
    expect(cold).toBeLessThan(5000);
    // A warm build is the best of three: one slow run under load (two suites at once) is the
    // machine, not the graph, and the claim is that a warm build is fast enough to repeat.
    const warm: number[] = [];
    for (let i = 0; i < 3; i++) {
      const again = performance.now();
      await buildGraph(service);
      warm.push(performance.now() - again);
    }
    expect(Math.min(...warm)).toBeLessThan(1000);
  });
});

describe("what the graph settings' filters can add (after Obsidian's graph view)", () => {
  it("gives a note its front matter tags, and lists links to notes not yet written, not to files or ambiguous names", async () => {
    await put("planning/roadmap draft.md", "---\ntags: [planning, Project/Nexus]\n---\n# Roadmap draft\n\nSee [[Launch plan]], [[launch plan#Dates]], [[notes]], [[diagram.png]] and `[[In code]]`.\n");
    await put("meetings/notes.md", "# Meeting notes\n");
    await put("ideas/notes.md", "# Idea notes\n");
    const g = await buildGraph(service);
    expect(g.nodes.find((n) => n.path === "planning/roadmap draft.md")).toEqual({
      id: "note:planning/roadmap draft.md", kind: "note", label: "Roadmap draft", path: "planning/roadmap draft.md", tags: ["planning", "Project/Nexus"],
    });
    expect(g.nodes.find((n) => n.path === "meetings/notes.md")).not.toHaveProperty("tags");
    expect(g.unresolved).toEqual([{ from: "note:planning/roadmap draft.md", target: "Launch plan" }]);
    expect(g.files).toBeUndefined();
  });

  it("adds links to attachments only when asked, by Markdown path from the note's folder or [[file name]]", async () => {
    await put("planning/files/agenda.pdf", "%PDF-1.4 fictional");
    await put("images/diagram.png", "fictional image bytes");
    await put("planning/plan.md", "# Plan\n\n![Diagram](../images/diagram.png) and [the agenda](files/agenda.pdf), [[diagram.png]], [gone](files/gone.pdf).\n");
    const plain = await buildGraph(service);
    expect(plain.files).toBeUndefined();
    const withFiles = await buildGraph(service, { files: true });
    expect(withFiles.files).toEqual([
      { from: "note:planning/plan.md", path: "images/diagram.png" },
      { from: "note:planning/plan.md", path: "planning/files/agenda.pdf" },
    ]);
    expect(withFiles.nodes).toEqual(plain.nodes);
    expect(withFiles.edges).toEqual(plain.edges);
  });

  it("adds a note's #tags and an issue's tag-shaped labels to their tags", async () => {
    await put("planning/sprint.md", "---\ntags: [planning]\n---\n# Sprint\n\nWork on #release and #Planning, not `#code` or [[Plan#Dates]].\n");
    const g = await buildGraph(service);
    expect(g.nodes.find((n) => n.path === "planning/sprint.md")?.tags).toEqual(["planning", "release"]);
    const issue = service.listIssues()[0]!;
    expect(g.nodes.find((n) => n.id === "issue:NEX-1")).not.toHaveProperty("tags");
    const labelled = composeGraph(new Map(), [{ ...issue, labels: ["ui", "needs review"] }]);
    expect(labelled.nodes[0]).toMatchObject({ id: "issue:NEX-1", tags: ["ui"] });
  });

  it("sends the notes' and issues' text and when each was made, each only when asked", async () => {
    await put("planning/sprint.md", "# Sprint\n\n- [ ] Draft the release notes\n");
    const issue = service.listIssues()[0]!;
    expect(issueText({ ...issue, assignee: "Hein", labels: ["ui"], checklist: [{ id: "6f1b6c1e-2f43-4c1e-9a55-0d6f5c1b2a01", text: "Month grid", done: false }] })).toBe([
      "---", "status: in_progress", "priority: high", 'assignee: "Hein"', "due: 2026-12-05", "labels:", '  - "ui"', "---", "",
      "# Build calendar view", "", "Month view showing dated issues and events.", "", "- [ ] Month grid",
    ].join("\n"));
    const { texts } = await graphText(service);
    expect(texts["note:planning/sprint.md"]).toBe("# Sprint\n\n- [ ] Draft the release notes\n");
    expect(texts["issue:NEX-1"]).toContain("# Build calendar view");
    expect(Object.keys(texts).filter((id) => id.startsWith("note:")).length).toBe((await service.listNotes()).length);
    const { created } = await graphCreated(service);
    expect(created["issue:NEX-1"]).toBe("2026-11-24T09:00:00.000Z");
    expect(Number.isNaN(Date.parse(created["note:planning/sprint.md"]!))).toBe(false);
  });
});
