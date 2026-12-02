import { z } from "zod";
import { AgentId, AgentRevision } from "./agents";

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
}
