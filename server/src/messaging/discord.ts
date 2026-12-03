import { z } from "zod";
import type { GatewayResume } from "../connections/store";
import { ChannelError, type ChannelTransport, type ChannelUpdate } from "./adapter";

const Snowflake = z.string().regex(/^\d{17,20}$/);
const Actor = z.object({ id: Snowflake, username: z.string().min(1).max(80), global_name: z.string().max(80).nullish(), bot: z.boolean().optional(), system: z.boolean().optional() });
const Message = z.object({ id: Snowflake, channel_id: Snowflake, author: Actor, timestamp: z.iso.datetime({ offset: true }),
  content: z.string().max(8000), type: z.literal(0), guild_id: z.undefined().optional(), webhook_id: z.undefined().optional(), message_snapshots: z.undefined().optional() });
const DM = z.object({ id: Snowflake, type: z.literal(1), recipients: z.array(Actor).min(1).max(2) });
const GatewayUrl = z.object({ url: z.string().max(200), session_start_limit: z.object({ remaining: z.number().int().nonnegative(), reset_after: z.number().nonnegative() }).optional() });
const Session = z.object({ session_id: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/), resume_gateway_url: z.string().max(200) });
const Event = z.object({ op: z.number().int(), d: z.unknown(), t: z.string().nullish(), s: z.number().int().nonnegative().nullish() });
const Hello = z.object({ heartbeat_interval: z.number().int().min(100).max(120_000) });

function fixtureOrigin() {
  const raw = process.env.NEXUS_DISCORD_FIXTURE_ORIGIN;
  if (!raw) return null;
  const parsed = new URL(raw);
  if (raw !== parsed.origin || parsed.protocol !== "http:" || parsed.hostname !== "127.0.0.1" || !parsed.port) throw new ChannelError(0);
  return parsed;
}

function gatewayUrl(raw: string) {
  const parsed = new URL(raw);
  const fixture = fixtureOrigin();
  const allowed = fixture ? parsed.protocol === "ws:" && parsed.host === fixture.host && parsed.pathname === "/gateway"
    : parsed.protocol === "wss:" && /^gateway(?:-[a-z0-9-]+)?\.discord\.gg$/.test(parsed.hostname) && !parsed.port && parsed.pathname === "/";
  if (!allowed || parsed.username || parsed.password || parsed.search || parsed.hash) throw new ChannelError(0);
  return parsed;
}

async function rest(token: string, path: string, signal: AbortSignal, body?: object) {
  let response: Response;
  try {
    const origin = fixtureOrigin()?.origin ?? "https://discord.com";
    response = await fetch(`${origin}/api/v10${path}`, { method: body ? "POST" : "GET", redirect: "error",
      headers: { authorization: `Bot ${token}`, "user-agent": "DiscordBot (https://github.com/WilliamKyaww/Kiro-Nexus, 0.1.0)", ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]) });
  } catch { throw new ChannelError(0); }
  const reader = response.body?.getReader();
  if (!reader) throw new ChannelError(response.status);
  let json: unknown;
  try {
    const parts: Uint8Array[] = [];
    let bytes = 0;
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.length;
      if (bytes > 128_000) throw new ChannelError(response.status);
      parts.push(chunk.value);
    }
    json = JSON.parse(Buffer.concat(parts).toString("utf8"));
  } catch { throw new ChannelError(response.status); }
  finally { await reader.cancel().catch(() => undefined); }
  if (!response.ok) {
    const retry = response.headers.get("retry-after");
    const rate = z.object({ retry_after: z.number().positive() }).safeParse(json);
    throw new ChannelError(response.status, rate.success ? rate.data.retry_after : retry ? Number(retry) || null : null);
  }
  return json;
}

export async function discordIdentity(token: string, signal: AbortSignal) {
  const actor = Actor.safeParse(await rest(token, "/users/@me", signal));
  if (!actor.success || !actor.data.bot) throw new ChannelError(401);
  return { key: actor.data.id, username: actor.data.username, webhook: false };
}

export const discordInstallUrl = (id: string) => `https://discord.com/oauth2/authorize?client_id=${Snowflake.parse(id)}&scope=bot&permissions=0&integration_type=0`;

export async function checkDiscordDM(token: string, id: string, sender: string, bot: string, signal: AbortSignal) {
  const channel = DM.safeParse(await rest(token, `/channels/${Snowflake.parse(id)}`, signal));
  return channel.success && channel.data.id === id && channel.data.recipients.some(member => member.id === sender && !member.bot && !member.system)
    && channel.data.recipients.every(member => member.id === sender || member.id === bot);
}

export function discordTransport(token: string): ChannelTransport {
  return { async send(chatId, text, confirmation, signal) {
    const content = confirmation ? `${text}\n\nReply with \`!nexus confirm ${confirmation}\` in this DM.` : text;
    const response = z.object({ id: Snowflake, channel_id: Snowflake }).safeParse(await rest(token, `/channels/${Snowflake.parse(chatId)}/messages`, signal,
      { content: content.slice(0, 2000), allowed_mentions: { parse: [] }, flags: 4 }));
    if (!response.success || response.data.channel_id !== chatId) throw new ChannelError(0);
    return response.data.id;
  } };
}

