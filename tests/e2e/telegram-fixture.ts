import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

export const fictionalToken = `123456789:${"Fictional_telegram_sentinel_4f2a"}`;
export const fictionalSender = 7654321;
export const botUsername = "fictional_nexus_pilot_bot";

export function telegramMessage(id: number, text: string, at: string, options: { user?: number; group?: boolean; bot?: boolean; forwarded?: boolean } = {}) {
  const user = options.user ?? fictionalSender;
  return { update_id: id, message: { message_id: id, date: Date.parse(at) / 1000, from: { id: user, is_bot: !!options.bot, first_name: "Fictional Lantern" },
    chat: { id: options.group ? -12345 : user, type: options.group ? "group" : "private" }, text,
    ...(options.forwarded ? { forward_origin: { type: "hidden_user" } } : {}) } };
}

export function telegramTap(id: number, data: string, user = fictionalSender) {
  return { update_id: id, callback_query: { id: `callback-${id}`, data, from: { id: user, is_bot: false, first_name: "Fictional Lantern" },
    message: { chat: { id: user, type: "private" } } } };
}

export async function telegramDouble() {
  const settings = { webhook: false, conflict: false, refused: false, ignoreOffset: false, send: "ok" as "ok" | "rate" | "lost" };
  const calls: Array<{ method: string; body: Record<string, unknown> }> = [];
  const updates: Array<{ update_id: number }> = [];
  const sent: Array<Record<string, unknown>> = [];
  const server = createServer(async (request, response) => {
    const methods = /\/bot([^/]+)\/([A-Za-z]+)$/.exec(request.url ?? "");
    const reply = (status: number, result: unknown, extra: object = {}) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(status === 200 ? { ok: true, result } : { ok: false, error_code: status, description: `Fictional error ${fictionalToken}`, ...extra }));
    };
    if (!methods || methods[1] !== fictionalToken || settings.refused) return reply(401, null);
    const buffers: Buffer[] = [];
    for await (const chunk of request) buffers.push(Buffer.from(chunk));
    const body = JSON.parse(Buffer.concat(buffers).toString("utf8") || "{}");
    const method = methods[2]!;
    calls.push({ method, body });
    if (method === "getMe") reply(200, { id: 123456789, is_bot: true, username: botUsername });
    else if (method === "getWebhookInfo") reply(200, { url: settings.webhook ? "https://fictional.invalid/bot-hook" : "" });
    else if (method === "getUpdates") reply(settings.conflict ? 409 : 200, updates.filter(update => settings.ignoreOffset || update.update_id >= (body.offset ?? 0)).slice(0, 20));
    else if (method === "sendMessage") {
      if (settings.send === "rate") { reply(429, null, { parameters: { retry_after: 1 } }); return; }
      sent.push(body);
      if (settings.send === "lost") { request.socket.destroy(); return; }
      reply(200, { message_id: sent.length });
    } else if (method === "answerCallbackQuery") reply(200, true);
    else reply(404, null);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return { origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, settings, calls, updates, sent,
    close: () => new Promise<void>(resolve => { server.closeAllConnections(); server.close(() => resolve()); }) };
}
