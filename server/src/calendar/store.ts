// Calendar events in `.nexus/calendar.json` (wireframe features, Requirement 4). Every write
// goes through WorkspaceService.updateDataFile, which reads, transforms and writes the file as
// one step under the workspace's write lock, atomically.
//
// Before any write, every row is checked strictly (StoredEvent). If one row fails, or repeats an
// ID, nothing is written and the problems are reported (Requirement 4.4): Nexus never rewrites
// a row it cannot read in full. The calendar still shows what it can read, as reminders do.
//
// A write changes only the row it is about. Every other row goes back exactly as it was read,
// and an edited row keeps the values of the fields the edit did not name: the strict check
// trims a title, and a hand-written "  Venue access  " must not change because another event
// was saved (R7-7).
import {
  CalendarEvent, EVENT_METADATA_FIELDS, StoredEvent, isTimeZone, localDateOf, seriesEventId, weeklyEventInstances,
  type CreateEventRequest, type EventPatch, type EventView, type EventsView, type ReminderProblem,
} from "@nexus/schema";
import { NexusError } from "../errors";
import { sameValue } from "../util/json";
import { newId, type WorkspaceService } from "../workspace/service";

const FILE = ".nexus/calendar.json";

/** One strictly checked row: its parsed value, and the JSON value it was read from (or will be written as). */
export interface StoredRow { value: StoredEvent; raw: Record<string, unknown> }

/** What the calendar file holds, read for showing and for writing. */
export interface CalendarRead {
  /** Rows the calendar can show: every row that the reminder reader accepts, first ID wins. */
  events: EventView[];
  problems: ReminderProblem[];
  /** Every row, strictly checked, or null when any row (or the file) fails: then nothing may be written. */
  rows: StoredRow[] | null;
}

interface ZodIssueLike { code: string; path: PropertyKey[]; message: string; keys?: string[]; errors?: ZodIssueLike[][] }

/** One plain sentence for the first thing wrong with a row. */
function describe(row: unknown, issues: ZodIssueLike[]): string {
  const r = row as { start?: { timeZone?: unknown }; end?: { timeZone?: unknown } } | null;
  for (const part of ["start", "end"] as const) {
    const zone = r?.[part]?.timeZone;
    if (typeof zone === "string" && !isTimeZone(zone)) return `Nexus does not recognise the time zone "${zone.slice(0, 64)}" in its ${part}`;
  }
  let first = issues[0];
  // A start or end that matches neither shape: report the branch it was meant to be.
  while (first?.code === "invalid_union" && first.errors?.length) {
    const value = (row as Record<string, unknown> | null)?.[String(first.path[0])] as Record<string, unknown> | undefined;
    const branch = first.errors[value && typeof value === "object" && "dateTime" in value ? 1 : 0] ?? first.errors[0]!;
    const inner = branch[0];
    if (!inner) break;
    first = { ...inner, path: [...first.path, ...inner.path] };
  }
  if (!first) return "It is not a valid event";
  if (first.code === "unrecognized_keys") return `It has a field Nexus does not know (${(first.keys ?? []).slice(0, 3).map((k) => `"${k.slice(0, 40)}"`).join(", ")})`;
  const where = first.path.map(String).join(".") || "event";
  if (first.code === "invalid_type") return `It is not a valid event (${where} is ${/received undefined/.test(first.message) ? "missing" : "the wrong type"})`;
  return `It is not a valid event (${where}: ${first.message.replace(/^Invalid input/, "not a recognised value")})`;
}

/** A stored row as the routes return it. */
export const toView = (e: StoredEvent | CalendarEvent): EventView => ({ ...e, revision: (e as StoredEvent).revision ?? 0 });

/**
 * Reads the calendar file's text (null when it does not exist). A missing file has no events
 * and may be written. A file that is not JSON, or whose outer shape is wrong, shows nothing
 * and may not be written.
 */
