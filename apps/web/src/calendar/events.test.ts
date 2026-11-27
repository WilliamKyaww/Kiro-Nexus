import { describe, expect, it } from "vitest";
import type { EventView } from "@nexus/schema";
import { agendaDays, describeWhen, eventDays, formFor, lastDay, requestFromForm, type EventForm, type IssueEntry } from "./events";

const ev = (over: Partial<EventView>): EventView => ({ id: "evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E1", title: "Demo rehearsal", start: { date: "2026-12-02" }, revision: 1, ...over } as EventView);
const form = (over: Partial<EventForm>): EventForm => ({ title: "Demo rehearsal", allDay: true, date: "2026-12-02", start: "09:00", end: "", notePath: "", reminder: true, ...over });

// `eventDays` takes the window shown since R7-15, so these calls name one (December's grid and January).
const WINDOW = ["2026-11-30", "2027-01-31"] as const;

describe("where events are shown", () => {
  it("puts an all-day event on every day to its last day, inclusive", () => {
    expect(eventDays(ev({ start: { date: "2026-12-30" }, end: { date: "2027-01-02" } }), "Europe/London", ...WINDOW)).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
    expect(eventDays(ev({ start: { date: "2026-12-02" }, end: null }), "Europe/London", ...WINDOW)).toEqual(["2026-12-02"]);
  });

  it("puts a timed event on its start day in the workspace zone, and reads its time in its own zone", () => {
    // 23:30 in London on 2 December is 08:30 on 3 December in Tokyo.
    const late = ev({ start: { dateTime: "2026-12-02T23:30:00.000Z", timeZone: "Europe/London" }, end: { dateTime: "2026-12-03T00:30:00.000Z", timeZone: "Europe/London" } });
    expect(eventDays(late, "Europe/London", ...WINDOW)).toEqual(["2026-12-02"]);
    expect(eventDays(late, "Asia/Tokyo", ...WINDOW)).toEqual(["2026-12-03"]);
    expect(lastDay(late, "Asia/Tokyo")).toBe("2026-12-03");
    expect(describeWhen(late, "Europe/London")).toBe("Wed 2 Dec 2026, 23:30 to Thu 3 Dec 2026, 00:30 (Europe/London)");
    expect(describeWhen(late, "Asia/Tokyo")).toBe("Wed 2 Dec 2026, 23:30 to Thu 3 Dec 2026, 00:30 (Europe/London); Thu 3 Dec 2026, 08:30 here");
    expect(describeWhen(ev({ start: { date: "2026-12-02" }, end: { date: "2026-12-04" } }), "Europe/London")).toBe("All day, Wed 2 Dec 2026 to Fri 4 Dec 2026");
  });
});

