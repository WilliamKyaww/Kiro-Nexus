// R7-8 and R7-9 (Astra 6.2's R7 review), in-process with the test clock, on a disposable copy
// of the fictional sample. Every check of the state files reads them on disk.
//
// R7-8: a tick interrupted after showing a reminder and before its checkpoint, then the delivery
// log lost, must not show that reminder again, and must not drop the batch's other reminders.
// R7-9: the Scheduled list and delivery use one rule, so a reminder that is listed is delivered,
// also after the clock has been set back.
import { access, readFile, rm, writeFile, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DeliveryLog, SchedulerState, type Delivery } from "@nexus/schema";
import { ReviewEngine } from "../review/engine";
import { WorkspaceService, copySampleWorkspace } from "../workspace/service";
import { Scheduler, TestClock } from "./scheduler";
import { upcomingReminders } from "./upcoming";

let base: string;
let ws: string;
let service: WorkspaceService;
let engine: ReviewEngine;
let scheduler: Scheduler;
let shown: Delivery[];
/** Set by a test: called after a reminder is recorded as shown, to simulate a crash there. */
let afterShow: ((d: Delivery) => void) | null;
let n = 0;
const clock = new TestClock(new Date("2026-12-05T08:00:00.000Z"));
const stateFile = (name: string) => join(ws, ".nexus", "state", name);
const logOnDisk = async () => DeliveryLog.parse(JSON.parse(await readFile(stateFile("deliveries.json"), "utf8")));
const checkpointOnDisk = async () => SchedulerState.parse(JSON.parse(await readFile(stateFile("scheduler.json"), "utf8")));
const exists = (p: string) => access(p).then(() => true, () => false);
const NEX1 = "iss_01KAR5Y3S2M8Q4K7Y2C9X5V6B3";
const NEX1_5DEC = `issue:${NEX1}:allday-0900:2026-12-05T09:00:00.000Z`;
const LAMPS = "evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E4";
/** A fictional event at 10:00:10, so its reminder (60 minutes before) is in NEX-1's tick, after it. */
const lampsEvent = { id: LAMPS, title: "Collect the lamps", start: { dateTime: "2026-12-05T10:00:10.000Z", timeZone: "Europe/London" } };
const upcoming = (days = 7) => upcomingReminders(scheduler, engine.unsettledChanges(), days);

async function open(at: string) {
  clock.set(new Date(at));
  service = await WorkspaceService.open(ws, { lock: { pid: process.pid, instanceId: `r7-${++n}`, port: null, startedAt: new Date().toISOString() } });
  engine = await ReviewEngine.load(service, () => undefined, () => undefined);
  scheduler = new Scheduler(service, engine, (d) => { shown.push(d); afterShow?.(d); }, () => undefined, clock);
  return scheduler.start(0);
}
async function close() { await scheduler.stop(); await service.close(); }
const tickAt = async (at: string) => { clock.set(new Date(at)); return scheduler.tick(); };
/** Removes the delivery log while Nexus is closed, and keeps the scheduler checkpoint. */
async function loseLog() {
  await rm(stateFile("deliveries.json"), { force: true });
  expect(await exists(stateFile("deliveries.json"))).toBe(false);
  expect(await exists(stateFile("scheduler.json"))).toBe(true);
}
/** A crash in the process: the tick stops at once, with nothing after it written. */
class SimulatedCrash extends Error {}
const bringCables = async (dateTime = "2026-12-05T10:30:00.000Z") =>
  service.createIssue({ projectId: service.listProjects()[0]!.id, title: "Bring cables", due: { dateTime, timeZone: "Europe/London" } });

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), "nexus-sched-r7-"));
  ws = await copySampleWorkspace(join(process.cwd(), "samples", "meeting-workspace"), join(base, "ws"));
  shown = [];
  afterShow = null;
  await open("2026-12-05T08:00:00.000Z"); // first start: lastTickAt = passedUpTo = 08:00 on 5 December
});
afterEach(async () => { afterShow = null; await close().catch(() => undefined); await rm(base, { recursive: true, force: true }); });

