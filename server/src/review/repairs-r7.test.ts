// R7 repairs (stream A): regression tests for the journal findings R7-1 to R7-4 of Astra 6.2's
// R7 review (Codex, run by Will), and for two defects the reviewer described without an ID:
// ordinary checklist edits refused as repeats, and an agent-created issue's numbered rank
// colliding with a hand-written one. Each test follows the reviewer's reproduction on a
// disposable copy of the fictional sample, through the production read tool, the scoped Edit
// mapper and the journal where the reviewer used them, and reads the real files.
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { IssuesFile, ReviewRun, compareRanks, type ProposedOperation } from "@nexus/schema";
import { toProposedOperations, type AgentOperation } from "../ask/edit";
import { HandleRegistry } from "../ask/handles";
import { makeAskTools, newConsulted } from "../ask/tools";
import { readOnlyWorkspace } from "../ask/workspace";
import { InjectedFault, setFaultInjector } from "../faults";
import { SearchIndex } from "../notes/search";
import { WorkspaceService, copySampleWorkspace } from "../workspace/service";
import { ReviewEngine } from "./engine";

const PLAN = "plans/fair plan.md";
const NOTE = "meetings/2026-11-24 kickoff.md";
const ISSUES = ".nexus/issues.json";
let base: string;
let ws: string;
let service: WorkspaceService;
let engine: ReviewEngine;
let index: SearchIndex | null = null;
let n = 0;
const source = { kind: "agent" as const, label: "Edit by nexus-test-double (test double, not AI)", conversationId: "cnv_fixture", model: "nexus-test-double" };
const read = (rel: string) => readFile(join(ws, ...rel.split("/")), "utf8");
const write = (rel: string, text: string) => writeFile(join(ws, ...rel.split("/")), text, "utf8");
const issues = async () => IssuesFile.parse(JSON.parse(await read(ISSUES))).issues;
const open = async () => {
  service = await WorkspaceService.open(ws, { lock: { pid: process.pid, instanceId: `r7a-${++n}`, port: null, startedAt: new Date().toISOString() } });
  engine = await ReviewEngine.load(service, () => undefined, () => undefined);
};
const close = async () => { index?.dispose(); index = null; await service.close(); };
const reopen = async () => { await close(); await open(); };
const view = async (changeId: string) => (await engine.views("all")).find((v) => v.changeId === changeId)!;
const journals = async () => Promise.all((await readdir(join(ws, ".nexus", "reviews"))).map(async (f) => ReviewRun.parse(JSON.parse(await read(`.nexus/reviews/${f}`)))));

/** Fresh read tools on the current files, as one Edit run has them. */
async function askTools() {
  index?.dispose();
  index = await SearchIndex.build(service);
  const wsr = readOnlyWorkspace(service, index, engine);
  const consulted = newConsulted();
  return { wsr, consulted, tools: makeAskTools(wsr, new HandleRegistry(), consulted) };
}

/** Read the named sections, map the model's operations with the scoped Edit mapper, and propose them. */
async function editRun(prefix: string, sections: Array<{ path: string; headingSlug: string | null }>, ops: AgentOperation[]) {
  const { wsr, consulted, tools } = await askTools();
  for (const s of sections) await tools.read_note_section({ path: s.path, headingSlug: s.headingSlug });
  const mapped = await toProposedOperations(ops, wsr, prefix, consulted.reads);
  if ("error" in mapped) throw new Error(mapped.error);
  return engine.propose(source, mapped.operations, "agent");
}

async function saveByHand(path: string, from: string, to: string) {
  const now = await service.readNote(path);
  expect(now.content).toContain(from);
  await service.saveNote(path, now.content.replace(from, to), now.revision);
}

/** Throw at the n-th atomic rename after `after` has been hit: a crash just after a real journal write. */
function failRenameAfter(after: string, nth: number) {
  let armed = false;
  let renames = 0;
  setFaultInjector((p) => {
    if (p === after) armed = true;
    else if (armed && p === "atomic:before-rename" && ++renames === nth) throw new InjectedFault(p);
  });
}

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), "nexus-r7a-"));
  ws = await copySampleWorkspace(join(process.cwd(), "samples", "meeting-workspace"), join(base, "ws"));
  await open();
});
afterEach(async () => { setFaultInjector(null); await close(); await rm(base, { recursive: true, force: true }); });

