import { createHash } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { Duplex } from "node:stream";

export const discordToken = ["FictionalDiscordBot", "fixture", "NoRealCredential"].join(".");
export const discordBot = "100000000000000001";
export const discordUser = "200000000000000001";
export const discordDm = "300000000000000001";
export const discordGroup = "300000000000000002";

function send(socket: Duplex, message: object) {
  const bytes = Buffer.from(JSON.stringify(message));
  const header = bytes.length < 126 ? Buffer.from([0x81, bytes.length]) : Buffer.from([0x81, 126, bytes.length >> 8, bytes.length & 255]);
  socket.write(Buffer.concat([header, bytes]));
}

export async function discordDouble() {
  const sockets = new Set<Duplex>();
  let sequence = 0;
  let nextMessage = 400000000000000001n;
  const gateway: Array<{ op: number; intents?: number; session?: string; sequence?: number }> = [];
  const calls: Array<{ method: string; path: string }> = [];
  const sent: Array<{ channel: string; id: string; body: Record<string, unknown> }> = [];
  const missed: Array<{ op: number; t: string; s: number; d: object }> = [];
  const settings = { gatewayDown: false, dmBlocked: false };
  const broadcast = (event: object) => { for (const socket of sockets) send(socket, event); };
  const message = (text: string, at: string, options: { user?: string; channel?: string; guild?: boolean; bot?: boolean; id?: string; offline?: boolean } = {}) => {
    const id = options.id ?? String(nextMessage++);
    const event = { op: 0, t: "MESSAGE_CREATE", s: ++sequence, d: { id, channel_id: options.channel ?? discordDm, timestamp: new Date(at).toISOString(),
      content: text, type: 0, ...(options.guild ? { guild_id: "500000000000000001" } : {}),
      author: { id: options.user ?? discordUser, username: "fictional-lantern", bot: !!options.bot } } };
    if (options.offline) missed.push(event); else broadcast(event);
    return id;
  };

  const server = createServer(async (request, response) => {
    const path = request.url ?? "";
    const respond = (status: number, value: object) => { response.writeHead(status, { "content-type": "application/json" }); response.end(JSON.stringify(value)); };
    if (request.headers.authorization !== `Bot ${discordToken}`) { respond(401, { message: "Fictional token refused" }); return; }
    calls.push({ method: request.method ?? "", path });
    if (path === "/api/v10/users/@me") respond(200, { id: discordBot, username: "fictional-nexus", bot: true });
    else if (path === "/api/v10/gateway/bot") respond(200, { url: `ws://127.0.0.1:${(server.address() as AddressInfo).port}/gateway`, session_start_limit: { remaining: 100, reset_after: 5000 } });
    else if (path === `/api/v10/channels/${discordDm}`) respond(200, { id: discordDm, type: 1, recipients: [{ id: discordUser, username: "fictional-lantern" }] });
    else if (path === `/api/v10/channels/${discordGroup}`) respond(200, { id: discordGroup, type: 3, recipients: [{ id: discordUser, username: "fictional-lantern" }] });
    else if (path === `/api/v10/channels/${discordDm}/messages` && request.method === "POST") {
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(Buffer.from(chunk));
      if (settings.dmBlocked) { respond(403, { message: "Cannot message this user" }); return; }
      const id = String(nextMessage++);
      sent.push({ channel: discordDm, id, body: JSON.parse(Buffer.concat(chunks).toString("utf8")) });
      respond(200, { id, channel_id: discordDm });
    } else respond(404, { message: "Unknown fixture route" });
  });

  server.on("upgrade", (request, socket, head) => {
    const key = request.headers["sec-websocket-key"];
    if (settings.gatewayDown || typeof key !== "string" || request.url !== "/gateway?v=10&encoding=json") {
      socket.end("HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n"); return;
    }
    const accept = createHash("sha1").update(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
    socket.on("error", () => socket.destroy());
    send(socket, { op: 10, d: { heartbeat_interval: 700 } });
    let pending: Buffer = Buffer.from(head);
    socket.on("data", chunk => {
      pending = Buffer.concat([pending, Buffer.from(chunk)]);
      while (pending.length >= 2) {
        const opcode = pending[0]! & 15;
        const small = pending[1]! & 127;
        if (small === 127 || !(pending[1]! & 128)) { socket.destroy(); return; }
        const start = small === 126 ? 4 : 2;
        if (pending.length < start + 4) return;
        const size = small === 126 ? pending.readUInt16BE(2) : small;
        if (pending.length < start + 4 + size) return;
        const mask = pending.subarray(start, start + 4);
        const payload = Buffer.from(pending.subarray(start + 4, start + 4 + size));
        pending = pending.subarray(start + 4 + size);
        for (let i = 0; i < payload.length; i++) payload[i] = payload[i]! ^ mask[i % 4]!;
        if (opcode === 8) { socket.end(Buffer.concat([Buffer.from([0x88, payload.length]), payload])); return; }
        if (opcode !== 1) continue;
        const frame = JSON.parse(payload.toString("utf8"));
        switch (frame.op) {
          case 1: send(socket, { op: 11, d: null }); break;
          case 2:
            gateway.push({ op: 2, intents: frame.d.intents });
            if (frame.d.token !== discordToken) { socket.destroy(); return; }
            send(socket, { op: 0, t: "READY", s: ++sequence, d: { session_id: "fictional_session", resume_gateway_url: `ws://127.0.0.1:${(server.address() as AddressInfo).port}/gateway` } });
            break;
          case 6:
            gateway.push({ op: 6, session: frame.d.session_id, sequence: frame.d.seq });
            if (frame.d.token !== discordToken) { socket.destroy(); return; }
            for (const event of missed) if (event.s > frame.d.seq) send(socket, event);
            send(socket, { op: 0, t: "RESUMED", s: ++sequence, d: {} });
            break;
        }
      }
    });
  });

  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return { origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, calls, settings, message, gateway, sent,
    reconnect: () => broadcast({ op: 7, d: null }),
    close: () => new Promise<void>(resolve => { for (const socket of sockets) socket.destroy(); server.closeAllConnections(); server.close(() => resolve()); }) };
}
