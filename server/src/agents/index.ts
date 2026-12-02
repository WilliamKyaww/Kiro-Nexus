import type { FastifyInstance } from "fastify";
import { AgentFields, AgentId, AgentRevision, AgentsFile, RunAgentCheck, UpdateAgent, type AgentCheckRule, type AgentModel, type AgentProfile } from "@nexus/schema";
import { z } from "zod";
import { parseBody } from "../app";
import { NexusError, isNodeError } from "../errors";
import { aiContext } from "../providers";
import { clock } from "../scheduler";
import type { AppState } from "../state";
import { newId, type WorkspaceService } from "../workspace/service";
import { checkEvidence, requestCheck } from "./check";
import { readCheckContext, registerAgentContextRoutes } from "./context";
import { installSchedules, registerScheduleRoutes } from "./schedules";
import { registerAgentReviewRoute } from "./review-suggestion";

const FILE = "agents.json";
const DATA_PATH = ".nexus/agents.json";
const Target = z.strictObject({ id: AgentId });
const WorkspaceQuery = z.strictObject({ workspaceId: z.string().min(1) });
const DeleteQuery = WorkspaceQuery.extend({ baseRevision: AgentRevision });

function invalidRoster(reason: string): NexusError {
  return new NexusError("INVALID_DATA", ".nexus/agents.json " + reason + " Check the file and retry.", { file: DATA_PATH });
}

function parseRoster(text: string | null): AgentsFile {
  if (text === null) return { schemaVersion: 1, agents: [] };
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw invalidRoster("is not valid JSON.");
  }
  const parsed = AgentsFile.safeParse(json);
  if (!parsed.success) throw invalidRoster("has an unsupported format.");
  return parsed.data;
}

export async function readAgentProfiles(service: WorkspaceService): Promise<AgentProfile[]> {
  const text = await service.readDataFile(FILE, true).catch((error: unknown) => {
    const reason = isNodeError(error) && error.code ? " (" + error.code + ")" : "";
    throw invalidRoster("could not be read" + reason + ".");
  });
  return parseRoster(text).agents;
}

function openWorkspace(state: AppState, workspaceId: string): WorkspaceService {
  const service = state.requireService();
  if (service.manifest.workspaceId !== workspaceId) {
    throw new NexusError("CONFLICT", "The workspace changed. Reopen Agents and try again.");
  }
  return service;
}

async function changeRoster<T>(
  state: AppState, service: WorkspaceService, update: (agents: AgentProfile[]) => T,
): Promise<T> {
  let result!: T;
  await service.updateDataFile(FILE, (text) => {
    if (state.service !== service) throw new NexusError("CONFLICT", "The workspace changed. Reopen Agents and try again.");
    const roster = parseRoster(text);
    result = update(roster.agents);
    return JSON.stringify(roster, null, 2) + "\n";
  });
  return result;
}

function checkRevision(agents: AgentProfile[], id: string, revision: string): number {
  const index = agents.findIndex((agent) => agent.id === id);
  if (index === -1) throw new NexusError("NOT_FOUND", "This agent no longer exists. Reload the roster.");
  if (agents[index]!.revision !== revision) {
    throw new NexusError("REVISION_MISMATCH", "This agent changed since you opened it. Reload the roster and try again.");
  }
  return index;
}

function checkModel(state: AppState, model: AgentModel | null, previous?: AgentModel | null): void {
  if (!model || (previous?.providerId === model.providerId && previous.modelId === model.modelId)) return;
  const provider = aiContext(state).store.providers().find(({ id }) => id === model.providerId);
  if (!provider?.models.some(({ id }) => id === model.modelId)) {
    throw new NexusError("VALIDATION", "That model is no longer listed in Keys. Choose another model or Auto.");
  }
}

function assertCurrentWorkspace(state: AppState, service: WorkspaceService): void {
  if (state.service !== service) throw new NexusError("CONFLICT", "The workspace changed. Reopen Agents and try again.");
}

async function currentAgent(state: AppState, service: WorkspaceService, id: string, revision: string): Promise<AgentProfile> {
  assertCurrentWorkspace(state, service);
  const agents = await readAgentProfiles(service);
  assertCurrentWorkspace(state, service);
  return agents[checkRevision(agents, id, revision)]!;
}

const activeChecks = new WeakMap<WorkspaceService, Map<string, AbortController>>();

