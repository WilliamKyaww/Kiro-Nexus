import { closeSync, constants, copyFileSync, lstatSync, openSync, realpathSync } from "node:fs";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { AgentDraft, AgentToolReceipt, ApprovalStatus, type AgentApproval, type AgentRunStatus, type AgentRunSummary, type MessagingPlatform, type StartAgentRun } from "@nexus/schema";
import { AgentJobStore, jobTables } from "../agent-jobs/store";
import { connectionTables, ConnectionsStore, migrateMessagingPlatforms } from "../connections/store";
import { isNodeError, NexusError } from "../errors";
import { AgentDeliveryStore, agentDeliveryTables } from "../notifications/agent-delivery";
import { telegramDeliveryTables } from "../messaging/outbox";
import { newId, type WorkspaceService } from "../workspace/service";

export type Run = AgentRunSummary & {
  binding: string;
  requestId: string;
  fingerprint: string;
  agentRevision: string;
  agentName: string;
  first: number;
  question: string | null;
};

const schema = `
  CREATE TABLE workspace_bindings (
    id TEXT PRIMARY KEY, workspace TEXT NOT NULL, root TEXT NOT NULL, UNIQUE(workspace, root)
  ) STRICT;
  CREATE TABLE runs (
    runId TEXT PRIMARY KEY, binding TEXT NOT NULL REFERENCES workspace_bindings(id),
    requestId TEXT NOT NULL, fingerprint TEXT NOT NULL, conversationId TEXT NOT NULL,
    agentId TEXT NOT NULL, agentRevision TEXT NOT NULL, agentName TEXT NOT NULL, first INTEGER NOT NULL CHECK(first IN (0, 1)), question TEXT,
    status TEXT NOT NULL CHECK(status IN ('queued','running','succeeded','failed','cancelled','interrupted')),
    createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL, UNIQUE(binding, requestId)
  ) STRICT;
  CREATE INDEX runs_pending ON runs(binding, status);
  CREATE TABLE steps (
    runId TEXT NOT NULL REFERENCES runs(runId), logical INTEGER NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('running','succeeded','failed','cancelled','interrupted')),
    startedAt TEXT NOT NULL, finishedAt TEXT, PRIMARY KEY(runId, logical)
  ) STRICT, WITHOUT ROWID;
`;

const toolReceipts = `
  CREATE TABLE tool_receipts (
    runId TEXT NOT NULL REFERENCES runs(runId), logical INTEGER NOT NULL, receipt TEXT NOT NULL,
    PRIMARY KEY(runId, logical)
  ) STRICT, WITHOUT ROWID;
  PRAGMA user_version = 2;
`;

const approvals = `
  CREATE TABLE approvals (
    id TEXT PRIMARY KEY, runId TEXT NOT NULL REFERENCES runs(runId), digest TEXT NOT NULL,
    expiresAt TEXT NOT NULL, state TEXT NOT NULL, draft TEXT NOT NULL, reference TEXT,
    UNIQUE(runId, digest)
  ) STRICT;
  CREATE INDEX approvals_run ON approvals(runId);
  CREATE INDEX approvals_state ON approvals(state);
  PRAGMA user_version = 3;
`;

function regularFile(path: string) {
  try {
    if (!lstatSync(path).isFile()) throw new Error("Expected a regular profile file.");
    return true;
  } catch (error) {
    if (isNodeError(error) && error.code === "ENOENT") return false;
    throw error;
  }
}

export class AgentRunStore {
  private readonly db: DatabaseSync;

  static open(profile: string, create: boolean, sqlite: typeof import("node:sqlite")) {
    const file = join(profile, "agent-runtime.sqlite");
    const marker = join(profile, "agent-runtime.initialised");
    const exists = regularFile(file);
    const established = regularFile(marker);
    if (!exists && !established && !create) return null;

    // Reserve first creation separately so a lost database in an established profile cannot be
    // mistaken for a fresh install. An interrupted initialisation leaves an explicit failure.
    if (!exists && !established) closeSync(openSync(marker, "wx", 0o600));
    const init = !exists && !established;
    closeSync(openSync(file, init ? "wx" : "r+", 0o600));
    return new AgentRunStore(new sqlite.DatabaseSync(file), file, init);
  }

