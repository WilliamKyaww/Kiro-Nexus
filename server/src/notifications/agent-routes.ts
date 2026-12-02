import {
  AgentNotificationId, AgentNotificationPreferences, NativeAgentAcknowledgement,
  type AgentNotification, type AgentNotificationPreferences as Preferences, type NativeAgentNotification,
} from "@nexus/schema";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { workerFor } from "../agent-runtime/routes";
import { readArtifacts } from "../artifacts/store";
import type { RouteContext } from "../app";
import { ConversationStore } from "../ask/conversations";
import { NexusError } from "../errors";
import { clock } from "../scheduler";
import type { AppState } from "../state";
import type { WorkspaceService } from "../workspace/service";
import { isQuiet } from "./agent-delivery";

const defaults = { desktop: true, summaryOnly: true, quietFrom: null, quietTo: null };
const Id = z.strictObject({ id: AgentNotificationId });
const Retry = z.strictObject({ confirmUnknown: z.boolean().default(false) });
const gone = () => new NexusError("NOT_FOUND", "This notification is not in the open workspace.");
type NativeStatus = { available: boolean; reason: string | null };

class AgentNotifications {
  private native: NativeStatus | null = null;
  private send: ((notice: NativeAgentNotification) => void) | null = null;
  private ticking = false;

  constructor(private readonly state: AppState) {}

  connect(send: (notice: NativeAgentNotification) => void) { this.send = send; }
  setNative(native: NativeStatus) { this.native = native; }
  private changed() { this.state.publish({ type: "agent.notifications.updated" }); }

  private async open(service: WorkspaceService, create = false) {
    const store = await workerFor(this.state).openStore(create);
    if (this.state.service !== service) throw gone();
    const binding = store?.binding(service, create);
    return store && binding ? { store, binding, delivery: store.notifications(binding) } : null;
  }

  private display(item: AgentNotification, preferences: Preferences, service: WorkspaceService) {
    if (item.delivery !== "pending") return item;
    const delivery = !preferences.desktop ? "unavailable" : !this.send || !this.native ? "offline" : !this.native.available ? "unavailable"
      : isQuiet(preferences, clock.now(), service.manifest.timeZone) ? "quiet" : item.delivery;
    return { ...item, delivery } satisfies AgentNotification;
  }

  async tick(service: WorkspaceService) {
    if (this.ticking || this.state.service !== service) return;
    this.ticking = true;
    try {
      const db = await this.open(service);
      if (!db) return;
      const now = clock.now();
      if (db.delivery.expireAttempts(new Date(now.getTime() - 30_000).toISOString())) this.changed();
      if (!this.send || !this.native) return;
      const preferences = db.delivery.preferences();
      if (!preferences.desktop || isQuiet(preferences, now, service.manifest.timeZone)) return;
      let changed = false;
      for (const notice of db.delivery.pending()) {
        if (this.state.service !== service) break;
        if (!this.native.available || (preferences.summaryOnly && notice.kind === "approval")) {
          changed = db.delivery.delivery(notice.id, "unavailable", now.toISOString()).changed || changed;
          continue;
        }
        const { changed: claimed, attemptId } = db.delivery.delivery(notice.id, "sending", now.toISOString());
        if (!claimed || !attemptId) continue;
        changed = true;
        try {
          this.send({ id: notice.id, attemptId, workspaceId: service.manifest.workspaceId, title: notice.title, body: "Open Nexus to see this notification." });
        } catch { db.delivery.acknowledge(notice.id, attemptId, "failed", now.toISOString()); }
      }
      if (changed) this.changed();
    } finally { this.ticking = false; }
  }

  async acknowledge(value: unknown) {
    const payload = NativeAgentAcknowledgement.safeParse(value);
    const service = this.state.service;
    if (!payload.success || !service) return;
    const db = await this.open(service);
    if (db?.delivery.acknowledge(payload.data.id, payload.data.attemptId, payload.data.result, clock.now().toISOString())) this.changed();
  }

  async list() {
    const service = this.state.requireService();
    const db = await this.open(service);
    const preferences = db?.delivery.preferences() ?? defaults;
    const notifications = db?.delivery.list().map(item => this.display(item, preferences, service)) ?? [];
    return { notifications, preferences, workspaceId: service.manifest.workspaceId, unseen: notifications.filter(item => !item.readAt).length };
  }

  async settings(preferences: Preferences) {
    const service = this.state.requireService();
    const db = await this.open(service, true);
    db!.delivery.savePreferences(preferences);
    this.changed();
    return this.list();
  }

  async openTarget(id: string, mark = false) {
    const service = this.state.requireService();
    const db = await this.open(service);
    const item = db?.delivery.get(id);
    if (!item || !db) throw gone();
    let artifactId: string | null = null;
    if (item.target.type === "run") {
      const run = db.store.byId(db.binding, item.target.runId);
      if (!run || run.conversationId !== item.target.conversationId) throw gone();
      if (item.target.approvalId && !db.store.approval(db.binding, item.target.approvalId)) throw gone();
      await new ConversationStore(service).get(run.conversationId);
      if (item.kind === "brief") {
        const file = await readArtifacts(service).catch(() => null);
        artifactId = file?.entries.find(entry => entry.workspaceId === service.manifest.workspaceId && entry.runId === run.runId && entry.origin === "generated")?.id ?? null;
      }
      if (this.state.service !== service) throw gone();
    } else if (db.store.jobs(db.binding).slot(item.target.slotId)?.jobId !== item.target.jobId) throw gone();
    if (mark && !item.readAt) {
      const now = clock.now().toISOString();
      if (db.delivery.read(id, now)) { item.readAt = now; this.changed(); }
    }
    return { notification: this.display(item, db.delivery.preferences(), service), workspaceId: service.manifest.workspaceId, artifactId };
  }

  async retry(id: string, confirmUnknown: boolean) {
    const service = this.state.requireService();
    const db = await this.open(service);
    const item = db?.delivery.get(id);
    if (!db || !item) throw gone();
    if (item.delivery === "outcome_unknown" && !confirmUnknown) throw new NexusError("CONFLICT", "The desktop may have shown this notification. Confirm to try delivery again.");
    if (!["failed", "unavailable", "outcome_unknown"].includes(item.delivery)) throw new NexusError("CONFLICT", "This desktop delivery does not need a retry.");
    db.delivery.delivery(id, "pending", clock.now().toISOString());
    this.changed();
    await this.tick(service);
    return this.display(db.delivery.get(id)!, db.delivery.preferences(), service);
  }
}

const services = new WeakMap<AppState, AgentNotifications>();
export function notificationsFor(state: AppState) {
  let delivery = services.get(state);
  if (!delivery) { delivery = new AgentNotifications(state); services.set(state, delivery); }
  return delivery;
}

export function agentNotificationRoutes(state: AppState) {
  return (app: FastifyInstance, { parse }: RouteContext) => {
    const delivery = notificationsFor(state);
    app.get("/api/v1/agent-notifications", async () => delivery.list());
    app.put("/api/v1/agent-notifications/settings", async request => delivery.settings(parse(AgentNotificationPreferences, request.body)));
    app.get("/api/v1/agent-notifications/:id", async request => delivery.openTarget(parse(Id, request.params).id));
    app.post("/api/v1/agent-notifications/:id/read", async request => delivery.openTarget(parse(Id, request.params).id, true));
    app.post("/api/v1/deliveries/:id/retry", async request => delivery.retry(parse(Id, request.params).id, parse(Retry, request.body).confirmUnknown));
  };
}
