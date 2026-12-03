import { expect, it } from "vitest";
import { nextOccurrences } from "./occurrences";

it("moves a weekly slot through the spring gap in the chosen zone", () => {
  const slots = nextOccurrences({ recurrence: { type: "weekly", weekday: 7 }, time: "01:30", timeZone: "Europe/London" }, new Date("2027-03-27T10:00:00Z"));
  expect(slots.map(slot => slot.instant)).toEqual(["2027-03-28T01:30:00.000Z", "2027-04-04T00:30:00.000Z", "2027-04-11T00:30:00.000Z"]);
  expect(slots[0]?.adjustedTo).toBe("02:30");
});

it("uses the first autumn occurrence once and advances past it after claiming it", () => {
  const job = { recurrence: { type: "daily" as const }, time: "01:30", timeZone: "Europe/London" };
  expect(nextOccurrences(job, new Date("2027-10-31T00:00:00Z"), 1)[0]?.instant).toBe("2027-10-31T00:30:00.000Z");
  expect(nextOccurrences(job, new Date("2027-10-31T00:30:00Z"), 1)[0]?.instant).toBe("2027-11-01T01:30:00.000Z");
});
