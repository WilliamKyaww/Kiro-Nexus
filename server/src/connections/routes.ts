import { randomBytes } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { DiscordToken, MessagingPlatform, NewDiscordConnection, NewTelegramConnection, TelegramConnectionId, TelegramDeliveryId, TelegramPreferences, TelegramToken, type TelegramConnection } from "@nexus/schema";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { workerFor } from "../agent-runtime/routes";
import { readAgentProfiles } from "../agents";
import type { RouteContext } from "../app";
import { NexusError } from "../errors";
import { nonceDigest, receiveUpdate } from "../messaging/inbox";
import { acknowledgeCallback, botIdentity, pollTelegram, sendTelegram, TelegramError } from "../messaging/telegram";
import { checkDiscordDM, discordGateway, discordIdentity, discordInstallUrl, discordTransport } from "../messaging/discord";
import { ChannelError } from "../messaging/adapter";
import { dispatchChannel } from "../messaging/turns";
import { faultDelay } from "../faults";
import { clock } from "../scheduler";
import type { AppState } from "../state";
import { newId, type WorkspaceService } from "../workspace/service";
import { ConnectionSecrets } from "./secrets";
import type { Connection, ConnectionsStore } from "./store";

const Workspace = z.strictObject({ workspaceId: z.string().min(1), workspaceRoot: z.string().min(1), platform: MessagingPlatform.default("telegram") });
const Param = z.strictObject({ id: TelegramConnectionId });
const Settings = z.strictObject({ paused: z.boolean().optional(), preferences: TelegramPreferences.optional() });
const Confirm = z.strictObject({ generation: z.string().regex(/^peer_[0-7][0-9A-HJKMNP-TV-Z]{25}$/) });
const wrongWorkspace = () => new NexusError("CONFLICT", "The workspace changed. Open its Messaging page again.");
const absent = () => new NexusError("NOT_FOUND", "This connection is unavailable in the open workspace.");
const blocked = new Set<Connection["status"]>(["paused", "webhook-conflict", "poller-conflict", "token-refused", "reconnect"]);
const settingsDefault = { replies: true, reminders: false, briefs: false, progress: false };

class ChannelRuntime {
  private readonly polling = new Map<string, { service: WorkspaceService; abort: AbortController; task: Promise<void> }>();
  private lastPair = new Map<string, number>();

  constructor(private readonly state: AppState, readonly platform: MessagingPlatform, private readonly credentials: ConnectionSecrets) {}

  private get label() { return this.platform === "discord" ? "Discord" : "Telegram"; }
  verify(service: WorkspaceService) { if (this.state.service !== service) throw wrongWorkspace(); }
  private changed() { this.state.publish({ type: `${this.platform}.connection.updated` }); }
  private identity(token: string) {
    const check = this.platform === "discord" ? discordIdentity : botIdentity;
    return check(token, AbortSignal.timeout(15_000));
  }
  private setStatus(db: ConnectionsStore, record: Connection, status: Connection["status"], at?: string) {
    db.setStatus(record.id, status, at);
    if (status !== record.status) this.changed();
  }

  async db(service: WorkspaceService, create = false) {
    const store = await workerFor(this.state).openStore(create);
    this.verify(service);
    const binding = store?.binding(service, create);
    return store && binding ? store.connections(binding, this.platform) : null;
  }

  async view(service: WorkspaceService, db: ConnectionsStore, current: Connection): Promise<TelegramConnection> {
    const credential = await this.credentials.storage(current.id);
    this.verify(service);
    const pairing = db.pairing(current.id);
    const pending = pairing && Date.parse(pairing.expiresAt) > clock.now().getTime() ? pairing : null;
    let status = credential === "missing" && current.status !== "paused" ? "reconnect" : current.status;
    if (this.platform === "discord" && status === "ready" && !this.polling.has(current.id)) status = "connecting";
    return { id: current.id, agentId: current.agentId, username: current.username, status, credential, lastContact: current.lastContact,
      preferences: current.preferences, peer: db.peer(current.id), candidate: pending?.candidate ?? null, pairingExpiresAt: pending?.expiresAt ?? null,
      ...(this.platform === "discord" ? { installUrl: discordInstallUrl(current.botId) } : {}) };
  }

