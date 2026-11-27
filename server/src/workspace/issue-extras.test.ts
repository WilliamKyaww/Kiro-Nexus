// Wireframe features, stream B: issue ranks, moves, the assignee and the activity log, through
// WorkspaceService on a disposable copy of the fictional sample (Requirements 8 to 11).
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ActivityFile, IssuesFile, compareRanks } from "@nexus/schema";
import { setFaultInjector } from "../faults";
import { WorkspaceService, copySampleWorkspace } from "./service";

let base: string;
let ws: string;
let service: WorkspaceService;
let n = 0;
const warnings: string[] = [];
const issuesPath = () => join(ws, ".nexus", "issues.json");
const activityPath = () => join(ws, ".nexus", "activity.json");
const onDisk = async () => IssuesFile.parse(JSON.parse(await readFile(issuesPath(), "utf8"))).issues;
const activity = async () => ActivityFile.parse(JSON.parse(await readFile(activityPath(), "utf8"))).entries;
const projectId = () => service.listProjects()[0]!.id;
const column = (status: string) => service.listIssues().filter((i) => i.status === status)
  .sort((a, b) => compareRanks(a.rank, b.rank) || compareRanks(a.id, b.id)).map((i) => i.key);

async function open() {
  service = await WorkspaceService.open(ws, { lock: { pid: process.pid, instanceId: `extras-${++n}`, port: null, startedAt: new Date().toISOString() } });
  service.events.on("warning", (m: string) => warnings.push(m));
}

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), "nexus-extras-"));
  ws = await copySampleWorkspace(join(process.cwd(), "samples", "meeting-workspace"), join(base, "ws"));
  warnings.length = 0;
  await open();
});
afterEach(async () => { setFaultInjector(null); await service.close(); await rm(base, { recursive: true, force: true }); });

/** NEX-2 to NEX-4 in To do, created in order. */
async function threeInTodo() {
  for (const title of ["Draft the judging notes", "Book the rehearsal room", "Record the demo video"]) {
    await service.createIssue({ projectId: projectId(), title });
  }
}

describe("ranks of new issues", () => {
  it("keep the numbered rank while it sorts last, and go after a card moved to the end", async () => {
    await threeInTodo();
    expect((await onDisk()).map((i) => i.rank)).toEqual(["00000001", "00000002", "00000003", "00000004"]);
    // NEX-1 moves to the end of To do; the next new issue still goes after it.
    const nex1 = await service.getIssue("NEX-1");
    const moved = await service.moveIssue("NEX-1", { baseRevision: nex1.revision, status: "todo", above: "NEX-4", below: null });
    expect(compareRanks(moved.rank, "00000004")).toBe(1);
    const nex5 = await service.createIssue({ projectId: projectId(), title: "Check the licence list" });
    expect(column("todo")).toEqual(["NEX-2", "NEX-3", "NEX-4", "NEX-1", "NEX-5"]);
    expect(nex5.rank).toBe("00000005");
    // A card ranked after every number pushes the next new one past it, with a fresh rank.
    const nex6 = await service.createIssue({ projectId: projectId(), title: "Send the venue map", status: "in_progress" });
    expect(column("in_progress")).toEqual(["NEX-6"]);
    expect(nex6.rank).toBe("00000006");
  });

  it("go after a hand-written rank that sorts after every number", async () => {
    const file = JSON.parse(await readFile(issuesPath(), "utf8"));
    file.issues[0].status = "todo";
    file.issues[0].rank = "zz";
    await service.close();
    await writeFile(issuesPath(), JSON.stringify(file, null, 2) + "\n");
    await open();
    const made = await service.createIssue({ projectId: projectId(), title: "Draft the judging notes" });
    expect(compareRanks(made.rank, "zz")).toBe(1);
    expect(column("todo")).toEqual(["NEX-1", "NEX-2"]);
  });
});

