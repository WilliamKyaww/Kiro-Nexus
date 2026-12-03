import type { FastifyInstance } from "fastify";
import {
  AgentId, AgentSchedule, SetAgentSchedule,
  type AgentCheck, type AgentCheckIn, type AgentCheckRule, type AgentProfile,
} from "@nexus/schema";
import { z } from "zod";
import { parseBody } from "../app";
import { NexusError } from "../errors";
import { clock, hasTestClock } from "../scheduler";
import type { AppState } from "../state";
import { newId, type WorkspaceService } from "../workspace/service";

const FILE = "agent-schedules.json";
const MINUTE = 60_000;
const ScheduleRow = z.strictObject({ agentId: AgentId, schedule: AgentSchedule });
const ScheduleFile = z.strictObject({
  schemaVersion: z.literal(1),
  rows: z.array(ScheduleRow).refine((rows) => new Set(rows.map(({ agentId }) => agentId)).size === rows.length),
});
type ScheduleFile = z.infer<typeof ScheduleFile>;

const initialSchedule = (): AgentSchedule => ({
  enabled: false, intervalMinutes: 60, rule: "report", revision: null, nextAt: null, last: null,
});

function parseSchedules(raw: string | null): ScheduleFile {
  if (raw === null) return { schemaVersion: 1, rows: [] };
  try {
    const parsed = ScheduleFile.safeParse(JSON.parse(raw));
    if (parsed.success) return parsed.data;
  } catch { /* report an invalid schedule below */ }
  throw new NexusError("INVALID_DATA", "Nexus could not read .nexus/agent-schedules.json. Check the file and try again.");
}

export async function readAgentSchedule(service: WorkspaceService, id: string): Promise<AgentSchedule> {
  const file = parseSchedules(await service.readDataFile(FILE, true));
  return file.rows.find(({ agentId }) => agentId === id)?.schedule ?? initialSchedule();
}

const stamp = (time: number) => new Date(time).toISOString();

function nextSlot(at: string, now: number, intervalMinutes: number): string {
  const start = Date.parse(at);
  const step = intervalMinutes * MINUTE;
  return stamp(start + (Math.floor((now - start) / step) + 1) * step);
}

type RunCheck = (service: WorkspaceService, id: string, revision: string, rule: AgentCheckRule, signal: AbortSignal) => Promise<AgentCheck>;
type ReadProfiles = (service: WorkspaceService) => Promise<AgentProfile[]>;
type TickJobs = (service: WorkspaceService) => Promise<void>;

const schedulers = new WeakMap<WorkspaceService, AgentScheduler>();

class AgentScheduler {
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly active = new Map<string, AbortController>();
  private ticking = false;
  private closed = false;

  constructor(
    private readonly state: AppState,
    private readonly service: WorkspaceService,
    private readonly profiles: ReadProfiles,
    private readonly check: RunCheck,
    private readonly tickJobs?: TickJobs,
  ) {}

  async start(): Promise<void> {
    try {
      await this.service.updateDataFile(FILE, (raw) => {
        if (raw === null) return null;
        const file = parseSchedules(raw);
        const now = clock.now().getTime();
        let changed = false;
        for (const { schedule } of file.rows) {
          if (schedule.last?.status === "running") {
            schedule.last = { ...schedule.last, status: "interrupted", message: "The workspace closed before this check-in finished." };
            changed = true;
          }
          if (schedule.enabled && schedule.nextAt && Date.parse(schedule.nextAt) <= now) {
            schedule.nextAt = nextSlot(schedule.nextAt, now, schedule.intervalMinutes);
            changed = true;
          }
        }
        return changed ? JSON.stringify(file, null, 2) + "\n" : null;
      });
    } catch {
      this.state.log("agents: could not recover check-in schedules");
    }
    this.timer = setInterval(() => void this.tick(), hasTestClock() ? 500 : 15_000);
    this.timer.unref();
  }

  stop(): void {
    this.closed = true;
    if (this.timer) clearInterval(this.timer);
    for (const controller of this.active.values()) controller.abort();
  }

  async configure(agent: AgentProfile, input: SetAgentSchedule): Promise<AgentSchedule> {
    let interrupted: string | null = null;
    const schedule = await this.update(agent.id, (current) => {
      const { baseRevision, ...settings } = input;
      if (current.revision !== baseRevision) {
        throw new NexusError("REVISION_MISMATCH", "These check-in settings changed. Reload them and try again.");
      }
      const { last } = current;
      if (last?.status === "running") interrupted = last.id;
      return {
        ...settings,
        revision: newId("rev"),
        nextAt: settings.enabled ? stamp(clock.now().getTime() + settings.intervalMinutes * MINUTE) : null,
        last: last?.status === "running"
          ? { ...last, status: "stale", message: "Check-in settings changed during the run." }
          : last,
      };
    });
    if (interrupted) this.active.get(interrupted)?.abort();
    return schedule;
  }

  async runNow(agent: AgentProfile): Promise<AgentSchedule> {
    const schedule = await this.claim(agent, "manual");
    if (!schedule) throw new NexusError("CONFLICT", "A check-in is already running for this agent.");
    return schedule;
  }