  async list(service: WorkspaceService) {
    const db = await this.db(service);
    const current = db?.current();
    return { connection: db && current ? await this.view(service, db, current) : null, deliveries: db && current ? db.outbox().view(current.id) : [],
      workspaceId: service.manifest.workspaceId, workspaceName: service.manifest.name };
  }

  async target(service: WorkspaceService, id: string) {
    const db = await this.db(service);
    const current = db?.current();
    if (!db || !current || current.id !== id) throw absent();
    return { db, current };
  }

  async connect(service: WorkspaceService, body: z.infer<typeof NewTelegramConnection>) {
    if ((await this.db(service))?.current()) throw new NexusError("CONFLICT", "Disconnect the existing bot before connecting another one.");
    const agent = (await readAgentProfiles(service)).find(candidate => candidate.id === body.agentId);
    this.verify(service);
    if (!agent) throw new NexusError("VALIDATION", "Choose a workspace agent.");
    let bot: Awaited<ReturnType<typeof botIdentity>>;
    try { bot = await this.identity(body.token); }
    catch (error) {
      if (error instanceof ChannelError && [401, 403, 404].includes(error.status)) throw new NexusError("VALIDATION", `${this.label} refused this bot token.`);
      throw new NexusError("CONFLICT", `Nexus could not check this ${this.label} bot.`);
    }
    const db = (await this.db(service, true))!;
    const record: Connection = { id: newId("con"), botId: bot.key, username: bot.username, agentId: agent.id, cursor: null,
      status: bot.webhook ? "webhook-conflict" : "connecting", lastContact: clock.now().toISOString(), preferences: settingsDefault };
    if (!db.insert(record)) throw new NexusError("CONFLICT", "This bot or workspace already has a connection in this profile.");
    try { await this.credentials.set(record.id, body.token); this.verify(service); }
    catch (error) { db.remove(record.id); await this.credentials.delete(record.id).catch(() => undefined); throw error; }
    this.changed();
    this.start(service, db, record);
    return this.view(service, db, db.current()!);
  }

  async begin(service: WorkspaceService, id: string) {
    const { db, current } = await this.target(service, id);
    if (db.peer(id)) throw new NexusError("CONFLICT", "This bot already has a paired private chat.");
    if (blocked.has(current.status) || !(await this.credentials.get(id))) throw new NexusError("CONFLICT", "Connect and resume the bot before pairing.");
    this.verify(service);
    if (db.current()?.id !== id || db.peer(id)) throw absent();
    if (Date.now() - (this.lastPair.get(id) ?? 0) < 1000) throw new NexusError("CONFLICT", "Wait a moment before generating another pairing link.");
    this.lastPair.set(id, Date.now());
    const nonce = randomBytes(16).toString("base64url");
    const expiresAt = new Date(clock.now().getTime() + 5 * 60_000).toISOString();
    db.beginPairing(id, nonceDigest(nonce), expiresAt);
    this.changed();
    return this.platform === "discord" ? { command: `!nexus pair ${nonce}`, expiresAt } : { url: `https://t.me/${current.username}?start=${nonce}`, expiresAt };
  }

  async confirm(service: WorkspaceService, id: string, generation: string) {
    const { db, current } = await this.target(service, id);
    const pairing = db.pairing(id);
    if (!pairing?.candidate || pairing.candidate.generation !== generation || Date.parse(pairing.expiresAt) <= clock.now().getTime() || blocked.has(current.status)) {
      throw new NexusError("CONFLICT", "This private pairing request expired or changed. Start a new pairing link.");
    }
    db.confirm(id, pairing.candidate);
    this.changed();
    return this.view(service, db, current);
  }

