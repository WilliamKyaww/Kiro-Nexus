// Pure month arithmetic for the calendar: plain local dates (YYYY-MM-DD), Monday first unless
// Settings starts the week on another day (DEC-143).
import type { WeekStart } from "@nexus/schema";

const pad = (n: number) => String(n).padStart(2, "0");

/** YYYY-MM for a local date. */
export const monthOf = (date: string) => date.slice(0, 7);

export function addMonths(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const total = y! * 12 + (m! - 1) + delta;
  return `${Math.floor(total / 12)}-${pad((total % 12) + 1)}`;
}

/** Day of week, 0 = Monday … 6 = Sunday, for a local date (calendar arithmetic, no time zone). */
export function weekdayOf(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return (new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay() + 6) % 7;
}

export function daysInMonth(month: string): number {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y!, m!, 0)).getUTCDate();
}

/** Monday-first index (0 = Monday) of the day a week starts on, from Settings (DEC-143). */
export const startOffset = (start: WeekStart): number => (start === "monday" ? 0 : start === "sunday" ? 6 : 5);

/** The days' short names in the order a week shows them. */
export const weekdayNames = (start: WeekStart = "monday"): string[] => {
  const names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const at = startOffset(start);
  return [...names.slice(at), ...names.slice(0, at)];
};

/**
 * The weeks shown for a month: from Settings' first day (Monday unless changed), padded with the
 * neighbouring months' days, each day as { date, inMonth }.
 */
export function monthWeeks(month: string, start: WeekStart = "monday"): Array<Array<{ date: string; inMonth: boolean }>> {
  const [y, m] = month.split("-").map(Number);
  const first = `${month}-01`;
  const lead = (weekdayOf(first) - startOffset(start) + 7) % 7;
  const count = daysInMonth(month);
  const cells: Array<{ date: string; inMonth: boolean }> = [];
  const dateAt = (offset: number) => {
    const t = new Date(Date.UTC(y!, m! - 1, 1 + offset));
    return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
  };
  for (let i = -lead; i < count; i++) cells.push({ date: dateAt(i), inMonth: i >= 0 });
  while (cells.length % 7 !== 0) cells.push({ date: dateAt(cells.length - lead), inMonth: false });
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

export const monthTitle = (month: string) =>
  new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00Z`));

export const dayTitle = (date: string) =>
  new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));

const rangeFormatter = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
export const weekTitle = (first: string, last: string) =>
  rangeFormatter.formatRange(new Date(`${first}T00:00:00Z`), new Date(`${last}T00:00:00Z`));
