import {
  AgentNotificationKind, AgentNotificationPreferences, AgentNotificationTarget, NativeDeliveryState, localTimeOf,
  type AgentNotification, type AgentNotificationPreferences as Preferences,
} from "@nexus/schema";
import type { DatabaseSync } from "node:sqlite";
import { newId } from "../workspace/service";

export const agentDeliveryTables = `
  CREATE TABLE agent_notifications (
    id TEXT PRIMARY KEY, binding TEXT NOT NULL REFERENCES workspace_bindings(id), dedupe TEXT NOT NULL,
    kind TEXT NOT NULL, title TEXT NOT NULL, detail TEXT NOT NULL, createdAt TEXT NOT NULL, readAt TEXT, target TEXT NOT NULL,
    UNIQUE(binding, dedupe)
  ) STRICT;
  CREATE INDEX agent_notifications_binding ON agent_notifications(binding, createdAt);
  CREATE TABLE agent_outbox (
    notificationId TEXT NOT NULL REFERENCES agent_notifications(id), surface TEXT NOT NULL, status TEXT NOT NULL,
    attemptId TEXT, updatedAt TEXT NOT NULL, PRIMARY KEY(notificationId, surface)
  ) STRICT, WITHOUT ROWID;
  CREATE TABLE agent_notification_preferences (binding TEXT PRIMARY KEY REFERENCES workspace_bindings(id), json TEXT NOT NULL) STRICT;
  PRAGMA user_version = 5;
`;

type NotificationInput = Pick<AgentNotification, "kind" | "title" | "detail" | "createdAt" | "target">;
const defaults: Preferences = { desktop: true, summaryOnly: true, quietFrom: null, quietTo: null };

export function isQuiet(prefs: Preferences, instant: Date, zone: string) {
  if (prefs.quietFrom === null || prefs.quietTo === null) return false;
  const time = localTimeOf(instant, zone);
  return prefs.quietFrom < prefs.quietTo ? time >= prefs.quietFrom && time < prefs.quietTo : time >= prefs.quietFrom || time < prefs.quietTo;
}

export class AgentDeliveryStore {
  constructor(private readonly db: DatabaseSync, private readonly binding: string) {}

  /** The caller holds the same transaction as the completed job slot. */
  record(dedupe: string, input: NotificationInput) {
    const id = newId("ntf");
    const inserted = this.db.prepare("INSERT INTO agent_notifications VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?) ON CONFLICT(binding, dedupe) DO NOTHING")
      .run(id, this.binding, dedupe, input.kind, input.title, input.detail.slice(0, 2400), input.createdAt, JSON.stringify(input.target));
    if (inserted.changes) this.db.prepare("INSERT INTO agent_outbox VALUES (?, 'native', 'pending', NULL, ?)").run(id, input.createdAt);
  }

  preferences(): Preferences {
    const row = this.db.prepare("SELECT json FROM agent_notification_preferences WHERE binding = ?").get(this.binding);
    return row ? AgentNotificationPreferences.parse(JSON.parse(String(row.json))) : defaults;
  }

  savePreferences(value: Preferences) {
    this.db.prepare("INSERT INTO agent_notification_preferences VALUES (?, ?) ON CONFLICT(binding) DO UPDATE SET json=excluded.json")
      .run(this.binding, JSON.stringify(value));
  }

  list() { return this.rows("1 = 1", [], 100); }
  get(id: string) { return this.rows("n.id = ?", [id], 1)[0] ?? null; }
  pending() { return this.rows("o.status = 'pending'", [], 20); }

  private rows(where: string, params: string[], limit: number): AgentNotification[] {
    return this.db.prepare(`SELECT n.*, o.status FROM agent_notifications n JOIN agent_outbox o ON o.notificationId=n.id AND o.surface='native'
      WHERE n.binding = ? AND ${where} ORDER BY n.createdAt DESC, n.rowid DESC LIMIT ?`).all(this.binding, ...params, limit).map(row => ({
      id: String(row.id), kind: AgentNotificationKind.parse(row.kind), title: String(row.title), detail: String(row.detail), createdAt: String(row.createdAt),
      readAt: typeof row.readAt === "string" ? row.readAt : null, target: AgentNotificationTarget.parse(JSON.parse(String(row.target))), delivery: NativeDeliveryState.parse(row.status),
    }));
  }

  read(id: string, at: string) {
    return this.db.prepare("UPDATE agent_notifications SET readAt = COALESCE(readAt, ?) WHERE binding = ? AND id = ?").run(at, this.binding, id).changes > 0;
  }

  delivery(id: string, state: "pending" | "sending" | "unavailable", now: string) {
    const attemptId = state === "sending" ? newId("att") : null;
    const prior = state === "pending" ? ['failed', 'unavailable', 'outcome_unknown'] : ['pending'];
    const changed = this.db.prepare(`UPDATE agent_outbox SET status = ?, updatedAt = ?, attemptId = ?
      WHERE notificationId = ? AND surface = 'native' AND status IN (${prior.map(() => "?").join(",")})
        AND EXISTS (SELECT 1 FROM agent_notifications WHERE id = ? AND binding = ?)`)
      .run(state, now, attemptId, id, ...prior, id, this.binding).changes > 0;
    return { attemptId, changed };
  }

  acknowledge(id: string, attemptId: string, status: "delivered" | "failed" | "unavailable", at: string) {
    return this.db.prepare(`UPDATE agent_outbox SET status = ?, updatedAt = ? WHERE notificationId = ? AND surface = 'native' AND attemptId = ?
      AND status = 'sending' AND EXISTS (SELECT 1 FROM agent_notifications WHERE id = ? AND binding = ?)`)
      .run(status, at, id, attemptId, id, this.binding).changes > 0;
  }

  expireAttempts(before: string) {
    return this.db.prepare(`UPDATE agent_outbox SET status = 'outcome_unknown' WHERE status = 'sending' AND updatedAt <= ?
      AND surface = 'native' AND notificationId IN (SELECT id FROM agent_notifications WHERE binding = ?)`).run(before, this.binding).changes > 0;
  }
}
