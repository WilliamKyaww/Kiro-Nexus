import { createHash } from "node:crypto";
import type { TelegramPeer } from "@nexus/schema";
import type { Connection, ConnectionsStore } from "../connections/store";
import { clock } from "../scheduler";
import { newId } from "../workspace/service";
import type { ChannelUpdate } from "./adapter";

export const nonceDigest = (nonce: string) => createHash("sha256").update(nonce).digest("hex");

export function receiveUpdate(store: ConnectionsStore, connection: Connection, update: ChannelUpdate, token: string, sequence?: number) {
  const pairing = store.pairing(connection.id);
  const command = update.text?.match(/^\/start ([A-Za-z0-9_-]{22})$/);
  let candidate: TelegramPeer | undefined;
  if (update.kind === "message" && update.senderId && update.chatId && update.sentAt !== undefined && pairing?.nonceHash && command?.[1]
      && !store.peer(connection.id) && Date.parse(pairing.expiresAt) > clock.now().getTime() && nonceDigest(command[1]) === pairing.nonceHash) {
    const sent = update.sentAt * 1000;
    const now = clock.now().getTime();
    if (sent >= now - 300_000 && sent <= now + 60_000) {
      const name = update.name?.replaceAll(token, "[redacted]") || (store.platform === "discord" ? "Discord user" : "Telegram user");
      candidate = { senderId: update.senderId, chatId: update.chatId, name, generation: newId("peer") };
    }
  }
  const peer = store.peer(connection.id);
  const accepted = !!peer && peer.senderId === update.senderId && peer.chatId === update.chatId && !!update.text && !command
    && (update.kind === "callback" ? connection.preferences.reminders : update.kind === "message" && (connection.preferences.replies || connection.preferences.reminders));
  const safe = accepted ? { ...update, text: update.text!.replaceAll(token, "[redacted]").replace(/\b\d{1,20}:[A-Za-z0-9_-]{20,100}\b/g, "[redacted]"), name: undefined } : undefined;
  return store.record(connection.id, update.id, candidate ? "pairing" : accepted ? "queued" : "ignored", candidate, safe, sequence) && !!candidate;
}
