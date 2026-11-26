// Wireframe features, Requirement 2.3: the most recently modified notes, newest first, titled.
import { mkdtemp, rm, unlink, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { WorkspaceService, copySampleWorkspace } from "../workspace/service";
import { parseLimit } from "./index";
import { noteTitle, recentNotes } from "./recent";

let base: string;
let ws: string;
let service: WorkspaceService;
const KICKOFF = "meetings/2026-11-24 kickoff.md";

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), "nexus-recent-"));
  ws = await copySampleWorkspace(join(process.cwd(), "samples", "meeting-workspace"), join(base, "ws"));
  service = await WorkspaceService.open(ws, { lock: { pid: process.pid, instanceId: `rn-${Date.now()}`, port: null, startedAt: new Date().toISOString() } });
});
afterEach(async () => {
  await service.close();
  await rm(base, { recursive: true, force: true });
});

const at = (iso: string) => new Date(iso);
async function touch(rel: string, iso: string) {
  await utimes(join(ws, ...rel.split("/")), at(iso), at(iso));
}

describe("note titles", () => {
  it("uses the first level-one heading, otherwise the file name", () => {
    expect(noteTitle("a/plan.md", "Intro\n\n## Sub\n\n# Fictional plan\n\n# Second\n")).toBe("Fictional plan");
    expect(noteTitle("a/plan.md", "## Only a subheading\n")).toBe("plan");
    expect(noteTitle("a/Plan.MD", "")).toBe("Plan");
    expect(noteTitle("a/plan.md", "```\n# not a heading\n```\n")).toBe("plan");
    expect(noteTitle("a/plan.md", "#\n\n# Real title\n")).toBe("Real title");
  });
});

describe("recent notes", () => {
  it("lists the newest first with titles and modification times, up to the limit", async () => {
    await service.createNote("plans/demo.md", "# Fictional demo plan\n\nText.\n");
    await service.createNote("untitled idea.md", "No heading here.\n");
    await touch(KICKOFF, "2026-11-20T09:00:00Z");
    await touch("plans/demo.md", "2026-11-25T10:00:00Z");
    await touch("untitled idea.md", "2026-11-24T10:00:00Z");
    expect(await recentNotes(service, 5)).toEqual([
      { path: "plans/demo.md", title: "Fictional demo plan", modifiedAt: "2026-11-25T10:00:00.000Z" },
      { path: "untitled idea.md", title: "untitled idea", modifiedAt: "2026-11-24T10:00:00.000Z" },
      { path: KICKOFF, title: "Kickoff, 24 November 2026", modifiedAt: "2026-11-20T09:00:00.000Z" },
    ]);
    expect((await recentNotes(service, 2)).map((n) => n.path)).toEqual(["plans/demo.md", "untitled idea.md"]);
  });

  it("follows saves and outside edits, and drops deleted notes", async () => {
    await service.createNote("b.md", "# B\n");
    await touch("b.md", "2020-01-01T09:00:00Z");
    await touch(KICKOFF, "2020-01-02T09:00:00Z");
    expect((await recentNotes(service, 5))[0]?.path).toBe(KICKOFF);
    const b = await service.readNote("b.md");
    await service.saveNote("b.md", "# B renamed\n", b.revision);
    expect((await recentNotes(service, 5))[0]).toMatchObject({ path: "b.md", title: "B renamed" });
    await writeFile(join(ws, "c.md"), "# Written outside Nexus\n");
    expect((await recentNotes(service, 5)).map((n) => n.title)).toContain("Written outside Nexus");
    await unlink(join(ws, "b.md"));
    expect((await recentNotes(service, 5)).map((n) => n.path)).not.toContain("b.md");
  });

  it("orders notes modified at the same instant by path", async () => {
    await service.createNote("z.md", "# Z\n");
    await service.createNote("a.md", "# A\n");
    for (const p of ["z.md", "a.md", KICKOFF]) await touch(p, "2026-11-25T10:00:00Z");
    expect((await recentNotes(service, 5)).map((n) => n.path)).toEqual(["a.md", KICKOFF, "z.md"]);
  });
});

describe("the limit", () => {
  it("defaults when absent and accepts whole numbers from 1 to 20 only", () => {
    expect(parseLimit(undefined, 5)).toBe(5);
    expect(parseLimit("", 8)).toBe(8);
    expect(parseLimit("1", 5)).toBe(1);
    expect(parseLimit("20", 5)).toBe(20);
    for (const bad of ["0", "21", "2.5", "five", "-1"]) expect(() => parseLimit(bad, 5), bad).toThrow(/1 to 20/);
  });
});