export function readStore(raw: string | null): CalendarRead {
  if (raw === null) return { events: [], problems: [], rows: [] };
  const whole = (message: string): CalendarRead => ({ events: [], problems: [{ file: FILE, record: null, message }], rows: null });
  let value: unknown;
  try { value = JSON.parse(raw); } catch {
    return whole(raw.trim() ? "The calendar file is not valid JSON, so Nexus shows no events from it." : "The calendar file is empty, so Nexus shows no events from it.");
  }
  const shape = value as { schemaVersion?: unknown; events?: unknown } | null;
  if (!shape || typeof shape !== "object" || Array.isArray(shape)) return whole("The calendar file is not in the format Nexus expects, so Nexus shows no events from it.");
  if (typeof shape.schemaVersion === "number" && shape.schemaVersion > 1) return whole("The calendar file was written by a newer version of Nexus, so this version will not change it.");
  if (shape.schemaVersion !== 1 || !Array.isArray(shape.events)) return whole("The calendar file is not in the format Nexus expects, so Nexus shows no events from it.");
  const problems: ReminderProblem[] = [];
  let strictOk = true;
  const extra = Object.keys(shape).filter((k) => k !== "schemaVersion" && k !== "events");
  if (extra.length) {
    strictOk = false;
    problems.push({ file: FILE, record: null, message: `The calendar file has a field Nexus does not know (${extra.slice(0, 3).map((k) => `"${k.slice(0, 40)}"`).join(", ")}).` });
  }
  const events: EventView[] = [];
  const rows: StoredRow[] = [];
  const seen = new Set<string>();
  shape.events.forEach((row: unknown, i) => {
    const id = typeof (row as { id?: unknown } | null)?.id === "string" ? String((row as { id: string }).id).slice(0, 40) : null;
    const record = id ?? `event ${i + 1}`;
    const strict = StoredEvent.safeParse(row);
    if (strict.success) {
      if (seen.has(strict.data.id)) {
        strictOk = false;
        problems.push({ file: FILE, record, message: "Another event earlier in the file has the same ID, so only the first is shown." });
        return;
      }
      seen.add(strict.data.id);
      // A row that passed the strict check is a plain object (StoredEvent is a strict object).
      rows.push({ value: strict.data, raw: row as Record<string, unknown> });
      events.push(toView(strict.data));
      return;
    }
    strictOk = false;
    // Shown if the reminder reader accepts it, so the calendar and reminders agree on what exists.
    const loose = CalendarEvent.safeParse(row);
    if (loose.success && !seen.has(loose.data.id)) {
      seen.add(loose.data.id);
      const revision = (row as { revision?: unknown }).revision;
      events.push({ ...loose.data, revision: typeof revision === "number" && Number.isInteger(revision) && revision > 0 ? revision : 0 });
    }
    problems.push({ file: FILE, record, message: `${describe(row, strict.error.issues as ZodIssueLike[])}.` });
  });
  return { events, problems, rows: strictOk ? rows : null };
}

/** What the routes return for a read. `from` and `to` (YYYY-MM-DD, inclusive) keep the events that overlap them. */
export function eventsView(read: CalendarRead, timeZone: string, range?: { from?: string; to?: string }): EventsView {
  const events = (range?.from || range?.to ? read.events.flatMap(weeklyEventInstances) : read.events).filter((e) => {
    if (!range?.from && !range?.to) return true;
    const { first, last } = eventDays(e, timeZone);
    return (!range?.to || first <= range.to) && (!range?.from || last >= range.from);
  }).sort(compareEvents);
  return { events, problems: read.problems, writable: read.rows !== null };
}

/**
 * The first and last local day an event covers in the workspace zone. An all-day event covers
 * its start to its end date; a timed event is shown on its start day only.
 */
export function eventDays(e: Pick<EventView, "start" | "end">, timeZone: string): { first: string; last: string } {
  if ("date" in e.start) {
    const end = e.end && "date" in e.end ? e.end.date : e.start.date;
    return { first: e.start.date, last: end < e.start.date ? e.start.date : end };
  }
  const day = isTimeZone(timeZone) ? localDateOf(e.start.dateTime, timeZone) : e.start.dateTime.slice(0, 10);
  return { first: day, last: day };
}

/**
 * When an event starts, in milliseconds: an all-day event at UTC midnight of its date, as
 * before. Compared as numbers, so that 15:00:00Z comes before 15:00:00.500Z (R7-15).
 */
