import { z } from "zod";
import { AgentId, AgentRevision } from "./agents";
import { TimeZoneName } from "./reminders";
import { isRealDate } from "./calendar";
import { TIMETABLE_CATEGORIES } from "./timetable";

export const AgentJobId = z.string().regex(/^job_[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
export const JobDate = z.iso.date().refine(isRealDate);
const JobRecurrence = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("once"), date: JobDate }),
  z.strictObject({ type: z.literal("daily") }),
  z.strictObject({ type: z.literal("weekly"), weekday: z.number().int().min(1).max(7) }),
]);
const timing = { recurrence: JobRecurrence, time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), timeZone: TimeZoneName };
export const JobTiming = z.strictObject(timing);
export type JobTiming = z.infer<typeof JobTiming>;
export const JobFields = z.strictObject({
  ...timing, name: z.string().trim().min(1).max(100),
  kind: z.enum(["reminder", "morning_brief"]), agentId: AgentId.nullable(),
  prompt: z.string().trim().max(2400), destination: z.enum(["local", "telegram", "discord"]),
  /** Optional, from the Timetable's categories (Will, 3 December, DEC-121). */
  category: z.enum(TIMETABLE_CATEGORIES).optional(),
});
export const WriteAgentJob = JobFields.extend({ enabled: z.boolean(), baseRevision: AgentRevision.nullable() })
  .refine(input => input.kind === "morning_brief" ? input.agentId !== null : input.agentId === null && input.prompt.length > 0, { message: "Choose an agent for a brief or enter text for a personal reminder." });
export type WriteAgentJob = z.infer<typeof WriteAgentJob>;
export const AgentJob = JobFields.extend({ id: AgentJobId, revision: AgentRevision, createdAt: z.iso.datetime() });
export type AgentJob = z.infer<typeof AgentJob>;

export const JobSlotStatus = z.enum(["queued", "running", "succeeded", "failed", "missed", "cancelled", "interrupted"]);
export type JobSlotStatus = z.infer<typeof JobSlotStatus>;
export interface JobOccurrence { instant: string; date: string; time: string; timeZone: string; adjustedTo: string | null }
export interface JobHistoryEntry {
  id: string; jobId: string; trigger: "scheduled" | "manual"; intendedAt: string; status: JobSlotStatus;
  runId: string | null; conversationId: string | null; detail: string | null;
}
export interface AgentJobView { job: AgentJob; enabled: boolean; upcoming: JobOccurrence[]; last: JobHistoryEntry | null }