  async configure(service: WorkspaceService, id: string, settings: z.infer<typeof Settings>) {
    const { db, current } = await this.target(service, id);
    if (settings.preferences) db.setPreferences(id, settings.preferences);
    if (settings.paused === true) {
      db.setStatus(id, "paused");
      await this.stopId(id);
      db.outbox().cancelPending(id);
    } else if (settings.paused === false && blocked.has(current.status)) {
      const token = await this.credentials.get(id);
      this.verify(service);
      if (db.current()?.id !== id) throw absent();
      if (!token) db.setStatus(id, "reconnect");
      else {
        try {
          const bot = await this.identity(token);
          this.verify(service);
          if (db.current()?.id !== id) throw absent();
          db.setStatus(id, bot.webhook ? "webhook-conflict" : "connecting", clock.now().toISOString());
        } catch (error) {
          if (error instanceof NexusError) throw error;
          db.setStatus(id, error instanceof ChannelError && [401, 403, 404].includes(error.status) ? "token-refused" : "offline");
        }
        const next = db.current();
        if (next?.id === id) this.start(service, db, next);
      }
    }
    this.changed();
    return this.view(service, db, db.current()!);
  }

  async reconnect(service: WorkspaceService, id: string, token: string) {
    const { db, current } = await this.target(service, id);
    let bot: Awaited<ReturnType<typeof botIdentity>>;
    try { bot = await this.identity(token); }
    catch { throw new NexusError("VALIDATION", `Nexus could not verify this ${this.label} bot token.`); }
    this.verify(service);
    if (bot.key !== current.botId || db.current()?.id !== id) throw new NexusError("CONFLICT", "This token belongs to a different bot.");
    await this.stopId(id);
    this.verify(service);
    if (db.current()?.id !== id) throw absent();
    await this.credentials.set(id, token);
    this.verify(service);
    if (db.current()?.id !== id) { await this.credentials.delete(id); throw absent(); }
    if (this.platform === "discord") db.saveGateway(id, null);
    db.setStatus(id, bot.webhook ? "webhook-conflict" : "connecting", clock.now().toISOString());
    const fresh = db.current()!;
    this.start(service, db, fresh);
    this.changed();
    return this.view(service, db, fresh);
  }

  async disconnect(service: WorkspaceService, id: string) {
    const { db } = await this.target(service, id);
    db.setStatus(id, "paused");
    await this.stopId(id);
    this.verify(service);
    await this.credentials.delete(id);
    db.remove(id);
    this.lastPair.delete(id);
    this.changed();
    return { ok: true };
  }

  async resume(service: WorkspaceService) {
    const db = await this.db(service);
    const current = db?.current();
    if (db && current) this.start(service, db, current);
  }

  private start(service: WorkspaceService, db: ConnectionsStore, record: Connection) {
    if (blocked.has(record.status) || this.polling.has(record.id) || this.state.service !== service) return;
    const abort = new AbortController();
    const run = this.platform === "discord" ? this.discord(service, db, record, abort.signal) : this.poll(service, db, record.id, abort.signal);
    const task = run.catch(() => {
      if (this.state.service === service && !abort.signal.aborted) { db.setStatus(record.id, "offline"); this.changed(); }
    }).finally(() => this.polling.delete(record.id));
    this.polling.set(record.id, { service, abort, task });
  }

  private async poll(service: WorkspaceService, db: ConnectionsStore, id: string, signal: AbortSignal) {
    const token = await this.credentials.get(id);
    if (!token) { db.setStatus(id, "reconnect"); this.changed(); return; }
    db.outbox().recover(id);
    while (!signal.aborted && this.state.service === service) {
      const record = db.current();
      if (!record || record.id !== id || blocked.has(record.status)) return;
      let wait = 200;
      try {
        const updates = await pollTelegram(token, record.cursor, signal);
        if (signal.aborted || this.state.service !== service) return;
        for (const update of updates) if (receiveUpdate(db, record, update, token)) this.changed();
        this.setStatus(db, record, "ready", clock.now().toISOString());
        if (updates.length && db.peer(id)) await faultDelay("telegram:after-receipt");
        if (!signal.aborted && this.state.service === service) await dispatchChannel(this.state, service, db, db.current()!, {
          send: (chat, text, button, request) => sendTelegram(token, chat, text, button, request),
          acknowledge: (callback, request) => acknowledgeCallback(token, callback, request),
        }, signal).catch(() => undefined);
      } catch (failure) {
        if (signal.aborted || this.state.service !== service) return;
        if (!(failure instanceof TelegramError)) throw failure;
        if ([401, 403, 404].includes(failure.status)) { this.setStatus(db, record, "token-refused"); return; }
        if (failure.status === 409) { this.setStatus(db, record, "poller-conflict"); return; }
        this.setStatus(db, record, "offline");
        wait = Math.min(60_000, Math.max(1500, (failure.retrySeconds ?? 3) * 1000));
      }
      await delay(wait, undefined, { signal }).catch(() => undefined);
    }
  }

