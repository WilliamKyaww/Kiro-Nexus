// A hand-written "31 February" in `.nexus/calendar.json` (Astra 6.2's R7 review, "Events"):
// both tolerant readers, the calendar's and the scheduler's, skip the row and name it, and the
// other events are unaffected. Before the repair both accepted the row.
import { describe, expect, it } from "vitest";
import { eventsView, readStore } from "../calendar/store";
import { occurrences, readCalendar } from "./reminders";
import { DEFAULT_REMINDER_SETTINGS } from "@nexus/schema";

const BAD = "evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E5";
const GOOD = "evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E6";
const raw = JSON.stringify({ schemaVersion: 1, events: [
  { id: BAD, title: "Fictional cable check", start: { date: "2026-02-31" } },
  { id: GOOD, title: "Fictional lamp workshop", start: { date: "2026-12-03" } },
] });

describe("an event on 31 February", () => {
  it("is skipped and named by the scheduler, which still reminds of the other event", () => {
    const { events, problems } = readCalendar(raw);
    expect(events.map((e) => e.id)).toEqual([GOOD]);
    expect(problems).toEqual([{ file: ".nexus/calendar.json", record: BAD, message: expect.stringContaining("Not a real date") }]);
    expect(occurrences([], events, DEFAULT_REMINDER_SETTINGS, "Europe/London").map((o) => o.targetId)).toEqual([GOOD]);
  });

  it("is not shown on the calendar, which names the same row in its problem list and is not writable", () => {
    const view = eventsView(readStore(raw), "Europe/London");
    expect(view.events.map((e) => e.id)).toEqual([GOOD]);
    expect(view.problems).toEqual([expect.objectContaining({ file: ".nexus/calendar.json", record: BAD, message: expect.stringContaining("Not a real date") })]);
    expect(view.writable).toBe(false);
  });
});