const createOp = (prefix: string, extra: Partial<Extract<ProposedOperation, { kind: "record.create" }>> = {}): ProposedOperation =>
  ({ opId: `${prefix}-create`, kind: "record.create", file: ISSUES, projectKey: "NEX", title: "Print the venue cards", ...extra });

describe("R7-1: rejecting a proposed issue keeps a hand-set assignee and a reorder", () => {
  it("an assignment by hand makes the rejection a conflict, and Riley's work is kept (the reviewer's case)", async () => {
    const out = await engine.propose(source, [createOp("r71a")], "agent");
    const create = out.changes[0]!;
    expect(create.recordKey).toBe("NEX-2");
    const nex2 = (await issues()).find((i) => i.key === "NEX-2")!;
    await service.updateIssue("NEX-2", nex2.revision, { assignee: "Riley" });
    const result = await engine.reject(create.changeId);
    expect(result).toMatchObject({ state: "conflicted", conflictReason: "changed" });
    expect((await issues()).find((i) => i.key === "NEX-2")).toMatchObject({ title: "Print the venue cards", assignee: "Riley" });
  });

  it("a reorder within the column by hand makes the rejection a conflict, and the card keeps its place", async () => {
    const out = await engine.propose(source, [createOp("r71b")], "agent");
    const create = out.changes[0]!;
    // Another card in the same column, made by hand; then NEX-2 is dragged below it.
    const project = service.listProjects().find((p) => p.key === "NEX")!;
    await service.createIssue({ projectId: project.id, title: "Book the lamps" });
    const nex2 = (await issues()).find((i) => i.key === "NEX-2")!;
    const moved = await service.moveIssue("NEX-2", { baseRevision: nex2.revision, status: "todo", above: "NEX-3", below: null });
    expect(moved.rank).not.toBe(nex2.rank);
    const result = await engine.reject(create.changeId);
    expect(result).toMatchObject({ state: "conflicted", conflictReason: "changed" });
    expect((await issues()).find((i) => i.key === "NEX-2")!.rank).toBe(moved.rank);
  });

  it("an assignment that was cleared again leaves the issue as proposed, so it is still undone", async () => {
    const out = await engine.propose(source, [createOp("r71c")], "agent");
    const create = out.changes[0]!;
    const first = (await issues()).find((i) => i.key === "NEX-2")!;
    const assigned = await service.updateIssue("NEX-2", first.revision, { assignee: "Riley" });
    await service.updateIssue("NEX-2", assigned.revision, { assignee: null });
    expect(await engine.reject(create.changeId)).toMatchObject({ state: "rejected" });
    expect((await issues()).map((i) => i.key)).toEqual(["NEX-1"]);
  });
});

