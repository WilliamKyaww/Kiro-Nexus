import { createHash } from "node:crypto";
import { AgentJob, AgentJobId, AgentRevision, JobTiming, WriteAgentJob, type AgentJobView, type AgentProfile, type JobHistoryEntry } from "@nexus/schema";
import type { FastifyInstance } from "fastify";
import { uuidToULID } from "ulid";
import { z } from "zod";
import { workerFor } from "../agent-runtime/routes";
import { readAgentProfiles } from "../agents";
import { readAgentSchedule } from "../agents/schedules";
import type { RouteContext } from "../app";
import { NexusError } from "../errors";
import { clock } from "../scheduler";
import type { AppState } from "../state";
import type { TelegramPeer } from "@nexus/schema";
import { newId, type WorkspaceService } from "../workspace/service";
import { nextOccurrences } from "./occurrences";
import { JOBS_FILE, readJobFile, type JobSlot } from "./store";

const Workspace = z.strictObject({ workspaceId: z.string().min(1), workspaceRoot: z.string().min(1) });
const Params = z.strictObject({ id: AgentJobId });
const RunNow = z.strictObject({ requestId: z.string().regex(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/) });
const missing = () => new NexusError("NOT_FOUND", "This job does not exist in the open workspace.");
const stale = () => new NexusError("REVISION_MISMATCH", "These job settings changed. Reload and try again.");
const inactive = () => new NexusError("CONFLICT", "The workspace changed. Open its scheduled jobs again.");

function requestId(jobId: string, key: string) {
  const hex = createHash("sha256").update(`${jobId}\0${key}`).digest("hex");
  return uuidToULID(`${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`);
}

type Jobs = NonNullable<Awaited<ReturnType<JobRuntime["stores"]>>>;

class JobRuntime {
  private readonly opened = new WeakSet<WorkspaceService>();
  private readonly configured = new WeakMap<WorkspaceService, Set<string>>();
  private readonly dispatching = new Set<string>();

  constructor(private readonly state: AppState) {}

  verify(service: WorkspaceService) {
    if (this.state.service !== service) throw inactive();
  }

  async stores(service: WorkspaceService, create: boolean) {
    const worker = workerFor(this.state);
    const store = await worker.openStore(create);
    this.verify(service);
    const binding = store?.binding(service, create);
    return binding && store ? { worker, store, binding, jobs: store.jobs(binding) } : null;
  }

  private publish(jobId: string) { this.state.publish({ type: "agent.job.updated", jobId }); }

  private async dispatch(service: WorkspaceService, db: Jobs, job: AgentJob, slot: JobSlot, agent: AgentProfile | undefined) {
    if (slot.status !== "queued" || this.dispatching.has(slot.id)) return;
    this.dispatching.add(slot.id);
    try {
      this.verify(service);
      const activation = db.jobs.activation(job.id);
      if (activation?.revision !== job.revision || db.jobs.slot(slot.id)?.status !== "queued") {
        db.jobs.settle(slot.id, "cancelled", "The job settings changed.");
        return;
      }
      if (job.kind === "reminder") {
        db.jobs.settle(slot.id, "succeeded", job.prompt);
        return;
      }
      if (!agent || activation?.agentRevision !== agent.revision) {
        db.jobs.settle(slot.id, "failed", "The selected agent changed. Review this job’s settings.");
        return;
      }
      const question = "Prepare a concise morning brief from your permitted workspace sources. State the upcoming commitments and their citations. " + job.prompt;
      await db.worker.admit({ workspaceId: service.manifest.workspaceId, workspaceRoot: service.root, agentId: agent.id,
        agentRevision: agent.revision, question, requestId: slot.requestId }, slot.id);
    } catch (error) {
      db.jobs.settle(slot.id, "failed", error instanceof NexusError ? error.message : "Nexus could not start this job.");
    } finally {
      this.dispatching.delete(slot.id);
      this.publish(job.id);
    }
  }

  private settle(db: Jobs, slot: JobSlot) {
    if (slot.status !== "running" || !slot.runId) return;
    const run = db.store.byId(db.binding, slot.runId);
    if (!run || run.status === "queued" || run.status === "running") return;
    db.jobs.settle(slot.id, run.status, run.status === "failed" ? "Open the run for details." : null);
    this.publish(slot.jobId);
  }

