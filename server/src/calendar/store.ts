// Calendar events in `.nexus/calendar.json` (wireframe features, Requirement 4). Every write
// goes through WorkspaceService.updateDataFile, which reads, transforms and writes the file as
// one step under the workspace's write lock, atomically.
//
// Before any write, every row is checked strictly (StoredEvent). If one row fails, or repeats an
// ID, nothing is written and the problems are reported (Requirement 4.4): Nexus never rewrites
// a row it cannot read in full. The calendar still shows what it can read, as reminders do.
import {
  CalendarEvent, StoredCalendarFile, StoredEvent, isTimeZone, localDateOf, serialise,
  type CreateEventRequest, type EventPatch, type EventView, type EventsView, type ReminderProblem,
} from "@nexus/schema";
import { NexusError } from "../errors";
import { newId, type WorkspaceService } from "../workspace/service";

const FILE = ".nexus/calendar.json";

/** What the calendar file holds, read for showing and for writing. */
export interface CalendarRead {
  /** Rows the calendar can show: every row that the reminder reader accepts, first ID wins. */
  events: EventView[];
  problems: ReminderProblem[];
  /** Every row, strictly checked, or null when any row (or the file) fails: then nothing may be written. */
  rows: StoredEvent[] | null;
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
  const rows: StoredEvent[] = [];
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
      rows.push(strict.data);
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
  const events = read.events.filter((e) => {
    if (!range?.from && !range?.to) return true;
    const { first, last } = eventDays(e, timeZone);
    return (!range.to || first <= range.to) && (!range.from || last >= range.from);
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

/** All-day first, then by start; ties by title and ID, so the order is stable. */
function compareEvents(a: EventView, b: EventView): number {
  const key = (e: EventView) => ("date" in e.start ? `${e.start.date}T00:00:00.000Z~0` : `${e.start.dateTime}~1`);
  return key(a).localeCompare(key(b)) || a.title.localeCompare(b.title, "en-GB") || a.id.localeCompare(b.id);
}

function refuseInvalid(read: CalendarRead): NexusError {
  return new NexusError("INVALID_DATA", "Nexus will not change .nexus/calendar.json until the problems in it are fixed. Nexus has not changed the file.", { file: FILE, problems: read.problems });
}

/** The next text of the file: rows in their stored order, in the schema's key order. */
const write = (rows: StoredEvent[]) => serialise(StoredCalendarFile, { schemaVersion: 1, events: rows });

/** Checks a linked note's path and that the note exists; returns its normalised form. */
async function checkNote(service: WorkspaceService, notePath: string | null | undefined): Promise<string | null | undefined> {
  if (notePath === undefined || notePath === null) return notePath;
  const { rel } = service.notePath(notePath);
  if (!(await service.readNoteRaw(rel))) throw new NexusError("VALIDATION", `The linked note does not exist: ${rel.slice(0, 200)}`);
  return rel;
}

/** A row with its optional fields set or removed, so no `undefined` reaches the serialiser. */
function row(base: StoredEvent, changes: { title?: string; start?: StoredEvent["start"]; end?: StoredEvent["end"]; reminder?: boolean; notePath?: string | null }): StoredEvent {
  const next: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(changes)) {
    if (v === undefined) continue;
    if (k === "notePath" && v === null) delete next.notePath;
    else next[k] = v;
  }
  // The merged row is checked as a whole: a new start may come after the stored end.
  const parsed = StoredEvent.safeParse(next);
  if (!parsed.success) {
    throw new NexusError("VALIDATION", "The event was not valid.", parsed.error.issues.slice(0, 5).map((i) => ({ path: i.path.join("."), message: i.message })));
  }
  return parsed.data;
}

/** The current events file, for a write. Refuses when any row fails the strict check. */
function rowsFor(current: string | null): StoredEvent[] {
  const read = readStore(current);
  if (!read.rows) throw refuseInvalid(read);
  return read.rows;
}

export async function readEvents(service: WorkspaceService): Promise<CalendarRead> {
  return readStore(await service.readDataFile("calendar.json"));
}

export async function getEvent(service: WorkspaceService, id: string): Promise<EventView> {
  const found = (await readEvents(service)).events.find((e) => e.id === id);
  if (!found) throw new NexusError("NOT_FOUND", "This event no longer exists.");
  return found;
}

/** Runs one write and returns the row it produced (the transform runs once, under the write lock). */
async function writeOne(service: WorkspaceService, make: (rows: StoredEvent[]) => { rows: StoredEvent[]; result: StoredEvent | null }): Promise<StoredEvent | null> {
  const out: { result: StoredEvent | null } = { result: null };
  await service.updateDataFile("calendar.json", (current) => {
    const next = make(rowsFor(current));
    out.result = next.result;
    return write(next.rows);
  });
  return out.result;
}

export async function createEvent(service: WorkspaceService, input: CreateEventRequest): Promise<EventView> {
  const notePath = await checkNote(service, input.notePath);
  const created = await writeOne(service, (rows) => {
    const at = new Date().toISOString();
    const result = row({ id: newId("evt"), title: input.title, start: input.start, createdAt: at, updatedAt: at, revision: 1 },
      { end: input.end ?? null, reminder: input.reminder ?? true, notePath: notePath ?? null });
    return { rows: [...rows, result], result };
  });
  return toView(created!);
}

function staleError(current: StoredEvent): NexusError {
  return new NexusError("REVISION_MISMATCH", "This event changed since you opened it.", { current: toView(current) });
}

/** The row to change: refused when it has gone, or when it changed since `baseRevision` (409 with the current row). */
function target(rows: StoredEvent[], id: string, baseRevision: number): number {
  const i = rows.findIndex((r) => r.id === id);
  const existing = rows[i];
  if (!existing) throw new NexusError("NOT_FOUND", "This event no longer exists.");
  if ((existing.revision ?? 0) !== baseRevision) throw staleError(existing);
  return i;
}

export async function updateEvent(service: WorkspaceService, id: string, baseRevision: number, patch: EventPatch): Promise<EventView> {
  const notePath = await checkNote(service, patch.notePath);
  const updated = await writeOne(service, (rows) => {
    const i = target(rows, id, baseRevision);
    const existing = rows[i]!;
    const at = new Date().toISOString();
    // A hand-written row (revision 0) gets revision 1 and its times on its first write by Nexus.
    const result = row({ ...existing, createdAt: existing.createdAt ?? at, updatedAt: at, revision: (existing.revision ?? 0) + 1 },
      { title: patch.title, start: patch.start, end: patch.end, reminder: patch.reminder, notePath });
    return { rows: rows.map((r, n) => (n === i ? result : r)), result };
  });
  return toView(updated!);
}

export async function deleteEvent(service: WorkspaceService, id: string, baseRevision: number): Promise<void> {
  await writeOne(service, (rows) => {
    const i = target(rows, id, baseRevision);
    return { rows: rows.filter((_, n) => n !== i), result: null };
  });
}
