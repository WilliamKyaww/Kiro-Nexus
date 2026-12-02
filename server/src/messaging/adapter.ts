export interface ChannelUpdate {
  id: number;
  kind: "message" | "callback" | "ignored";
  senderId?: string;
  chatId?: string;
  name?: string;
  text?: string;
  sentAt?: number;
  callbackId?: string;
}