  private constructor(db: DatabaseSync, file: string, init: boolean) {
    this.db = db;
    try {
      this.db.exec("PRAGMA locking_mode = EXCLUSIVE; PRAGMA synchronous = FULL");
      this.transaction(() => {
        const version = this.db.prepare("PRAGMA user_version").get()?.user_version;
        if (!init && (typeof version !== "number" || version < 1 || version > 8)) throw new Error("Unsupported execution schema.");
        if (this.db.prepare("PRAGMA quick_check").get()?.quick_check !== "ok") throw new Error("Damaged execution store.");
        if (init) this.db.exec(schema + toolReceipts + approvals + jobTables + agentDeliveryTables + connectionTables + telegramDeliveryTables);
        else if (typeof version === "number" && version < 8) {
          const backup = `${file}.v${version}.bak`;
          if (!regularFile(backup)) copyFileSync(file, backup, constants.COPYFILE_EXCL);
          if (version === 1) this.db.exec(toolReceipts);
          if (version < 3) this.db.exec(approvals);
          if (version < 4) this.db.exec(jobTables);
          if (version < 5) this.db.exec(agentDeliveryTables);
          if (version < 6) this.db.exec(connectionTables);
          if (version < 7) this.db.exec(telegramDeliveryTables);
        }
        if (init || (typeof version === "number" && version < 8)) migrateMessagingPlatforms(this.db);
        this.db.prepare("SELECT runId FROM runs LIMIT 0");
        this.db.prepare("SELECT runId FROM steps LIMIT 0");
        this.db.prepare("SELECT id FROM workspace_bindings LIMIT 0");
        this.db.prepare("SELECT receipt FROM tool_receipts LIMIT 0");
        this.db.prepare("SELECT id FROM approvals LIMIT 0");
        this.db.prepare("SELECT id FROM job_slots LIMIT 0");
        this.db.prepare("SELECT id FROM agent_notifications LIMIT 0");
        this.db.prepare("SELECT id FROM connections LIMIT 0");
      }, "EXCLUSIVE");
    } catch (error) {
      this.db.close();
      throw error;
    }
  }

  close() { this.db.close(); }

  jobs(binding: string) { return new AgentJobStore(this.db, binding); }
  notifications(binding: string) { return new AgentDeliveryStore(this.db, binding); }
  connections(binding: string, platform?: MessagingPlatform) { return new ConnectionsStore(this.db, binding, platform); }

  transaction<T>(write: () => T, mode: "IMMEDIATE" | "EXCLUSIVE" = "IMMEDIATE"): T {
    this.db.exec(`BEGIN ${mode}`);
    try {
      const result = write();
      this.db.exec("COMMIT");
      return result;
    } catch (error) {
      if (this.db.isTransaction) this.db.exec("ROLLBACK");
      throw error;
    }
  }

  binding(service: WorkspaceService, create = false): string | null {
    const root = realpathSync.native(service.root);
    const workspace = service.manifest.workspaceId;
    const existing = this.db.prepare("SELECT id FROM workspace_bindings WHERE workspace = ? AND root = ?").get(workspace, root);
    if (existing) return String(existing.id);
    if (!create) return null;
    const id = newId("bind");
    this.db.prepare("INSERT INTO workspace_bindings VALUES (?, ?, ?)").run(id, workspace, root);
    return id;
  }

  byRequest(binding: string, id: string): Run | null {
    return this.row("SELECT * FROM runs WHERE binding = ? AND requestId = ?", binding, id);
  }

  byId(binding: string, id: string): Run | null {
    return this.row("SELECT * FROM runs WHERE binding = ? AND runId = ?", binding, id);
  }

  private row(sql: string, ...values: string[]): Run | null {
    return (this.db.prepare(sql).get(...values) as unknown as Run | undefined) ?? null;
  }

  pending(binding: string): Run[] {
    return this.db.prepare("SELECT * FROM runs WHERE binding = ? AND status IN ('queued','running') ORDER BY createdAt, runId")
      .all(binding) as unknown as Run[];
  }