  private async discord(service: WorkspaceService, db: ConnectionsStore, record: Connection, signal: AbortSignal) {
    const { id, botId } = record;
    this.setStatus(db, record, "connecting");
    const token = await this.credentials.get(id);
    if (!token) { db.setStatus(id, "reconnect"); this.changed(); return; }
    db.outbox().recover(id);
    const transport = discordTransport(token);
    while (!signal.aborted && this.state.service === service) {
      const active = db.current();
      if (!active || active.id !== id || blocked.has(active.status)) return;
      this.setStatus(db, active, "connecting");
      const connection = new AbortController();
      const lifetime = AbortSignal.any([signal, connection.signal]);
      let sending: Promise<void> | undefined;
      const dispatch = () => {
        const current = db.current();
        if (sending || lifetime.aborted || this.state.service !== service || current?.id !== id || current.status !== "ready") return;
        sending = dispatchChannel(this.state, service, db, current, transport, lifetime).catch(() => undefined).finally(() => { sending = undefined; });
      };
      const timer = setInterval(dispatch, 500);
      let wait = 1500;
      try {
        const outcome = await discordGateway(token, botId, {
          resume: db.gateway(id),
          ready: (resume, sequence) => {
            if (resume) db.saveGateway(id, resume); else db.advanceGateway(id, sequence);
            const current = db.current();
            if (current?.id === id && !lifetime.aborted) this.setStatus(db, current, "ready", clock.now().toISOString());
            dispatch();
          },
          sequence: sequence => db.advanceGateway(id, sequence),
          message: async (update, sequence) => {
            const current = db.current();
            if (lifetime.aborted || this.state.service !== service || current?.id !== id || blocked.has(current.status)) return;
            const peer = db.peer(id);
            if (!peer) {
              const pairing = db.pairing(id);
              const nonce = update.text?.match(/^\/start ([A-Za-z0-9_-]{22})$/)?.[1];
              if (!pairing?.nonceHash || !nonce || nonceDigest(nonce) !== pairing.nonceHash || !update.chatId || !update.senderId ||
                Date.parse(pairing.expiresAt) <= clock.now().getTime() || !(await checkDiscordDM(token, update.chatId, update.senderId, botId, lifetime))) {
                if (!lifetime.aborted) db.record(id, update.id, "ignored", undefined, undefined, sequence);
                return;
              }
            }
            const latest = db.current();
            if (lifetime.aborted || this.state.service !== service || latest?.id !== id || blocked.has(latest.status)) return;
            if (receiveUpdate(db, latest, update, token, sequence)) this.changed();
            dispatch();
          },
        }, lifetime);
        if (signal.aborted) return;
        if (outcome.reset) db.saveGateway(id, null);
        if (outcome.stop) { this.setStatus(db, db.current()!, "token-refused"); return; }
        this.setStatus(db, db.current()!, "offline");
        if (outcome.timeout) wait = Math.max(wait, Math.min(60_000, outcome.timeout));
      } catch (error) {
        if (signal.aborted || this.state.service !== service) return;
        const refused = error instanceof ChannelError && [401, 403, 404].includes(error.status);
        this.setStatus(db, db.current()!, refused ? "token-refused" : "offline");
        if (refused) return;
        if (error instanceof ChannelError && error.retrySeconds) wait = Math.max(wait, Math.min(60_000, error.retrySeconds * 1000));
      } finally {
        clearInterval(timer); connection.abort(); await sending;
      }
      await delay(wait, undefined, { signal }).catch(() => undefined);
    }
  }

