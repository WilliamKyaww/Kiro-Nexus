// Calendar events in the UI (wireframe features, Requirements 4 and 5): where an event is shown,
// how its time reads, the event form's rules and the agenda's order. Plain functions, free of
// React, so that they can be unit-tested. Days are placed in the workspace zone, and a timed
// event's own time is read in its own zone (DEC-023).
import {
  EVENT_METADATA_FIELDS, isRealDate, localDateOf, localTimeOf, WeeklyCount, zonedTimeToUtc, zonedTimeToUtcChecked,
  type CreateEventRequest, type Due, type EventPatch, type EventTime, type EventView,
} from "@nexus/schema";
import type { EventCategory } from "@nexus/schema";
import { dueDayLabel } from "../issues/dueEdit";

/**
 * How many days the agenda lists an event on, counted from the first day it shows the event.
 * Only a hand-written event can run longer; its last entry says until when it runs.
 */
export const AGENDA_SPAN_DAYS = 366;

export const eventCategoryLabel: Record<EventCategory, string> = {
  meeting: "Meeting", focus: "Focus time", milestone: "Milestone", other: "Other",
};

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + n)).toISOString().slice(0, 10);
}

/** Whole days from one local date to another (YYYY-MM-DD, calendar arithmetic). */
export function daysBetween(from: string, to: string): number {
  const at = (date: string) => { const [y, m, d] = date.split("-").map(Number); return Date.UTC(y!, m! - 1, d!); };
  return Math.round((at(to) - at(from)) / 86_400_000);
}

/** The first local day an event covers, in the workspace zone. */
export function firstDay(e: Pick<EventView, "start">, timeZone: string): string {
  return "dateTime" in e.start ? localDateOf(e.start.dateTime, timeZone) : e.start.date;
}

/** The last local day an event covers, in the workspace zone. A timed event covers its start day only. */
export function lastDay(e: Pick<EventView, "start" | "end">, timeZone: string): string {
  if ("dateTime" in e.start) return localDateOf(e.start.dateTime, timeZone);
  return e.end && "date" in e.end && e.end.date > e.start.date ? e.end.date : e.start.date;
}

/**
 * The local days from `from` to `to` (inclusive) on which an event is shown, in the workspace
 * zone: an all-day event on each day from its start to its end, a timed one on its start day.
 * Only the days inside the window are counted, so a long event shows in every month it covers
 * (R7-15).
 */
export function eventDays(e: Pick<EventView, "start" | "end">, timeZone: string, from: string, to: string): string[] {
  const lo = firstDay(e, timeZone) > from ? firstDay(e, timeZone) : from;
  const hi = lastDay(e, timeZone) < to ? lastDay(e, timeZone) : to;
  const days: string[] = [];
  for (let d = lo; d <= hi; d = addDays(d, 1)) days.push(d);
  return days;
}

/** A timed event's start in the workspace zone ("15:00"), or null for an all-day event. */
export function eventClock(e: Pick<EventView, "start">, timeZone: string): string | null {
  return "dateTime" in e.start ? localTimeOf(e.start.dateTime, timeZone) : null;
}

/** When an event happens, in words: its own zone first, and the workspace's time when they differ. */
export function describeWhen(e: Pick<EventView, "start" | "end">, timeZone: string): string {
  const { start, end } = e;
  if ("date" in start) {
    const last = end && "date" in end && end.date > start.date ? end.date : null;
    return last ? `All day, ${dueDayLabel(start.date)} to ${dueDayLabel(last)}` : `All day, ${dueDayLabel(start.date)}`;
  }
  const zone = start.timeZone;
  const day = localDateOf(start.dateTime, zone);
  const from = localTimeOf(start.dateTime, zone);
  let text = `${dueDayLabel(day)}, ${from}`;
  if (end && "dateTime" in end) {
    const endDay = localDateOf(end.dateTime, zone);
    text += endDay === day ? ` to ${localTimeOf(end.dateTime, zone)}` : ` to ${dueDayLabel(endDay)}, ${localTimeOf(end.dateTime, zone)}`;
  }
  text += ` (${zone})`;
  if (zone !== timeZone && localTimeOf(start.dateTime, timeZone) !== from) {
    text += `; ${dueDayLabel(localDateOf(start.dateTime, timeZone))}, ${localTimeOf(start.dateTime, timeZone)} here`;
  }
  return text;
}