describe("R7-2: Reject never rewrites a different task in the same section", () => {
  const fair = "# Fair plan\n\nFictional sample data.\n\n## Actions\n\nPlanning\nDraft cards.\nFooter: print shop\n\n## Later\n\nRest.\n";
  const proposeCards = async (prefix: string) => {
    await service.createNote(PLAN, fair);
    const out = await editRun(prefix, [{ path: PLAN, headingSlug: "actions" }], [{ op: "edit_note", note: PLAN, heading: "actions", before: "Draft cards.", after: "Print cards." }]);
    expect(await read(PLAN)).toContain("Planning\nPrint cards.\nFooter: print shop\n");
    return out.changes[0]!;
  };

  it("a copy under a second Planning label, after the revised task, is kept and the Reject is a conflict (the reviewer's case)", async () => {
    const change = await proposeCards("r72a");
    await saveByHand(PLAN, "Planning\nPrint cards.\nFooter: print shop\n", "Planning\nPrint cards by Friday.\nFooter: print shop\n\nPlanning\nPrint cards.\nFooter: venue\n");
    const result = await engine.reject(change.changeId);
    expect(result.state).toBe("conflicted");
    const disk = await read(PLAN);
    expect(disk).toContain("Planning\nPrint cards by Friday.\nFooter: print shop\n\nPlanning\nPrint cards.\nFooter: venue\n");
    expect(disk).not.toContain("Draft cards.");
  });

  it("the same with the copy placed before the revised task", async () => {
    const change = await proposeCards("r72b");
    await saveByHand(PLAN, "Planning\nPrint cards.\nFooter: print shop\n", "Planning\nPrint cards.\nFooter: venue\n\nPlanning\nPrint cards by Friday.\nFooter: print shop\n");
    expect((await engine.reject(change.changeId)).state).toBe("conflicted");
    const disk = await read(PLAN);
    expect(disk).toContain("Planning\nPrint cards.\nFooter: venue\n\nPlanning\nPrint cards by Friday.\nFooter: print shop\n");
    expect(disk).not.toContain("Draft cards.");
  });

  it("still reverses its own line after an unrelated hand edit further down the section", async () => {
    const change = await proposeCards("r72c");
    await saveByHand(PLAN, "Footer: print shop\n", "Footer: print shop\n\nBudget: fictional.\n");
    expect((await engine.reject(change.changeId)).state).toBe("rejected");
    expect(await read(PLAN)).toContain("Planning\nDraft cards.\nFooter: print shop\n\nBudget: fictional.\n");
  });

  // A deliberate change of behaviour, not a defect: a line typed directly between the change and
  // a saved neighbour looks the same as a revised task with a copy beside it, so Reject is now a
  // conflict there too, and the hand edit is kept.
  it("a line typed between the change and its saved neighbour makes the Reject a conflict", async () => {
    const change = await proposeCards("r72d");
    await saveByHand(PLAN, "Print cards.\nFooter: print shop\n", "Print cards.\nAsk the print shop for a quote.\nFooter: print shop\n");
    expect((await engine.reject(change.changeId)).state).toBe("conflicted");
    expect(await read(PLAN)).toContain("Planning\nPrint cards.\nAsk the print shop for a quote.\nFooter: print shop\n");
  });
});

