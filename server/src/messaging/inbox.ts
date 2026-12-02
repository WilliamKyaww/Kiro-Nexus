import { createHash } from "node:crypto";
import type { TelegramPeer } from "@nexus/schema";
import type { Connection, ConnectionsStore } from "../connections/store";
import { clock } from "../scheduler";
import { newId } from "../workspace/service";
import type { ChannelUpdate } from "./adapter";

export const nonceDigest = (nonce: string) => createHash("sha256").update(nonce).digest("hex");

export function receiveUpdate(store: ConnectionsStore, connection: Connection, update: ChannelUpdate) {
  const pairing = store.pairing(connection.id);
  const command = update.text?.match(/^\/start ([A-Za-z0-9_-]{22})$/);
  let candidate: TelegramPeer | undefined;
  if (update.kind === "message" && update.senderId && update.chatId && update.sentAt !== undefined && pairing?.nonceHash && command?.[1]
      && !store.peer(connection.id) && Date.parse(pairing.expiresAt) > clock.now().getTime() && nonceDigest(command[1]) === pairing.nonceHash) {
    const sent = update.sentAt * 1000;
    const now = clock.now().getTime();
    if (sent >= now - 300_000 && sent <= now + 60_000) {
      candidate = { senderId: update.senderId, chatId: update.chatId, name: update.name || "Telegram user", generation: newId("peer") };
    }
  }
  return store.record(connection.id, update.id, candidate ? "pairing" : "ignored", candidate) && !!candidate;
}
