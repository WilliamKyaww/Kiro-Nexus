import { z } from "zod";
import { AgentId, AgentRevision } from "./agents";
import { CreateEventRequest, EventTime } from "./calendar";
import { CreateTimetableEntry } from "./timetable";

const Uid = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;
export const AgentRunId = z.string().regex(/^run_[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
export const StartAgentRun = z.strictObject({
  workspaceId: z.string().min(1).max(100),
  workspaceRoot: z.string().min(1).max(32767),
  requestId: z.string().regex(Uid),
  conversationId: z.string().regex(/^cnv_[0-7][0-9A-HJKMNP-TV-Z]{25}$/).optional(),
  agentId: AgentId,
  agentRevision: AgentRevision,
  question: z.string().trim().min(1, "Enter a message.").max(8000, "Use 8,000 characters or fewer."),
});
export type StartAgentRun = z.infer<typeof StartAgentRun>;

export const AgentRunStatus = z.enum(["queued", "running", "succeeded", "failed", "cancelled", "interrupted"]);
export type AgentRunStatus = z.infer<typeof AgentRunStatus>;

export const AgentRunCitation = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("note"), label: z.string(), path: z.string(), headingSlug: z.string().nullable() }),
  z.object({ kind: z.literal("issue"), label: z.string(), key: z.string() }),
  z.object({ kind: z.literal("event"), label: z.string(), id: z.string(), month: z.string() }),
  z.object({ kind: z.literal("timetable"), label: z.string(), id: z.string(), date: z.iso.date() }),
]);
export type AgentRunCitation = z.infer<typeof AgentRunCitation>;
export const AgentAnswerSource = z.object({ handle: z.string().regex(/^S\d+$/), target: AgentRunCitation });
export type AgentAnswerSource = z.infer<typeof AgentAnswerSource>;

export const AgentToolReceipt = z.object({
  tool: z.string(), status: z.enum(["succeeded", "refused", "failed"]), count: z.number().int().min(0),
  citations: z.array(AgentRunCitation),
});
export type AgentToolReceipt = z.infer<typeof AgentToolReceipt>;

export interface AgentRunSummary {
  runId: string;
  conversationId: string;
  agentId: string;
  status: AgentRunStatus;
  createdAt: string;
  updatedAt: string;
}

export interface AgentRunDetails extends AgentRunSummary {
  tools: AgentToolReceipt[];
  approvals: AgentApproval[];
  artifacts: Array<{ id: string; title: string }>;
}

export const AgentApprovalId = z.string().regex(/^apr_[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
const GrantRevision = AgentRevision.nullable().optional();
export const AgentDraft = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("issue.create"), grantRevision: GrantRevision, projectId: z.string(), projectKey: z.string(), projectName: z.string(),
    title: z.string(), description: z.string(), priority: z.enum(["low", "medium", "high", "urgent"]) }),
  z.object({ kind: z.literal("issue.status"), grantRevision: GrantRevision, issueId: z.string(), key: z.string(), title: z.string(), baseRevision: z.number(),
    before: z.enum(["todo", "in_progress", "done"]), after: z.enum(["todo", "in_progress", "done"]) }),
  z.object({ kind: z.literal("event.create"), grantRevision: GrantRevision, eventId: z.string(), zone: z.string(), event: CreateEventRequest }),
  // A change to one existing one-off event (DEC-113): what it was when the agent read it, and the
  // fields it changes. It applies only at that revision and while those fields are unchanged.
  z.object({ kind: z.literal("event.update"), grantRevision: GrantRevision, eventId: z.string(), baseRevision: z.number().int().min(0), zone: z.string(),
    before: z.object({ title: z.string(), start: EventTime, end: EventTime.nullable() }),
    patch: z.object({ title: z.string().optional(), start: EventTime.optional(), end: EventTime.nullable().optional() }) }),
  z.object({ kind: z.literal("note.create"), grantRevision: GrantRevision, path: z.string(), content: z.string() }),
  // A new weekly slot in my timetable (DEC-113), under an ID reserved when it was drafted.
  z.object({ kind: z.literal("timetable.create"), grantRevision: GrantRevision, entryId: z.string(), moduleCode: z.string().nullable(), entry: CreateTimetableEntry }),
]);
export type AgentDraft = z.infer<typeof AgentDraft>;

export const ApprovalStatus = z.enum(["pending", "processing", "in_review", "accepted", "rejected", "conflicted", "expired"]);
export type ApprovalStatus = z.infer<typeof ApprovalStatus>;
export interface AgentApproval {
  id: string;
  runId: string;
  agentId: string;
  digest: string;
  expiresAt: string;
  state: ApprovalStatus;
  draft: AgentDraft;
  reference: string | null;
  review?: { changeId: string; key: string | null };
}

export const DecideAgentApproval = z.strictObject({
  agentId: AgentId, digest: z.string().regex(/^[a-f0-9]{64}$/), decision: z.enum(["confirm", "reject"]),
});
export type DecideAgentApproval = z.infer<typeof DecideAgentApproval>;