  reserve(binding: string, fields: StartAgentRun, agentName: string, conversationId: string, fingerprint: string, slotId?: string): Run {
    const at = new Date().toISOString();
    const run: Run = { runId: newId("run"), binding, requestId: fields.requestId, fingerprint, conversationId,
      agentId: fields.agentId, agentRevision: fields.agentRevision, agentName, first: fields.conversationId ? 0 : 1,
      question: fields.question, status: "queued", createdAt: at, updatedAt: at };
    this.transaction(() => {
      this.db.prepare(`INSERT INTO runs (runId, binding, requestId, fingerprint, conversationId, agentId, agentRevision, agentName, first, question, status, createdAt, updatedAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(run.runId, binding, run.requestId, fingerprint, conversationId, run.agentId, run.agentRevision, agentName, run.first, run.question, run.status, at, at);
      if (slotId && !this.db.prepare("UPDATE job_slots SET runId = ?, status = 'running' WHERE id = ? AND binding = ? AND status = 'queued'")
        .run(run.runId, slotId, binding).changes) throw new NexusError("CONFLICT", "This scheduled slot is no longer available.");
    });
    return run;
  }

  claim(run: Run): boolean {
    return this.transaction(() => {
      const at = new Date().toISOString();
      const result = this.db.prepare("UPDATE runs SET status = 'running', question = NULL, updatedAt = ? WHERE runId = ? AND status = 'queued'").run(at, run.runId);
      if (result.changes === 0) return false;
      this.db.prepare("INSERT INTO steps VALUES (?, 1, 'running', ?, NULL)").run(run.runId, at);
      return true;
    });
  }

  finish(run: Run, status: Exclude<AgentRunStatus, "queued" | "running">): Run {
    return this.transaction(() => {
      const at = new Date().toISOString();
      const updated = this.db.prepare("UPDATE runs SET status = ?, question = NULL, updatedAt = ? WHERE runId = ? AND status IN ('queued','running')").run(status, at, run.runId);
      if (updated.changes) this.db.prepare("UPDATE steps SET status = ?, finishedAt = ? WHERE runId = ? AND status = 'running'").run(status, at, run.runId);
      if (updated.changes && (status === "succeeded" || status === "failed")) {
        for (const approval of this.approvalsFor(run.runId).filter(item => item.state === "pending")) {
          this.notifications(run.binding).record(approval.id, { kind: "approval", title: "Agent draft needs a decision", detail: "Open the conversation to review the draft.", createdAt: at,
            target: { type: "run", runId: run.runId, conversationId: run.conversationId, approvalId: approval.id } });
        }
      }
      const saved = this.byId(run.binding, run.runId);
      if (!saved) throw new NexusError("NOT_FOUND", "This agent run no longer exists.");
      return saved;
    });
  }

  forgetUnadmitted(run: Run) {
    this.transaction(() => {
      this.db.prepare("UPDATE job_slots SET runId = NULL, status = 'failed', detail = ? WHERE runId = ? AND status = 'running'")
        .run("The conversation could not be saved.", run.runId);
      this.db.prepare("DELETE FROM runs WHERE runId = ? AND status = 'queued'").run(run.runId);
    });
  }

  saveToolReceipt(run: Run, logical: number, receipt: AgentToolReceipt) {
    this.db.prepare("INSERT INTO tool_receipts VALUES (?, ?, ?)").run(run.runId, logical, JSON.stringify(receipt));
  }

  toolReceipts(run: Run): AgentToolReceipt[] {
    return this.db.prepare("SELECT receipt FROM tool_receipts WHERE runId = ? ORDER BY logical").all(run.runId)
      .map(row => AgentToolReceipt.parse(JSON.parse(String(row.receipt))));
  }

  saveApproval(approval: AgentApproval) {
    this.db.prepare("INSERT INTO approvals VALUES (?, ?, ?, ?, ?, ?, NULL) ON CONFLICT(runId, digest) DO NOTHING")
      .run(approval.id, approval.runId, approval.digest, approval.expiresAt, approval.state, JSON.stringify(approval.draft));
    return this.approvalsFor(approval.runId).find(item => item.digest === approval.digest)!;
  }

  private readApproval(row: Record<string, unknown>): AgentApproval {
    return {
      id: String(row.id), runId: String(row.runId), agentId: String(row.agentId), digest: String(row.digest),
      expiresAt: String(row.expiresAt), state: ApprovalStatus.parse(row.state), draft: AgentDraft.parse(JSON.parse(String(row.draft))),
      reference: typeof row.reference === "string" ? row.reference : null,
    };
  }

  approvalsFor(runId: string): AgentApproval[] {
    return this.db.prepare("SELECT a.*, r.agentId FROM approvals a JOIN runs r USING(runId) WHERE a.runId = ? ORDER BY a.rowid")
      .all(runId).map(row => this.readApproval(row));
  }

  approval(binding: string, id: string): AgentApproval | null {
    const row = this.db.prepare("SELECT a.*, r.agentId FROM approvals a JOIN runs r USING(runId) WHERE r.binding = ? AND a.id = ?").get(binding, id);
    return row ? this.readApproval(row) : null;
  }

  processingApprovals(binding: string): AgentApproval[] {
    return this.db.prepare("SELECT a.*, r.agentId FROM approvals a JOIN runs r USING(runId) WHERE r.binding = ? AND a.state = 'processing'")
      .all(binding).map(row => this.readApproval(row));
  }

  transitionApproval(id: string, from: ApprovalStatus, to: ApprovalStatus, reference: string | null = null): boolean {
    return this.db.prepare("UPDATE approvals SET state = ?, reference = ? WHERE id = ? AND state = ?").run(to, reference, id, from).changes > 0;
  }
}

export const runSummary = ({ runId, conversationId, agentId, status, createdAt, updatedAt }: Run): AgentRunSummary =>
  ({ runId, conversationId, agentId, status, createdAt, updatedAt });
