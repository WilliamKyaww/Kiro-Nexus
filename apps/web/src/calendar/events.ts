// Calendar events in the UI (wireframe features, Requirements 4 and 5): where an event is shown,
// how its time reads, the event form's rules and the agenda's order. Plain functions, free of
// React, so that they can be unit-tested. Days are placed in the workspace zone, and a timed
// event's own time is read in its own zone (DEC-023).
import { isRealDate, localDateOf, localTimeOf, zonedTimeToUtcChecked, type CreateEventRequest, type Due, type EventView } from "@nexus/schema";
import { dueDayLabel } from "../issues/dueEdit";

/** The longest all-day span drawn day by day; a longer one is drawn on its first year only. */
export const SPAN_LIMIT_DAYS = 366;

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + n)).toISOString().slice(0, 10);
}

/** The local days, in the workspace zone, on which the month grid shows an event. */
export function eventDays(e: Pick<EventView, "start" | "end">, timeZone: string): string[] {
  if ("dateTime" in e.start) return [localDateOf(e.start.dateTime, timeZone)];
  const last = e.end && "date" in e.end && e.end.date > e.start.date ? e.end.date : e.start.date;
  const days: string[] = [];
  for (let d = e.start.date; d <= last && days.length < SPAN_LIMIT_DAYS; d = addDays(d, 1)) days.push(d);
  return days;
}

/** The last local day an event covers, in the workspace zone. */
export function lastDay(e: Pick<EventView, "start" | "end">, timeZone: string): string {
  if ("dateTime" in e.start) return localDateOf(e.start.dateTime, timeZone);
  return e.end && "date" in e.end && e.end.date > e.start.date ? e.end.date : e.start.date;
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
}

/** The zone a timed event's times are typed in: its own, or the workspace's for a new one. */
export const formZone = (e: EventView | null, workspaceTimeZone: string) => (e && "dateTime" in e.start ? e.start.timeZone : workspaceTimeZone);

export function formFor(e: EventView | null, defaults: { date: string }): EventForm {
  if (!e) return { title: "", allDay: true, date: defaults.date, start: "09:00", end: "", notePath: "", reminder: true };
  const common = { title: e.title, notePath: e.notePath ?? "", reminder: e.reminder !== false };
  if ("date" in e.start) {
    const end = e.end && "date" in e.end && e.end.date !== e.start.date ? e.end.date : "";
    return { ...common, allDay: true, date: e.start.date, start: "09:00", end };
  }
  const zone = e.start.timeZone;
  const end = e.end && "dateTime" in e.end ? localTimeOf(e.end.dateTime, zone) : "";
  return { ...common, allDay: false, date: localDateOf(e.start.dateTime, zone), start: localTimeOf(e.start.dateTime, zone), end };
}

export type FormField = "title" | "date" | "start" | "end";
export type FormResult =
  | { ok: true; body: Required<Omit<CreateEventRequest, "end" | "notePath">> & { end: CreateEventRequest["end"]; notePath: string | null }; notices: string[]; endsNextDay: boolean }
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
  const base = { title, reminder: form.reminder, notePath: form.notePath || null };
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

// ---------------- The agenda ----------------

/** An issue's entry on a day: its accepted date, or the date proposed for review. */
export interface IssueEntry<I> { kind: "due" | "proposed"; issue: I; changeId: string | null; due: Due }
export type AgendaEntry<I> = { kind: "event"; event: EventView } | IssueEntry<I>;
export interface AgendaDay<I> { date: string; entries: AgendaEntry<I>[] }

/** All-day entries first (events, then issues), then timed entries by their instant. */
function sortKey<I>(entry: AgendaEntry<I>): string {
  const when = entry.kind === "event" ? entry.event.start : entry.due;
  if (!when || "date" in when) return entry.kind === "event" ? "0:0" : "0:1";
  return `1:${when.dateTime}`;
}
const label = <I extends { key: string; title: string }>(entry: AgendaEntry<I>) => (entry.kind === "event" ? entry.event.title : `${entry.issue.key} ${entry.issue.title}`);

/**
 * The agenda from `today` on: each day that has events or dated issues, in date order, with its
 * entries in time order. An event that began before today and is still running is listed on
 * today; one that spans several days is listed once, on its first day shown.
 */
export function agendaDays<I extends { key: string; title: string }>(events: EventView[], issuesByDate: ReadonlyMap<string, IssueEntry<I>[]>, timeZone: string, today: string): AgendaDay<I>[] {
  const byDate = new Map<string, AgendaEntry<I>[]>();
  const put = (date: string, entry: AgendaEntry<I>) => byDate.set(date, [...(byDate.get(date) ?? []), entry]);
  for (const event of events) {
    const first = eventDays(event, timeZone)[0]!;
    if (lastDay(event, timeZone) < today) continue;
    put(first < today ? today : first, { kind: "event", event });
  }
  for (const [date, entries] of issuesByDate) if (date >= today) for (const entry of entries) put(date, entry);
  return [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, entries]) => ({
    date,
    entries: [...entries].sort((a, b) => sortKey(a).localeCompare(sortKey(b)) || label(a).localeCompare(label(b), "en-GB")),
  }));
}