describe("the event form", () => {
  it("turns an all-day form into a request, with the last day inclusive and no end for one day", () => {
    expect(requestFromForm(form({}), "Europe/London")).toMatchObject({ ok: true, body: { title: "Demo rehearsal", start: { date: "2026-12-02" }, end: null, reminder: true, notePath: null } });
    expect(requestFromForm(form({ end: "2026-12-04", notePath: "meetings/2026-11-24 kickoff.md", reminder: false }), "Europe/London"))
      .toMatchObject({ ok: true, body: { end: { date: "2026-12-04" }, notePath: "meetings/2026-11-24 kickoff.md", reminder: false } });
    expect(requestFromForm(form({ end: "2026-12-01" }), "Europe/London")).toEqual({ ok: false, field: "end", error: "The last day must be on or after the date." });
    expect(requestFromForm(form({ title: "  " }), "Europe/London")).toMatchObject({ ok: false, field: "title" });
    expect(requestFromForm(form({ date: "2026-02-30" }), "Europe/London")).toMatchObject({ ok: false, field: "date" });
  });

  it("reads timed times in the event's zone, puts an earlier end on the next day, and flags a time in a clock gap", () => {
    const r = requestFromForm(form({ allDay: false, start: "15:00", end: "16:30" }), "Europe/London");
    expect(r).toMatchObject({ ok: true, endsNextDay: false, body: { start: { dateTime: "2026-12-02T15:00:00.000Z", timeZone: "Europe/London" }, end: { dateTime: "2026-12-02T16:30:00.000Z", timeZone: "Europe/London" } } });
    const ny = requestFromForm(form({ allDay: false, start: "09:00" }), "America/New_York");
    expect(ny).toMatchObject({ ok: true, body: { start: { dateTime: "2026-12-02T14:00:00.000Z", timeZone: "America/New_York" }, end: null } });
    const overnight = requestFromForm(form({ allDay: false, start: "23:00", end: "01:00" }), "Europe/London");
    expect(overnight).toMatchObject({ ok: true, endsNextDay: true, body: { end: { dateTime: "2026-12-03T01:00:00.000Z" } } });
    const gap = requestFromForm(form({ allDay: false, date: "2027-03-28", start: "01:30" }), "Europe/London");
    expect(gap).toMatchObject({ ok: true, notices: ["01:30 does not exist on Sun 28 Mar 2027 in Europe/London, because the clocks go forward. Nexus will save 02:30."], body: { start: { dateTime: "2027-03-28T01:30:00.000Z" } } });
    expect(requestFromForm(form({ allDay: false, start: "" }), "Europe/London")).toMatchObject({ ok: false, field: "start" });
  });

  it("fills the form from a stored event in the event's own zone, and round-trips it", () => {
    const stored = ev({ start: { dateTime: "2026-12-02T14:00:00.000Z", timeZone: "America/New_York" }, end: { dateTime: "2026-12-02T15:00:00.000Z", timeZone: "America/New_York" }, notePath: "a.md", reminder: false });
    const f = formFor(stored, { date: "2026-12-01" });
    expect(f).toEqual({ title: "Demo rehearsal", allDay: false, date: "2026-12-02", start: "09:00", end: "10:00", notePath: "a.md", reminder: false });
    expect(requestFromForm(f, "America/New_York")).toMatchObject({ ok: true, body: { start: stored.start, end: stored.end } });
    expect(formFor(null, { date: "2026-12-07" })).toMatchObject({ title: "", allDay: true, date: "2026-12-07", reminder: true });
    expect(formFor(ev({ start: { date: "2026-12-02" }, end: { date: "2026-12-02" } }), { date: "x" }).end).toBe("");
  });
});

describe("the agenda", () => {
  type I = { key: string; title: string };
  const issue = (key: string, due: IssueEntry<I>["due"], kind: "due" | "proposed" = "due"): IssueEntry<I> => ({ kind, issue: { key, title: `Task ${key}` }, changeId: null, due });

  it("lists days from today in order, all-day entries first and then by time", () => {
    const events = [
      ev({ id: "evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E2", title: "Stand-up", start: { dateTime: "2026-12-02T09:30:00.000Z", timeZone: "Europe/London" } }),
      ev({ id: "evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E3", title: "Hack day", start: { date: "2026-12-02" } }),
      ev({ id: "evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E4", title: "Last week", start: { date: "2026-11-20" } }),
      ev({ id: "evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E5", title: "Conference", start: { date: "2026-11-30" }, end: { date: "2026-12-03" } }),
    ];
    const issues = new Map<string, IssueEntry<I>[]>([
      ["2026-12-02", [issue("NEX-2", { dateTime: "2026-12-02T08:00:00.000Z", timeZone: "Europe/London" }), issue("NEX-1", { date: "2026-12-02" }, "proposed")]],
      ["2026-11-29", [issue("NEX-3", { date: "2026-11-29" })]],
      ["2026-12-05", [issue("NEX-1", { date: "2026-12-05" })]],
    ]);
    const days = agendaDays(events, issues, "Europe/London", "2026-12-01");
    // Changed on purpose (R7-15): the conference, which began before today, is listed on each
    // day it still covers (1 to 3 December), as on the month grid, not once on today.
    expect(days.map((d) => d.date)).toEqual(["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-05"]);
    expect(days[0]!.entries.map((e) => (e.kind === "event" ? `${e.event.title} ${e.day}/${e.days}` : e.issue.key))).toEqual(["Conference 2/4"]);
    expect(days[1]!.entries.map((e) => (e.kind === "event" ? e.event.title : `${e.issue.key} ${e.kind}`))).toEqual(["Conference", "Hack day", "NEX-1 proposed", "NEX-2 due", "Stand-up"]);
    expect(days[2]!.entries.map((e) => (e.kind === "event" ? `${e.event.title} ${e.day}/${e.days}` : e.issue.key))).toEqual(["Conference 4/4"]);
  });
});
