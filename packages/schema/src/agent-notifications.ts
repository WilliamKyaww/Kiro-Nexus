import { z } from "zod";
import { AgentApprovalId, AgentRunId } from "./agent-runtime";
import { AgentJobId } from "./agent-jobs";

export const AgentNotificationId = z.string().regex(/^ntf_[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
export const AgentNotificationTarget = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("job"), jobId: AgentJobId, slotId: z.string().regex(/^slot_[0-7][0-9A-HJKMNP-TV-Z]{25}$/) }),
  z.strictObject({ type: z.literal("run"), runId: AgentRunId, conversationId: z.string().regex(/^cnv_[0-7][0-9A-HJKMNP-TV-Z]{25}$/), approvalId: AgentApprovalId.optional() }),
]);
export type AgentNotificationTarget = z.infer<typeof AgentNotificationTarget>;
export const AgentNotificationKind = z.enum(["reminder", "brief", "approval", "failure", "missed"]);
export type AgentNotificationKind = z.infer<typeof AgentNotificationKind>;
export const NativeDeliveryState = z.enum(["pending", "sending", "delivered", "unavailable", "failed", "outcome_unknown"]);
export type NativeDeliveryState = z.infer<typeof NativeDeliveryState>;
const wall = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable();
export const AgentNotificationPreferences = z.strictObject({ desktop: z.boolean(), summaryOnly: z.boolean(), quietFrom: wall, quietTo: wall })
  .refine(value => (value.quietFrom === null) === (value.quietTo === null) && (value.quietFrom === null || value.quietFrom !== value.quietTo), { message: "Choose two different times for quiet hours." });
export type AgentNotificationPreferences = z.infer<typeof AgentNotificationPreferences>;

export interface AgentNotification {
  id: string; kind: AgentNotificationKind; title: string; detail: string; createdAt: string; readAt: string | null;
  target: AgentNotificationTarget; delivery: NativeDeliveryState | "offline" | "quiet";
}

export const NativeAgentNotification = z.strictObject({
  id: AgentNotificationId, attemptId: z.string().regex(/^att_[0-7][0-9A-HJKMNP-TV-Z]{25}$/), workspaceId: z.string().regex(/^wsp_[0-7][0-9A-HJKMNP-TV-Z]{25}$/),
  title: z.string().max(120), body: z.string().max(250),
});
export type NativeAgentNotification = z.infer<typeof NativeAgentNotification>;
export const NativeAgentAcknowledgement = z.strictObject({ type: z.literal("agent-notification-ack"), id: AgentNotificationId,
  attemptId: NativeAgentNotification.shape.attemptId, result: z.enum(["delivered", "failed", "unavailable"]) });
