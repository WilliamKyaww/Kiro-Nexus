// R7-17 (Astra 6.2's review R7): requirement 11 asks for each manual field change with its old
// and new values, but a description change recorded only that the field changed, so a reader
// could tell who edited a description but not what changed. Nexus now stores a bounded record
// of the lines removed and added. Reproduced through the issue service and the activity log of
// a copy of the fictional sample; agent changes are read from the review journal.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ActivityFile, DIFF_CHARS, DIFF_LINES } from "@nexus/schema";
import { ReviewEngine } from "../review/engine";
import { WorkspaceService, copySampleWorkspace } from "../workspace/service";
import { descriptionDiff, issueActivity, readActivityLog } from "./activity";

let base: string;
let service: WorkspaceService;
let engine: ReviewEngine;
const AGENT = { kind: "agent" as const, label: "Edit by nexus-test-double (test double, not AI)", conversationId: null, model: "nexus-test-double" };
const activityOf = async (key: string) => {
  const issue = await service.getIssue(key);
  const log = readActivityLog(await service.readDataFile("activity.json"));
  return issueActivity(issue, log.entries, engine.allChanges());
};

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), "nexus-activity-r7-"));
  const ws = await copySampleWorkspace(join(process.cwd(), "samples", "meeting-workspace"), join(base, "ws"));
  service = await WorkspaceService.open(ws, { lock: { pid: process.pid, instanceId: "activity-r7", port: null, startedAt: new Date().toISOString() } });
  engine = await ReviewEngine.load(service, () => undefined, () => undefined);
});
afterEach(async () => { await service.close(); await rm(base, { recursive: true, force: true }); });

describe("R7-17: a description change records what changed", () => {
  it("stores the lines a manual edit removed and added (the reviewer's case)", async () => {
    // NEX-1's description in the sample: "Month view showing dated issues and events."
    await service.updateIssue("NEX-1", 1, { description: "Month view showing dated issues and events.\nRiley checks the lamps and cables." });
    await service.updateIssue("NEX-1", 2, { description: "Month view showing dated issues.\nRiley checks the lamps and cables." });
    const [second, first] = (await activityOf("NEX-1")).filter((e) => e.field === "description");
    expect(first).toMatchObject({ actor: { kind: "you" }, action: "changed", field: "description", diff: { removed: [], added: ["Riley checks the lamps and cables."], truncated: false } });
    expect(second).toMatchObject({ diff: { removed: ["Month view showing dated issues and events."], added: ["Month view showing dated issues."], truncated: false } });
    // Neither stores the whole text, and the stored file validates.
    expect(first).not.toHaveProperty("from");
    expect(first).not.toHaveProperty("to");
    expect(ActivityFile.safeParse(JSON.parse((await service.readDataFile("activity.json"))!)).success).toBe(true);
  });

  it("gives an agent's description change the same record, from its journal", async () => {
    const nex1 = await service.getIssue("NEX-1");
    await engine.propose(AGENT, [
      { opId: "r7-desc", kind: "record.updateField", file: ".nexus/issues.json", recordKey: "NEX-1", field: "description", baseRevision: nex1.revision, before: nex1.description, after: "Month view showing dated issues, events and the lamps rota." },
    ], "agent");
    const [entry] = await activityOf("NEX-1");
    expect(entry).toMatchObject({ actor: { kind: "agent" }, field: "description", outcome: "pending", diff: { removed: ["Month view showing dated issues and events."], added: ["Month view showing dated issues, events and the lamps rota."], truncated: false } });
    expect(entry).not.toHaveProperty("from");
  });

  it("keeps an entry saved before R7-17, which has no record of the text, readable", async () => {
    const old = { schemaVersion: 1, entries: [{ id: "act_01KAR5Y3S2M8Q4K7Y2C9X5V6B9", at: "2026-11-26T10:00:00.000Z", issueId: "iss_01KAR5Y3S2M8Q4K7Y2C9X5V6B3", issueKey: "NEX-1", actor: { kind: "you" }, action: "changed", field: "description" }] };
    expect(readActivityLog(JSON.stringify(old))).toEqual({ entries: old.entries, problem: null });
  });
});

describe("R7-17: descriptionDiff", () => {
  it("keeps only the changed lines, in order, between the lines both texts share", () => {
    expect(descriptionDiff("Pack the lamps.\nCheck the cables.\nLabel the boxes.", "Pack the lamps.\nCount the cables.\nLabel the boxes.\nSweep the hall.")).toEqual({ removed: ["Check the cables."], added: ["Count the cables.", "Sweep the hall."], truncated: false });
    expect(descriptionDiff("", "Pack the lamps.")).toEqual({ removed: [], added: ["Pack the lamps."], truncated: false });
    expect(descriptionDiff("Pack the lamps.", "")).toEqual({ removed: ["Pack the lamps."], added: [], truncated: false });
    expect(descriptionDiff("a\r\nb\r\nc", "a\nc")).toEqual({ removed: ["b"], added: [], truncated: false }); // line endings are not a change
    // Two separate edits keep the unchanged lines between them out of the record.
    const lines = Array.from({ length: 30 }, (_, i) => `Lamp ${i + 1} is checked.`);
    const edited = lines.map((l, i) => (i === 2 ? "Lamp 3 needs a new cable." : i === 27 ? "Lamp 28 is missing." : l));
    expect(descriptionDiff(lines.join("\n"), edited.join("\n"))).toEqual({ removed: ["Lamp 3 is checked.", "Lamp 28 is checked."], added: ["Lamp 3 needs a new cable.", "Lamp 28 is missing."], truncated: false });
  });

  it(`caps each side at ${DIFF_LINES} lines and ${DIFF_CHARS} characters, and says so`, () => {
    const many = Array.from({ length: 50 }, (_, i) => `Cable ${i + 1}`).join("\n");
    const d = descriptionDiff("", many);
    expect(d.added).toHaveLength(DIFF_LINES);
    expect(d.added[0]).toBe("Cable 1");
    expect(d.truncated).toBe(true);
    const long = descriptionDiff("x".repeat(3_000), "y");
    expect(long.removed.join("").length).toBeLessThanOrEqual(DIFF_CHARS);
    expect(long.removed[0]!.endsWith("…")).toBe(true);
    expect(long).toMatchObject({ added: ["y"], truncated: true });
    const wide = descriptionDiff("", Array.from({ length: 10 }, () => "z".repeat(300)).join("\n"));
    expect(wide.added.join("").length).toBeLessThanOrEqual(DIFF_CHARS);
    expect(wide.truncated).toBe(true);
  });

  it("stays quick on a long description that changed throughout", () => {
    const a = Array.from({ length: 3_000 }, (_, i) => `Old line ${i}`).join("\n");
    const b = Array.from({ length: 3_000 }, (_, i) => `New line ${i}`).join("\n");
    const started = performance.now();
    const d = descriptionDiff(a, b);
    expect(performance.now() - started).toBeLessThan(500);
    expect(d).toMatchObject({ truncated: true });
    expect(d.removed[0]).toBe("Old line 0");
    expect(d.added[0]).toBe("New line 0");
  });
});