  async tick(service: WorkspaceService) {
    const file = await readJobFile(service);
    if (!file.jobs.length) return;
    const db = await this.stores(service, false);
    if (!db) return;
    const reopening = !this.opened.has(service);
    this.opened.add(service);
    const agents = await readAgentProfiles(service);
    const now = clock.now();
    await service.exclusive(async () => {
      this.verify(service);
      for (const job of (await readJobFile(service)).jobs) {
        const activation = db.jobs.activation(job.id);
        if (!activation?.enabled || activation.revision !== job.revision || !activation.nextAt || activation.nextAt > now.toISOString()) continue;
        const scheduledAt = activation.nextAt;
        const nextAt = nextOccurrences(job, now, 1)[0]?.instant ?? null;
        const missed = (reopening && !this.configured.get(service)?.has(job.id)) || now.getTime() - Date.parse(scheduledAt) > 120_000;
        db.jobs.claim(job, "scheduled", scheduledAt, scheduledAt, requestId(job.id, scheduledAt), nextAt, missed);
        this.publish(job.id);
      }
    });
    for (const slot of db.jobs.pending()) {
      this.verify(service);
      if (slot.status === "running") { this.settle(db, slot); continue; }
      const job = (await readJobFile(service)).jobs.find(item => item.id === slot.jobId && item.revision === slot.revision);
      if (!job) { db.jobs.settle(slot.id, "cancelled", "The job was changed or removed."); continue; }
      await this.dispatch(service, db, job, slot, agents.find(agent => agent.id === job.agentId));
    }
  }

  private view(job: AgentJob, db: Jobs | null): AgentJobView {
    const activation = db?.jobs.activation(job.id);
    const enabled = !!activation?.enabled && activation.revision === job.revision;
    const after = enabled && activation.nextAt ? new Date(Date.parse(activation.nextAt) - 1) : clock.now();
    return { job, enabled, upcoming: enabled ? nextOccurrences(job, after) : [], last: db?.jobs.history(job.id, null, 1).entries[0] ?? null };
  }

  async list(service: WorkspaceService) {
    const file = await readJobFile(service);
    const agents = await readAgentProfiles(service);
    const db = file.jobs.length ? await this.stores(service, false) : null;
    const legacy = (await Promise.all(agents.map(async agent => ({ agentId: agent.id, name: agent.name, schedule: await readAgentSchedule(service, agent.id) }))))
      .filter(entry => entry.schedule.revision !== null);
    this.verify(service);
    if (db) for (const slot of db.jobs.pending()) this.settle(db, slot);
    return { jobs: file.jobs.map(job => this.view(job, db)), legacy };
  }

  async configure(service: WorkspaceService, input: WriteAgentJob, id?: string, reserved?: { id: string; connectionId: string; peer: TelegramPeer }) {
    const db = (await this.stores(service, true))!;
    const job = await service.exclusive(async () => {
      const file = await readJobFile(service);
      const prior = id && file.jobs.find(item => item.id === id);
      if (id && !prior) throw missing();
      if ((prior ? prior.revision : null) !== input.baseRevision) throw stale();
      if (!prior && file.jobs.length >= 100) throw new NexusError("CONFLICT", "This workspace has reached its scheduled job limit.");
      const agent = input.agentId ? (await readAgentProfiles(service)).find(item => item.id === input.agentId) : undefined;
      if (input.agentId && !agent) throw new NexusError("VALIDATION", "Choose an available workspace agent.");
      const { baseRevision: _revision, enabled, ...fields } = input;
      const connections = db.store.connections(db.binding, input.destination === "local" ? undefined : input.destination);
      const connection = input.destination === "local" ? null : connections.current();
      const peer = connection && connections.peer(connection.id);
      const canDeliver = !!connection && !!peer && connection.status === "ready" && connection.preferences[input.kind === "reminder" ? "reminders" : "briefs"];
      if (input.destination !== "local" && enabled && (!canDeliver || (reserved && (connection?.id !== reserved.connectionId || peer?.generation !== reserved.peer.generation)))) {
        throw new NexusError("CONFLICT", "Enable delivery to the paired chat before saving this job.");
      }
      const now = clock.now();
      const next = nextOccurrences(fields, now, 1)[0];
      if (enabled && !next) throw new NexusError("VALIDATION", "Choose a future time for this job.");
      const already = reserved && file.jobs.find(item => item.id === reserved.id);
      if (already && JSON.stringify(Object.fromEntries(Object.keys(fields).map(key => [key, already[key as keyof AgentJob]]))) !== JSON.stringify(fields)) {
        throw new NexusError("CONFLICT", "The reminder reserved for this approval has changed.");
      }
      const job = already || AgentJob.parse({ ...fields, id: prior ? prior.id : reserved?.id ?? newId("job"), revision: newId("rev"), createdAt: prior ? prior.createdAt : now.toISOString() });
      this.verify(service);
      if (!already) {
        file.jobs = [...file.jobs.filter(item => item.id !== job.id), job];
        await service.writeDataFileUnlocked(JOBS_FILE, JSON.stringify(file, null, 2) + "\n");
      }
      this.verify(service);
      db.store.transaction(() => {
        if (!already || !db.jobs.activation(job.id)) db.jobs.activate(job, agent?.revision ?? null, enabled, enabled ? next!.instant : null);
        if (connection && peer && enabled) connections.outbox().grant(job.id, job.revision, connection.id, peer);
        else connections.outbox().removeGrant(job.id);
      });
      const configured = this.configured.get(service) ?? new Set<string>();
      configured.add(job.id);
      this.configured.set(service, configured);
      return job;
    });
    if (id) await this.cancelWaiting(db, id, job.revision);
    this.publish(job.id);
    return this.view(job, db);
  }

