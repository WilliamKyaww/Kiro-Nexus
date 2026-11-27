// R7 repairs, stream C: where events are shown and in what order (R7-15), with the reviewer's
// cases and the production calendar helpers.
import { describe, expect, it } from "vitest";
import type { EventView } from "@nexus/schema";
import { agendaDays, baseValuesFor, editFromForm, endNote, eventDays, formFor } from "./events";

const ev = (over: Partial<EventView>): EventView => ({ id: "evt_01KAR5Y3S0M8Q4K7Y2C9X5V6B1", title: "Workshop", start: { date: "2026-12-03" }, revision: 1, ...over } as EventView);
const none = new Map();
const titles = (entries: Array<{ kind: string; event?: EventView }>) => entries.map((e) => e.event?.title);

describe("R7-15: an event shows on every day it covers in the window asked for", () => {
  it("shows an all-day event from 1 January 2025 to 3 January 2027 in December 2026 and January 2027", () => {
    const long = ev({ title: "Festival season", start: { date: "2025-01-01" }, end: { date: "2027-01-03" } });
    // December 2026's grid runs from Monday 30 November to Sunday 3 January.
    const december = eventDays(long, "UTC", "2026-11-30", "2027-01-03");
    expect(december).toHaveLength(35);
    expect(december[0]).toBe("2026-11-30");
    expect(december.at(-1)).toBe("2027-01-03");
    expect(eventDays(long, "UTC", "2027-01-01", "2027-01-31")).toEqual(["2027-01-01", "2027-01-02", "2027-01-03"]);
    expect(eventDays(long, "UTC", "2027-02-01", "2027-02-28")).toEqual([]);
  });

  it("lists a workshop from 3 to 5 December on each of its days in the agenda", () => {
    const days = agendaDays([ev({ start: { date: "2026-12-03" }, end: { date: "2026-12-05" } })], none, "UTC", "2026-12-02");
    expect(days.map((d) => d.date)).toEqual(["2026-12-03", "2026-12-04", "2026-12-05"]);
  });
});

