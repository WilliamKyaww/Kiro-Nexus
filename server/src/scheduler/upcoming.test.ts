// The Scheduled list (wireframe features, Requirement 7), in-process with the test clock, on a
// disposable copy of the fictional sample: the same occurrences as delivery, from accepted
// values only, minus what the delivery log already holds.
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_REMINDER_SETTINGS } from "@nexus/schema";
import { createEvent, updateEvent } from "../calendar/store";
import { demoOperations } from "../review/index";
import { ReviewEngine } from "../review/engine";
import { WorkspaceService, copySampleWorkspace } from "../workspace/service";
import { Scheduler, TestClock } from "./scheduler";
import { upcomingReminders } from "./upcoming";

let base: string;
let ws: string;
let service: WorkspaceService;
let engine: ReviewEngine;
let scheduler: Scheduler;
let n = 0;
const clock = new TestClock(new Date("2026-12-01T08:00:00.000Z"));
const upcoming = (days = 7) => upcomingReminders(scheduler, engine.unsettledChanges(), days);

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), "nexus-upcoming-"));
  ws = await copySampleWorkspace(join(process.cwd(), "samples", "meeting-workspace"), join(base, "ws"));
  clock.set(new Date("2026-12-01T08:00:00.000Z"));
  service = await WorkspaceService.open(ws, { lock: { pid: process.pid, instanceId: `up-${++n}`, port: null, startedAt: new Date().toISOString() } });
  engine = await ReviewEngine.load(service, () => undefined, () => undefined);
  scheduler = new Scheduler(service, engine, () => undefined, () => undefined, clock);
  await scheduler.start(0);
});
afterEach(async () => { await scheduler.stop(); await service.close(); await rm(base, { recursive: true, force: true }); });

describe("scheduled reminders", () => {
  it("lists the next days' reminders soonest first, including an event created a moment ago", async () => {
    // NEX-1 is due on 5 December (all-day): 09:00 London.
    expect(await upcoming()).toEqual([expect.objectContaining({ kind: "issue", targetKey: "NEX-1", at: "2026-12-05T09:00:00.000Z", due: { date: "2026-12-05" }, pendingChange: false })]);
    const ev = await createEvent(service, { title: "Demo rehearsal", start: { dateTime: "2026-12-02T15:00:00.000Z", timeZone: "Europe/London" } });
    const list = await upcoming();
    expect(list.map((u) => [u.kind, u.title, u.at])).toEqual([
      ["event", "Demo rehearsal", "2026-12-02T14:00:00.000Z"], // 60 minutes before
      ["issue", "Build calendar view", "2026-12-05T09:00:00.000Z"],
    ]);
    expect(list[0]).toMatchObject({ targetId: ev.id, targetKey: "2026-12", detail: "Starts at 15:00", pendingChange: false });
    // Two days ahead (to 3 December, 08:00) hold only the event; a reminder turned off is not listed.
    expect((await upcoming(2)).map((u) => u.kind)).toEqual(["event"]);
    await updateEvent(service, ev.id, 1, { reminder: false });
    expect((await upcoming()).map((u) => u.kind)).toEqual(["issue"]);
  });

  it("drops a reminder once it is delivered, and lists nothing while reminders are off", async () => {
    const ev = await createEvent(service, { title: "Demo rehearsal", start: { dateTime: "2026-12-02T15:00:00.000Z", timeZone: "Europe/London" } });
    clock.set(new Date("2026-12-02T14:00:30.000Z"));
    expect((await scheduler.tick()).map((d) => d.targetId)).toEqual([ev.id]);
    expect((await upcoming()).map((u) => u.kind)).toEqual(["issue"]);
    // Even with the clock set back before it, a delivered occurrence is not listed again.
    clock.set(new Date("2026-12-02T13:59:00.000Z"));
    expect((await upcoming()).map((u) => u.kind)).toEqual(["issue"]);
    await scheduler.saveSettings({ ...DEFAULT_REMINDER_SETTINGS, enabled: false });
    expect(await upcoming()).toEqual([]);
  });

  it("keeps a reminder on the accepted date while a new date awaits review, and says so", async () => {
    // The fixed demo proposes 3 December for NEX-1 (accepted: 5 December).
    const { changes } = await engine.propose({ kind: "fixed-demo", label: "Demo operations (fixed, not AI)" }, await demoOperations(service), "demo");
    expect(service.listIssues().find((i) => i.key === "NEX-1")!.due).toEqual({ date: "2026-12-03" }); // the tentative value is on disk
    expect(await upcoming()).toEqual([expect.objectContaining({ targetKey: "NEX-1", at: "2026-12-05T09:00:00.000Z", due: { date: "2026-12-05" }, pendingChange: true })]);
    await engine.accept(changes[1]!.changeId);
    expect(await upcoming()).toEqual([expect.objectContaining({ targetKey: "NEX-1", at: "2026-12-03T09:00:00.000Z", due: { date: "2026-12-03" }, pendingChange: false })]);
  });

  it("reads the calendar file as reminders do: a bad row is skipped, the others are listed", async () => {
    await writeFile(join(ws, ".nexus", "calendar.json"), JSON.stringify({ schemaVersion: 1, events: [
      { id: "evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E1", title: "Hack day", start: { date: "2026-12-03" } },
      { id: "evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E2", title: "Nowhere", start: { dateTime: "2026-12-03T10:00:00.000Z", timeZone: "Mars/Olympus" } },
    ] }));
    expect((await upcoming()).map((u) => [u.title, u.at])).toEqual([["Hack day", "2026-12-03T09:00:00.000Z"], ["Build calendar view", "2026-12-05T09:00:00.000Z"]]);
  });
});