/** A note's name for showing: its file name without `.md`. */
export const noteName = (path: string) => (path.split("/").pop() ?? path).replace(/\.md$/i, "");

// ---------------- The event form ----------------

/** What the event form holds, as the user typed it. */
export interface EventForm {
  title: string;
  allDay: boolean;
  /** The day, or the first day of an all-day event. */
  date: string;
  /** HH:MM, timed events only. */
  start: string;
  /** The last day (all-day) or the end time (timed); empty for none. */
  end: string;
  /** Empty for no linked note. */
  notePath: string;
  reminder: boolean;
  category?: EventCategory;
  projectId?: string;
  issueId?: string;
  location?: string;
  description?: string;
  repeatCount?: number;
}

/** The zone a timed event's times are typed in: its own, or the workspace's for a new one. */
export const formZone = (e: EventView | null, workspaceTimeZone: string) => (e && "dateTime" in e.start ? e.start.timeZone : workspaceTimeZone);

/** A new timed event's end: Settings' default event length after its start (DEC-143), or none. */
function endAfter(start: string | undefined, length: number | undefined): string {
  if (!start || !length) return "";
  const minutes = Math.min(23 * 60 + 59, Number(start.slice(0, 2)) * 60 + Number(start.slice(3, 5)) + length);
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

export function formFor(e: EventView | null, defaults: { date: string; start?: string; projectId?: string; issueId?: string; title?: string; length?: number }): EventForm {
  if (!e) return { title: defaults.title ?? "", allDay: !defaults.start, date: defaults.date, start: defaults.start ?? "09:00",
    end: endAfter(defaults.start, defaults.length), notePath: "", reminder: true, projectId: defaults.projectId, issueId: defaults.issueId, category: defaults.issueId ? "focus" : undefined };
  const common = { title: e.title, notePath: e.notePath ?? "", reminder: e.reminder !== false,
    category: e.category, projectId: e.projectId, issueId: e.issueId, location: e.location, description: e.description, repeatCount: e.repeatCount };
  if ("date" in e.start) {
    const end = e.end && "date" in e.end && e.end.date !== e.start.date ? e.end.date : "";
    return { ...common, allDay: true, date: e.start.date, start: "09:00", end };
  }
  const zone = e.start.timeZone;
  const end = e.end && "dateTime" in e.end ? localTimeOf(e.end.dateTime, zone) : "";
  return { ...common, allDay: false, date: localDateOf(e.start.dateTime, zone), start: localTimeOf(e.start.dateTime, zone), end };
}

export type FormField = "title" | "date" | "start" | "end" | "repeatCount";
export type FormResult =
  | { ok: true; body: CreateEventRequest; notices: string[]; endsNextDay: boolean }
  | { ok: false; field: FormField; error: string };

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function gapNotice(time: string, date: string, zone: string, adjustedTo: string | null): string | null {
  return adjustedTo ? `${time} does not exist on ${dueDayLabel(date)} in ${zone}, because the clocks go forward. Nexus will save ${adjustedTo}.` : null;
}

/**
 * The request the form would send. A timed end at or before the start time is on the next day.
 * A time that does not exist on its day (the clocks go forward) moves forward by the gap, and a
 * notice says so before saving (R4-10).
 */
export function requestFromForm(form: EventForm, zone: string): FormResult {
  const title = form.title.trim();
  if (!title) return { ok: false, field: "title", error: "Give the event a title." };
  if (title.length > 200) return { ok: false, field: "title", error: "Use at most 200 characters for the title." };
  if (!isRealDate(form.date)) return { ok: false, field: "date", error: "Choose a date." };
  if (form.repeatCount !== undefined && !WeeklyCount.safeParse(form.repeatCount).success) {
    return { ok: false, field: "repeatCount", error: "Choose 2 to 52 weekly occurrences." };
  }
  const base = { title, reminder: form.reminder, notePath: form.notePath || null,
    ...(form.category ? { category: form.category } : {}),
    ...(form.projectId ? { projectId: form.projectId } : {}),
    ...(form.issueId ? { issueId: form.issueId } : {}),
    ...(form.location?.trim() ? { location: form.location.trim() } : {}),
    ...(form.description?.trim() ? { description: form.description.trim() } : {}),
    ...(form.repeatCount ? { repeatCount: form.repeatCount } : {}),
  };
  if (form.allDay) {
    if (form.end && !isRealDate(form.end)) return { ok: false, field: "end", error: "Choose a last day, or leave it empty." };
    if (form.end && form.end < form.date) return { ok: false, field: "end", error: "The last day must be on or after the date." };
    return { ok: true, body: { ...base, start: { date: form.date }, end: form.end && form.end !== form.date ? { date: form.end } : null }, notices: [], endsNextDay: false };
  }
  if (!TIME.test(form.start)) return { ok: false, field: "start", error: "Choose a start time." };
  if (form.end && !TIME.test(form.end)) return { ok: false, field: "end", error: "Choose an end time, or leave it empty." };
  const notices: string[] = [];
  const s = zonedTimeToUtcChecked(form.date, form.start, zone);
  const sn = gapNotice(form.start, form.date, zone, s.adjustedTo);
  if (sn) notices.push(sn);
  const start = { dateTime: s.instant.toISOString(), timeZone: zone };
  if (!form.end) return { ok: true, body: { ...base, start, end: null }, notices, endsNextDay: false };
  const endsNextDay = form.end <= form.start;
  const endDate = endsNextDay ? addDays(form.date, 1) : form.date;
  const e = zonedTimeToUtcChecked(endDate, form.end, zone);
  const en = gapNotice(form.end, endDate, zone, e.adjustedTo);
  if (en) notices.push(en);
  if (e.instant.getTime() <= s.instant.getTime()) return { ok: false, field: "end", error: "The end must be after the start." };
  return { ok: true, body: { ...base, start, end: { dateTime: e.instant.toISOString(), timeZone: zone } }, notices, endsNextDay };
}

// ---------------- Editing a stored event (R7-6, R7-7) ----------------

export type EditResult =
  | { ok: true; patch: EventPatch; notices: string[]; start: EventTime; end: EventTime | null }
  | { ok: false; field: FormField; error: string };

type Timed = { dateTime: string; timeZone: string };
const isTimed = (t: EventTime | null | undefined): t is Timed => !!t && "dateTime" in t;
const MINUTE = 60_000;

/** The part of an instant the form's HH:MM cannot show (seconds and milliseconds), or 0. */
function remainder(instant: string, date: string, time: string, zone: string): number {
  const r = Date.parse(instant) - zonedTimeToUtc(date, time, zone).getTime();
  return r > 0 && r < MINUTE ? r : 0;
}

/**
 * What saving the form would change in a stored event: only the fields whose controls differ
 * from what the form opened with. An untouched control keeps the stored value exactly, so a
 * rename never moves an event, even one the form cannot show in full (seconds in its times, or
 * a timed event over several days, R7-6). For a timed event:
 * - Date or Start changed: the start is what the form says. When only the date changed, the
 *   start keeps the seconds the form cannot show.
 * - End changed: the end time is on the start's day, or the next day when it is not after the
 *   start time, as for a new event.
 * - End untouched while the start moves: the end keeps its time of day. An event the form
 *   shows in full follows the form's rule for its day, as before; any other keeps its number of
 *   days after the start's day. It is sent only when that moves it.
 * All-day dates are shown exactly, so Date and End are sent as the form shows them.
 */
export function editFromForm(opened: EventView, form: EventForm, zone: string): EditResult {
  const full = requestFromForm(form, zone); // every control is checked, as for a new event
  if (!full.ok) return full;
  const was = formFor(opened, { date: form.date });
  const patch: EventPatch = {};
  if (full.body.title !== opened.title) patch.title = full.body.title;
  if (form.reminder !== was.reminder) patch.reminder = form.reminder;
  if (form.notePath !== was.notePath) patch.notePath = form.notePath || null;
  for (const field of EVENT_METADATA_FIELDS) {
    if ((full.body[field] ?? null) !== (opened[field] ?? null)) Object.assign(patch, { [field]: full.body[field] ?? null });
  }
  const notices: string[] = [];
  let start: EventTime = opened.start;
  let end: EventTime | null = opened.end ?? null;

  if (form.allDay !== was.allDay) {
    start = full.body.start;
    end = full.body.end ?? null;
    patch.start = start;
    patch.end = end;
    notices.push(...full.notices);
  } else if (form.allDay) {
    if (form.date !== was.date) patch.start = start = full.body.start;
    if (form.end !== was.end) patch.end = end = full.body.end ?? null;
    else if (patch.start && !form.end && end) patch.end = end = null; // a one-day event stays one day when it moves
  } else if (isTimed(opened.start)) {
    const s0 = opened.start;
    const e0 = isTimed(opened.end) ? opened.end : null;
    const startMoved = form.date !== was.date || form.start !== was.start;
    if (startMoved) {
      const typed = zonedTimeToUtcChecked(form.date, form.start, zone);
      const gap = gapNotice(form.start, form.date, zone, typed.adjustedTo);
      if (gap) notices.push(gap);
      const keep = form.start === was.start ? remainder(s0.dateTime, was.date, was.start, zone) : 0;
      start = { dateTime: new Date(typed.instant.getTime() + keep).toISOString(), timeZone: s0.timeZone };
      patch.start = start;
    }
    const startMs = Date.parse((start as Timed).dateTime);
    if (form.end !== was.end) {
      if (!form.end) end = null;
      else {
        const endDate = form.end <= form.start ? addDays(form.date, 1) : form.date;
        const e = zonedTimeToUtcChecked(endDate, form.end, zone);
        const gap = gapNotice(form.end, endDate, zone, e.adjustedTo);
        if (gap) notices.push(gap);
        end = { dateTime: e.instant.toISOString(), timeZone: e0?.timeZone ?? zone };
      }
      patch.end = end;
    } else if (e0 && startMoved) {
      const storedDays = daysBetween(was.date, localDateOf(e0.dateTime, zone));
      const shownInFull = storedDays === (was.end <= was.start ? 1 : 0);
      let days = shownInFull ? (form.end <= form.start ? 1 : 0) : storedDays;
      const at = (n: number) => zonedTimeToUtc(addDays(form.date, n), was.end, zone).getTime() + remainder(e0.dateTime, addDays(was.date, storedDays), was.end, zone);
      if (at(days) <= startMs) days += 1; // still after the start, as a new event's end is
      const moved = at(days);
      if (moved !== Date.parse(e0.dateTime)) {
        end = { dateTime: new Date(moved).toISOString(), timeZone: e0.timeZone };
        patch.end = end;
      }
    }
    if (isTimed(end) && Date.parse(end.dateTime) <= startMs) return { ok: false, field: "end", error: "The end must be after the start." };
  }
  return { ok: true, patch, notices, start, end };
}

/** Each changed field's value in `e`, the event the edit is based on, for the service to check (R7-7). */
export function baseValuesFor(e: EventView, patch: EventPatch): EventPatch {
  const out: EventPatch = {};
  if (patch.title !== undefined) out.title = e.title;
  if (patch.start !== undefined) out.start = e.start;
  if (patch.end !== undefined) out.end = e.end ?? null;
  if (patch.reminder !== undefined) out.reminder = e.reminder !== false;
  if (patch.notePath !== undefined) out.notePath = e.notePath ?? null;
  for (const field of EVENT_METADATA_FIELDS) {
    if (patch[field] !== undefined) Object.assign(out, { [field]: e[field] ?? null });
  }
  return out;
}

/** " It ends the next day." or " It ends on Thu 3 Dec 2026." for a timed event that ends on a later day, in its zone. */
export function endNote(start: EventTime, end: EventTime | null | undefined, zone: string): string {
  if (!isTimed(start) || !isTimed(end)) return "";
  const from = localDateOf(start.dateTime, zone);
  const to = localDateOf(end.dateTime, zone);
  if (to <= from) return "";
  return to === addDays(from, 1) ? " It ends the next day." : ` It ends on ${dueDayLabel(to)}.`;
}

// ---------------- The agenda ----------------

/** An issue's entry on a day: its accepted date, or the date proposed for review. */
export interface IssueEntry<I> { kind: "due" | "proposed"; issue: I; changeId: string | null; due: Due }
/** An event on one of its days: `day` counts from 1 on the event's first day, of `days` in all. */
export interface EventAgendaEntry { kind: "event"; event: EventView; day: number; days: number }
export type AgendaEntry<I> = EventAgendaEntry | IssueEntry<I>;
export interface AgendaDay<I> { date: string; entries: AgendaEntry<I>[] }

/** All-day entries first (events, then issues), then timed entries by their instant, as numbers (R7-15). */
function sortKey<I>(entry: AgendaEntry<I>): [number, number] {
  const when = entry.kind === "event" ? entry.event.start : entry.due;
  if (!when || "date" in when) return [entry.kind === "event" ? 0 : 1, 0];
  return [2, Date.parse(when.dateTime)];
}
const label = <I extends { key: string; title: string }>(entry: AgendaEntry<I>) => (entry.kind === "event" ? entry.event.title : `${entry.issue.key} ${entry.issue.title}`);
function compareEntries<I extends { key: string; title: string }>(a: AgendaEntry<I>, b: AgendaEntry<I>): number {
  const [ga, ta] = sortKey(a);
  const [gb, tb] = sortKey(b);
  return ga - gb || ta - tb || label(a).localeCompare(label(b), "en-GB");
}

/**
 * The agenda from `today` on: each day that has events or dated issues, in date order, with its
 * entries in time order. An event is listed on each day it covers, as on the month grid (R7-15):
 * one that began before today from today, and for at most AGENDA_SPAN_DAYS days.
 */
export function agendaDays<I extends { key: string; title: string }>(events: EventView[], issuesByDate: ReadonlyMap<string, IssueEntry<I>[]>, timeZone: string, today: string): AgendaDay<I>[] {
  const byDate = new Map<string, AgendaEntry<I>[]>();
  const put = (date: string, entry: AgendaEntry<I>) => byDate.set(date, [...(byDate.get(date) ?? []), entry]);
  for (const event of events) {
    const first = firstDay(event, timeZone);
    const days = daysBetween(first, lastDay(event, timeZone)) + 1;
    const from = first < today ? today : first;
    for (const date of eventDays(event, timeZone, from, addDays(from, AGENDA_SPAN_DAYS - 1))) {
      put(date, { kind: "event", event, day: daysBetween(first, date) + 1, days });
    }
  }
  for (const [date, entries] of issuesByDate) if (date >= today) for (const entry of entries) put(date, entry);
  return [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, entries]) => ({
    date,
    entries: [...entries].sort(compareEntries),
  }));
}