function startsAt(e: EventView): number {
  if ("dateTime" in e.start) return Date.parse(e.start.dateTime);
  const [y, m, d] = e.start.date.split("-").map(Number);
  return Date.UTC(y!, m! - 1, d!);
}

/** By start; all-day before timed at the same instant; ties by title and ID, so the order is stable. */
function compareEvents(a: EventView, b: EventView): number {
  return startsAt(a) - startsAt(b) || Number("dateTime" in a.start) - Number("dateTime" in b.start)
    || a.title.localeCompare(b.title, "en-GB") || a.id.localeCompare(b.id);
}

function refuseInvalid(read: CalendarRead): NexusError {
  return new NexusError("INVALID_DATA", "Nexus will not change .nexus/calendar.json until the problems in it are fixed. Nexus has not changed the file.", { file: FILE, problems: read.problems });
}

/** The next text of the file: rows in their stored order, each as its JSON value. */
const write = (rows: StoredRow[]) => `${JSON.stringify({ schemaVersion: 1, events: rows.map((r) => r.raw) }, null, 2)}\n`;

/** The schema's key order, for the rows Nexus creates or changes. */
const FIELDS = ["title", "start", "end", "reminder", "notePath", ...EVENT_METADATA_FIELDS] as const;
const KEYS = ["id", ...FIELDS, "createdAt", "updatedAt", "revision"] as const;
type Field = (typeof FIELDS)[number];
const clearedFields = new Set<string>(["notePath", ...EVENT_METADATA_FIELDS]);

function checkLinks(service: WorkspaceService, { projectId, issueId }: EventPatch): void {
  if (projectId && !service.listProjects().some((project) => project.id === projectId)) {
    throw new NexusError("VALIDATION", "The linked project does not exist in this workspace.");
  }
  if (issueId && !service.listIssues().some((issue) => issue.id === issueId)) {
    throw new NexusError("VALIDATION", "The linked issue does not exist in this workspace.");
  }
}

/** Checks a linked note's path and that the note exists; returns its normalised form. */
async function checkNote(service: WorkspaceService, notePath: string | null | undefined): Promise<string | null | undefined> {
  if (notePath === undefined || notePath === null) return notePath;
  const { rel } = service.notePath(notePath);
  if (!(await service.readNoteRaw(rel))) throw new NexusError("VALIDATION", `The linked note does not exist: ${rel.slice(0, 200)}`);
  return rel;
}

/**
 * A row with the named fields set (`notePath: null` removes the link), checked as a whole: a new
 * start may come after the stored end. The named fields are written as checked; every field the
 * change does not name keeps the JSON value it was read with. Keys follow the schema's order,
 * and no `undefined` reaches the file.
 */
function row(from: Record<string, unknown>, changes: Partial<Record<(typeof KEYS)[number], unknown>>): StoredRow {
  const next: Record<string, unknown> = { ...from };
  const named = new Set<string>();
  for (const [k, v] of Object.entries(changes)) {
    if (v === undefined) continue;
    named.add(k);
    if (v === null && clearedFields.has(k)) delete next[k];
    else next[k] = v;
  }
  const parsed = StoredEvent.safeParse(next);
  if (!parsed.success) {
    throw new NexusError("VALIDATION", "The event was not valid.", parsed.error.issues.slice(0, 5).map((i) => ({ path: i.path.join("."), message: i.message })));
  }
  const checked = parsed.data as Record<string, unknown>;
  const raw: Record<string, unknown> = {};
  for (const k of KEYS) if (next[k] !== undefined) raw[k] = named.has(k) ? checked[k] : next[k];
  return { value: parsed.data, raw };
}

/** An event time with its instant in one spelling, so that "…43Z" equals "…43.000Z". */
const sameTime = (t: unknown): unknown => (t && typeof t === "object" && "dateTime" in t && typeof t.dateTime === "string" && !Number.isNaN(Date.parse(t.dateTime))
  ? { ...t, dateTime: new Date(Date.parse(t.dateTime)).toISOString() } : t);

