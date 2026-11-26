// When a note was edited, in words (wireframe features, Requirement 2.2). British English,
// en-GB dates. The zone is the browser's unless a test names one.
import { useEffect, useState } from "react";

const MINUTE = 60_000;

/** The calendar day of an instant in a zone, as a day number that can be subtracted. */
function dayNumber(at: Date, timeZone: string | undefined): number {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(at);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return Date.UTC(get("year"), get("month") - 1, get("day")) / 86_400_000;
}

/**
 * "just now" under a minute (and for a time slightly ahead of this clock), "10 minutes ago"
 * under an hour, "2 hours ago" earlier the same day, "yesterday" on the day before, then
 * "23 Nov", with the year when it is not this year ("23 Nov 2025").
 */
export function relativeTime(iso: string, now: Date = new Date(), timeZone?: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  const ago = now.getTime() - at.getTime();
  if (ago < MINUTE) return "just now";
  if (ago < 60 * MINUTE) {
    const m = Math.floor(ago / MINUTE);
    return m === 1 ? "1 minute ago" : `${m} minutes ago`;
  }
  const days = dayNumber(now, timeZone) - dayNumber(at, timeZone);
  if (days <= 0) {
    const h = Math.floor(ago / (60 * MINUTE));
    return h === 1 ? "1 hour ago" : `${h} hours ago`;
  }
  if (days === 1) return "yesterday";
  const sameYear = new Intl.DateTimeFormat("en-GB", { timeZone, year: "numeric" }).format(at) === new Intl.DateTimeFormat("en-GB", { timeZone, year: "numeric" }).format(now);
  return new Intl.DateTimeFormat("en-GB", { timeZone, day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) }).format(at);
}

/**
 * The exact time, for hover and for assistive technology: "Wednesday 25 November 2026 at 14:03".
 * Built from parts, because ICU versions differ on the comma after the weekday.
 */
export function exactTime(iso: string, timeZone?: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone, weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(at);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("weekday")} ${get("day")} ${get("month")} ${get("year")} at ${get("hour")}:${get("minute")}`;
}

/** The current time, updated every `everyMs`, so relative times stay true while a page is open. */
export function useNow(everyMs = 30_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), everyMs);
    return () => clearInterval(t);
  }, [everyMs]);
  return now;
}
