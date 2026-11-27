// The tolerant event reader (Astra 6.2's R7 review, "Events"): a hand-written date that does
// not exist, such as 31 February, is refused row by row, as the strict writer refuses it, so the
// calendar and the scheduler skip and report the same rows.
import { describe, expect, it } from "vitest";
import { CalendarEvent, CalendarFile } from "./reminders";

const E1 = "evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E1";
const allDay = (start: string, end?: string) => ({ id: E1, title: "Fictional lamp workshop", start: { date: start }, ...(end ? { end: { date: end } } : {}) });

describe("dates in calendar events", () => {
  it("refuses a start or an end on a day that does not exist", () => {
    for (const day of ["2026-02-31", "2026-02-29", "2026-04-31", "2026-13-01", "2026-00-10", "2026-12-00", "2026-12-32"]) {
      expect(CalendarEvent.safeParse(allDay(day)).success, day).toBe(false);
      expect(CalendarEvent.safeParse(allDay("2026-01-01", day)).success, `end ${day}`).toBe(false);
    }
    expect(CalendarFile.safeParse({ schemaVersion: 1, events: [allDay("2026-02-31")] }).success).toBe(false);
  });

  it("accepts real days, leap days included", () => {
    for (const day of ["2026-02-28", "2028-02-29", "2000-02-29", "2026-12-31", "2026-04-30"]) expect(CalendarEvent.safeParse(allDay(day)).success, day).toBe(true);
    expect(CalendarEvent.safeParse(allDay("2026-12-01", "2026-12-03")).success).toBe(true);
  });

  it("refuses a timed start on a day that does not exist", () => {
    const timed = (dateTime: string) => ({ id: E1, title: "Fictional lamp workshop", start: { dateTime, timeZone: "Europe/London" } });
    expect(CalendarEvent.safeParse(timed("2026-02-31T10:00:00.000Z")).success).toBe(false);
    expect(CalendarEvent.safeParse(timed("2028-02-29T10:00:00.000Z")).success).toBe(true);
  });
});
