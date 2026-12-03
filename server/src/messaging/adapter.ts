export interface ChannelUpdate {
  id: number | string;
  kind: "message" | "callback" | "ignored";
  senderId?: string;
  chatId?: string;
  name?: string;
  text?: string;
  sentAt?: number;
  callbackId?: string;
}

export class ChannelError extends Error {
  constructor(readonly status: number, readonly retrySeconds: number | null = null) { super("Messaging request failed."); }
}

export interface ChannelTransport {
  send(chatId: string, text: string, confirmation: string | null, signal: AbortSignal): Promise<string>;
  acknowledge?(id: string, signal: AbortSignal): Promise<void>;
}
