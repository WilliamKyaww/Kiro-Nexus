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

export interface AgentRunSummary {
  runId: string;
  conversationId: string;
  agentId: string;
  status: AgentRunStatus;
  createdAt: string;
  updatedAt: string;
}
