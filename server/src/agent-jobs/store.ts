import { AgentJob, JobSlotStatus, type AgentJob as Definition, type JobHistoryEntry } from "@nexus/schema";
import type { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { NexusError } from "../errors";
import { AgentDeliveryStore } from "../notifications/agent-delivery";
import { clock } from "../scheduler";
import { newId, type WorkspaceService } from "../workspace/service";

export const JOBS_FILE = "conversation-scheduled-prompts.json";
const File = z.strictObject({ schemaVersion: z.literal(1), jobs: z.array(AgentJob).max(100).refine(jobs => new Set(jobs.map(job => job.id)).size === jobs.length) });
export type JobsFile = z.infer<typeof File>;
export async function readJobFile(service: WorkspaceService): Promise<JobsFile> {
  const raw = await service.readDataFile(JOBS_FILE, true);
  if (raw === null) return { schemaVersion: 1, jobs: [] };
  try { return File.parse(JSON.parse(raw)); }
  catch { throw new NexusError("INVALID_DATA", "Nexus could not read the scheduled jobs file."); }
}

export const jobTables = `
  CREATE TABLE job_activations (
    binding TEXT NOT NULL REFERENCES workspace_bindings(id), jobId TEXT NOT NULL,
    revision TEXT NOT NULL, agentRevision TEXT, enabled INTEGER NOT NULL, nextAt TEXT,
    PRIMARY KEY(binding, jobId)
  ) STRICT, WITHOUT ROWID;
  CREATE TABLE job_slots (
    id TEXT PRIMARY KEY, binding TEXT NOT NULL REFERENCES workspace_bindings(id), jobId TEXT NOT NULL,
    revision TEXT NOT NULL, key TEXT NOT NULL, trigger TEXT NOT NULL, intendedAt TEXT NOT NULL,
    status TEXT NOT NULL, requestId TEXT NOT NULL, runId TEXT REFERENCES runs(runId), detail TEXT,
    UNIQUE(binding, jobId, key), UNIQUE(binding, requestId)
  ) STRICT;
  CREATE INDEX pending_job_slots ON job_slots(binding, status);
  PRAGMA user_version = 4;
`;

export type Activation = { revision: string; agentRevision: string | null; enabled: number; nextAt: string | null };
export type JobSlot = JobHistoryEntry & { revision: string; requestId: string };

export class AgentJobStore {
  constructor(private readonly db: DatabaseSync, private readonly binding: string) {}

  activation(id: string) {
    return (this.db.prepare("SELECT revision, agentRevision, enabled, nextAt FROM job_activations WHERE binding = ? AND jobId = ?")
      .get(this.binding, id) as Activation | undefined) ?? null;
  }

  activate(job: Definition, agentRevision: string | null, enabled: boolean, nextAt: string | null) {
    this.db.prepare(`INSERT INTO job_activations VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(binding, jobId) DO UPDATE SET
      revision=excluded.revision, agentRevision=excluded.agentRevision, enabled=excluded.enabled, nextAt=excluded.nextAt`)
      .run(this.binding, job.id, job.revision, agentRevision, Number(enabled), nextAt);
  }

  deactivate(id: string) {
    this.db.prepare("DELETE FROM job_activations WHERE binding = ? AND jobId = ?").run(this.binding, id);
  }

  claim(job: Definition, trigger: JobHistoryEntry["trigger"], key: string, intendedAt: string, requestId: string, nextAt: string | null, missed: boolean) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const existing = this.db.prepare("SELECT id FROM job_slots WHERE binding = ? AND jobId = ? AND key = ?").get(this.binding, job.id, key);
      const id = typeof existing?.id === "string" ? existing.id : newId("slot");
      if (!existing) this.db.prepare("INSERT INTO job_slots VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)")
        .run(id, this.binding, job.id, job.revision, key, trigger, intendedAt, missed ? "missed" : "queued", requestId, missed ? "Nexus was unavailable at the scheduled time." : null);
      if (trigger === "scheduled") this.db.prepare("UPDATE job_activations SET nextAt = ?, enabled = ? WHERE binding = ? AND jobId = ? AND revision = ? AND nextAt = ?")
        .run(nextAt, Number(nextAt !== null), this.binding, job.id, job.revision, intendedAt);
      if (!existing && missed) new AgentDeliveryStore(this.db, this.binding).record(id, { kind: "missed", title: "Scheduled job missed", detail: job.name,
        createdAt: clock.now().toISOString(), target: { type: "job", jobId: job.id, slotId: id } });
      this.db.exec("COMMIT");
      return id;
    } catch (error) {
      if (this.db.isTransaction) this.db.exec("ROLLBACK");
      throw error;
    }
  }

  settle(id: string, status: JobHistoryEntry["status"], detail: string | null) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const slot = this.slot(id);
      const updated = this.db.prepare("UPDATE job_slots SET status = ?, detail = ? WHERE binding = ? AND id = ? AND status IN ('queued','running')")
        .run(status, detail, this.binding, id);
      if (updated.changes && slot && (status === "succeeded" || status === "failed" || status === "interrupted")) {
        const kind = status !== "succeeded" ? "failure" : slot.runId ? "brief" : "reminder";
        const target = slot.runId && slot.conversationId ? { type: "run" as const, runId: slot.runId, conversationId: slot.conversationId }
          : { type: "job" as const, jobId: slot.jobId, slotId: slot.id };
        new AgentDeliveryStore(this.db, this.binding).record(slot.id, { kind, target, createdAt: clock.now().toISOString(),
          title: kind === "brief" ? "Morning brief is ready" : kind === "reminder" ? "Personal reminder" : "Agent job needs attention",
          detail: detail ?? (kind === "brief" ? "Open the run for the brief and its sources." : "Open the job for its outcome.") });
      }
      this.db.exec("COMMIT");
    } catch (error) {
      if (this.db.isTransaction) this.db.exec("ROLLBACK");
      throw error;
    }
  }

  slot(id: string) { return this.rows("s.id = ?", [id], 1)[0] ?? null; }
  pending() { return this.rows("s.status IN ('queued','running')", [], 200); }
  history(jobId: string, before: string | null, limit = 25) {
    const page = this.rows("s.jobId = ? AND (? IS NULL OR s.rowid < (SELECT rowid FROM job_slots WHERE binding = s.binding AND jobId = s.jobId AND id = ?))", [jobId, before, before], limit + 1);
    const entries = page.slice(0, limit);
    return { entries, next: page.length > limit ? entries.at(-1)?.id ?? null : null };
  }

  private rows(where: string, params: Array<string | null>, limit: number): JobSlot[] {
    return this.db.prepare(`SELECT s.id, s.jobId, s.revision, s.trigger, s.intendedAt, s.status, s.requestId, s.runId, s.detail, r.conversationId
      FROM job_slots s LEFT JOIN runs r ON r.runId=s.runId WHERE s.binding = ? AND ${where} ORDER BY s.rowid DESC LIMIT ?`)
      .all(this.binding, ...params, limit).map(row => ({ ...row, status: JobSlotStatus.parse(row.status) }) as unknown as JobSlot);
  }
}
