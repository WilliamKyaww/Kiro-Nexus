// Calendar events in .nexus/calendar.json (wireframe features, Requirement 4), in-process, on a
// disposable copy of the fictional sample. Every check reads the file on disk.
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { WorkspaceService, copySampleWorkspace } from "../workspace/service";
import { NexusError } from "../errors";
import { createEvent, deleteEvent, eventHasChange, eventsView, getEvent, readEvents, updateEvent, updateEventOnce } from "./store";

let base: string;
let ws: string;
let service: WorkspaceService;
let n = 0;
const FILE = () => join(ws, ".nexus", "calendar.json");
const onDisk = async () => JSON.parse(await readFile(FILE(), "utf8"));
const HAND = "evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E1";
const NOTE = "meetings/2026-11-24 kickoff.md";
const handWritten = (events: unknown[], extra: Record<string, unknown> = {}) => writeFile(FILE(), JSON.stringify({ schemaVersion: 1, events, ...extra }, null, 2) + "\n");

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), "nexus-cal-"));
  ws = await copySampleWorkspace(join(process.cwd(), "samples", "meeting-workspace"), join(base, "ws"));
  service = await WorkspaceService.open(ws, { lock: { pid: process.pid, instanceId: `cal-${++n}`, port: null, startedAt: new Date().toISOString() } });
});
afterEach(async () => { await service.close(); await rm(base, { recursive: true, force: true }); });

