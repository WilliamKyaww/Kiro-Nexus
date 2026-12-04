// A schedule's optional category comes from the Timetable's set (DEC-121).
import { describe, expect, it } from "vitest";
import { TIMETABLE_CATEGORIES, WriteAgentJob } from "./index";

const reminder = {
  name: "Fictional reading reminder", kind: "reminder", agentId: null, prompt: "Read chapter two.",
  recurrence: { type: "daily" }, time: "15:00", timeZone: "Europe/London", destination: "local",
  enabled: true, baseRevision: null,
} as const;

describe("a schedule's category", () => {
  it("is optional, and takes only the Timetable's categories", () => {
    expect(WriteAgentJob.safeParse(reminder).success).toBe(true);
    for (const category of TIMETABLE_CATEGORIES) expect(WriteAgentJob.safeParse({ ...reminder, category }).success).toBe(true);
    expect(WriteAgentJob.safeParse({ ...reminder, category: "study" }).success).toBe(false);
    expect(WriteAgentJob.safeParse({ ...reminder, category: null }).success).toBe(false);
  });
});
