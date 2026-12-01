// The weekly timetable's pure helpers (nexus-refresh, DEC-049).
import { describe, expect, it } from "vitest";
import { addDays, appliesOn, lanes, rangeTitle, snap, weekOf, weekdayOf } from "./layout";

describe("the week", () => {
  it("runs Monday to Sunday around any date, across months and the clock change", () => {
    expect(weekOf("2026-12-02")).toEqual(["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"]);
    expect(weekOf("2026-10-25")[0]).toBe("2026-10-19"); // a Sunday belongs to the week before
    expect(weekdayOf("2026-12-06")).toBe(7);
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(rangeTitle(weekOf("2026-12-02"))).toBe("30 Nov – 6 Dec 2026");
    expect(rangeTitle(weekOf("2026-12-09"))).toBe("7 – 13 Dec 2026");
  });

  it("applies an entry on its weekday, within its term", () => {
    const e = { weekday: 3, from: "2026-12-01", until: "2026-12-10" };
    expect(appliesOn(e, "2026-12-02")).toBe(true);
    expect(appliesOn(e, "2026-12-03")).toBe(false);
    expect(appliesOn(e, "2026-12-16")).toBe(false);
    expect(appliesOn({ weekday: 3, from: null, until: null }, "2027-06-02")).toBe(true);
  });
});

describe("lanes", () => {
  it("puts overlapping blocks side by side and separate ones full width", () => {
    const items = [{ id: "a", s: 600, e: 720 }, { id: "b", s: 630, e: 690 }, { id: "c", s: 800, e: 860 }];
    const laid = lanes(items, (x) => [x.s, x.e], (x) => x.id);
    const by = Object.fromEntries(laid.map((l) => [l.item.id, l]));
    expect([by.a!.lane, by.a!.lanes, by.b!.lane, by.b!.lanes]).toEqual([0, 2, 1, 2]);
    expect([by.c!.lane, by.c!.lanes]).toEqual([0, 1]);
  });

  it("snaps a drag to 15 minutes within the day", () => {
    expect(snap(607)).toBe(600);
    expect(snap(608)).toBe(615);
    expect(snap(-20)).toBe(0);
    expect(snap(1500)).toBe(1440);
  });
});
