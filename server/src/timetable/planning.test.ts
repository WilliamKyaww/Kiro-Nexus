// Settings' Timetable (DEC-144): block types, the built-in kinds' names and colours, and term dates,
// written in `.nexus/timetable.json` beside the entries. And the profile's preferences (DEC-143).
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CreateTimetableEntry, DEFAULT_PREFERENCES } from "@nexus/schema";
import { WorkspaceService, copySampleWorkspace } from "../workspace/service";
import { readPreferences, updatePreferences } from "../preferences";
import { createEntry, createTerm, createType, deleteTerm, deleteType, timetableView, updateEntry, updateKindStyle, updateTerm, updateType } from ".";

let base: string;
let ws: string;
let service: WorkspaceService;
let n = 0;
const onDisk = async () => JSON.parse(await readFile(join(ws, ".nexus", "timetable.json"), "utf8"));
const entry = (fields: Record<string, unknown> = {}) => CreateTimetableEntry.parse({ title: "Fictional class", kind: "lecture", weekday: 2, start: "10:00", end: "11:00", ...fields });

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), "nexus-plan-"));
  ws = await copySampleWorkspace(join(process.cwd(), "samples", "meeting-workspace"), join(base, "ws"));
  service = await WorkspaceService.open(ws, { lock: { pid: process.pid, instanceId: `plan-${++n}`, port: null, startedAt: new Date().toISOString() } });
});
afterEach(async () => { await service.close(); await rm(base, { recursive: true, force: true }); });

describe("block types", () => {
  it("leaves the file as before until one is used", async () => {
    await createEntry(service, entry());
    const file = await onDisk();
    expect(Object.keys(file).sort()).toEqual(["entries", "modules", "schemaVersion"]);
    expect(file.entries.every((e: Record<string, unknown>) => !("typeId" in e) && !("weeks" in e))).toBe(true);
  });

  it("stores an entry of an own type as the kind its category counts as, and follows a new category", async () => {
    const exam = await createType(service, { label: "Exam", hue: "rose", category: "classes" });
    const created = await createEntry(service, entry({ kind: "other", typeId: exam.id }));
    expect(created).toMatchObject({ kind: "lecture", typeId: exam.id });
    await updateType(service, exam.id, { category: "work" });
    expect((await timetableView(service)).entries.find((e) => e.id === created.id)).toMatchObject({ kind: "work", typeId: exam.id, revision: 1 });
    await expect(createType(service, { label: "exam", hue: "teal", category: "other" })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(createType(service, { label: "Lecture", hue: "teal", category: "other" })).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("choosing a built-in kind clears the own type, and deleting the type keeps its blocks", async () => {
    const exam = await createType(service, { label: "Exam", hue: "rose", category: "classes" });
    const a = await createEntry(service, entry({ typeId: exam.id }));
    const b = await createEntry(service, entry({ typeId: exam.id, title: "Another" }));
    const changed = await updateEntry(service, a.id, { baseRevision: 0, patch: { kind: "seminar" } });
    expect(changed.kind).toBe("seminar");
    expect(changed.typeId).toBeUndefined();
    await deleteType(service, exam.id);
    const view = await timetableView(service);
    expect(view.types).toEqual([]);
    expect(view.entries.find((e) => e.id === b.id)).toMatchObject({ kind: "lecture", title: "Another" });
    expect(view.entries.find((e) => e.id === b.id)!.typeId).toBeUndefined();
    await expect(createEntry(service, entry({ typeId: exam.id }))).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("renames and recolours a built-in kind, and null puts the built-in one back", async () => {
    await updateKindStyle(service, "lecture", { label: "Talk", hue: "gold" });
    expect((await timetableView(service)).kinds.lecture).toEqual({ label: "Talk", hue: "gold" });
    await updateKindStyle(service, "lecture", { label: null, hue: null });
    expect((await timetableView(service)).kinds).toEqual({});
    expect("kinds" in (await onDisk())).toBe(false);
  });
});

describe("term dates", () => {
  it("adds, changes and deletes a term, and refuses one whose dates do not fit", async () => {
    const term = await createTerm(service, { name: "Semester 1", start: "2026-09-28", end: "2027-02-05", breakStart: "2026-12-21", breakEnd: "2027-01-10" });
    expect((await timetableView(service)).terms).toEqual([term]);
    await expect(updateTerm(service, term.id, { breakEnd: "2026-12-01" })).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(createTerm(service, { name: "Bad", start: "2026-09-28", end: "2026-09-01", breakStart: null, breakEnd: null })).rejects.toMatchObject({ code: "VALIDATION" });
    const renamed = await updateTerm(service, term.id, { name: "Autumn" });
    expect(renamed.name).toBe("Autumn");
    await deleteTerm(service, term.id);
    expect("terms" in (await onDisk())).toBe(false);
  });

  it("keeps an entry's teaching weeks", async () => {
    const created = await createEntry(service, entry({ weeks: [1, 3, 5] }));
    expect(created.weeks).toEqual([1, 3, 5]);
    const cleared = await updateEntry(service, created.id, { baseRevision: 0, patch: { weeks: null } });
    expect(cleared.weeks).toBeUndefined();
  });
});

describe("the profile's preferences", () => {
  it("start as the defaults, keep what was changed and refuse hours out of order", async () => {
    const profile = join(base, "profile");
    expect(await readPreferences(profile)).toEqual(DEFAULT_PREFERENCES);
    await updatePreferences(profile, { weekStart: "sunday", timetable: { weekends: false } });
    await updatePreferences(profile, { clock: "12h" });
    const read = await readPreferences(profile);
    expect(read).toMatchObject({ weekStart: "sunday", clock: "12h", timetable: { ...DEFAULT_PREFERENCES.timetable, weekends: false } });
    await expect(updatePreferences(profile, { calendar: { dayStart: 20, dayEnd: 9 } })).rejects.toMatchObject({ code: "VALIDATION" });
    expect((await readPreferences(profile)).calendar).toEqual(DEFAULT_PREFERENCES.calendar);
  });
});