  async retry(service: WorkspaceService, id: string, deliveryId: string, confirmUnknown: boolean) {
    const { db, current } = await this.target(service, id);
    if (current.status !== "ready" || !db.peer(id)) throw new NexusError("CONFLICT", `Resume the paired ${this.label} connection first.`);
    if (!db.outbox().retry(id, deliveryId, confirmUnknown)) throw new NexusError("CONFLICT", "Confirm an unknown delivery before sending it again.");
    this.state.publish({ type: `${this.platform}.delivery.updated` });
    return { ok: true };
  }

  private async stopId(id: string) {
    const poll = this.polling.get(id);
    poll?.abort.abort();
    await poll?.task;
  }

  async stop(service: WorkspaceService) {
    await Promise.allSettled([...this.polling].filter(([, poll]) => poll.service === service).map(([id]) => this.stopId(id)));
  }
}

const instances = new WeakMap<AppState, Record<MessagingPlatform, ChannelRuntime>>();
function channelsFor(state: AppState) {
  let instance = instances.get(state);
  if (!instance) {
    const secrets = new ConnectionSecrets(state.profileDir);
    instance = { telegram: new ChannelRuntime(state, "telegram", secrets), discord: new ChannelRuntime(state, "discord", secrets) };
    instances.set(state, instance);
  }
  return instance;
}

export function installMessaging(state: AppState) {
  const channels = Object.values(channelsFor(state));
  state.onClose.unshift(async service => { await Promise.allSettled(channels.map(channel => channel.stop(service))); });
  state.bus.on("event", (event: { type: string }) => {
    const service = state.service;
    if (event.type === "workspace.changed" && service) void Promise.allSettled(channels.map(channel => channel.resume(service)));
  });
}

export function connectionRoutes(state: AppState) {
  return (app: FastifyInstance, { parse }: RouteContext) => {
    const channels = channelsFor(state);
    function target(query: unknown) {
      const { workspaceId, workspaceRoot, platform } = parse(Workspace, query);
      const service = state.requireService();
      if (service.manifest.workspaceId !== workspaceId || service.root !== workspaceRoot) throw wrongWorkspace();
      return { service, channel: channels[platform] };
    }
    const idOf = (request: { params: unknown }) => parse(Param, request.params).id;
    app.get("/api/v1/connections", async request => { const { channel, service } = target(request.query); return channel.list(service); });
    app.post("/api/v1/connections", async (request, reply) => {
      const { channel, service } = target(request.query);
      return reply.code(201).send(await channel.connect(service, parse(channel.platform === "discord" ? NewDiscordConnection : NewTelegramConnection, request.body)));
    });
    app.post("/api/v1/connections/:id/pair", async request => { const { channel, service } = target(request.query); return channel.begin(service, idOf(request)); });
    app.post("/api/v1/connections/:id/confirm", async request => { const { channel, service } = target(request.query); return channel.confirm(service, idOf(request), parse(Confirm, request.body).generation); });
    app.post("/api/v1/connections/:id/reconnect", async request => {
      const { channel, service } = target(request.query);
      const token = channel.platform === "discord" ? DiscordToken : TelegramToken;
      return channel.reconnect(service, idOf(request), parse(z.strictObject({ token }), request.body).token);
    });
    app.patch("/api/v1/connections/:id", async request => { const { channel, service } = target(request.query); return channel.configure(service, idOf(request), parse(Settings, request.body)); });
    app.delete("/api/v1/connections/:id", async request => { const { channel, service } = target(request.query); return channel.disconnect(service, idOf(request)); });
    app.post("/api/v1/connections/:id/deliveries/:deliveryId/retry", async request => {
      const { id, deliveryId } = parse(Param.extend({ deliveryId: TelegramDeliveryId }), request.params);
      const { confirmUnknown } = parse(z.strictObject({ confirmUnknown: z.boolean().default(false) }), request.body);
      const { channel, service } = target(request.query);
      return channel.retry(service, id, deliveryId, confirmUnknown);
    });
  };
}