describe("moveIssue", () => {
  it("writes only the moved issue's rank, status, time and revision", async () => {
    await threeInTodo();
    const before = await onDisk();
    const nex4 = await service.getIssue("NEX-4");
    const moved = await service.moveIssue("NEX-4", { baseRevision: nex4.revision, status: "todo", above: null, below: "NEX-2" });
    expect(moved.landed).toEqual({ above: null, below: "NEX-2", asked: true });
    expect(column("todo")).toEqual(["NEX-4", "NEX-2", "NEX-3"]);
    const after = await onDisk();
    for (const [i, row] of after.entries()) {
      if (row.key !== "NEX-4") { expect(row).toEqual(before[i]); continue; }
      const { rank, updatedAt, revision, ...rest } = row;
      const { rank: r0, updatedAt: u0, revision: v0, ...rest0 } = before[i]!;
      expect(rest).toEqual(rest0);
      expect(revision).toBe(v0 + 1);
      expect(compareRanks(rank, "00000002")).toBe(-1);
      expect([r0, u0]).not.toEqual([rank, updatedAt]);
    }
  });

  it("moves between columns, to where it was dropped, and survives a restart", async () => {
    await threeInTodo();
    const nex3 = await service.getIssue("NEX-3");
    // In progress has NEX-1; NEX-3 goes above it.
    const moved = await service.moveIssue("NEX-3", { baseRevision: nex3.revision, status: "in_progress", above: null, below: "NEX-1" });
    expect(moved.status).toBe("in_progress");
    expect(column("in_progress")).toEqual(["NEX-3", "NEX-1"]);
    await service.close();
    await open();
    expect(column("in_progress")).toEqual(["NEX-3", "NEX-1"]);
    expect(column("todo")).toEqual(["NEX-2", "NEX-4"]);
  });

  it("refuses a stale revision with the current issue and writes nothing", async () => {
    await threeInTodo();
    await service.updateIssue("NEX-2", 1, { title: "Draft the judging notes (v2)" });
    const bytes = await readFile(issuesPath(), "utf8");
    await expect(service.moveIssue("NEX-2", { baseRevision: 1, status: "done", above: null, below: null }))
      .rejects.toMatchObject({ code: "REVISION_MISMATCH", details: { current: { key: "NEX-2", revision: 2, title: "Draft the judging notes (v2)" } } });
    expect(await readFile(issuesPath(), "utf8")).toBe(bytes);
  });

  it("places the card safely when the neighbours it was given have moved away", async () => {
    await threeInTodo();
    // The board thought NEX-1 was in To do; it is in In progress. NEX-3 is still there.
    let nex4 = await service.getIssue("NEX-4");
    let moved = await service.moveIssue("NEX-4", { baseRevision: nex4.revision, status: "todo", above: "NEX-1", below: "NEX-3" });
    expect(moved.landed).toEqual({ above: "NEX-2", below: "NEX-3", asked: false }); // directly before NEX-3
    expect(column("todo")).toEqual(["NEX-2", "NEX-4", "NEX-3"]);
    // Neither neighbour is in the column: the end.
    nex4 = await service.getIssue("NEX-4");
    moved = await service.moveIssue("NEX-4", { baseRevision: nex4.revision, status: "todo", above: "NEX-1", below: "NEX-9" });
    expect(moved.landed).toEqual({ above: "NEX-3", below: null, asked: false });
    expect(column("todo")).toEqual(["NEX-2", "NEX-3", "NEX-4"]);
  });

  it("does nothing when the card is dropped where it already is", async () => {
    await threeInTodo();
    const bytes = await readFile(issuesPath(), "utf8");
    const nex3 = await service.getIssue("NEX-3");
    const same = await service.moveIssue("NEX-3", { baseRevision: nex3.revision, status: "todo", above: "NEX-2", below: "NEX-4" });
    expect(same.revision).toBe(nex3.revision);
    expect(await readFile(issuesPath(), "utf8")).toBe(bytes);
  });

  it("puts a card asked to go between two equal hand-written ranks after both, and says so", async () => {
    await threeInTodo();
    const file = JSON.parse(await readFile(issuesPath(), "utf8"));
    for (const row of file.issues) if (row.key === "NEX-2" || row.key === "NEX-3") row.rank = "00000002";
    await service.close();
    await writeFile(issuesPath(), JSON.stringify(file, null, 2) + "\n");
    await open();
    const nex4 = await service.getIssue("NEX-4");
    const moved = await service.moveIssue("NEX-4", { baseRevision: nex4.revision, status: "todo", above: "NEX-2", below: "NEX-3" });
    // No rank fits between equal ranks, so it goes after both, and says so.
    expect(moved.landed.asked).toBe(false);
    expect(column("todo")).toEqual(["NEX-2", "NEX-3", "NEX-4"]);
  });
});

describe("assignee", () => {
  it("is absent on older issues, set and cleared to null, and merged with an older view", async () => {
    const raw = await readFile(issuesPath(), "utf8");
    expect(raw).not.toContain("assignee"); // opening never rewrites the file just to add it
    const set = await service.updateIssue("NEX-1", 1, { assignee: "Hein" });
    expect(set.assignee).toBe("Hein");
    expect((await onDisk())[0]!.assignee).toBe("Hein");
    // An older view of revision 1 changes the title; its base for the assignee was "unassigned".
    const merged = await service.updateIssue("NEX-1", 1, { title: "Build the month view" }, { title: "Build calendar view" });
    expect(merged).toMatchObject({ title: "Build the month view", assignee: "Hein", revision: 3 });
    const cleared = await service.updateIssue("NEX-1", 3, { assignee: null });
    expect(cleared.assignee).toBeNull();
    expect((await onDisk())[0]!.assignee).toBeNull();
  });

  it("treats a missing field as unassigned when an older view merges an assignee", async () => {
    await service.updateIssue("NEX-1", 1, { title: "Build the month view" });
    // The editor started at revision 1 with no assignee (sent as null).
    const merged = await service.updateIssue("NEX-1", 1, { assignee: "Will" }, { assignee: null });
    expect(merged).toMatchObject({ title: "Build the month view", assignee: "Will" });
  });

  it("can be given when an issue is created", async () => {
    const made = await service.createIssue({ projectId: projectId(), title: "Draft the judging notes", assignee: "Hein" });
    expect(made.assignee).toBe("Hein");
    const plain = await service.createIssue({ projectId: projectId(), title: "Book the rehearsal room", assignee: null });
    expect("assignee" in (await onDisk()).find((i) => i.key === plain.key)!).toBe(false);
  });
});