async function runAgentCheck(state: AppState, service: WorkspaceService, id: string, revision: string, rule: AgentCheckRule, signal: AbortSignal) {
  const checks = activeChecks.get(service) ?? new Map<string, AbortController>();
  if (checks.has(id)) throw new NexusError("CONFLICT", "A workspace check is already running for this agent.");
  const controller = new AbortController();
  checks.set(id, controller);
  activeChecks.set(service, checks);
  const cancelled = AbortSignal.any([signal, controller.signal]);
  try {
    const { agent, evidence, context } = await service.exclusive(async () => {
      const agent = await currentAgent(state, service, id, revision);
      const evidence = await checkEvidence(state, service, agent, clock.now());
      const context = evidence.length ? await readCheckContext(state, service, agent) : { memory: null, skills: [] };
      return { agent, evidence, context };
    });
    await currentAgent(state, service, id, revision);
    cancelled.throwIfAborted();
    const result = await requestCheck(aiContext(state), agent, evidence, context, cancelled, rule);
    await currentAgent(state, service, id, revision);
    return result;
  } catch (error) {
    assertCurrentWorkspace(state, service);
    throw error;
  } finally {
    checks.delete(id);
  }
}

export function installAgentSchedules(state: AppState, tickJobs?: (service: WorkspaceService) => Promise<void>): void {
  installSchedules(state, readAgentProfiles, (service, id, revision, rule, signal) => runAgentCheck(state, service, id, revision, rule, signal), tickJobs);
}

export function agentRoutes(state: AppState) {
  state.onClose.push(async (service) => {
    for (const controller of activeChecks.get(service)?.values() ?? []) controller.abort();
  });

  return (app: FastifyInstance): void => {
    const target = async (query: unknown, params: unknown) => {
      const { workspaceId } = parseBody(WorkspaceQuery, query);
      const { id } = parseBody(Target, params);
      const service = openWorkspace(state, workspaceId);
      const agent = (await readAgentProfiles(service)).find((profile) => profile.id === id);
      assertCurrentWorkspace(state, service);
      if (!agent) throw new NexusError("NOT_FOUND", "This agent no longer exists. Reload the roster.");
      return { service, agent };
    };
    registerAgentContextRoutes(app, state, target);
    registerScheduleRoutes(app, target);
    registerAgentReviewRoute(app, state, target);

    app.get("/api/v1/agents", async (request) => {
      const { workspaceId } = parseBody(WorkspaceQuery, request.query);
      const service = openWorkspace(state, workspaceId);
      const agents = await readAgentProfiles(service);
      if (state.service !== service) throw new NexusError("CONFLICT", "The workspace changed. Reopen Agents and try again.");
      return { agents };
    });

    app.post("/api/v1/agents", async (request, reply) => {
      const { workspaceId } = parseBody(WorkspaceQuery, request.query);
      const service = openWorkspace(state, workspaceId);
      const fields = parseBody(AgentFields, request.body);
      const agent = await changeRoster(state, service, (agents) => {
        checkModel(state, fields.model);
        const created = { ...fields, id: newId("agent"), revision: newId("rev") };
        agents.push(created);
        return created;
      });
      return reply.code(201).send(agent);
    });

    app.patch("/api/v1/agents/:id", async (request) => {
      const { workspaceId } = parseBody(WorkspaceQuery, request.query);
      const service = openWorkspace(state, workspaceId);
      const { id } = parseBody(Target, request.params);
      const { baseRevision, ...fields } = parseBody(UpdateAgent, request.body);
      return changeRoster(state, service, (agents) => {
        const index = checkRevision(agents, id, baseRevision);
        checkModel(state, fields.model, agents[index]!.model);
        const updated = { ...fields, id, revision: newId("rev") };
        agents[index] = updated;
        return updated;
      });
    });

    app.post("/api/v1/agents/:id/check", async (request, reply) => {
      const { workspaceId } = parseBody(WorkspaceQuery, request.query);
      const service = openWorkspace(state, workspaceId);
      const { id } = parseBody(Target, request.params);
      const { baseRevision } = parseBody(RunAgentCheck, request.body);
      const controller = new AbortController();
      const disconnect = () => { if (!reply.raw.writableEnded) controller.abort(); };
      reply.raw.once("close", disconnect);
      try {
        return await runAgentCheck(state, service, id, baseRevision, "report", controller.signal);
      } finally {
        reply.raw.removeListener("close", disconnect);
      }
    });

    app.delete("/api/v1/agents/:id", async (request) => {
      const { workspaceId, baseRevision } = parseBody(DeleteQuery, request.query);
      const service = openWorkspace(state, workspaceId);
      const { id } = parseBody(Target, request.params);
      await changeRoster(state, service, (agents) => {
        agents.splice(checkRevision(agents, id, baseRevision), 1);
      });
      return { ok: true };
    });
  };
}