type Hooks = {
  resume: GatewayResume | null;
  ready: (session: GatewayResume | null, sequence: number) => void;
  sequence: (sequence: number) => void;
  message: (update: ChannelUpdate, sequence: number) => Promise<void>;
};

export async function discordGateway(token: string, botId: string, hooks: Hooks, signal: AbortSignal): Promise<{ reset: boolean; stop: boolean; timeout?: number }> {
  let raw = hooks.resume?.url;
  if (!raw) {
    const gateway = GatewayUrl.safeParse(await rest(token, "/gateway/bot", signal));
    if (!gateway.success) throw new ChannelError(0);
    if (gateway.data.session_start_limit?.remaining === 0) return { reset: false, stop: false, timeout: gateway.data.session_start_limit.reset_after };
    raw = gateway.data.url;
  }
  const url = gatewayUrl(raw);
  url.search = "v=10&encoding=json";
  signal.throwIfAborted();
  const socket = new WebSocket(url);

  return new Promise((resolve, reject) => {
    let chain = Promise.resolve();
    let queued = 0;
    let sequence = hooks.resume?.sequence ?? null;
    let heartbeat: ReturnType<typeof setTimeout> | undefined;
    let awaiting = false;
    let closing = false;
    let failed = false;
    let reset = false;
    let deadline = setTimeout(() => disconnect(), 12_000);
    const send = (op: number, d: unknown) => { if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ op, d })); };
    const beat = () => { awaiting = true; send(1, sequence); };
    function disconnect() { if (!closing) { closing = true; socket.close(4000); } }
    const stop = () => disconnect();
    signal.addEventListener("abort", stop, { once: true });
    socket.addEventListener("error", () => disconnect());
    socket.addEventListener("close", event => {
      closing = true;
      clearTimeout(deadline); clearTimeout(heartbeat);
      signal.removeEventListener("abort", stop);
      void chain.then(() => resolve({ reset: reset || [4007, 4009].includes(event.code), stop: [4004, 4010, 4011, 4012, 4013, 4014].includes(event.code) })).catch(reject);
    });

    socket.addEventListener("message", event => {
      if (closing || signal.aborted) return;
      if (typeof event.data !== "string" || event.data.length > 512_000) { disconnect(); return; }
      let frame: z.infer<typeof Event>;
      try { frame = Event.parse(JSON.parse(event.data)); } catch { disconnect(); return; }
      if (frame.op === 11) { awaiting = false; return; }
      if (frame.op === 1) { beat(); return; }
      if (frame.op === 7 || frame.op === 9) { reset = frame.op === 9 && frame.d !== true; disconnect(); return; }
      if (frame.op === 10) {
        const hello = Hello.safeParse(frame.d);
        if (!hello.success || heartbeat) { disconnect(); return; }
        clearTimeout(deadline);
        deadline = setTimeout(() => disconnect(), 30_000);
        const interval = hello.data.heartbeat_interval;
        const nextBeat = () => {
          if (awaiting) { disconnect(); return; }
          beat(); heartbeat = setTimeout(nextBeat, interval);
        };
        heartbeat = setTimeout(nextBeat, Math.floor(Math.random() * interval));
        if (hooks.resume) send(6, { token, session_id: hooks.resume.session, seq: hooks.resume.sequence });
        // DIRECT_MESSAGES only. Discord includes content in a DM with the bot.
        else send(2, { token, intents: 1 << 12, properties: { os: process.platform, browser: "Nexus", device: "Nexus" } });
        return;
      }
      if (frame.op !== 0 || frame.s == null || !frame.t) return;
      if (queued >= 32) { disconnect(); return; }
      const seq = frame.s;
      queued++;
      chain = chain.then(async () => {
        if (failed || signal.aborted) return;
        if (frame.t === "READY") {
          const session = Session.parse(frame.d);
          const resume = gatewayUrl(session.resume_gateway_url).toString();
          clearTimeout(deadline);
          hooks.ready({ session: session.session_id, url: resume, sequence: seq }, seq);
        } else if (frame.t === "RESUMED") {
          clearTimeout(deadline);
          hooks.ready(null, seq);
        }
        else {
          const parsed = frame.t === "MESSAGE_CREATE" ? Message.safeParse(frame.d) : null;
          if (parsed?.success && parsed.data.author.id !== botId && !parsed.data.author.bot && !parsed.data.author.system) {
            const { id, channel_id: chatId, author, content, timestamp } = parsed.data;
            const pair = /^!nexus pair ([A-Za-z0-9_-]{22})$/.exec(content.trim());
            const confirm = /^!nexus confirm (tdr_[0-7][0-9A-HJKMNP-TV-Z]{25})$/.exec(content.trim());
            await hooks.message({ id, kind: confirm ? "callback" : "message", senderId: author.id, chatId, name: author.global_name ?? author.username,
              text: pair ? `/start ${pair[1]}` : confirm ? confirm[1] : content, sentAt: Date.parse(timestamp) / 1000 }, seq);
          } else hooks.sequence(seq);
        }
        sequence = seq;
      }).catch(() => { failed = true; disconnect(); }).finally(() => { queued--; });
    });
  });
}
