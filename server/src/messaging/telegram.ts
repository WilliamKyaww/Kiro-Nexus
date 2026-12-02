import { z } from "zod";
import type { ChannelUpdate } from "./adapter";

export class TelegramError extends Error {
  constructor(readonly status: number, readonly retrySeconds: number | null = null) { super("Telegram request failed."); }
}

const id = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const Bot = z.object({ id, is_bot: z.literal(true), username: z.string().regex(/^[A-Za-z0-9_]{3,64}$/) });
const Webhook = z.object({ url: z.string().max(2048) });
const Envelope = z.object({ ok: z.boolean(), result: z.unknown().optional(), error_code: z.number().optional(), parameters: z.object({ retry_after: z.number().int().positive().optional() }).optional() });
const User = z.object({ id, is_bot: z.boolean(), first_name: z.string().max(80), last_name: z.string().max(80).optional() });
const Message = z.object({ from: User.optional(), chat: z.object({ id, type: z.literal("private") }), text: z.string().max(8000).optional(),
  date: z.number().int().nonnegative(), message_thread_id: z.unknown().optional(), forward_origin: z.unknown().optional(), forward_date: z.unknown().optional() });
const Updates = z.array(z.object({ update_id: id, message: z.unknown().optional(), callback_query: z.unknown().optional() })).max(100);
const Callback = z.object({ id: z.string().max(100), from: User, data: z.string().max(64), message: z.object({ chat: z.object({ id, type: z.literal("private") }) }) });

function origin() {
  const fixture = process.env.NEXUS_TELEGRAM_FIXTURE_ORIGIN;
  if (!fixture) return "https://api.telegram.org";
  const url = new URL(fixture);
  if (fixture !== url.origin || url.protocol !== "http:" || url.hostname !== "127.0.0.1" || !url.port) throw new TelegramError(0);
  return url.origin;
}

async function request(token: string, method: string, body: object, signal: AbortSignal, deadline: number) {
  let response: Response;
  try {
    response = await fetch(`${origin()}/bot${token}/${method}`, { method: "POST", redirect: "error",
      headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.any([signal, AbortSignal.timeout(deadline)]) });
  } catch { throw new TelegramError(0); }
  const reader = response.body?.getReader();
  if (!reader) throw new TelegramError(response.status);
  let decoded: unknown;
  try {
    const chunks: Uint8Array[] = [];
    let length = 0;
    for (;;) {
      const result = await reader.read();
      if (result.done) break;
      length += result.value.length;
      if (length > 512_000) throw new TelegramError(response.status);
      chunks.push(result.value);
    }
    decoded = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch { throw new TelegramError(response.status); }
  finally { await reader.cancel().catch(() => undefined); }
  const envelope = Envelope.safeParse(decoded);
  if (!envelope.success || !response.ok || !envelope.data.ok) throw new TelegramError(envelope.success ? envelope.data.error_code ?? response.status : response.status,
    envelope.success ? envelope.data.parameters?.retry_after ?? null : null);
  return envelope.data.result;
}

export async function botIdentity(token: string, signal: AbortSignal) {
  const bot = Bot.safeParse(await request(token, "getMe", {}, signal, 8000));
  if (!bot.success) throw new TelegramError(0);
  const webhook = Webhook.safeParse(await request(token, "getWebhookInfo", {}, signal, 8000));
  if (!webhook.success) throw new TelegramError(0);
  return { key: String(bot.data.id), username: bot.data.username, webhook: !!webhook.data.url };
}

export async function pollTelegram(token: string, offset: number | null, signal: AbortSignal): Promise<ChannelUpdate[]> {
  const updates = Updates.safeParse(await request(token, "getUpdates", { ...(offset === null ? {} : { offset }), limit: 20, timeout: 20,
    allowed_updates: ["message", "callback_query"] }, signal, 25_000));
  if (!updates.success) throw new TelegramError(0);
  return updates.data.sort((a, b) => a.update_id - b.update_id).map(update => {
    const callback = Callback.safeParse(update.callback_query);
    if (callback.success && !callback.data.from.is_bot && callback.data.from.id === callback.data.message.chat.id) {
      return { id: update.update_id, kind: "callback", senderId: String(callback.data.from.id), chatId: String(callback.data.message.chat.id), text: callback.data.data, callbackId: callback.data.id };
    }
    const message = Message.safeParse(update.message);
    if (!message.success || !message.data.from || message.data.from.is_bot || message.data.from.id !== message.data.chat.id ||
        message.data.message_thread_id !== undefined || message.data.forward_origin !== undefined || message.data.forward_date !== undefined) {
      return { id: update.update_id, kind: "ignored" };
    }
    const { from, chat, text, date } = message.data;
    return { id: update.update_id, kind: "message", senderId: String(from.id), chatId: String(chat.id), name: [from.first_name, from.last_name].filter(Boolean).join(" ").slice(0, 160), text, sentAt: date };
  });
}

export async function sendTelegram(token: string, chatId: string, text: string, button: string | null, signal: AbortSignal) {
  const sent = z.object({ message_id: id }).safeParse(await request(token, "sendMessage", { chat_id: chatId, text,
    link_preview_options: { is_disabled: true }, ...(button ? { reply_markup: { inline_keyboard: [[{ text: "Confirm reminder", callback_data: button }]] } } : {}),
  }, signal, 10_000));
  if (!sent.success) throw new TelegramError(0);
  return String(sent.data.message_id);
}

export async function acknowledgeCallback(token: string, callbackId: string, signal: AbortSignal) {
  await request(token, "answerCallbackQuery", { callback_query_id: callbackId }, signal, 5000).catch(() => undefined);
}
