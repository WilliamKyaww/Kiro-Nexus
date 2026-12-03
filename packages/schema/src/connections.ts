import { z } from "zod";
import { AgentId } from "./agents";

export const MessagingPlatform = z.enum(["telegram", "discord"]);
export type MessagingPlatform = z.infer<typeof MessagingPlatform>;

export const TelegramConnectionId = z.string().regex(/^con_[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
export const TelegramToken = z.string().trim().regex(/^\d{1,20}:[A-Za-z0-9_-]{20,100}$/, "Enter a Telegram bot token.");
export const TelegramPreferences = z.strictObject({ replies: z.boolean(), reminders: z.boolean(), briefs: z.boolean(), progress: z.boolean() });
export type TelegramPreferences = z.infer<typeof TelegramPreferences>;
export const NewTelegramConnection = z.strictObject({ token: TelegramToken, agentId: AgentId });
export const DiscordToken = z.string().trim().min(30).max(160).regex(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/, "Enter a Discord bot token.");
export const NewDiscordConnection = z.strictObject({ token: DiscordToken, agentId: AgentId });
export const TelegramConnectionStatus = z.enum(["connecting", "ready", "paused", "webhook-conflict", "poller-conflict", "token-refused", "offline", "reconnect"]);
export type TelegramConnectionStatus = z.infer<typeof TelegramConnectionStatus>;
export const TelegramPeer = z.strictObject({ senderId: z.string().regex(/^\d{1,20}$/), chatId: z.string().regex(/^\d{1,20}$/), name: z.string().max(160), generation: z.string().max(64) });
export type TelegramPeer = z.infer<typeof TelegramPeer>;
export interface TelegramConnection {
  id: string; agentId: string; username: string; status: TelegramConnectionStatus; lastContact: string | null;
  credential: "os-protected" | "session" | "missing"; preferences: TelegramPreferences; peer: TelegramPeer | null;
  candidate: TelegramPeer | null; pairingExpiresAt: string | null;
  installUrl?: string;
}

export const TelegramDeliveryId = z.string().regex(/^tdl_[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
export const TelegramDeliveryStatus = z.enum(["pending", "sending", "delivered", "failed", "outcome_unknown", "cancelled"]);
export type TelegramDeliveryStatus = z.infer<typeof TelegramDeliveryStatus>;
export interface TelegramDelivery { id: string; kind: "reply" | "confirmation" | "reminders" | "briefs" | "progress"; status: TelegramDeliveryStatus;
  createdAt: string; runId: string | null; conversationId: string | null; jobId: string | null }
