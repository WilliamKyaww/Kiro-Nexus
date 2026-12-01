// Pure helpers for the weekly timetable (nexus-refresh, DEC-049): the week's dates, which entries
// apply on a date, and side-by-side lanes for overlapping blocks.
import { clockMinutes, type TimetableEntry } from "@nexus/schema";

export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;

/** YYYY-MM-DD arithmetic in UTC, so no local clock change shifts a date. */
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** 1 = Monday … 7 = Sunday. */
export function weekdayOf(date: string): number {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

/** The Monday-to-Sunday dates of the week that contains `date`. */
export function weekOf(date: string): string[] {
  const monday = addDays(date, 1 - weekdayOf(date));
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

export function rangeTitle(dates: string[]): string {
  const first = new Date(`${dates[0]}T12:00:00Z`);
  const last = new Date(`${dates[dates.length - 1]}T12:00:00Z`);
  const month = (d: Date) => d.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" });
  const sameMonth = first.getUTCMonth() === last.getUTCMonth();
  return `${first.getUTCDate()}${sameMonth ? "" : ` ${month(first)}`} – ${last.getUTCDate()} ${month(last)} ${last.getUTCFullYear()}`;
}

/** Whether an entry happens on a date: its weekday, within its optional term. */
export const appliesOn = (e: Pick<TimetableEntry, "weekday" | "from" | "until">, date: string) =>
  e.weekday === weekdayOf(date) && (!e.from || e.from <= date) && (!e.until || e.until >= date);

export interface Laned<T> { item: T; start: number; end: number; lane: number; lanes: number }

/** Assign the fewest lanes to each group of overlapping intervals (as the calendar does). */
export function lanes<T>(items: T[], range: (item: T) => [number, number], id: (item: T) => string): Laned<T>[] {
  const blocks = items.map((item) => { const [start, end] = range(item); return { item, start, end: Math.max(end, start + 15), lane: 0, lanes: 1 }; })
    .sort((a, b) => a.start - b.start || b.end - a.end || id(a.item).localeCompare(id(b.item)));
  let groupStart = 0;
  let groupEnd = 0;
  let ends: number[] = [];
  for (const [index, block] of blocks.entries()) {
    if (block.start >= groupEnd) {
      for (const previous of blocks.slice(groupStart, index)) previous.lanes = ends.length;
      groupStart = index;
      groupEnd = 0;
      ends = [];
    }
    groupEnd = Math.max(block.end, groupEnd);
    const free = ends.findIndex((end) => end <= block.start);
    block.lane = free === -1 ? ends.length : free;
    ends[block.lane] = block.end;
  }
  for (const block of blocks.slice(groupStart)) block.lanes = ends.length;
  return blocks;
}

export const entryRange = (e: Pick<TimetableEntry, "start" | "end">): [number, number] => [clockMinutes(e.start), clockMinutes(e.end)];

export const clock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** Snap minutes to a step, within a day. */
export const snap = (minutes: number, step = 15) => Math.max(0, Math.min(24 * 60, Math.round(minutes / step) * step));