describe("R7-8: a tick interrupted after showing a reminder, then the delivery log lost", () => {
  it("does not show NEX-1 again when the crash came right after it was shown (the reviewer's case)", async () => {
    afterShow = () => { throw new SimulatedCrash("crash after showing"); };
    await expect(tickAt("2026-12-05T09:00:30.000Z")).rejects.toBeInstanceOf(SimulatedCrash);
    afterShow = null;
    expect(shown.map((d) => d.key)).toEqual([NEX1_5DEC]);
    await close();
    expect((await checkpointOnDisk()).lastTickAt).toBe("2026-12-05T08:00:00.000Z"); // the checkpoint was never updated
    await loseLog();
    // Reopened with the clock behind the delivery, then the same instant is crossed.
    const missed = await open("2026-12-05T08:30:00.000Z");
    for (const t of ["2026-12-05T08:59:00.000Z", "2026-12-05T09:00:30.000Z", "2026-12-05T09:05:00.000Z"]) expect(await tickAt(t)).toEqual([]);
    expect(shown.map((d) => d.key)).toEqual([NEX1_5DEC]); // shown once only
    // It may have been shown, so it is listed once under "While you were away", never shown again.
    expect(missed).toBe(1);
    expect((await logOnDisk()).deliveries).toEqual([expect.objectContaining({ key: NEX1_5DEC, status: "missed", batch: scheduler.batch, deliveredAt: null })]);
  });

  it("does not show it again when only the checkpoint write was lost after the delivery was confirmed", async () => {
    const write = service.writeStateFile.bind(service);
    // The checkpoint written after the reminder was shown and confirmed fails, as a crash there would.
    service.writeStateFile = async (name, bytes) => { if (name === "scheduler.json" && shown.length > 0) throw new SimulatedCrash("crash before the checkpoint"); return write(name, bytes); };
    await expect(tickAt("2026-12-05T09:00:30.000Z")).rejects.toBeInstanceOf(SimulatedCrash);
    service.writeStateFile = write;
    expect((await logOnDisk()).deliveries).toEqual([expect.objectContaining({ key: NEX1_5DEC, status: "delivered" })]);
    await close();
    await loseLog();
    await open("2026-12-05T08:30:00.000Z");
    for (const t of ["2026-12-05T09:00:30.000Z", "2026-12-05T09:10:00.000Z"]) expect(await tickAt(t)).toEqual([]);
    expect(shown.map((d) => d.key)).toEqual([NEX1_5DEC]);
  });

  it("still delivers the batch's other reminder, which was never reached, when the clock comes round to it", async () => {
    await writeFile(join(ws, ".nexus", "calendar.json"), JSON.stringify({ schemaVersion: 1, events: [lampsEvent] }));
    afterShow = () => { throw new SimulatedCrash("crash after the first reminder"); };
    await expect(tickAt("2026-12-05T09:00:30.000Z")).rejects.toBeInstanceOf(SimulatedCrash);
    afterShow = null;
    expect(shown.map((d) => d.targetId)).toEqual([NEX1]); // the lamps reminder (09:00:10) was not reached
    await close();
    await loseLog();
    expect(await open("2026-12-05T08:30:00.000Z")).toBe(1); // NEX-1, which may have been shown
    expect(await tickAt("2026-12-05T09:00:30.000Z")).toEqual([expect.objectContaining({ targetId: LAMPS, status: "delivered" })]);
    expect(await tickAt("2026-12-05T09:05:00.000Z")).toEqual([]);
    expect(shown.map((d) => d.targetId)).toEqual([NEX1, LAMPS]);
  });

  it("lists both as missed when Nexus reopens after their time, and shows neither again", async () => {
    await writeFile(join(ws, ".nexus", "calendar.json"), JSON.stringify({ schemaVersion: 1, events: [lampsEvent] }));
    afterShow = () => { throw new SimulatedCrash("crash after the first reminder"); };
    await expect(tickAt("2026-12-05T09:00:30.000Z")).rejects.toBeInstanceOf(SimulatedCrash);
    afterShow = null;
    await close();
    await loseLog();
    expect(await open("2026-12-05T09:05:00.000Z")).toBe(2);
    expect((await logOnDisk()).deliveries.map((d) => [d.targetId, d.status])).toEqual(expect.arrayContaining([[NEX1, "missed"], [LAMPS, "missed"]]));
    expect(await tickAt("2026-12-05T09:10:00.000Z")).toEqual([]);
    expect(shown.map((d) => d.targetId)).toEqual([NEX1]);
  });

  it("with the log intact, the log alone decides: NEX-1 is missed and the unreached reminder is delivered when its time comes", async () => {
    await writeFile(join(ws, ".nexus", "calendar.json"), JSON.stringify({ schemaVersion: 1, events: [lampsEvent] }));
    afterShow = () => { throw new SimulatedCrash("crash after the first reminder"); };
    await expect(tickAt("2026-12-05T09:00:30.000Z")).rejects.toBeInstanceOf(SimulatedCrash);
    afterShow = null;
    await close();
    expect(await open("2026-12-05T08:30:00.000Z")).toBe(1); // NEX-1 was left "delivering"
    expect(await tickAt("2026-12-05T09:00:30.000Z")).toEqual([expect.objectContaining({ targetId: LAMPS })]);
    expect(shown.map((d) => d.targetId)).toEqual([NEX1, LAMPS]);
    // A completed start-up or tick leaves no reminders recorded as in flight.
    expect(await checkpointOnDisk()).not.toHaveProperty("delivering");
  });

  it("an ordinary tick leaves no reminders recorded as in flight, and older checkpoints still load", async () => {
    expect(await tickAt("2026-12-05T09:00:30.000Z")).toHaveLength(1);
    expect(await checkpointOnDisk()).toEqual({ schemaVersion: 1, lastTickAt: "2026-12-05T09:00:30.000Z", passedUpTo: "2026-12-05T09:00:30.000Z" });
    await close();
    await writeFile(stateFile("scheduler.json"), JSON.stringify({ schemaVersion: 1, lastTickAt: "2026-12-05T09:00:30.000Z" }));
    expect(await open("2026-12-05T09:10:00.000Z")).toBe(0);
    expect(shown).toHaveLength(1);
  });
});