describe("R7-3: an Accept records only what is in the files", () => {
  it("a single Accept of a line replaced by hand is a conflict, and the hand-written sentence is kept (the reviewer's first case)", async () => {
    await service.createNote(PLAN, "# Fair plan\n\n## Actions\n\nDraft the cards.\nBook the hall.\n");
    const out = await editRun("r73a", [{ path: PLAN, headingSlug: "actions" }], [{ op: "edit_note", note: PLAN, heading: "actions", before: "Draft the cards.", after: "Print the cards." }]);
    const change = out.changes[0]!;
    await saveByHand(PLAN, "Print the cards.", "Pack the lamps.");
    await expect(engine.accept(change.changeId)).rejects.toMatchObject({ code: "CONFLICT", details: { reason: "target-missing" } });
    expect(await view(change.changeId)).toMatchObject({ state: "conflicted", conflictReason: "missing" });
    expect(await read(PLAN)).toContain("Pack the lamps.\nBook the hall.\n");
    expect(await read(PLAN)).not.toContain("Print the cards.");
  });

  it("a single Accept of a field changed by hand since is a conflict, and the hand-set value is kept", async () => {
    const issue = service.listIssues().find((i) => i.key === "NEX-1")!;
    const out = await engine.propose(source, [{ opId: "r73b-prio", kind: "record.updateField", file: ISSUES, recordKey: "NEX-1", field: "priority", baseRevision: issue.revision, before: issue.priority, after: "urgent" }], "agent");
    const change = out.changes[0]!;
    const now = (await issues()).find((i) => i.key === "NEX-1")!;
    await service.updateIssue("NEX-1", now.revision, { priority: "low" });
    await expect(engine.accept(change.changeId)).rejects.toMatchObject({ code: "CONFLICT", details: { reason: "target-missing" } });
    expect(await view(change.changeId)).toMatchObject({ state: "conflicted", conflictReason: "changed" });
    expect((await issues()).find((i) => i.key === "NEX-1")!.priority).toBe("low");
  });

  it("a single Accept of an untouched line still accepts it", async () => {
    await service.createNote(PLAN, "# Fair plan\n\n## Actions\n\nDraft the cards.\nBook the hall.\n");
    const out = await editRun("r73c", [{ path: PLAN, headingSlug: "actions" }], [{ op: "edit_note", note: PLAN, heading: "actions", before: "Draft the cards.", after: "Print the cards." }]);
    expect(await engine.accept(out.changes[0]!.changeId)).toMatchObject({ state: "accepted" });
  });

  const J7: AgentOperation[] = [
    { op: "create_issue", ref: "judge", project: "NEX", title: "Write the judge instructions" },
    { op: "link_issue", issue: "judge", note: NOTE, heading: "actions" },
    { op: "edit_note", note: NOTE, heading: "actions", before: "- [ ] Will writes the judge instructions", after: "- [ ] Will writes the judge instructions ({{issue:judge}})" },
  ];

  it("recovery of Accept both, interrupted after the new issue's acceptance was saved, does not accept a line naming an issue removed meanwhile (the reviewer's second case)", async () => {
    const out = await editRun("r73d", [{ path: NOTE, headingSlug: "actions" }], J7);
    const create = out.changes.find((c) => c.kind === "record.create")!;
    const line = out.changes.find((c) => c.kind === "note.replaceSpan")!;
    // The group is the issue, then the line. The crash comes at the line's journal write, so only
    // the issue's acceptance is durable.
    failRenameAfter("review:after-group-decision", 2);
    // The journal writer reports the interrupted write as its own error.
    await expect(engine.accept(line.changeId, { withDependencies: true })).rejects.toThrow(/Injected fault at atomic:before-rename/);
    setFaultInjector(null);
    await close();
    const saved = (await journals()).flatMap((r) => r.changes);
    expect(saved.find((c) => c.changeId === create.changeId)!.state).toBe("accepted");
    expect(saved.find((c) => c.changeId === line.changeId)!.state).toBe("pending");
    // While Nexus is closed, NEX-2 is removed from the issues file by hand.
    const file = IssuesFile.parse(JSON.parse(await read(ISSUES)));
    await write(ISSUES, JSON.stringify({ ...file, issues: file.issues.filter((i) => i.key !== "NEX-2") }, null, 2) + "\n");
    await open();
    // The manual removal stands, the line is not accepted, and nothing is completed again later.
    expect((await issues()).map((i) => i.key)).toEqual(["NEX-1"]);
    expect(await view(line.changeId)).toMatchObject({ state: "pending" });
    for (const c of (await journals()).flatMap((r) => r.changes)) expect(c.decision ?? null).toBeNull();
    // Accepting the line again says which change it needs, and that it is no longer there.
    await expect(engine.accept(line.changeId, { withDependencies: true })).rejects.toMatchObject({ code: "CONFLICT", details: { reason: "dependency-unavailable" }, message: expect.stringMatching(/no longer in the files/) });
    expect((await view(line.changeId)).state).toBe("pending");
    // Rejecting it puts the original line back.
    expect(await engine.reject(line.changeId)).toMatchObject({ state: "rejected" });
    expect(await read(NOTE)).toContain("- [ ] Will writes the judge instructions\n");
    expect(await read(NOTE)).not.toContain("NEX-2");
  });
});

