import { TelegramDeliveryStatus, type TelegramDelivery, type TelegramPeer } from "@nexus/schema";
import type { DatabaseSync } from "node:sqlite";
import { clock } from "../scheduler";
import { newId } from "../workspace/service";
import type { ChannelUpdate } from "./adapter";

export const telegramDeliveryTables = `
  ALTER TABLE inbox ADD COLUMN payload TEXT;
  ALTER TABLE inbox ADD COLUMN runId TEXT;
  ALTER TABLE connections ADD COLUMN conversationId TEXT;
  CREATE TABLE telegram_outbox (
    id TEXT PRIMARY KEY, connectionId TEXT NOT NULL REFERENCES connections(id) ON DELETE CASCADE,
    dedupe TEXT NOT NULL, generation TEXT NOT NULL, kind TEXT NOT NULL, body TEXT NOT NULL, button TEXT,
    status TEXT NOT NULL, createdAt TEXT NOT NULL, nextAt TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
    providerId TEXT, runId TEXT, jobId TEXT, conversationId TEXT, UNIQUE(connectionId, dedupe)
  ) STRICT;
  CREATE TABLE telegram_reminder_drafts (
    id TEXT PRIMARY KEY, connectionId TEXT NOT NULL REFERENCES connections(id) ON DELETE CASCADE,
    externalId INTEGER NOT NULL, generation TEXT NOT NULL, date TEXT NOT NULL, time TEXT NOT NULL, zone TEXT NOT NULL,
    instant TEXT NOT NULL, body TEXT NOT NULL, expiresAt TEXT NOT NULL, state TEXT NOT NULL, jobId TEXT NOT NULL,
    UNIQUE(connectionId, externalId)
  ) STRICT;
  CREATE TABLE telegram_job_grants (
    binding TEXT NOT NULL REFERENCES workspace_bindings(id), jobId TEXT NOT NULL, revision TEXT NOT NULL,
    connectionId TEXT NOT NULL REFERENCES connections(id) ON DELETE CASCADE, generation TEXT NOT NULL,
    PRIMARY KEY(binding, jobId)
  ) STRICT, WITHOUT ROWID;
  PRAGMA user_version = 7;
`;

export type RemoteDraft = { id: string; generation: string; date: string; time: string; zone: string; instant: string; body: string; expiresAt: string; state: string; jobId: string };
type OutboxItem = TelegramDelivery & { generation: string; body: string; button: string | null; attempts: number };
const now = () => clock.now().toISOString();

export class TelegramOutbox {
  constructor(private readonly db: DatabaseSync, private readonly binding: string) {}

  inbox(connectionId: string) {
    return this.db.prepare("SELECT externalId, payload, runId FROM inbox WHERE connectionId = ? AND disposition IN ('queued','running') ORDER BY externalId LIMIT 20")
      .all(connectionId).map(row => ({ id: typeof row.externalId === "number" ? row.externalId : String(row.externalId), update: JSON.parse(String(row.payload)) as ChannelUpdate, runId: typeof row.runId === "string" ? row.runId : null }));
  }

  markInput(id: string, externalId: number | string, state: "running" | "settled", runId?: string) {
    this.db.prepare("UPDATE inbox SET disposition = ?, runId = COALESCE(?, runId), payload = CASE WHEN ? = 'settled' THEN NULL ELSE payload END WHERE connectionId = ? AND externalId = ?")
      .run(state, runId ?? null, state, id, externalId);
  }

  session(id: string): string | null {
    const row = this.db.prepare("SELECT conversationId FROM connections WHERE id = ? AND binding = ?").get(id, this.binding);
    return typeof row?.conversationId === "string" ? row.conversationId : null;
  }

  setSession(id: string, conversationId: string) {
    this.db.prepare("UPDATE connections SET conversationId = ? WHERE id = ? AND binding = ?").run(conversationId, id, this.binding);
  }

  draft(id: string, input: number | string, draft: Omit<RemoteDraft, "id" | "state" | "jobId">) {
    const key = newId("tdr");
    this.db.prepare("INSERT INTO telegram_reminder_drafts VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?) ON CONFLICT(connectionId, externalId) DO NOTHING")
      .run(key, id, input, draft.generation, draft.date, draft.time, draft.zone, draft.instant, draft.body, draft.expiresAt, `job_${key.slice(4)}`);
    const saved = this.db.prepare("SELECT * FROM telegram_reminder_drafts WHERE connectionId = ? AND externalId = ?").get(id, input);
    return saved as unknown as RemoteDraft;
  }

  getDraft(connection: string, id: string) {
    return this.db.prepare("SELECT * FROM telegram_reminder_drafts WHERE connectionId = ? AND id = ?").get(connection, id) as unknown as RemoteDraft | undefined;
  }

  draftForInput(connection: string, externalId: number | string) {
    return this.db.prepare("SELECT * FROM telegram_reminder_drafts WHERE connectionId = ? AND externalId = ?").get(connection, externalId) as unknown as RemoteDraft | undefined;
  }

  draftState(connection: string, draft: RemoteDraft, next: string) {
    this.db.prepare("UPDATE telegram_reminder_drafts SET state = ? WHERE connectionId = ? AND id = ? AND state = ?").run(next, connection, draft.id, draft.state);
  }

