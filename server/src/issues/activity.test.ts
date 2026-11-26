// An issue's activity (wireframe features, Requirement 11): manual entries from the log, agent
// and demo entries derived from the review journal (which is only read), and the creation of an
// issue from before the log. Uses the fixed demo and a labelled agent source; no provider.
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ProposedOperation } from "@nexus/schema";
import { ReviewEngine } from "../review/engine";
import { DEMO_LABEL, demoOperations } from "../review";
import { WorkspaceService, copySampleWorkspace } from "../workspace/service";
import { fieldChanges, issueActivity, peopleOf, readActivityLog } from "./activity";

let base: string;
let ws: string;
let service: WorkspaceService;
let engine: ReviewEngine;
const AGENT = { kind: "agent" as const, label: "Edit by nexus-test-double (test double, not AI)", conversationId: null, model: "nexus-test-double" };

const activityOf = async (key: string) => {
  const issue = await service.getIssue(key);
  const log = readActivityLog(await service.readDataFile("activity.json"));
  return issueActivity(issue, log.entries, engine.allChanges());
};
const journalBytes = async () => {
  const { readdir } = await import("node:fs/promises");
  const dir = service.journalDir();
  const names = (await readdir(dir).catch(() => [] as string[])).sort();
  return Promise.all(names.map((n) => readFile(join(dir, n), "utf8")));
};

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), "nexus-activity-"));
  ws = await copySampleWorkspace(join(process.cwd(), "samples", "meeting-workspace"), join(base, "ws"));
  service = await WorkspaceService.open(ws, { lock: { pid: process.pid, instanceId: "activity", port: null, startedAt: new Date().toISOString() } });
  engine = await ReviewEngine.load(service, () => undefined, () => undefined);
});
afterEach(async () => { await service.close(); await rm(base, { recursive: true, force: true }); });

describe("issue activity", () => {
  it("gives an issue from before the log its creation, with no actor recorded", async () => {
    expect(await activityOf("NEX-1")).toEqual([
      { id: "created:iss_01KAR5Y3S2M8Q4K7Y2C9X5V6B3", at: "2026-11-24T09:00:00.000Z", issueId: "iss_01KAR5Y3S2M8Q4K7Y2C9X5V6B3", issueKey: "NEX-1", actor: { kind: "unrecorded" }, action: "created" },
    ]);
  });

  it("lists the demo's proposal with its decision, and manual changes, newest first, reading the journal only", async () => {
    const demo = await engine.propose({ kind: "fixed-demo", label: DEMO_LABEL }, await demoOperations(service), "demo");
    const due = demo.changes.find((c) => c.field === "due")!;
    let entries = await activityOf("NEX-1");
    expect(entries[0]).toMatchObject({ actor: { kind: "demo", label: DEMO_LABEL }, action: "changed", field: "due", from: { date: "2026-12-05" }, to: { date: "2026-12-03" }, outcome: "pending", changeId: due.changeId });
    expect(entries[0]!.decidedAt).toBeUndefined();
    const journal = await journalBytes();
    await engine.accept(due.changeId);
    await service.updateIssue("NEX-1", (await service.getIssue("NEX-1")).revision, { priority: "urgent" });
    entries = await activityOf("NEX-1");
    expect(entries.map((e) => [e.actor.kind, e.action, e.field ?? null, e.outcome ?? null])).toEqual([
      ["you", "changed", "priority", null],
      ["demo", "changed", "due", "accepted"],
      ["unrecorded", "created", null, null],
    ]);
    expect(entries[1]!.decidedAt).toMatch(/^2\d{3}-/);
    // Reading the activity never writes the journal (only the decision above did).
    const after = await journalBytes();
    expect(after).toHaveLength(journal.length);
    expect(await activityOf("NEX-1")).toEqual(entries);
    expect(await journalBytes()).toEqual(after);
  });

  it("shows an agent's new issue as its creation, and a rejected field change as rejected", async () => {
    const ops: ProposedOperation[] = [
      { opId: "act-create", kind: "record.create", file: ".nexus/issues.json", projectKey: "NEX", title: "Write the judge instructions" },
    ];
    const made = await engine.propose(AGENT, ops, "agent");
    await engine.accept(made.changes[0]!.changeId);
    const nex2 = await service.getIssue("NEX-2");
    const change = await engine.propose(AGENT, [
      { opId: "act-due", kind: "record.updateField", file: ".nexus/issues.json", recordKey: "NEX-2", field: "due", baseRevision: nex2.revision, before: null, after: { date: "2026-12-04" } },
    ], "agent");
    await engine.reject(change.changes[0]!.changeId);
    const entries = await activityOf("NEX-2");
    expect(entries.map((e) => [e.actor, e.action, e.field ?? null, e.outcome])).toEqual([
      [{ kind: "agent", label: AGENT.label }, "changed", "due", "rejected"],
      [{ kind: "agent", label: AGENT.label }, "created", null, "accepted"],
    ]); // no extra creation entry: the agent's is the creation
  });

  it("keeps only this issue's stored entries, and reports a damaged log without failing", async () => {
    await service.createIssue({ projectId: service.listProjects()[0]!.id, title: "Draft the judging notes" });
    await service.updateIssue("NEX-1", 1, { title: "Build the month view" });
    const nex1 = await activityOf("NEX-1");
    expect(nex1.map((e) => [e.actor.kind, e.action, e.field ?? null])).toEqual([["you", "changed", "title"], ["unrecorded", "created", null]]);
    const nex2 = await activityOf("NEX-2");
    expect(nex2.map((e) => [e.actor.kind, e.action])).toEqual([["you", "created"]]);
    expect(readActivityLog("{ not json")).toEqual({ entries: [], problem: expect.stringContaining("could not be read") });
    const text = await service.readDataFile("activity.json");
    const file = JSON.parse(text!);
    file.entries.push({ id: "bad" });
    expect(readActivityLog(JSON.stringify(file))).toMatchObject({ entries: { length: 2 }, problem: expect.stringContaining("not valid") });
  });
});

describe("fieldChanges and people", () => {
  it("records only what changed, and sorts the distinct assignees", async () => {
    const before = service.listIssues()[0]!;
    const after = { ...before, assignee: "Hein", title: before.title };
    expect(fieldChanges({ ...before, assignee: null }, after, ["assignee", "title"])).toEqual([{ action: "changed", field: "assignee", from: null, to: "Hein" }]);
    const issues = [{ ...before, assignee: "will" }, { ...before, assignee: "Hein" }, { ...before, assignee: "Will" }, { ...before, assignee: null }, { ...before }, { ...before, assignee: "Hein" }];
    expect(peopleOf(issues)).toEqual(["Hein", "will", "Will"]);
  });
});