describe("the activity log", () => {
  it("records creation, field changes with their values, links, moves and a description edit", async () => {
    const made = await service.createIssue({ projectId: projectId(), title: "Draft the judging notes" });
    await service.updateIssue(made.key, 1, { due: { date: "2026-12-05" }, priority: "high", title: "Draft the judging notes" });
    await service.updateIssue(made.key, 2, { description: "A long fictional description." });
    const link = { notePath: "meetings/2026-11-24 kickoff.md", headingSlug: "actions", headingText: "Actions" };
    await service.updateIssue(made.key, 3, { noteLinks: [link] });
    await service.updateIssue(made.key, 4, { noteLinks: [] });
    await service.moveIssue(made.key, { baseRevision: 5, status: "done", above: null, below: null });
    const log = (await activity()).filter((e) => e.issueKey === made.key);
    expect(log.map((e) => [e.action, e.field ?? null, e.from ?? null, e.to ?? null])).toEqual([
      ["created", null, null, null],
      ["changed", "due", null, { date: "2026-12-05" }],
      ["changed", "priority", "medium", "high"], // the unchanged title records nothing
      ["changed", "description", null, null],
      ["linked", "noteLinks", null, link],
      ["unlinked", "noteLinks", link, null],
      ["moved", "status", "todo", "done"],
    ]);
    expect(log.every((e) => e.actor.kind === "you" && e.issueId === made.id && /^act_/.test(e.id))).toBe(true);
    // Changed on purpose by R7-17: a description change now keeps a bounded record of the lines
    // removed and added (at most 20 lines and 1,000 characters a side), still with no from or to.
    expect(log.find((e) => e.field === "description")).toMatchObject({ diff: { removed: [], added: ["A long fictional description."], truncated: false } });
    expect(warnings).toEqual([]);
  });

  it("keeps the newest 5,000 entries", async () => {
    const old = Array.from({ length: 5000 }, (_, i) => ({
      id: `act_01KAR5Y3S2M8Q4K7Y2C9X${String(i).padStart(5, "0")}`, at: "2026-11-24T09:00:00.000Z",
      issueId: "iss_01KAR5Y3S2M8Q4K7Y2C9X5V6B3", issueKey: "NEX-1", actor: { kind: "you" }, action: "changed", field: "title", from: "a", to: "b",
    }));
    await writeFile(activityPath(), JSON.stringify({ schemaVersion: 1, entries: old }, null, 2) + "\n");
    await service.updateIssue("NEX-1", 1, { priority: "low" });
    const log = await activity();
    expect(log).toHaveLength(5000);
    expect(log[0]!.id).toBe(old[1]!.id);
    expect(log.at(-1)).toMatchObject({ field: "priority", to: "low" });
  });

  it("is never overwritten while damaged, and the edit still saves", async () => {
    await writeFile(activityPath(), "{ not json");
    const saved = await service.updateIssue("NEX-1", 1, { priority: "urgent" });
    expect(saved.priority).toBe("urgent");
    expect((await onDisk())[0]!.priority).toBe("urgent");
    expect(await readFile(activityPath(), "utf8")).toBe("{ not json");
    expect(warnings.join("\n")).toMatch(/activity\.json is not valid, so Nexus left it as it is/);
  });

  it("does not fail or undo an edit when the log cannot be written", async () => {
    // updateIssue writes issues.json.bak, issues.json, then activity.json: the third write fails.
    let writes = 0;
    setFaultInjector((p) => { if (p === "atomic:before-rename" && ++writes === 3) throw new Error("disk full (simulated)"); });
    const saved = await service.updateIssue("NEX-1", 1, { title: "Build the month view" });
    setFaultInjector(null);
    expect(saved.title).toBe("Build the month view");
    expect((await onDisk())[0]!.title).toBe("Build the month view");
    expect(warnings.join("\n")).toMatch(/could not record this change in \.nexus\/activity\.json \(.*disk full \(simulated\)/);
    // The next change is recorded as usual.
    await service.updateIssue("NEX-1", 2, { priority: "low" });
    expect((await activity()).map((e) => e.field)).toEqual(["priority"]);
  });

  it("is not read as missing when it cannot be read: it is left alone", async () => {
    // A folder where the file should be: reading fails with something other than "not found".
    const { mkdir } = await import("node:fs/promises");
    await mkdir(activityPath());
    const saved = await service.updateIssue("NEX-1", 1, { priority: "low" });
    expect(saved.priority).toBe("low");
    expect(warnings.join("\n")).toMatch(/could not read \.nexus\/activity\.json/);
  });
});