  private async tick(): Promise<void> {
    if (this.closed || this.state.service !== this.service || this.ticking) return;
    this.ticking = true;
    try {
      await this.tickJobs?.(this.service).catch(() => undefined);
      const file = parseSchedules(await this.service.readDataFile(FILE, true));
      const now = clock.now().getTime();
      const due = file.rows.filter(({ schedule }) => schedule.enabled && schedule.nextAt && Date.parse(schedule.nextAt) <= now && schedule.last?.status !== "running");
      if (!due.length) return;
      const profiles = await this.profiles(this.service);
      for (const { agentId } of due) {
        const agent = profiles.find(({ id }) => id === agentId);
        if (agent) await this.claim(agent, "scheduled");
      }
    } catch {
      // A damaged file stays visible to the user via the API. The workspace stays open.
    } finally {
      this.ticking = false;
    }
  }

  private async claim(agent: AgentProfile, trigger: "manual" | "scheduled"): Promise<AgentSchedule | null> {
    let claimed = false;
    const schedule = await this.update(agent.id, (current) => {
      if (current.last?.status === "running") return null;
      const now = clock.now().getTime();
      if (trigger === "scheduled" && (!current.enabled || !current.nextAt || Date.parse(current.nextAt) > now)) return null;
      claimed = true;
      return {
        ...current,
        nextAt: trigger === "scheduled" && current.nextAt ? nextSlot(current.nextAt, now, current.intervalMinutes) : current.nextAt,
        last: { id: newId("check"), agentRevision: agent.revision, startedAt: stamp(now), trigger, status: "running" },
      };
    });
    if (!claimed || schedule.last?.status !== "running") return null;
    if (this.closed || this.state.service !== this.service) return schedule;
    const controller = new AbortController();
    this.active.set(schedule.last.id, controller);
    void this.finish(agent.id, schedule.last, schedule.rule, controller);
    return schedule;
  }

  private async finish(id: string, run: Extract<AgentCheckIn, { status: "running" }>, rule: AgentCheckRule, controller: AbortController): Promise<void> {
    let done: AgentCheckIn;
    try {
      const result = await this.check(this.service, id, run.agentRevision, rule, controller.signal);
      done = { ...run, status: "finished", result };
    } catch (error) {
      const stale = error instanceof NexusError && (error.code === "REVISION_MISMATCH" || error.code === "NOT_FOUND");
      done = {
        ...run,
        status: stale ? "stale" : "failed",
        message: stale ? "The agent changed during the check-in." : error instanceof NexusError ? error.message : "Nexus could not complete the check-in.",
      };
    }
    try {
      if (!controller.signal.aborted && !this.closed && this.state.service === this.service) {
        await this.update(id, async (current) => {
          if (current.last?.id !== run.id || current.last.status !== "running") return null;
          const agent = (await this.profiles(this.service).catch(() => [])).find((profile) => profile.id === id);
          const last: AgentCheckIn = agent?.revision === run.agentRevision
            ? done
            : { ...run, status: "stale", message: "The agent changed during the check-in." };
          return { ...current, last };
        });
      }
    } catch {
      this.state.log("agents: could not record a check-in result");
    } finally {
      this.active.delete(run.id);
    }
  }

  private async update(id: string, change: (schedule: AgentSchedule) => AgentSchedule | null | Promise<AgentSchedule | null>): Promise<AgentSchedule> {
    let result!: AgentSchedule;
    await this.service.updateDataFile(FILE, async (raw) => {
      if (this.closed || this.state.service !== this.service) throw new NexusError("CONFLICT", "The workspace changed. Reopen Agents and try again.");
      const file = parseSchedules(raw);
      const existing = file.rows.find(({ agentId }) => agentId === id);
      const current = existing?.schedule ?? initialSchedule();
      const updated = await change(current);
      if (this.closed || this.state.service !== this.service) throw new NexusError("CONFLICT", "The workspace changed. Reopen Agents and try again.");
      result = updated ?? current;
      if (!updated) return null;
      if (existing) existing.schedule = updated;
      else file.rows.push({ agentId: id, schedule: updated });
      return JSON.stringify(file, null, 2) + "\n";
    });
    return result;
  }
}

export function installSchedules(state: AppState, profiles: ReadProfiles, check: RunCheck, tickJobs?: TickJobs): void {
  state.onOpen.push(async (service) => {
    const scheduler = new AgentScheduler(state, service, profiles, check, tickJobs);
    schedulers.set(service, scheduler);
    await scheduler.start();
  });
  state.onClose.unshift(async (service) => {
    schedulers.get(service)?.stop();
    schedulers.delete(service);
  });
}

type Target = (query: unknown, params: unknown) => Promise<{ service: WorkspaceService; agent: AgentProfile }>;

export function registerScheduleRoutes(app: FastifyInstance, target: Target): void {
  const root = "/api/v1/agents/:id/schedule";
  const schedulerFor = (service: WorkspaceService) => {
    const scheduler = schedulers.get(service);
    if (!scheduler) throw new NexusError("NO_WORKSPACE", "Check-ins require an open workspace.");
    return scheduler;
  };
  app.get(root, async (request) => {
    const { service, agent } = await target(request.query, request.params);
    return readAgentSchedule(service, agent.id);
  });
  app.put(root, async (request) => {
    const input = parseBody(SetAgentSchedule, request.body);
    const { service, agent } = await target(request.query, request.params);
    return schedulerFor(service).configure(agent, input);
  });
  app.post(root + "/run", async (request, reply) => {
    const { service, agent } = await target(request.query, request.params);
    const started = await schedulerFor(service).runNow(agent);
    return reply.code(202).send(started);
  });
}