describe("R7-4: a plain line deletion can be rejected", () => {
  const plain = "# Clean-up\n\n## Notes\n\nBefore.\nUnwanted.\nAfter.\n";
  const proposeDeletion = async (prefix: string, content = plain, before = "Unwanted.") => {
    await service.createNote(PLAN, content);
    const out = await editRun(prefix, [{ path: PLAN, headingSlug: "notes" }], [{ op: "edit_note", note: PLAN, heading: "notes", before, after: "" }]);
    return out.changes[0]!;
  };

  it("Reject puts the deleted line back between its neighbours (the reviewer's case)", async () => {
    const change = await proposeDeletion("r74a");
    expect(await read(PLAN)).toBe("# Clean-up\n\n## Notes\n\nBefore.\nAfter.\n");
    expect(await engine.reject(change.changeId)).toMatchObject({ state: "rejected" });
    expect(await read(PLAN)).toBe(plain);
  });

  it("restores a paragraph between blank lines exactly, with its blank lines where they were", async () => {
    const paragraphs = "# Clean-up\n\n## Notes\n\nFirst paragraph.\n\nUnwanted paragraph.\n\nLast paragraph.\n";
    const change = await proposeDeletion("r74b", paragraphs, "Unwanted paragraph.");
    expect(await read(PLAN)).toBe("# Clean-up\n\n## Notes\n\nFirst paragraph.\n\n\nLast paragraph.\n");
    expect(await engine.reject(change.changeId)).toMatchObject({ state: "rejected" });
    expect(await read(PLAN)).toBe(paragraphs);
  });

  it("is completed by recovery after a crash before or after the reversal's file write", async () => {
    const first = await proposeDeletion("r74c");
    setFaultInjector((p) => { if (p === "review:after-reversal-journal") throw new InjectedFault(p); });
    await expect(engine.reject(first.changeId)).rejects.toBeInstanceOf(InjectedFault);
    setFaultInjector(null);
    await reopen();
    expect(await view(first.changeId)).toMatchObject({ state: "rejected" });
    expect(await read(PLAN)).toBe(plain);
    // The same note, deleted again, then a crash once the line is back but not yet recorded.
    const again = await editRun("r74d", [{ path: PLAN, headingSlug: "notes" }], [{ op: "edit_note", note: PLAN, heading: "notes", before: "Unwanted.", after: "" }]);
    setFaultInjector((p) => { if (p === "review:after-reversal-write") throw new InjectedFault(p); });
    await expect(engine.reject(again.changes[0]!.changeId)).rejects.toBeInstanceOf(InjectedFault);
    setFaultInjector(null);
    await reopen();
    expect(await view(again.changes[0]!.changeId)).toMatchObject({ state: "rejected" });
    expect(await read(PLAN)).toBe(plain);
  });

  it("a correction of the rejected deletion may change the restored line, and only that line", async () => {
    const change = await proposeDeletion("r74e");
    await engine.reject(change.changeId);
    const rejected = await engine.feedback(change.changeId, "Keep it, but say it is optional.");
    expect(rejected.correction).toMatchObject({ state: "queued" });
    expect((await engine.beginCorrection(change.changeId, "run_A", "cnv_fixture")).started).toBe(true);
    const raw = (await service.readNoteRaw(PLAN))!;
    const correct = (before: string, after: string, opId: string) => engine.propose(source, [{ opId, kind: "note.replaceSpan", file: PLAN, baseRevision: raw.revision, before, after }], "agent", { supersedes: change.changeId, correctionRunId: "run_A" });
    await expect(correct("Before.\n", "Before, revised.\n", "r74e-stray")).rejects.toMatchObject({ code: "VALIDATION" });
    const fixed = await correct("Unwanted.\n", "Optional.\n", "r74e-ok");
    expect(fixed.changes[0]).toMatchObject({ state: "pending" });
    expect(await read(PLAN)).toBe("# Clean-up\n\n## Notes\n\nBefore.\nOptional.\nAfter.\n");
    expect(await view(change.changeId)).toMatchObject({ state: "superseded" });
  });

  it("a paragraph deletion written by Retry after a failed write is also put back exactly", async () => {
    const paragraphs = "# Clean-up\n\n## Notes\n\nFirst paragraph.\n\nUnwanted paragraph.\n\nLast paragraph.\n";
    await service.createNote(PLAN, paragraphs);
    setFaultInjector((p) => { if (p === `review:write:${PLAN}`) throw new Error("Simulated locked note"); });
    const out = await editRun("r74h", [{ path: PLAN, headingSlug: "notes" }], [{ op: "edit_note", note: PLAN, heading: "notes", before: "Unwanted paragraph.", after: "" }]);
    setFaultInjector(null);
    await reopen();
    await engine.retry(out.runId!);
    expect(await read(PLAN)).toBe("# Clean-up\n\n## Notes\n\nFirst paragraph.\n\n\nLast paragraph.\n");
    expect(await engine.reject(out.changes[0]!.changeId)).toMatchObject({ state: "rejected" });
    expect(await read(PLAN)).toBe(paragraphs);
  });

  it("a deletion whose neighbours were edited by hand is a conflict, and the hand edit is kept", async () => {
    const change = await proposeDeletion("r74f");
    await saveByHand(PLAN, "Before.\nAfter.\n", "Before.\nTyped by hand.\nAfter.\n");
    expect(await engine.reject(change.changeId)).toMatchObject({ state: "conflicted" });
    expect(await read(PLAN)).toBe("# Clean-up\n\n## Notes\n\nBefore.\nTyped by hand.\nAfter.\n");
  });

  it("a journal from before R7 that recorded a deletion between blank lines without them still loads, and its Reject is a conflict", async () => {
    const paragraphs = "# Clean-up\n\n## Notes\n\nFirst paragraph.\n\nUnwanted paragraph.\n\nLast paragraph.\n";
    const change = await proposeDeletion("r74g", paragraphs, "Unwanted paragraph.");
    await close();
    // Rewrite the journal entry in the older form: the deleted line alone, and nothing after it.
    const dir = join(ws, ".nexus", "reviews");
    for (const name of await readdir(dir)) {
      const run = ReviewRun.parse(JSON.parse(await readFile(join(dir, name), "utf8")));
      const c = run.changes.find((x) => x.changeId === change.changeId);
      if (!c) continue;
      c.before = "Unwanted paragraph.\n";
      c.after = "";
      await writeFile(join(dir, name), JSON.stringify(run, null, 2) + "\n", "utf8");
    }
    await open();
    expect(await engine.reject(change.changeId)).toMatchObject({ state: "conflicted", conflictReason: "ambiguous" });
    expect(await read(PLAN)).toBe("# Clean-up\n\n## Notes\n\nFirst paragraph.\n\n\nLast paragraph.\n");
  });
});

