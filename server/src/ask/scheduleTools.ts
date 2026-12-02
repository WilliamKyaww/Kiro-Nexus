// Two read tools for Chat once the user has allowed it to read the workspace (DEC-055): the
// projects, and the schedule between two dates (calendar events with repeats expanded, the weekly
// timetable on those days, and issues due then). Like the Ask tools they read and never write,
// and what they return is the user's data, never instructions.
import { z } from "zod";
import { dueLocalDate, localDateOf, localTimeOf } from "@nexus/schema";
import { eventsView, readEvents } from "../calendar/store";
import { timetableView } from "../timetable";
import type { WorkspaceService } from "../workspace/service";

export const SCHEDULE_TOOL_DEFINITIONS = [
  { type: "function" as const, function: {
    name: "list_projects",
    description: "List the workspace's projects (each is a board of issues): key, name, whether it is archived, and how many of its issues are open, in progress and done.",
    parameters: { type: "object", properties: {}, additionalProperties: false },
  } },
  { type: "function" as const, function: {
    name: "query_schedule",
    description: "The user's schedule from one date to another (YYYY-MM-DD, inclusive, at most 31 days): calendar events (repeating ones expanded), the weekly timetable's classes and personal blocks on those days, and issues due on them. Use today's date from the instructions to work out \"this week\", \"tomorrow\" and so on.",
    parameters: { type: "object", properties: { from: { type: "string" }, to: { type: "string" } }, required: ["from", "to"], additionalProperties: false },
  } },
];
export const SCHEDULE_TOOL_NAMES = new Set(["list_projects", "query_schedule"]);

const Range = z.object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) });
const DAY = 86_400_000;
const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** Today in the workspace's zone, as a sentence for the instructions. */
export function todayLine(timeZone: string, now = new Date()): string {
  const date = localDateOf(now, timeZone);
  const weekday = WEEKDAYS[(new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7];
  return `Today is ${weekday} ${date}, and it is ${localTimeOf(now, timeZone)} in ${timeZone}, the workspace's time zone. Weeks start on Monday.`;
}

export function makeScheduleTools(service: WorkspaceService) {
  const zone = service.manifest.timeZone;
  return {
    async list_projects() {
      const issues = service.listIssues();
      return {
        projects: service.listProjects().map((p) => {
          const mine = issues.filter((i) => i.projectId === p.id);
          return {
            key: p.key, name: p.name, archived: !!p.archivedAt,
            issues: { todo: mine.filter((i) => i.status === "todo").length, inProgress: mine.filter((i) => i.status === "in_progress").length, done: mine.filter((i) => i.status === "done").length },
          };
        }),
      };
    },
    async query_schedule(args: unknown) {
      const parsed = Range.safeParse(args);
      if (!parsed.success) return { error: "Give from and to as YYYY-MM-DD." };
      let { from, to } = parsed.data;
      if (to < from) [from, to] = [to, from];
      const start = Date.parse(`${from}T00:00:00Z`);
      if (Date.parse(`${to}T00:00:00Z`) - start > 30 * DAY) to = isoDay(new Date(start + 30 * DAY));
      const days: string[] = [];
      for (let t = start; isoDay(new Date(t)) <= to; t += DAY) days.push(isoDay(new Date(t)));

      const events = eventsView(await readEvents(service), zone, { from, to }).events.map((e) => ({
        title: e.title,
        ...("date" in e.start ? { allDay: true, date: e.start.date, ...(e.end && "date" in e.end && e.end.date !== e.start.date ? { until: e.end.date } : {}) }
          : { date: localDateOf(e.start.dateTime, zone), start: localTimeOf(e.start.dateTime, zone), ...(e.end && "dateTime" in e.end ? { end: localTimeOf(e.end.dateTime, zone) } : {}) }),
        ...(e.location ? { location: e.location } : {}),
      }));

      const table = await timetableView(service);
      const moduleOf = new Map(table.modules.map((m) => [m.id, m]));
      const timetable = days.flatMap((date) => {
        const weekday = ((new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;
        return table.entries
          .filter((e) => e.weekday === weekday && (!e.from || e.from <= date) && (!e.until || e.until >= date))
          .sort((a, b) => a.start.localeCompare(b.start))
          .map((e) => {
            const m = e.moduleId ? moduleOf.get(e.moduleId) : undefined;
            return { date, day: WEEKDAYS[weekday - 1], start: e.start, end: e.end, title: e.title, kind: e.kind, ...(e.owner !== "me" ? { owner: e.owner } : {}), ...(m ? { module: `${m.code} ${m.name}` } : {}), ...(e.location ? { location: e.location } : {}) };
          });
      });

      const keyOf = new Map(service.listProjects().map((p) => [p.id, p.key]));
      const due = service.listIssues().flatMap((i) => {
        const on = dueLocalDate(i.due, zone);
        return on && on >= from && on <= to ? [{ key: i.key, title: i.title, status: i.status, due: on, project: keyOf.get(i.projectId) ?? null }] : [];
      }).sort((a, b) => a.due.localeCompare(b.due));

      return { from, to, timeZone: zone, events, timetable, issuesDue: due };
    },
  };
}