describe("the event store", () => {
  it("creates the file on the first write, in the documented shape, with a revision and times", async () => {
    const created = await createEvent(service, { title: "  Demo rehearsal ", start: { dateTime: "2026-12-02T15:00:00.000Z", timeZone: "Europe/London" }, notePath: NOTE });
    expect(created).toMatchObject({ title: "Demo rehearsal", revision: 1, reminder: true, end: null, notePath: NOTE });
    expect(created.id).toMatch(/^evt_[0-9A-HJKMNP-TV-Z]{26}$/);
    const text = await readFile(FILE(), "utf8");
    expect(text.endsWith("}\n")).toBe(true);
    const file = JSON.parse(text);
    expect(file.schemaVersion).toBe(1);
    // Keys in schema order, so the same data always gives the same bytes.
    expect(Object.keys(file.events[0])).toEqual(["id", "title", "start", "end", "reminder", "notePath", "createdAt", "updatedAt", "revision"]);
    expect(file.events[0]).toMatchObject({ start: { dateTime: "2026-12-02T15:00:00.000Z", timeZone: "Europe/London" }, revision: 1 });
    expect(await getEvent(service, created.id)).toEqual(created);
  });

  it("refuses a stale edit or delete with the current event, and accepts the current revision", async () => {
    const created = await createEvent(service, { title: "Judging call", start: { date: "2026-12-04" } });
    const edited = await updateEvent(service, created.id, 1, { title: "Judging call (moved)", start: { date: "2026-12-05" }, end: { date: "2026-12-06" } });
    expect(edited).toMatchObject({ revision: 2, title: "Judging call (moved)", end: { date: "2026-12-06" }, createdAt: created.createdAt });
    const before = await readFile(FILE(), "utf8");
    await expect(updateEvent(service, created.id, 1, { title: "Old tab" })).rejects.toMatchObject({ code: "REVISION_MISMATCH", status: 409, details: { current: { id: created.id, revision: 2, title: "Judging call (moved)" } } });
    await expect(deleteEvent(service, created.id, 1)).rejects.toMatchObject({ code: "REVISION_MISMATCH", details: { current: { revision: 2 } } });
    expect(await readFile(FILE(), "utf8")).toBe(before);
    // An end that would come before a new start is refused as a whole row.
    await expect(updateEvent(service, created.id, 2, { start: { date: "2026-12-09" } })).rejects.toMatchObject({ code: "VALIDATION" });
    // Removing the end and the link.
    const cleared = await updateEvent(service, created.id, 2, { end: null, notePath: null });
    expect(cleared).toMatchObject({ revision: 3, end: null });
    expect("notePath" in (await onDisk()).events[0]).toBe(false);
    await deleteEvent(service, created.id, 3);
    expect((await onDisk()).events).toEqual([]);
    await expect(updateEvent(service, created.id, 3, { title: "Gone" })).rejects.toMatchObject({ code: "NOT_FOUND", message: "This event no longer exists." });
  });

  it("treats a hand-written row without a revision as revision 0, and gives it 1 and its times on the first write", async () => {
    await handWritten([{ id: HAND, title: "Demo rehearsal", start: { dateTime: "2026-12-02T15:00:00Z", timeZone: "Europe/London" }, end: null, reminder: true }]);
    const read = eventsView(await readEvents(service), "Europe/London");
    expect(read).toMatchObject({ writable: true, problems: [], events: [{ id: HAND, revision: 0 }] });
    await expect(updateEvent(service, HAND, 1, { title: "x" })).rejects.toMatchObject({ code: "REVISION_MISMATCH" });
    const edited = await updateEvent(service, HAND, 0, { reminder: false });
    expect(edited).toMatchObject({ revision: 1, reminder: false, title: "Demo rehearsal" });
    expect(edited.createdAt).toBe(edited.updatedAt);
  });

  it("never writes while a row is invalid or repeats an ID, and still shows the rows it can read", async () => {
    const good = { id: HAND, title: "Demo rehearsal", start: { date: "2026-12-02" } };
    const rows = [
      good,
      { id: "evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E2", title: "Somewhere", start: { dateTime: "2026-12-03T10:00:00.000Z", timeZone: "Mars/Olympus" } },
      { ...good, title: "Copy" },
      { id: "evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E3", title: "Room booked", start: { date: "2026-12-04" }, venueCode: "Room 2" },
    ];
    await handWritten(rows);
    const before = await readFile(FILE(), "utf8");
    const view = eventsView(await readEvents(service), "Europe/London");
    expect(view.writable).toBe(false);
    // The row with an unknown field still reminds, so the calendar shows it too; the copy and the unknown zone do not.
    expect(view.events.map((e) => e.title)).toEqual(["Demo rehearsal", "Room booked"]);
    expect(view.problems).toEqual([
      { file: ".nexus/calendar.json", record: "evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E2", message: 'Nexus does not recognise the time zone "Mars/Olympus" in its start.' },
      { file: ".nexus/calendar.json", record: HAND, message: "Another event earlier in the file has the same ID, so only the first is shown." },
      { file: ".nexus/calendar.json", record: "evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E3", message: 'It has a field Nexus does not know ("venueCode").' },
    ]);
    for (const attempt of [
      () => createEvent(service, { title: "New", start: { date: "2026-12-05" } }),
      () => updateEvent(service, HAND, 0, { title: "Edited" }),
      () => deleteEvent(service, HAND, 0),
    ]) {
      await expect(attempt()).rejects.toMatchObject({ code: "INVALID_DATA", details: { file: ".nexus/calendar.json", problems: view.problems } });
    }
    expect(await readFile(FILE(), "utf8")).toBe(before);
  });

  it("names what is wrong with a row in plain words", async () => {
    await handWritten([
      { id: "evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E2", title: "Leap", start: { date: "2026-02-30" } },
      { id: "evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E3", start: { date: "2026-12-02" } },
      { id: "evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E4", title: "Vague", start: "tomorrow" },
      { id: "evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E5", title: "Backwards", start: { date: "2026-12-05" }, end: { date: "2026-12-04" } },
      { id: "evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E6", title: "Mixed", start: { date: "2026-12-05" }, end: { dateTime: "2026-12-05T10:00:00.000Z", timeZone: "Europe/London" } },
      { id: "evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E7", title: "Unrevised", start: { date: "2026-12-05" }, revision: 0 },
    ]);
    expect(eventsView(await readEvents(service), "Europe/London").problems.map((p) => p.message)).toEqual([
      "It is not a valid event (start.date: Not a real date).",
      "It is not a valid event (title is missing).",
      "It is not a valid event (start is the wrong type).",
      "It is not a valid event (end: The last day comes before the first).",
      "It is not a valid event (end: The end must be all-day when the start is, and timed when the start is).",
      expect.stringMatching(/^It is not a valid event \(revision: /),
    ]);
  });

  it("reports a file that is not JSON, has the wrong shape or comes from a newer Nexus, and writes nothing", async () => {
    for (const [text, message] of [
      ["{ broken", "The calendar file is not valid JSON, so Nexus shows no events from it."],
      ["", "The calendar file is empty, so Nexus shows no events from it."],
      [JSON.stringify({ schemaVersion: 2, events: [] }), "The calendar file was written by a newer version of Nexus, so this version will not change it."],
      [JSON.stringify({ events: [] }), "The calendar file is not in the format Nexus expects, so Nexus shows no events from it."],
    ] as const) {
      await writeFile(FILE(), text);
      expect(eventsView(await readEvents(service), "Europe/London")).toEqual({ events: [], writable: false, problems: [{ file: ".nexus/calendar.json", record: null, message }] });
      await expect(createEvent(service, { title: "New", start: { date: "2026-12-05" } })).rejects.toMatchObject({ code: "INVALID_DATA" });
      expect(await readFile(FILE(), "utf8")).toBe(text);
    }
    await writeFile(FILE(), JSON.stringify({ schemaVersion: 1, events: [], extra: true }));
    expect(eventsView(await readEvents(service), "Europe/London")).toMatchObject({ writable: false, problems: [{ record: null, message: 'The calendar file has a field Nexus does not know ("extra").' }] });
  });

  it("checks a linked note's path and that it exists", async () => {
    await expect(createEvent(service, { title: "x", start: { date: "2026-12-05" }, notePath: "../outside.md" })).rejects.toMatchObject({ code: "BAD_PATH" });
    await expect(createEvent(service, { title: "x", start: { date: "2026-12-05" }, notePath: "missing.md" })).rejects.toMatchObject({ code: "VALIDATION", message: "The linked note does not exist: missing.md" });
    const linked = await createEvent(service, { title: "x", start: { date: "2026-12-05" }, notePath: "meetings\\2026-11-24 kickoff.md" });
    expect(linked.notePath).toBe(NOTE);
  });

  it("keeps the events that overlap a range, all-day first and then by start, on days in the workspace zone", async () => {
    const late = await createEvent(service, { title: "Late call", start: { dateTime: "2026-12-31T23:30:00.000Z", timeZone: "Europe/London" } });
    const spanning = await createEvent(service, { title: "Hack week", start: { date: "2026-11-30" }, end: { date: "2026-12-04" } });
    const early = await createEvent(service, { title: "Stand-up", start: { dateTime: "2026-12-02T09:30:00.000Z", timeZone: "Europe/London" } });
    const all = await readEvents(service);
    expect(eventsView(all, "Europe/London").events.map((e) => e.id)).toEqual([spanning.id, early.id, late.id]);
    expect(eventsView(all, "Europe/London", { from: "2026-12-01", to: "2026-12-31" }).events.map((e) => e.id)).toEqual([spanning.id, early.id, late.id]);
    expect(eventsView(all, "Europe/London", { from: "2026-12-05", to: "2026-12-31" }).events.map((e) => e.id)).toEqual([late.id]);
    // 23:30 London on 31 December is 1 January in Tokyo.
    expect(eventsView(all, "Asia/Tokyo", { from: "2027-01-01", to: "2027-01-31" }).events.map((e) => e.id)).toEqual([late.id]);
  });
});

describe("an approved agent change (DEC-113)", () => {
  const at = (iso: string) => ({ dateTime: iso, timeZone: "Europe/London" });
  const pass = async () => {};

  it("changes only the named fields, once, at the revision the agent read", async () => {
    const created = await createEvent(service, { title: "Lantern review", start: at("2026-12-03T15:00:00.000Z"), end: at("2026-12-03T15:30:00.000Z"), reminder: false });
    const patch = { start: at("2026-12-03T16:00:00.000Z"), end: at("2026-12-03T16:30:00.000Z") };
    const base = { start: created.start, end: created.end };
    const changed = await updateEventOnce(service, created.id, 1, patch, base, pass);
    expect(changed).toMatchObject({ revision: 2, title: "Lantern review", reminder: false, ...patch });
    expect(eventHasChange(changed, patch)).toBe(true);
    expect(eventHasChange(created, patch)).toBe(false);
    // A repeat at the old revision is refused, and the change stays as it was.
    await expect(updateEventOnce(service, created.id, 1, patch, base, pass)).rejects.toMatchObject({ code: "REVISION_MISMATCH" });
    expect((await onDisk()).events[0]).toMatchObject({ revision: 2, start: patch.start });
  });

  it("never overwrites an edit made since the agent read the event", async () => {
    const created = await createEvent(service, { title: "Lantern review", start: at("2026-12-03T15:00:00.000Z") });
    await updateEvent(service, created.id, 1, { title: "Lantern review (moved by hand)" });
    await expect(updateEventOnce(service, created.id, 1, { title: "Agent title" }, { title: "Lantern review" }, pass)).rejects.toMatchObject({ code: "REVISION_MISMATCH" });
    // A text editor can change the row and leave its revision: the changed field is still checked.
    const file = await onDisk();
    file.events[0].title = "Hand-edited title";
    await writeFile(FILE(), JSON.stringify(file, null, 2) + "\n");
    await expect(updateEventOnce(service, created.id, 2, { title: "Agent title" }, { title: "Lantern review (moved by hand)" }, pass))
      .rejects.toMatchObject({ code: "REVISION_MISMATCH", details: { conflictingFields: ["title"] } });
    expect((await onDisk()).events[0].title).toBe("Hand-edited title");
  });

  it("writes nothing when the guard refuses under the lock, or when the event has gone", async () => {
    const created = await createEvent(service, { title: "Lantern review", start: at("2026-12-03T15:00:00.000Z") });
    const before = await readFile(FILE(), "utf8");
    await expect(updateEventOnce(service, created.id, 1, { title: "Agent title" }, { title: "Lantern review" }, async () => { throw new NexusError("CONFLICT", "Changed."); }))
      .rejects.toMatchObject({ code: "CONFLICT" });
    expect(await readFile(FILE(), "utf8")).toBe(before);
    await deleteEvent(service, created.id, 1);
    await expect(updateEventOnce(service, created.id, 1, { title: "Agent title" }, { title: "Lantern review" }, pass)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