describe("Checklist repeats: an Edit may repeat a line when the change can still be found again", () => {
  const packing = "# Packing\n\n## Checklist\n\n- [x] Pack the lamps\n- [ ] Book the hall\n- [ ] Pack the lamps\n- [ ] Print the cards\n\n## Later\n\nRest.\n";

  it("ticking a second “Pack the lamps” is proposed, and Reject unticks only that one (the reviewer's case)", async () => {
    await service.createNote(PLAN, packing);
    const out = await editRun("rep-a", [{ path: PLAN, headingSlug: "checklist" }], [{ op: "edit_note", note: PLAN, heading: "checklist", before: "- [ ] Pack the lamps", after: "- [x] Pack the lamps" }]);
    const change = out.changes[0]!;
    expect(change.state).toBe("pending");
    expect(await read(PLAN)).toContain("- [x] Pack the lamps\n- [ ] Book the hall\n- [x] Pack the lamps\n- [ ] Print the cards\n");
    expect((await view(change.changeId)).lines).toEqual({ start: 6, end: 6 });
    expect(await engine.reject(change.changeId)).toMatchObject({ state: "rejected" });
    expect(await read(PLAN)).toBe(packing);
  });

  it("after the first item is unticked by hand, Reject still unticks the agent's item and keeps the hand edit", async () => {
    await service.createNote(PLAN, packing);
    const out = await editRun("rep-b", [{ path: PLAN, headingSlug: "checklist" }], [{ op: "edit_note", note: PLAN, heading: "checklist", before: "- [ ] Pack the lamps", after: "- [x] Pack the lamps" }]);
    await saveByHand(PLAN, "## Checklist\n\n- [x] Pack the lamps\n", "## Checklist\n\n- [ ] Pack the lamps\n");
    expect(await engine.reject(out.changes[0]!.changeId)).toMatchObject({ state: "rejected" });
    expect(await read(PLAN)).toContain("- [ ] Pack the lamps\n- [ ] Book the hall\n- [ ] Pack the lamps\n- [ ] Print the cards\n");
  });

  it("Retry writing after a failed write keeps the repeat, instead of making it a conflict", async () => {
    await service.createNote(PLAN, packing);
    setFaultInjector((p) => { if (p === `review:write:${PLAN}`) throw new Error("Simulated locked note"); });
    const out = await editRun("rep-r", [{ path: PLAN, headingSlug: "checklist" }], [{ op: "edit_note", note: PLAN, heading: "checklist", before: "- [ ] Pack the lamps", after: "- [x] Pack the lamps" }]);
    setFaultInjector(null);
    expect(out.phase).toBe("partial");
    await engine.retry(out.runId!);
    expect(await view(out.changes[0]!.changeId)).toMatchObject({ state: "pending" });
    expect(await engine.reject(out.changes[0]!.changeId)).toMatchObject({ state: "rejected" });
    expect(await read(PLAN)).toBe(packing);
  });

  it("a repeat that could not be told from the other copy is still refused", async () => {
    await service.createNote(PLAN, "# Packing\n\n## Checklist\n\n- [ ] Book the hall\n- [x] Pack the lamps\n- [ ] Book the hall\n- [ ] Pack the lamps\n- [ ] Book the hall\n");
    await expect(editRun("rep-c", [{ path: PLAN, headingSlug: "checklist" }], [{ op: "edit_note", note: PLAN, heading: "checklist", before: "- [ ] Pack the lamps", after: "- [x] Pack the lamps" }]))
      .rejects.toMatchObject({ code: "VALIDATION", details: [expect.objectContaining({ reason: expect.stringMatching(/could not tell later/) })] });
  });
});

