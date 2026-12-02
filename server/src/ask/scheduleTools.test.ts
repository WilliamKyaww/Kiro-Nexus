// Chat's schedule and project tools (DEC-055) on a copy of the fictional "making of Nexus" sample.
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, it } from "vitest";
import { WorkspaceService } from "../workspace/service";
import { makeScheduleTools, todayLine } from "./scheduleTools";

it("lists projects and a week's events, timetable and due issues, in the workspace's zone", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexus-schedule-"));
  await cp(resolve("samples/making-of-nexus"), root, { recursive: true });
  const service = await WorkspaceService.open(root, { lock: { pid: process.pid, instanceId: "schedule", port: null, startedAt: new Date().toISOString() } });
  try {
    const tools = makeScheduleTools(service);
    const { projects } = await tools.list_projects();
    expect(projects.map((p) => p.key)).toEqual(expect.arrayContaining(["NEX", "SUB", "REV"]));
    expect(projects.find((p) => p.key === "NEX")!.issues.todo).toBeGreaterThan(0);

    const week = await tools.query_schedule({ from: "2026-11-30", to: "2026-12-06" });
    if ("error" in week) throw new Error(week.error);
    expect(week.timeZone).toBe("Europe/London");
    expect(week.events).toEqual(expect.arrayContaining([expect.objectContaining({ title: "Demo rehearsal", date: "2026-12-02", start: "15:00" })]));
    expect(week.timetable).toEqual(expect.arrayContaining([expect.objectContaining({ date: "2026-11-30", day: "Monday", title: "Algorithms lecture", start: "09:15" })]));
    expect(week.issuesDue).toEqual(expect.arrayContaining([expect.objectContaining({ key: "NEX-10", due: "2026-12-02" })]));
    expect(week.timetable.every((e) => e.date >= "2026-11-30" && e.date <= "2026-12-06")).toBe(true);

    // At most 31 days, and dates in either order.
    const long = await tools.query_schedule({ from: "2027-03-01", to: "2026-12-01" });
    expect(long).toMatchObject({ from: "2026-12-01", to: "2026-12-31" });
    expect(await tools.query_schedule({ from: "next week", to: "" })).toEqual({ error: "Give from and to as YYYY-MM-DD." });
  } finally { await service.close(); await rm(root, { recursive: true, force: true }); }
});

it("tells the model today's date, weekday and time in the workspace's zone", () => {
  expect(todayLine("Europe/London", new Date("2026-12-02T11:05:00Z"))).toBe("Today is Wednesday 2026-12-02, and it is 11:05 in Europe/London, the workspace's time zone. Weeks start on Monday.");
});
