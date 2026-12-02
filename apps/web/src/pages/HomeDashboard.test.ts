import { describe, expect, it } from "vitest";
import type { Issue, TimetableEntry } from "@nexus/schema";
import { greeting, nextClass, todaysTasks } from "./HomeDashboard";

const at = (h: number) => new Date(2026, 11, 2, h, 30);
const entry = (over: Partial<TimetableEntry>): TimetableEntry => ({
  id: "tte_1", title: "Fictional lecture", kind: "lecture", owner: "me", weekday: 3, start: "10:00", end: "11:00", revision: 1, ...over,
} as TimetableEntry);

describe("the Home dashboard", () => {
  it("greets by the hour", () => {
    expect([2, 6, 9, 14, 19, 23].map((h) => greeting(at(h)))).toEqual(["Working late", "Early start", "Good morning", "Good afternoon", "Good evening", "Winding down"]);
  });

  it("finds the next class that has not started, today or later in the week, and skips personal blocks", () => {
    // 2 December 2026 is a Wednesday (weekday 3).
    const entries = [
      entry({ id: "tte_a", start: "09:00", end: "10:00" }),
      entry({ id: "tte_b", start: "14:00", end: "15:00", kind: "wellbeing" }),
      entry({ id: "tte_c", start: "16:00", end: "17:00" }),
      entry({ id: "tte_d", weekday: 5, start: "08:00", end: "09:00" }),
    ];
    expect(nextClass(entries, "2026-12-02", "12:00")).toMatchObject({ entry: { id: "tte_c" }, date: "2026-12-02", inMinutes: 240 });
    expect(nextClass(entries, "2026-12-02", "17:30")).toMatchObject({ entry: { id: "tte_d" }, date: "2026-12-04" });
    expect(nextClass([entry({ owner: "Hein" })], "2026-12-02", "08:00")).toBeNull();
  });

  it("lists open issues due today or earlier, oldest first", () => {
    const issue = (key: string, date: string | null, status: Issue["status"] = "todo") => ({ id: key, key, status, due: date ? { date } : null }) as unknown as Issue;
    const list = todaysTasks([issue("A", "2026-12-02"), issue("B", "2026-11-30"), issue("C", "2026-12-03"), issue("D", "2026-12-01", "done"), issue("E", null)], "Europe/London", "2026-12-02");
    expect(list.map((i) => i.key)).toEqual(["B", "A"]);
  });
});