/** What a field means, so that an absent value equals its default: no end, the reminder on, no note. */
function meaning(f: Field, value: unknown): unknown {
  if (f === "end") return sameTime(value ?? null);
  if (f === "start") return sameTime(value);
  if (f === "reminder") return value !== false;
  if (clearedFields.has(f)) return value ?? null;
  return value;
}

/**
 * The changed fields whose stored value is neither the value the form opened with nor already
 * the new value (as for issues, DEC-015). Checked at the same revision too, because a text
 * editor can change a row and leave its revision as it was (R7-7). A field without a base is
 * left to the revision check.
 */
function conflictingFields(existing: StoredEvent, patch: EventPatch, baseValues: EventPatch | undefined): Field[] {
  if (!baseValues) return [];
  return FIELDS.filter((f) => {
    if (patch[f] === undefined || baseValues[f] === undefined) return false;
    const now = meaning(f, existing[f]);
    return !sameValue(now, meaning(f, baseValues[f])) && !sameValue(now, meaning(f, patch[f]));
  });
}

/** The current events file, for a write. Refuses when any row fails the strict check. */
function rowsFor(current: string | null): StoredRow[] {
  const read = readStore(current);
  if (!read.rows) throw refuseInvalid(read);
  return read.rows;
}

export async function readEvents(service: WorkspaceService): Promise<CalendarRead> {
  return readStore(await service.readDataFile("calendar.json"));
}

export async function getEvent(service: WorkspaceService, id: string): Promise<EventView> {
  const root = (await readEvents(service)).events.find((e) => e.id === seriesEventId(id));
  const found = root && (root.id === id ? root : weeklyEventInstances(root).find((event) => event.id === id));
  if (!found) throw new NexusError("NOT_FOUND", "This event no longer exists.");
  return found;
}

/** Runs one write and returns the row it produced (the transform runs once, under the write lock). */
async function writeOne(service: WorkspaceService, make: (rows: StoredRow[]) => { rows: StoredRow[]; result: StoredRow | null }): Promise<StoredEvent | null> {
  const out: { result: StoredRow | null } = { result: null };
  await service.updateDataFile("calendar.json", (current) => {
    const next = make(rowsFor(current));
    out.result = next.result;
    return write(next.rows);
  });
  return out.result?.value ?? null;
}

export async function createEvent(service: WorkspaceService, input: CreateEventRequest): Promise<EventView> {
  const notePath = await checkNote(service, input.notePath);
  const created = await writeOne(service, (rows) => {
    checkLinks(service, input);
    const at = new Date().toISOString();
    const result = row({}, { ...input, id: newId("evt"), end: input.end ?? null, reminder: input.reminder ?? true,
      notePath: notePath ?? null, createdAt: at, updatedAt: at, revision: 1 });
    return { rows: [...rows, result], result };
  });
  return toView(created!);
}

export function eventMatchesDraft(event: EventView, input: CreateEventRequest): boolean {
  return FIELDS.every(field => sameValue(meaning(field, event[field]), meaning(field, input[field])));
}

/** An approved event reserves its ID before the write. Recovery can recognise that exact row. */
export async function createEventOnce(service: WorkspaceService, id: string, input: CreateEventRequest, guard: () => Promise<void>): Promise<EventView> {
  const notePath = await checkNote(service, input.notePath);
  let result: EventView | undefined;
  await service.updateDataFile("calendar.json", async current => {
    await guard();
    const rows = rowsFor(current);
    const existing = rows.find(candidate => candidate.value.id === id);
    if (existing) {
      result = toView(existing.value);
      if (!eventMatchesDraft(result, input)) throw new NexusError("CONFLICT", "The event reserved for this preview has changed.");
      return null;
    }
    checkLinks(service, input);
    const at = new Date().toISOString();
    const added = row({}, { ...input, id, end: input.end ?? null, reminder: input.reminder ?? true, notePath: notePath ?? null, createdAt: at, updatedAt: at, revision: 1 });
    result = toView(added.value);
    return write([...rows, added]);
  });
  return result!;
}

function staleError(current: StoredEvent, fields?: Field[]): NexusError {
  return new NexusError("REVISION_MISMATCH", "This event changed since you opened it.", { current: toView(current), ...(fields ? { conflictingFields: fields } : {}) });
}

