// Wireframe features, Requirement 3: issue search, and note search left exactly as it was.
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FSWatcher } from "chokidar";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { IssuesFile, serialise } from "@nexus/schema";
import { WorkspaceService, copySampleWorkspace } from "../workspace/service";
import { IssueIndex } from "./issue-index";
import { SearchIndex } from "./search";
import { startWatcher } from "./watcher";

let base: string;
let ws: string;
let service: WorkspaceService;
let issues: IssueIndex;
let notes: SearchIndex;
let watcher: FSWatcher | null = null;

async function waitFor<T>(fn: () => T | undefined | false, ms = 3000): Promise<T> {
  const until = Date.now() + ms;
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() > until) throw new Error(`condition not met within ${ms} ms`);
    await new Promise((r) => setTimeout(r, 25));
  }
}

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), "nexus-issue-index-"));
  ws = await copySampleWorkspace(join(process.cwd(), "samples", "meeting-workspace"), join(base, "ws"));
  service = await WorkspaceService.open(ws, { lock: { pid: process.pid, instanceId: `ii-${Date.now()}`, port: null, startedAt: new Date().toISOString() } });
  notes = await SearchIndex.build(service);
  issues = IssueIndex.build(service);
});
afterEach(async () => {
  await watcher?.close();
  watcher = null;
  issues.dispose();
  notes.dispose();
  await service.close();
  await rm(base, { recursive: true, force: true });
});

const projectId = () => service.listProjects()[0]!.id;

describe("issue search", () => {
  it("finds issues by key, title and description, with the project key and a snippet", () => {
    expect(issues.search("calendar")[0]).toEqual({
      key: "NEX-1", title: "Build calendar view", status: "in_progress", projectKey: "NEX",
      snippet: "Month view showing dated issues and events.",
    });
    expect(issues.search("NEX-1").map((r) => r.key)).toEqual(["NEX-1"]);
    expect(issues.search("nex-1")[0]?.key).toBe("NEX-1");
    expect(issues.search("dated events").map((r) => r.key)).toEqual(["NEX-1"]); // description words
    expect(issues.search("")).toEqual([]);
    expect(issues.search("   ")).toEqual([]);
  });

  it("matches prefixes and small typos, as note search does", () => {
    expect(issues.search("calen")[0]?.key).toBe("NEX-1");
    expect(issues.search("calender")[0]?.key).toBe("NEX-1");
    expect(issues.search("quokka")).toEqual([]);
  });

  it("puts the issue whose whole key was typed first, then the rest by rank", async () => {
    for (let n = 2; n <= 11; n++) await service.createIssue({ projectId: projectId(), title: `Fictional task ${n}` });
    const keys = issues.search("NEX-1").map((r) => r.key);
    expect(keys[0]).toBe("NEX-1");
    expect(keys).toContain("NEX-10");
    expect(keys).toContain("NEX-11");
    expect(issues.search("NEX-1", 3)).toHaveLength(3);
  });

  it("follows issues created and changed in Nexus without a restart", async () => {
    const created = await service.createIssue({ projectId: projectId(), title: "Order aubergine stickers", description: "For the fictional launch party." });
    expect(issues.search("aubergine")[0]).toMatchObject({ key: created.key, title: "Order aubergine stickers", status: "todo" });
    await service.updateIssue(created.key, created.revision, { title: "Order marrow stickers", status: "done" });
    expect(issues.search("aubergine")).toEqual([]);
    expect(issues.search("marrow")[0]).toMatchObject({ key: created.key, status: "done" });
  });

  it("follows issues.json edited outside Nexus", async () => {
    watcher = await startWatcher(service, () => undefined);
    const file = join(ws, ".nexus", "issues.json");
    const data = IssuesFile.parse(JSON.parse(await readFile(file, "utf8")));
    data.issues[0]!.title = "Renamed to quince in a text editor";
    await writeFile(file, serialise(IssuesFile, data));
    await waitFor(() => issues.search("quince")[0]);
    expect(issues.search("quince")[0]?.key).toBe("NEX-1");
  });

  it("stops following the workspace once disposed", async () => {
    issues.dispose();
    await service.createIssue({ projectId: projectId(), title: "Fictional parsnip review" });
    expect(issues.search("parsnip")).toEqual([]);
  });
});

describe("note search is unchanged (Requirement 3.7)", () => {
  it("never returns issues, and returns the same sections as before", async () => {
    await service.createIssue({ projectId: projectId(), title: "Aubergine only in an issue" });
    expect(notes.search("aubergine")).toEqual([]);
    const judge = notes.search("judge");
    expect(judge.map((r) => `${r.path}#${r.headingSlug}`)).toEqual(["meetings/2026-11-24 kickoff.md#actions"]);
    expect(Object.keys(judge[0]!).sort()).toEqual(["headingPath", "headingSlug", "headingText", "path", "score", "snippet", "terms"]);
  });
});
