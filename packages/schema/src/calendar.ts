// Calendar events (wireframe features, Requirements 4 to 7): the rows Nexus writes in
// `.nexus/calendar.json`, the requests that change them, and what the routes return.
// Documented in docs/data-format.md.
//
// The reminder reader (`CalendarEvent` in reminders.ts) stays tolerant, row by row. This is the
// strict shape that every row must have before Nexus writes the file (Requirement 4.4), so that
// Nexus never rewrites a row it cannot read in full.
import { z } from "zod";
import { isTimeZone, TimeZoneName, type ReminderProblem } from "./reminders";
import { shiftEventDate, WeeklyCount } from "./weekly-events";
import { localDateOf } from "./time";
export { seriesEventId, weeklyEventInstances, WeeklyCount } from "./weekly-events";

const SCHEMA_VERSION = 1 as const; // local copy: index.ts re-exports this module

/** Whether YYYY-MM-DD names a day that exists (no 31 February). */
export function isRealDate(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

const EventInstant = z.iso.datetime({ offset: false, error: "Expected a UTC time such as 2026-12-02T15:00:00.000Z" });
const EventDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected a date as YYYY-MM-DD").refine(isRealDate, "Not a real date");
export const EventId = z.string().regex(/^evt_[0-9A-HJKMNP-TV-Z]{26}$/, "Expected an evt_ ID");
export const EventOccurrenceId = z.string().regex(/^evt_[0-9A-HJKMNP-TV-Z]{26}(?:\.[1-9]\d?)?$/);

/** An all-day start or end: a local date in the workspace zone. An end is the last day, inclusive. */
export const AllDayTime = z.strictObject({ date: EventDate });
/** A timed start or end: a UTC instant and the IANA zone its local time belongs to (DEC-023). */
export const TimedTime = z.strictObject({ dateTime: EventInstant, timeZone: TimeZoneName });
export const EventTime = z.union([AllDayTime, TimedTime]);
export type EventTime = z.infer<typeof EventTime>;

/** A linked note: a workspace-relative path to a `.md` file, with forward slashes. */
const EventNotePath = z.string().min(1).max(512).regex(/\.md$/i, "A linked note is a .md file");
const Title = z.string().trim().min(1, "Give the event a title").max(200, "Use at most 200 characters");
export const EventCategory = z.enum(["meeting", "focus", "milestone", "other"]);
export type EventCategory = z.infer<typeof EventCategory>;
const ProjectId = z.string().regex(/^prj_[0-9A-HJKMNP-TV-Z]{26}$/);
const IssueId = z.string().regex(/^iss_[0-9A-HJKMNP-TV-Z]{26}$/);
const Location = z.string().trim().min(1).max(200);
const Description = z.string().trim().min(1).max(4_000);
export const EVENT_METADATA_FIELDS = ["category", "projectId", "issueId", "location", "description", "repeatCount"] as const;
const metadataPatch = {
  category: EventCategory.nullable().optional(),
  projectId: ProjectId.nullable().optional(),
  issueId: IssueId.nullable().optional(),
  location: Location.nullable().optional(),
  description: Description.nullable().optional(),
  repeatCount: WeeklyCount.nullable().optional(),
};

/** An end has the start's shape and does not come before it. */
function checkSpan(e: { start?: EventTime; end?: EventTime | null; repeatCount?: number | null }, ctx: z.RefinementCtx): void {
  const { start, end } = e;
  if (e.repeatCount) {
    const spans = [start, end].filter((time): time is EventTime => Boolean(time));
    const days = 7 * (e.repeatCount - 1);
    const dates = spans.map((time) => "date" in time ? time.date
      : isTimeZone(time.timeZone) && Number.isFinite(Date.parse(time.dateTime)) ? localDateOf(time.dateTime, time.timeZone) : "");
    if (dates.some((date) => isRealDate(date) && !isRealDate(shiftEventDate(date, days)))) {
      ctx.addIssue({ code: "custom", path: ["repeatCount"], message: "The series ends outside the supported calendar" });
    }
  }
  if (!start || !end) return;
  if ("date" in start !== "date" in end) {
    ctx.addIssue({ code: "custom", path: ["end"], message: "The end must be all-day when the start is, and timed when the start is" });
    return;
  }
  if ("date" in start && "date" in end && end.date < start.date) ctx.addIssue({ code: "custom", path: ["end"], message: "The last day comes before the first" });
  if ("dateTime" in start && "dateTime" in end && Date.parse(end.dateTime) <= Date.parse(start.dateTime)) ctx.addIssue({ code: "custom", path: ["end"], message: "The end must be after the start" });
}

/**
 * One row of `.nexus/calendar.json`, as Nexus writes it. Keys are in this order on disk for the
 * rows Nexus creates or changes; every other row is written back exactly as it was read (R7-7).
 */
export const StoredEvent = z.strictObject({
  id: EventId,
  title: Title,
  start: EventTime,
  /** Absent or null: no end. */
  end: EventTime.nullable().optional(),
  /** false turns this event's reminder off; absent means on. */
  reminder: z.boolean().optional(),
  notePath: EventNotePath.optional(),
  category: EventCategory.optional(),
  projectId: ProjectId.optional(),
  issueId: IssueId.optional(),
  location: Location.optional(),
  description: Description.optional(),
  repeatCount: WeeklyCount.optional(),
  createdAt: EventInstant.optional(),
  updatedAt: EventInstant.optional(),
  /** Increases on every write by Nexus. A hand-written row without one counts as revision 0. */
  revision: z.number().int().positive().optional(),
}).superRefine(checkSpan);
export type StoredEvent = z.infer<typeof StoredEvent>;

/** The whole file's shape. The store checks rows one by one and writes them as `StoredEvent` says. */
export const StoredCalendarFile = z.strictObject({ schemaVersion: z.literal(SCHEMA_VERSION), events: z.array(StoredEvent) });
export type StoredCalendarFile = z.infer<typeof StoredCalendarFile>;

const fields = {
  title: Title,
  start: EventTime,
  end: EventTime.nullable().optional(),
  reminder: z.boolean().optional(),
  /** null or absent: no linked note. */
  notePath: EventNotePath.nullable().optional(),
  ...metadataPatch,
};

/** `POST /api/v1/events`. */
export const CreateEventRequest = z.strictObject(fields).superRefine(checkSpan);
export type CreateEventRequest = z.infer<typeof CreateEventRequest>;

/** The fields a `PATCH` changes. `end: null` removes the end and `notePath: null` the link. */
export const EventPatch = z.strictObject({
  title: Title.optional(),
  start: EventTime.optional(),
  end: EventTime.nullable().optional(),
  reminder: z.boolean().optional(),
  notePath: EventNotePath.nullable().optional(),
  ...metadataPatch,
});
export type EventPatch = z.infer<typeof EventPatch>;

/**
 * `PATCH /api/v1/events/:id`: the revision the edit started from, the changes, and each changed
 * field's value when the form opened (`baseValues`, in the same shape as the patch). A text
 * editor can change a row and leave its revision as it was, so a changed field whose stored
 * value is no longer its base is refused even at the same revision (R7-7). A field without a
 * base is checked by the revision only.
 */
export const UpdateEventRequest = z.strictObject({ baseRevision: z.number().int().min(0), patch: EventPatch, baseValues: EventPatch.optional() });

/** A stored event as the routes return it: `revision` is 0 for a row Nexus has not written yet. */
export type EventView = Omit<StoredEvent, "revision"> & { revision: number };

/** `GET /api/v1/calendar/events`. `writable` is false while any row fails the strict check. */
export interface EventsView {
  events: EventView[];
  /** Rows (or the whole file) that Nexus cannot read in full, each named with its file and record. */
  problems: ReminderProblem[];
  writable: boolean;
}

/** One reminder that will fire in the next few days, from accepted values only. */
export interface UpcomingReminder {
  kind: "issue" | "event";
  targetId: string;
  /** The issue key (NEX-1), or the month of an event's start (2026-12), for opening it. */
  targetKey: string;
  title: string;
  detail: string;
  /** When the reminder fires (UTC). */
  at: string;
  /** The accepted due date or event start that the reminder is computed from. */
  due: EventTime;
  /** The issue's date has a change awaiting review: the reminder stays on the accepted date. */
  pendingChange: boolean;
}

/** `GET /api/v1/reminders/upcoming?days=7`, soonest first. */
export interface UpcomingView { upcoming: UpcomingReminder[] }
