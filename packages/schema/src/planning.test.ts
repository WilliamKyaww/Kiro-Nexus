// Teaching weeks, block types and the planning preferences (DEC-143, DEC-144).
import { describe, expect, it } from "vitest";
import {
  DEFAULT_PREFERENCES, Preferences, appliesOn, blockHue, blockLabel, formatWeeks, mergePreferences, parseWeeks, preferencesFromText, teachingWeek,
  weekStartsOn, weekdayOrder, type TimetableTerm,
} from "./index";

// Will's own term in Temporal: week 1 on Monday 28 September 2026, three weeks off at Christmas.
const term: TimetableTerm = { id: "trm_01KBD2Z7Q3M8R4K7Y2C9X5V6E1", name: "Semester 1", start: "2026-09-28", end: "2027-02-05", breakStart: "2026-12-21", breakEnd: "2027-01-10" };

describe("teaching weeks", () => {
  it("counts weeks from week 1, skips the break and goes on after it", () => {
    expect(teachingWeek("2026-09-28", [term])?.week).toBe(1);
    expect(teachingWeek("2026-10-04", [term])?.week).toBe(1);
    expect(teachingWeek("2026-12-04", [term])?.week).toBe(10); // Temporal said "this is Week 10"
    expect(teachingWeek("2026-12-20", [term])?.week).toBe(12);
    expect(teachingWeek("2026-12-25", [term])?.week).toBeNull(); // in the break
    expect(teachingWeek("2027-01-11", [term])?.week).toBe(13);
    expect(teachingWeek("2027-02-06", [term])).toBeNull(); // after the last day
    expect(teachingWeek("2026-09-27", [term])).toBeNull();
    expect(weekStartsOn(term, 13)).toBe("2027-01-11");
    expect(weekStartsOn(term, 10)).toBe("2026-11-30");
  });

  it("limits a class to its weeks only when the terms are given", () => {
    const entry = { weekday: 3, from: null, until: null, weeks: [1, 3, 5, 7, 9, 11] };
    expect(appliesOn(entry, "2026-12-02", [term])).toBe(false); // week 10
    expect(appliesOn(entry, "2026-11-25", [term])).toBe(true); // week 9
    expect(appliesOn(entry, "2026-12-23", [term])).toBe(false); // the break
    expect(appliesOn(entry, "2026-12-02")).toBe(true); // a caller without terms sees every week
    expect(appliesOn({ ...entry, weeks: undefined }, "2026-12-02", [term])).toBe(true);
  });

  it("reads and writes weeks as people type them", () => {
    expect(parseWeeks("1-6, 8–11, 13")).toEqual({ weeks: [1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 13], error: null });
    expect(parseWeeks("  ")).toEqual({ weeks: null, error: null });
    expect(parseWeeks("6-1").error).toMatch(/range/);
    expect(parseWeeks("week 3").error).toMatch(/not a week/);
    expect(formatWeeks([1, 2, 3, 5, 7, 8])).toBe("1–3, 5, 7–8");
  });
});

describe("block types", () => {
  const look = { types: [{ id: "typ_01KBD2Z7Q3M8R4K7Y2C9X5V6E1", label: "Exam", hue: "rose" as const, category: "classes" as const }], kinds: { lecture: { label: "Talk", hue: "gold" as const } } };
  it("names and colours a block by its own type, else its kind in this workspace", () => {
    expect(blockLabel({ kind: "lecture", typeId: null }, look)).toBe("Talk");
    expect(blockLabel({ kind: "lecture", typeId: look.types[0]!.id }, look)).toBe("Exam");
    expect(blockLabel({ kind: "lab" }, look)).toBe("Lab");
    const module = { hue: "teal" as const };
    expect(blockHue({ kind: "lecture", hue: null }, module, look, "module")).toBe("teal");
    expect(blockHue({ kind: "lecture", hue: null }, module, look, "type")).toBe("gold");
    expect(blockHue({ kind: "lecture", hue: "sky" }, module, look, "type")).toBe("sky");
    expect(blockHue({ kind: "seminar", hue: null }, null, look, "module")).toBe("violet");
  });
});

describe("planning preferences", () => {
  it("merges a patch section by section and checks the result", () => {
    const merged = Preferences.parse(mergePreferences(DEFAULT_PREFERENCES, { timetable: { weekends: false }, weekStart: "sunday" }));
    expect(merged.timetable).toEqual({ ...DEFAULT_PREFERENCES.timetable, weekends: false });
    expect(merged.weekStart).toBe("sunday");
    expect(Preferences.safeParse(mergePreferences(DEFAULT_PREFERENCES, { calendar: { dayStart: 18, dayEnd: 8 } })).success).toBe(false);
  });

  it("reads a damaged file field by field, keeping what is right", () => {
    const read = preferencesFromText(JSON.stringify({ clock: "12h", weekStart: "friday", timetable: { interval: 7, weekends: false } }));
    expect(read.clock).toBe("12h");
    expect(read.weekStart).toBe("monday");
    expect(read.timetable.interval).toBe(15);
    expect(read.timetable.weekends).toBe(false);
    expect(preferencesFromText("not json")).toEqual(DEFAULT_PREFERENCES);
  });

  it("orders the week from its first day", () => {
    expect(weekdayOrder("monday")).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(weekdayOrder("sunday")).toEqual([7, 1, 2, 3, 4, 5, 6]);
    expect(weekdayOrder("saturday")).toEqual([6, 7, 1, 2, 3, 4, 5]);
  });
});