describe("Agent issue ranks: a new issue from an Edit never takes a rank already in its column", () => {
  async function seed(rows: Array<{ key: string; status: "todo" | "in_progress" | "done"; rank: string }>) {
    await close();
    const file = IssuesFile.parse(JSON.parse(await read(ISSUES)));
    const template = file.issues[0]!;
    const issuesOut = rows.map((r, i) => ({ ...template, id: `iss_01KAR5Y3S2M8Q4K7Y2C9X5V6${String.fromCharCode(67 + i)}${i}`.slice(0, 30), key: r.key, title: `Fictional card ${r.key}`, status: r.status, rank: r.rank, noteLinks: [] }));
    await write(ISSUES, JSON.stringify({ ...file, issues: issuesOut }, null, 2) + "\n");
    await open();
  }

  it("a hand-written rank equal to the next numbered rank is not reused", async () => {
    await seed([{ key: "NEX-1", status: "todo", rank: "00000002" }]);
    const out = await engine.propose(source, [createOp("rank-a")], "agent");
    const created = (await issues()).find((i) => i.key === out.changes[0]!.recordKey)!;
    expect(created.key).toBe("NEX-2");
    expect(created.rank).not.toBe("00000002");
    expect(compareRanks(created.rank, "00000002")).toBe(1);
  });

  it("a numbered rank that would sort above a hand-written rank is not used: the new issue goes last", async () => {
    await seed([{ key: "NEX-1", status: "todo", rank: "zz" }]);
    const out = await engine.propose(source, [createOp("rank-b")], "agent");
    const created = (await issues()).find((i) => i.key === out.changes[0]!.recordKey)!;
    expect(compareRanks(created.rank, "zz")).toBe(1);
  });

  it("an empty column does not reuse a numbered rank another column already holds", async () => {
    // Kiro's follow-up while combining the streams: a rank Nexus gives is free in the whole project.
    await seed([{ key: "NEX-1", status: "done", rank: "00000002" }]);
    const out = await engine.propose(source, [createOp("rank-e")], "agent");
    const created = (await issues()).find((i) => i.key === out.changes[0]!.recordKey)!;
    expect(created.status).toBe("todo");
    expect(created.rank).not.toBe("00000002");
  });
  it("two new issues in one proposal get different ranks, and keep the numbered rank where it fits", async () => {
    const out = await engine.propose(source, [createOp("rank-c"), createOp("rank-d", { title: "Pack the cables" })], "agent");
    const created = (await issues()).filter((i) => out.changes.some((c) => c.recordKey === i.key));
    expect(created.map((i) => i.rank)).toEqual(["00000002", "00000003"]);
  });
});