  confirmDraft(connection: string, peer: TelegramPeer, draft: RemoteDraft, text: string) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.draftState(connection, { ...draft, state: "processing" }, "confirmed");
      this.enqueue(connection, peer, `confirmation:${draft.id}`, "confirmation", text, { jobId: draft.jobId });
      this.db.exec("COMMIT");
    } catch (error) { if (this.db.isTransaction) this.db.exec("ROLLBACK"); throw error; }
  }

  enqueue(connection: string, peer: TelegramPeer, key: string, kind: TelegramDelivery["kind"], body: string, details: Partial<Pick<OutboxItem, "button" | "runId" | "jobId" | "conversationId">> = {}, initial: "pending" | "cancelled" = "pending") {
    this.db.prepare(`INSERT INTO telegram_outbox (id, connectionId, dedupe, generation, kind, body, button, status, createdAt, nextAt, runId, jobId, conversationId)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(connectionId, dedupe) DO NOTHING`)
      .run(newId("tdl"), connection, key, peer.generation, kind, body.slice(0, 1500), details.button ?? null, initial, now(), now(), details.runId ?? null, details.jobId ?? null, details.conversationId ?? null);
  }

  private rows(connection: string, pending: boolean) {
    return this.db.prepare(`SELECT * FROM telegram_outbox WHERE connectionId = ? ${pending ? "AND status = 'pending' AND nextAt <= ?" : ""} ORDER BY rowid ${pending ? "ASC" : "DESC"} LIMIT 50`)
      .all(connection, ...(pending ? [now()] : [])).map(row => ({ ...row, status: TelegramDeliveryStatus.parse(row.status) }) as unknown as OutboxItem);
  }

  pending(connection: string) { return this.rows(connection, true); }
  view(connection: string): TelegramDelivery[] {
    return this.rows(connection, false).map(({ id, status, kind, createdAt, runId, conversationId, jobId }) => ({ id, status, kind, createdAt, runId, conversationId, jobId }));
  }

  claim(id: string) { return this.db.prepare("UPDATE telegram_outbox SET status = 'sending', attempts = attempts + 1 WHERE id = ? AND status = 'pending'").run(id).changes > 0; }
  settle(id: string, status: TelegramDeliveryStatus, providerId: string | null = null, retryAt = now()) {
    this.db.prepare("UPDATE telegram_outbox SET status = ?, nextAt = ?, providerId = ? WHERE id = ? AND status = 'sending'").run(status, retryAt, providerId, id);
  }
  recover(connection: string) { this.db.prepare("UPDATE telegram_outbox SET status = 'outcome_unknown' WHERE connectionId = ? AND status = 'sending'").run(connection); }
  cancelPending(connection: string) { this.db.prepare("UPDATE telegram_outbox SET status = 'cancelled' WHERE connectionId = ? AND status = 'pending'").run(connection); }
  retry(connection: string, id: string, confirmUnknown: boolean) {
    return this.db.prepare("UPDATE telegram_outbox SET status = 'pending', attempts = 0, nextAt = ? WHERE connectionId = ? AND id = ? AND (status = 'failed' OR (status = 'outcome_unknown' AND ? = 1))")
      .run(now(), connection, id, Number(confirmUnknown)).changes > 0;
  }

  grant(jobId: string, revision: string, connection: string, peer: TelegramPeer) {
    const prior = this.db.prepare("SELECT revision FROM telegram_job_grants WHERE binding = ? AND jobId = ?").get(this.binding, jobId);
    if (prior && prior.revision !== revision) this.removeGrant(jobId);
    this.db.prepare("INSERT INTO telegram_job_grants VALUES (?, ?, ?, ?, ?) ON CONFLICT(binding, jobId) DO UPDATE SET revision=excluded.revision, connectionId=excluded.connectionId, generation=excluded.generation")
      .run(this.binding, jobId, revision, connection, peer.generation);
  }
  removeGrant(jobId: string) {
    this.db.prepare(`UPDATE telegram_outbox SET status = 'cancelled' WHERE jobId = ? AND kind IN ('briefs','reminders') AND status = 'pending'
      AND connectionId IN (SELECT id FROM connections WHERE binding = ?)`).run(jobId, this.binding);
    this.db.prepare("DELETE FROM telegram_job_grants WHERE binding = ? AND jobId = ?").run(this.binding, jobId);
  }

  completedJobs(connection: string, generation: string) {
    return this.db.prepare(`SELECT s.id, s.jobId, s.runId, s.detail, r.conversationId FROM job_slots s
      JOIN telegram_job_grants g ON g.binding=s.binding AND g.jobId=s.jobId AND g.revision=s.revision
      LEFT JOIN runs r ON r.runId=s.runId
      LEFT JOIN telegram_outbox o ON o.connectionId=g.connectionId AND o.dedupe = ('job:' || s.id)
      WHERE s.binding = ? AND g.connectionId = ? AND g.generation = ? AND s.status='succeeded' AND o.id IS NULL LIMIT 20`)
      .all(this.binding, connection, generation).map(row => ({ id: String(row.id), jobId: String(row.jobId), runId: typeof row.runId === "string" ? row.runId : null,
        conversationId: typeof row.conversationId === "string" ? row.conversationId : null, detail: typeof row.detail === "string" ? row.detail : null }));
  }
}