  async remove(service: WorkspaceService, id: string, revision: string) {
    const db = await this.stores(service, false);
    await service.exclusive(async () => {
      const file = await readJobFile(service);
      const existing = file.jobs.find(item => item.id === id);
      if (!existing) throw missing();
      if (existing.revision !== revision) throw stale();
      this.verify(service);
      await service.writeDataFileUnlocked(JOBS_FILE, JSON.stringify({ ...file, jobs: file.jobs.filter(item => item.id !== id) }, null, 2) + "\n");
      db?.jobs.deactivate(id);
      db?.store.connections(db.binding).outbox().removeGrant(id);
    });
    if (db) await this.cancelWaiting(db, id);
    this.publish(id);
    return { ok: true };
  }

  private async cancelWaiting(db: Jobs, id: string, currentRevision?: string) {
    for (const slot of db.jobs.pending().filter(item => item.jobId === id && item.revision !== currentRevision)) {
      this.settle(db, slot);
      if (!["queued", "running"].includes(db.jobs.slot(slot.id)?.status ?? "")) continue;
      if (slot.runId) await db.worker.cancel(slot.runId).catch(() => undefined);
      db.jobs.settle(slot.id, "cancelled", "The job settings changed.");
    }
  }

  async runNow(service: WorkspaceService, id: string, key: string): Promise<JobHistoryEntry> {
    const db = (await this.stores(service, true))!;
    const { job, slot, agent } = await service.exclusive(async () => {
      const job = (await readJobFile(service)).jobs.find(item => item.id === id);
      if (!job) throw missing();
      const agent = job.agentId ? (await readAgentProfiles(service)).find(item => item.id === job.agentId) : undefined;
      if (db.jobs.activation(job.id)?.revision !== job.revision) throw new NexusError("CONFLICT", "Review and save the job in this workspace before running it.");
      this.verify(service);
      const slotId = db.jobs.claim(job, "manual", `manual:${key}`, clock.now().toISOString(), requestId(job.id, `manual:${key}`), null, false);
      return { job, slot: db.jobs.slot(slotId)!, agent };
    });
    await this.dispatch(service, db, job, slot, agent);
    return db.jobs.slot(slot.id)!;
  }

  async history(service: WorkspaceService, id: string, before: string | null) {
    const db = await this.stores(service, false);
    if (!db) return { entries: [], next: null };
    for (const slot of db.jobs.pending().filter(slot => slot.jobId === id)) this.settle(db, slot);
    return db.jobs.history(id, before);
  }
}

const runtimes = new WeakMap<AppState, JobRuntime>();
export function jobsFor(state: AppState) {
  let jobs = runtimes.get(state);
  if (!jobs) { jobs = new JobRuntime(state); runtimes.set(state, jobs); }
  return jobs;
}

export function agentJobRoutes(state: AppState) {
  return (app: FastifyInstance, { parse }: RouteContext) => {
    const runtime = jobsFor(state);
    function target(query: unknown) {
      const { workspaceId, workspaceRoot } = parse(Workspace, query);
      const service = state.requireService();
      if (service.manifest.workspaceId !== workspaceId || service.root !== workspaceRoot) throw inactive();
      return service;
    }
    const idOf = (request: { params: unknown }) => parse(Params, request.params).id;
    app.get("/api/v1/agent-jobs", async request => runtime.list(target(request.query)));
    app.post("/api/v1/agent-jobs/preview", async request => {
      target(request.query);
      return { upcoming: nextOccurrences(parse(JobTiming, request.body), clock.now()) };
    });
    app.post("/api/v1/agent-jobs", async (request, reply) => reply.code(201).send(await runtime.configure(target(request.query), parse(WriteAgentJob, request.body))));
    app.patch("/api/v1/agent-jobs/:id", async request => runtime.configure(target(request.query), parse(WriteAgentJob, request.body), idOf(request)));
    app.delete("/api/v1/agent-jobs/:id", async request => {
      const { revision, ...workspace } = parse(Workspace.extend({ revision: AgentRevision }), request.query);
      return runtime.remove(target(workspace), idOf(request), revision);
    });
    app.post("/api/v1/agent-jobs/:id/run", async (request, reply) => reply.code(202).send(await runtime.runNow(target(request.query), idOf(request), parse(RunNow, request.body).requestId)));
    app.get("/api/v1/agent-jobs/:id/runs", async request => {
      const { before, ...workspace } = parse(Workspace.extend({ before: z.string().max(40).optional() }), request.query);
      return runtime.history(target(workspace), idOf(request), before ?? null);
    });
  };
}
