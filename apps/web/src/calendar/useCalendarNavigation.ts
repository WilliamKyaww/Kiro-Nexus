import { useState } from "react";
import { useSearchParams } from "react-router";
import { isRealDate } from "@nexus/schema";
import { addDays } from "./events";
import { addMonths, monthOf, startOffset, weekdayOf } from "./month";
import { usePreferences } from "../prefs/preferences";

const VIEWS = ["month", "week", "day", "agenda"] as const;
export type CalendarView = typeof VIEWS[number];

export function useCalendarNavigation(today: string) {
  const [params, setParams] = useSearchParams();
  const [narrowAtOpen] = useState(() => window.matchMedia?.("(max-width: 640px)").matches);
  const eventParam = params.get("event");
  // Settings' Calendar says which view opens first and Date and time which day starts a week (DEC-143).
  const prefs = usePreferences();
  const opening = prefs.calendar.defaultView;
  const view = VIEWS.find((value) => value === params.get("view")) ?? (eventParam ? "month" : narrowAtOpen ? "agenda" : opening);
  const candidate = params.get("date");
  const requestedDate = candidate && isRealDate(candidate) ? candidate : null;
  const requestedMonth = params.get("month");
  const month = requestedMonth && isRealDate(`${requestedMonth}-01`) ? requestedMonth : monthOf(requestedDate ?? today);
  const date = requestedDate ?? (month === monthOf(today) ? today : `${month}-01`);
  const first = addDays(date, -((weekdayOf(date) - startOffset(prefs.weekStart) + 7) % 7));
  const week = Array.from({ length: 7 }, (_, i) => addDays(first, i));
  const timed = view === "day" || view === "week";

  const go = (updates: Record<string, string | null>, replace = false) => {
    const next = new URLSearchParams(params);
    next.delete("event");
    next.delete("new");
    next.delete("issue");
    for (const [key, value] of Object.entries(updates)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    setParams(next, { replace });
  };
  const selectDate = (value: string) => {
    if (isRealDate(value)) go({ date: value, month: monthOf(value) });
  };
  const selectView = (next: CalendarView) => {
    const anchor = view === "month" && monthOf(date) !== month ? `${month}-01` : date;
    go({ view: next, date: anchor, month: monthOf(anchor) });
  };
  const move = (delta: number) => {
    if (view === "month") {
      const value = addMonths(month, delta);
      if (isRealDate(`${value}-01`)) go({ month: value, date: null });
    } else if (timed) selectDate(addDays(date, view === "week" ? 7 * delta : delta));
  };
  return {
    params, setParams, eventParam, view, month, date, week, timed, go, selectDate, selectView, move,
    reset: () => go({ date: null, month: null }),
  };
}