describe("R7-9: the Scheduled list and delivery agree after the clock is set back", () => {
  it("delivers a listed reminder created after the clock went back (the reviewer's case)", async () => {
    expect(await tickAt("2026-12-05T11:00:00.000Z")).toEqual([expect.objectContaining({ key: NEX1_5DEC })]);
    expect(await tickAt("2026-12-05T08:00:00.000Z")).toEqual([]); // set back; the test clock route ticks on every change
    const cables = await bringCables(); // due 10:30, so it reminds at 09:30
    const list = await upcoming();
    expect(list.map((u) => [u.targetKey, u.at])).toEqual([[cables.key, "2026-12-05T09:30:00.000Z"]]); // NEX-1 was delivered: not listed
    expect(await tickAt("2026-12-05T09:31:00.000Z")).toEqual([expect.objectContaining({ targetId: cables.id, status: "delivered", scheduledAt: "2026-12-05T09:30:00.000Z" })]);
    expect(await tickAt("2026-12-05T11:01:00.000Z")).toEqual([]);
    expect(shown.map((d) => d.targetKey)).toEqual(["NEX-1", cables.key]); // each once
    expect(await upcoming()).toEqual([]);
  });

  it("lists and delivers it the same way when no tick ran between the clock going back and the list", async () => {
    await tickAt("2026-12-05T11:00:00.000Z");
    clock.set(new Date("2026-12-05T08:00:00.000Z")); // no tick here
    const cables = await bringCables();
    expect((await upcoming()).map((u) => u.targetKey)).toEqual([cables.key]);
    expect(await tickAt("2026-12-05T08:00:20.000Z")).toEqual([]); // the next tick, within one tick interval
    expect(await tickAt("2026-12-05T09:31:00.000Z")).toEqual([expect.objectContaining({ targetId: cables.id })]);
    expect(shown.map((d) => d.targetKey)).toEqual(["NEX-1", cables.key]);
  });

  it("never lists or delivers an occurrence twice: what the clock passes again is delivered only if the log does not hold it", async () => {
    await writeFile(join(ws, ".nexus", "calendar.json"), JSON.stringify({ schemaVersion: 1, events: [lampsEvent] }));
    expect((await tickAt("2026-12-05T11:00:00.000Z")).map((d) => d.targetId)).toEqual([NEX1, LAMPS]);
    expect(await tickAt("2026-12-05T08:00:00.000Z")).toEqual([]);
    expect(await upcoming()).toEqual([]);
    for (const t of ["2026-12-05T09:00:05.000Z", "2026-12-05T09:30:00.000Z", "2026-12-05T11:30:00.000Z"]) expect(await tickAt(t)).toEqual([]);
    expect(shown).toHaveLength(2);
    // The latest time reached is kept, so a delivery log lost later still covers both.
    expect((await checkpointOnDisk()).passedUpTo).toBe("2026-12-05T11:30:00.000Z");
  });

  it("an occurrence held back by a lost log's boundary is not listed, is not delivered, and is reported", async () => {
    await tickAt("2026-12-05T11:00:00.000Z");
    await close();
    await loseLog();
    await open("2026-12-05T08:00:00.000Z"); // the boundary is 11:00, the time Nexus had reached
    const cables = await bringCables();
    expect(await upcoming()).toEqual([]);
    // NEX-1's 09:00 was shown before the log was lost, but nothing on disk says so now: both are reported.
    expect(await scheduler.problems()).toEqual([
      expect.objectContaining({ file: ".nexus/state/deliveries.json", record: "NEX-1", message: expect.stringContaining("will not deliver it") }),
      expect.objectContaining({ file: ".nexus/state/deliveries.json", record: cables.key, message: expect.stringContaining("will not deliver it") }),
    ]);
    for (const t of ["2026-12-05T09:31:00.000Z", "2026-12-05T11:01:00.000Z"]) expect(await tickAt(t)).toEqual([]);
    expect(shown.map((d) => d.targetKey)).toEqual(["NEX-1"]);
    expect(await scheduler.problems()).toEqual([]); // once its time has passed, it is no longer waiting
  });

  it("property: whatever the clock does, each listed reminder is delivered once and nothing is delivered twice", async () => {
    // The one assumption is the timer's: after the clock goes back, a tick runs within one tick
    // interval, so each step that sets the clock back ticks at once (after listing).
    const step = fc.oneof(
      fc.record({ t: fc.constant("forward" as const), min: fc.integer({ min: 1, max: 90 }) }),
      fc.record({ t: fc.constant("back" as const), min: fc.integer({ min: 1, max: 240 }) }),
      fc.record({ t: fc.constant("create" as const), min: fc.integer({ min: -120, max: 240 }) }),
    );
    let run = 0;
    await fc.assert(fc.asyncProperty(fc.array(step, { minLength: 1, maxLength: 10 }), async (steps) => {
      await close();
      ws = await copySampleWorkspace(join(process.cwd(), "samples", "meeting-workspace"), join(base, `run-${++run}`));
      shown = [];
      await open("2026-12-05T08:00:00.000Z");
      const listed = new Set<string>();
      const list = async () => { for (const u of await upcoming(1)) listed.add(`${u.targetId}@${u.at}`); };
      let latest = clock.now().getTime();
      for (const s of steps) {
        const now = clock.now().getTime();
        if (s.t === "forward") { await tickAt(new Date(now + s.min * 60_000).toISOString()); await list(); }
        if (s.t === "back") { clock.set(new Date(now - s.min * 60_000)); await list(); await scheduler.tick(); await list(); }
        if (s.t === "create") { await bringCables(new Date(now + (s.min + 60) * 60_000).toISOString()); await list(); }
        latest = Math.max(latest, clock.now().getTime());
      }
      await tickAt(new Date(Math.max(latest, clock.now().getTime()) + 12 * 3_600_000).toISOString()); // past every reminder
      const delivered = shown.map((d) => `${d.targetId}@${d.scheduledAt}`);
      expect(new Set(delivered).size).toBe(delivered.length); // at most once
      for (const l of listed) expect(delivered, l).toContain(l); // every promise kept
    }), {
      numRuns: 20, seed: 7,
      // Always tried first: the reviewer's sequence (11:00, back to 08:00, a 09:30 reminder), a
      // reminder created for the very instant of the last tick, and a second step back.
      examples: [
        [[{ t: "forward", min: 180 }, { t: "back", min: 180 }, { t: "create", min: 90 }, { t: "forward", min: 91 }]],
        [[{ t: "forward", min: 60 }, { t: "create", min: 0 }]],
        [[{ t: "forward", min: 120 }, { t: "back", min: 60 }, { t: "create", min: 10 }, { t: "back", min: 30 }, { t: "forward", min: 5 }]],
      ],
    });
  }, 120_000); // about 2 s alone; each run copies a workspace, so the full suite's load slows it a lot

  it("neither lists nor delivers a reminder created after its time while the clock runs normally", async () => {
    await tickAt("2026-12-05T11:00:00.000Z");
    const cables = await bringCables(); // reminds at 09:30, which has passed
    expect((await upcoming()).some((u) => u.targetId === cables.id)).toBe(false);
    expect(await tickAt("2026-12-05T11:01:00.000Z")).toEqual([]);
    expect(shown.map((d) => d.targetKey)).toEqual(["NEX-1"]);
  });
});
