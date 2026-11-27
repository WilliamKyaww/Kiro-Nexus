// R7 repairs, stream C: the event store. A field is changed only when it still holds the value
// the form opened with, even when an outside writer left the revision as it was (R7-7); every
// row Nexus did not change is written back exactly as it was read (R7-7); and events are
// ordered by their actual instants (R7-15). In-process, on a disposable copy of the fictional
// sample; every check reads the file on disk.
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { WorkspaceService, copySampleWorkspace } from "../workspace/service";
import { createEvent, deleteEvent, eventsView, readEvents, updateEvent } from "./store";

let base: string;
let ws: string;
let service: WorkspaceService;
let n = 0;
const FILE = () => join(ws, ".nexus", "calendar.json");
const onDisk = async () => JSON.parse(await readFile(FILE(), "utf8")) as { events: Array<Record<string, unknown>> };
const handWritten = (events: unknown[]) => writeFile(FILE(), JSON.stringify({ schemaVersion: 1, events }, null, 2) + "\n");
const VENUE = "evt_01KAR5Y3S0M8Q4K7Y2C9X5V6B1";
const CABLES = "evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E7";
// The reviewer's hand-written row: spaces around the title, seconds and no milliseconds, and
// its keys in an order of its own.
const venue = { title: "  Venue access  ", id: VENUE, end: { timeZone: "Europe/London", dateTime: "2026-12-03T20:00:19Z" }, start: { dateTime: "2026-12-01T18:00:43Z", timeZone: "Europe/London" } };

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), "nexus-cal-r7-"));
  ws = await copySampleWorkspace(join(process.cwd(), "samples", "meeting-workspace"), join(base, "ws"));
  service = await WorkspaceService.open(ws, { lock: { pid: process.pid, instanceId: `cal-r7-${++n}`, port: null, startedAt: new Date().toISOString() } });
});
afterEach(async () => { await service.close(); await rm(base, { recursive: true, force: true }); });

describe("R7-7: field bases", () => {
  it("refuses a change to a field that an outside writer changed without a new revision, with the current event", async () => {
    await handWritten([{ id: CABLES, title: "Bring cables", start: { date: "2026-12-07" }, revision: 1 }]);
    // The form opened with "Bring cables"; a text editor then renamed it, keeping revision 1.
    await handWritten([{ id: CABLES, title: "Bring the long cables", start: { date: "2026-12-07" }, revision: 1 }]);
    const before = await readFile(FILE(), "utf8");
    await expect(updateEvent(service, CABLES, 1, { title: "Pack the cables" }, { title: "Bring cables" }))
      .rejects.toMatchObject({ code: "REVISION_MISMATCH", status: 409, details: { current: { id: CABLES, title: "Bring the long cables", revision: 1 }, conflictingFields: ["title"] } });
    expect(await readFile(FILE(), "utf8")).toBe(before);
  });

  it("applies a change whose base still matches, and leaves the fields it does not name as they are", async () => {
    await handWritten([{ id: CABLES, title: "Bring cables", start: { date: "2026-12-07" }, reminder: false, revision: 1 }]);
    const saved = await updateEvent(service, CABLES, 1, { title: "Bring the cables" }, { title: "Bring cables" });
    expect(saved).toMatchObject({ title: "Bring the cables", reminder: false, revision: 2 });
    expect((await onDisk()).events[0]).toMatchObject({ title: "Bring the cables", reminder: false, revision: 2 });
  });

  it("compares absent fields by what they mean: no end is null, no reminder is on, no note is null", async () => {
    await handWritten([{ id: CABLES, title: "Bring cables", start: { date: "2026-12-07" }, revision: 1 }]);
    const saved = await updateEvent(service, CABLES, 1, { reminder: false, end: { date: "2026-12-08" }, notePath: "meetings/2026-11-24 kickoff.md" }, { reminder: true, end: null, notePath: null });
    expect(saved).toMatchObject({ reminder: false, end: { date: "2026-12-08" }, notePath: "meetings/2026-11-24 kickoff.md", revision: 2 });
    // A base that no longer holds for one field refuses the whole change.
    await expect(updateEvent(service, CABLES, 2, { title: "x", reminder: true }, { title: "Bring cables", reminder: true }))
      .rejects.toMatchObject({ code: "REVISION_MISMATCH", details: { conflictingFields: ["reminder"] } });
  });

  it("accepts a field that already holds the new value, as issues do", async () => {
    await handWritten([{ id: CABLES, title: "Bring the cables", start: { date: "2026-12-07" }, revision: 1 }]);
    const saved = await updateEvent(service, CABLES, 1, { title: "Bring the cables" }, { title: "Bring cables" });
    expect(saved).toMatchObject({ title: "Bring the cables", revision: 2 });
  });
});

describe("R7-7: rows Nexus did not change are kept as written", () => {
  it("keeps another event's title, times and key order when creating, editing and deleting other events", async () => {
    await handWritten([venue]);
    const created = await createEvent(service, { title: "Unrelated", start: { date: "2026-12-05" } });
    expect((await onDisk()).events[0]).toEqual(venue);
    expect(Object.keys((await onDisk()).events[0]!)).toEqual(Object.keys(venue));
    await updateEvent(service, created.id, 1, { title: "Still unrelated" });
    expect((await onDisk()).events[0]).toEqual(venue);
    await deleteEvent(service, created.id, 2);
    expect((await onDisk()).events).toEqual([venue]);
  });

  it("keeps an edited event's own untouched values as written", async () => {
    await handWritten([venue]);
    const saved = await updateEvent(service, VENUE, 0, { reminder: false });
    // The view trims the title, as before; the file keeps it as written.
    expect(saved).toMatchObject({ title: "Venue access", reminder: false, revision: 1 });
    const [row] = (await onDisk()).events;
    expect(row).toMatchObject({ title: "  Venue access  ", start: venue.start, end: venue.end, reminder: false, revision: 1 });
  });
});

describe("R7-15: order by instant", () => {
  it("puts 15:00:00Z before 15:00:00.500Z", async () => {
    await handWritten([
      { id: "evt_01KAR5Y3S0M8Q4K7Y2C9X5V6B2", title: "Later", start: { dateTime: "2026-12-03T15:00:00.500Z", timeZone: "UTC" } },
      { id: "evt_01KAR5Y3S0M8Q4K7Y2C9X5V6B3", title: "Earlier", start: { dateTime: "2026-12-03T15:00:00Z", timeZone: "UTC" } },
    ]);
    expect(eventsView(await readEvents(service), "UTC").events.map((e) => e.title)).toEqual(["Earlier", "Later"]);
  });
});