describe("R7-6: editing sends only what the user changed", () => {
  const L = "Europe/London";
  // The reviewer's event: 1 December 18:00:43 to 3 December 20:00:19 UTC (GMT in December).
  const venue = ev({ title: "Venue access", start: { dateTime: "2026-12-01T18:00:43Z", timeZone: L }, end: { dateTime: "2026-12-03T20:00:19Z", timeZone: L }, revision: 0 });
  const edit = (e: EventView, change: Partial<ReturnType<typeof formFor>>) => editFromForm(e, { ...formFor(e, { date: "2026-12-01" }), ...change }, L);

  it("renames without touching the start, the end or the zones", () => {
    const r = edit(venue, { title: "Venue booked" });
    expect(r).toEqual({ ok: true, patch: { title: "Venue booked" }, notices: [], start: venue.start, end: venue.end });
    expect(baseValuesFor(venue, { title: "Venue booked" })).toEqual({ title: "Venue access" });
    // Nothing changed: nothing to send.
    expect(edit(venue, {})).toMatchObject({ ok: true, patch: {} });
    // The form says the end is two days later, because its End shows a time only.
    expect(endNote(venue.start, venue.end, L)).toBe(" It ends on Thu 3 Dec 2026.");
  });

  it("applies only a changed start time; the end keeps its day and time", () => {
    expect(edit(venue, { start: "19:00" })).toMatchObject({ ok: true, patch: { start: { dateTime: "2026-12-01T19:00:00.000Z", timeZone: L } } });
    expect((edit(venue, { start: "19:00" }) as { patch: object }).patch).not.toHaveProperty("end");
  });

  it("moves the whole event when only the date changes, keeping its length and the seconds the form cannot show", () => {
    expect(edit(venue, { date: "2026-12-08" })).toMatchObject({ ok: true, patch: {
      start: { dateTime: "2026-12-08T18:00:43.000Z", timeZone: L }, end: { dateTime: "2026-12-10T20:00:19.000Z", timeZone: L } } });
    // Across the clocks going forward (BST from 28 March): the same local times.
    expect(edit(venue, { date: "2027-04-05" })).toMatchObject({ ok: true, patch: {
      start: { dateTime: "2027-04-05T17:00:43.000Z" }, end: { dateTime: "2027-04-07T19:00:19.000Z" } } });
  });

  it("puts a changed end time on the start's day, or the next day, as for a new event", () => {
    expect(edit(venue, { end: "21:00" })).toMatchObject({ ok: true, patch: { end: { dateTime: "2026-12-01T21:00:00.000Z", timeZone: L } } });
    expect(edit(venue, { end: "" })).toMatchObject({ ok: true, patch: { end: null } });
  });

  it("keeps the form's rule for an event it shows in full", () => {
    const talk = ev({ start: { dateTime: "2026-12-02T15:00:00.000Z", timeZone: L }, end: { dateTime: "2026-12-02T16:00:00.000Z", timeZone: L } });
    // A later start: the end time stays 16:00, so the end does not move and is not sent.
    expect(edit(talk, { start: "15:30" })).toEqual({ ok: true, patch: { start: { dateTime: "2026-12-02T15:30:00.000Z", timeZone: L } }, notices: [], start: { dateTime: "2026-12-02T15:30:00.000Z", timeZone: L }, end: talk.end });
    // A start after the end time: the end goes to the next day, as the form says.
    expect(edit(talk, { start: "17:00" })).toMatchObject({ ok: true, patch: { end: { dateTime: "2026-12-03T16:00:00.000Z" } } });
    const overnight = ev({ start: { dateTime: "2026-12-02T23:00:00.000Z", timeZone: L }, end: { dateTime: "2026-12-03T01:00:00.000Z", timeZone: L } });
    // 00:30 to 01:00 reads as the same day, as it would for a new event.
    expect(edit(overnight, { start: "00:30" })).toMatchObject({ ok: true, patch: { start: { dateTime: "2026-12-02T00:30:00.000Z" }, end: { dateTime: "2026-12-02T01:00:00.000Z" } } });
  });

  it("sends only the changed fields of an all-day event, and switching to all day replaces both times", () => {
    const fair = ev({ start: { date: "2026-12-02" }, end: { date: "2026-12-04" }, reminder: false, notePath: "a.md" });
    expect(edit(fair, { reminder: true })).toMatchObject({ ok: true, patch: { reminder: true } });
    expect((edit(fair, { reminder: true }) as { patch: object }).patch).toEqual({ reminder: true });
    expect((edit(fair, { date: "2026-12-03" }) as { patch: object }).patch).toEqual({ start: { date: "2026-12-03" } });
    expect((edit(fair, { notePath: "" }) as { patch: object }).patch).toEqual({ notePath: null });
    expect(baseValuesFor(fair, { reminder: true, notePath: null, end: null })).toEqual({ reminder: false, notePath: "a.md", end: { date: "2026-12-04" } });
    const oneDay = ev({ start: { date: "2026-12-02" }, end: { date: "2026-12-02" } });
    expect((edit(oneDay, { date: "2026-12-05" }) as { patch: object }).patch).toEqual({ start: { date: "2026-12-05" }, end: null });
    expect((edit(venue, { allDay: true, date: "2026-12-01", end: "2026-12-03" }) as { patch: object }).patch).toEqual({ start: { date: "2026-12-01" }, end: { date: "2026-12-03" } });
    expect(edit(fair, { date: "2026-12-06" })).toEqual({ ok: false, field: "end", error: "The last day must be on or after the date." });
  });
});

describe("R7-15: instants are compared as times, not text", () => {
  it("puts 15:00:00Z before 15:00:00.500Z in the agenda", () => {
    const early = ev({ id: "evt_01KAR5Y3S0M8Q4K7Y2C9X5V6B2", title: "Earlier", start: { dateTime: "2026-12-03T15:00:00Z", timeZone: "UTC" } });
    const late = ev({ id: "evt_01KAR5Y3S0M8Q4K7Y2C9X5V6B3", title: "Later", start: { dateTime: "2026-12-03T15:00:00.500Z", timeZone: "UTC" } });
    expect(titles(agendaDays([late, early], none, "UTC", "2026-12-02")[0]!.entries)).toEqual(["Earlier", "Later"]);
    expect(titles(agendaDays([early, late], none, "UTC", "2026-12-02")[0]!.entries)).toEqual(["Earlier", "Later"]);
  });
});