/** The row to change: refused when it has gone, or when it changed since `baseRevision` (409 with the current row). */
function target(rows: StoredRow[], id: string, baseRevision: number): number {
  const i = rows.findIndex((r) => r.value.id === id);
  const existing = rows[i];
  if (!existing) throw new NexusError("NOT_FOUND", "This event no longer exists.");
  if ((existing.value.revision ?? 0) !== baseRevision) throw staleError(existing.value);
  return i;
}

/**
 * Changes the fields `patch` names, and no other. With `baseValues` (each changed field's value
 * when the form opened), a field whose stored value has moved on is refused with the current
 * event, even at the same revision (R7-7).
 */
export async function updateEvent(service: WorkspaceService, id: string, baseRevision: number, patch: EventPatch, baseValues?: EventPatch): Promise<EventView> {
  const notePath = await checkNote(service, patch.notePath);
  const changes: EventPatch = { ...patch, ...(notePath !== undefined ? { notePath } : {}) };
  const updated = await writeOne(service, (rows) => {
    checkLinks(service, changes);
    const i = target(rows, id, baseRevision);
    const existing = rows[i]!;
    const fields = conflictingFields(existing.value, changes, baseValues);
    if (fields.length) throw staleError(existing.value, fields);
    const at = new Date().toISOString();
    // A hand-written row (revision 0) gets revision 1 and its times on its first write by Nexus.
    const result = row(existing.raw, { ...changes, createdAt: existing.value.createdAt ?? at, updatedAt: at, revision: (existing.value.revision ?? 0) + 1 });
    return { rows: rows.map((r, n) => (n === i ? result : r)), result };
  });
  return toView(updated!);
}

/**
 * An approved agent change to one event (DEC-113), checked as a form's edit is: refused when the
 * event has gone, moved past `baseRevision`, or had a changed field edited since the agent read
 * it. `guard` runs under the write lock, just before the write. Only titles and times change, so
 * no links are checked.
 */
export async function updateEventOnce(service: WorkspaceService, id: string, baseRevision: number, patch: EventPatch, baseValues: EventPatch, guard: () => Promise<void>): Promise<EventView> {
  let result: EventView | undefined;
  await service.updateDataFile("calendar.json", async (current) => {
    await guard();
    const rows = rowsFor(current);
    const i = target(rows, id, baseRevision);
    const existing = rows[i]!;
    const fields = conflictingFields(existing.value, patch, baseValues);
    if (fields.length) throw staleError(existing.value, fields);
    const at = new Date().toISOString();
    const changed = row(existing.raw, { ...patch, createdAt: existing.value.createdAt ?? at, updatedAt: at, revision: (existing.value.revision ?? 0) + 1 });
    result = toView(changed.value);
    return write(rows.map((r, n) => (n === i ? changed : r)));
  });
  return result!;
}

/** Whether an event holds the fields an approved change wrote. */
export function eventHasChange(event: EventView, patch: EventPatch): boolean {
  return FIELDS.every((field) => patch[field] === undefined || sameValue(meaning(field, event[field]), meaning(field, patch[field])));
}

/**
 * The file's next text with rows added and rows taken away by ID, as one write, for the sample
 * data (DEC-145). Every other row is written back exactly as it was read. Refuses, as every write
 * does, while any row fails the strict check. Returns null when nothing would change.
 */
export function calendarWithRows(current: string | null, add: readonly StoredEvent[], removeIds: ReadonlySet<string>): string | null {
  const rows = rowsFor(current);
  const kept = rows.filter((r) => !removeIds.has(r.value.id));
  if (!add.length && kept.length === rows.length) return null;
  const known = new Set(kept.map((r) => r.value.id));
  const added = add.map((e) => {
    if (known.has(e.id)) throw new NexusError("CONFLICT", "An event with that ID is already in the calendar.");
    return row({}, { ...e, end: e.end ?? null });
  });
  return write([...kept, ...added]);
}

export async function deleteEvent(service: WorkspaceService, id: string, baseRevision: number): Promise<void> {
  await writeOne(service, (rows) => {
    const i = target(rows, id, baseRevision);
    return { rows: rows.filter((_, n) => n !== i), result: null };
  });
}
