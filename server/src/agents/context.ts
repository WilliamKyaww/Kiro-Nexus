import type { FastifyInstance } from "fastify";
import {
  AgentId, AgentRevision, type AgentContextView, type AgentProfile,
  CreateAgentSkill, SaveAgentMemory, SaveAgentSkills, TeachAgentSkillRequest, AgentSkillPath, AGENT_CONTEXT_FOLDER,
} from "@nexus/schema";
import { z } from "zod";
import { parseBody } from "../app";
import { NexusError } from "../errors";
import { aiContext } from "../providers";
import { draftAgentSkill } from "./teach";
import { engineFor } from "../review";
import type { AppState } from "../state";
import { newId, type WorkspaceService } from "../workspace/service";

const FILE = "agent-context.json";
const MEMORY_LIMIT = 2400;
// DEC-110: the selected skills share one budget, so a single skill reaches the model whole and six
// still fit. A short skill leaves its unused share to the longer ones. (It was 1,200 characters each.)
const SKILLS_BUDGET = 9000;
const SKILL_READ_LIMIT = 12_000;
const Assignment = z.strictObject({
  agentId: AgentId,
  revision: AgentRevision,
  paths: SaveAgentSkills.shape.paths,
});
const ContextFile = z.strictObject({
  schemaVersion: z.literal(1),
  assignments: z.array(Assignment).refine((items) => new Set(items.map(({ agentId }) => agentId)).size === items.length),
});

const memoryPath = (id: string) => AGENT_CONTEXT_FOLDER + "/Memory/" + id + ".md";
const memoryView = (memory: { rel: string; content: string; revision: string }) => ({
  path: memory.rel, content: memory.content, revision: memory.revision,
});
export const isAgentContext = (path: string) => path.split("/")[0]?.toLowerCase() === AGENT_CONTEXT_FOLDER.toLowerCase();

function parseContext(text: string | null) {
  if (text === null) return { schemaVersion: 1 as const, assignments: [] };
  try {
    const parsed = ContextFile.safeParse(JSON.parse(text));
    if (parsed.success) return parsed.data;
  } catch { /* report an invalid file below */ }
  throw new NexusError("INVALID_DATA", "Nexus could not read .nexus/agent-context.json. Check the file and try again.");
}

/** The importer holds the workspace lock while detaching a removed skill from every agent. */
export async function detachSkillUnlocked(service: WorkspaceService, path: string) {
  const file = parseContext(await service.readDataFile(FILE, true));
  const changed = file.assignments.some(assignment => assignment.paths.includes(path));
  if (!changed) return;
  for (const entry of file.assignments) {
    if (!entry.paths.includes(path)) continue;
    entry.paths = entry.paths.filter(candidate => candidate !== path);
    entry.revision = newId("rev");
  }
  await service.writeDataFileUnlocked(FILE, JSON.stringify(file, null, 2) + "\n");
}

async function readSelection(service: WorkspaceService, id: string) {
  const file = parseContext(await service.readDataFile(FILE, true));
  const found = file.assignments.find((assignment) => assignment.agentId === id);
  return { revision: found?.revision ?? null, paths: found?.paths ?? [] };
}

async function skillPaths(service: WorkspaceService): Promise<string[]> {
  return (await service.listNotes()).filter((path) => AgentSkillPath.safeParse(path).success).sort((a, b) => a.localeCompare(b, "en-GB"));
}

async function readContextView(service: WorkspaceService, agent: AgentProfile): Promise<AgentContextView> {
  const [note, selection, library] = await Promise.all([
    service.readNoteRaw(memoryPath(agent.id)),
    readSelection(service, agent.id),
    skillPaths(service),
  ]);
  const available = new Set(library);
  const selected = new Set(selection.paths);
  return {
    memory: note ? memoryView(note) : null,
    selectionRevision: selection.revision,
    skills: [...new Set([...library, ...selection.paths])].map((path) => ({
      path, available: available.has(path), selected: selected.has(path),
    })),
  };
}

export interface CheckContext {
  memory: string | null;
  skills: Array<{ path: string; excerpt: string }>;
}

function contextReader(state: AppState, service: WorkspaceService) {
  const notesAwaitingReview = new Set(engineFor(state)?.unsettledChanges().map(({ file }) => file.toLowerCase()) ?? []);
  return async (path: string, limit: number) => {
    if (notesAwaitingReview.has(path.toLowerCase())) return null;
    const note = await service.readNoteRaw(path);
    return note?.content.slice(0, limit).trim() || null;
  };
}

export async function readSelectedSkills(state: AppState, service: WorkspaceService, agent: AgentProfile): Promise<CheckContext["skills"]> {
  const selection = await readSelection(service, agent.id);
  const read = contextReader(state, service);
  const texts: Array<{ path: string; text: string }> = [];
  for (const path of selection.paths) {
    const text = await read(path, SKILL_READ_LIMIT);
    if (text) texts.push({ path, text });
  }
  const shares = fairShares(texts.map(({ text }) => text.length), SKILLS_BUDGET);
  return texts.map(({ path, text }, index) => ({ path, excerpt: text.slice(0, shares[index]).trim() }));
}

/** Divides a character budget fairly: the shortest texts arrive whole and the rest split what is left. */
export function fairShares(lengths: readonly number[], budget: number): number[] {
  const shares = lengths.map(() => 0);
  let left = budget;
  [...lengths.keys()].sort((a, b) => lengths[a]! - lengths[b]!).forEach((index, order, all) => {
    shares[index] = Math.min(lengths[index]!, Math.floor(left / (all.length - order)));
    left -= shares[index]!;
  });
  return shares;
}

export async function readCheckContext(state: AppState, service: WorkspaceService, agent: AgentProfile): Promise<CheckContext> {
  const memory = await contextReader(state, service)(memoryPath(agent.id), MEMORY_LIMIT);
  return { memory, skills: await readSelectedSkills(state, service, agent) };
}

type AgentContextTarget = (query: unknown, params: unknown) => Promise<{ service: WorkspaceService; agent: AgentProfile }>;

export function registerAgentContextRoutes(app: FastifyInstance, state: AppState, target: AgentContextTarget): void {
  const root = "/api/v1/agents/:id/context";
  app.get(root, async (request) => {
    const { service, agent } = await target(request.query, request.params);
    const view = await readContextView(service, agent);
    if (state.service !== service) throw new NexusError("CONFLICT", "The workspace changed. Reopen Agents and try again.");
    return view;
  });

  app.put(root + "/memory", async (request) => {
    const fields = parseBody(SaveAgentMemory, request.body);
    const { service, agent } = await target(request.query, request.params);
    const path = memoryPath(agent.id);
    if (engineFor(state)?.unsettledChanges().some(({ file }) => file.toLowerCase() === path.toLowerCase())) {
      throw new NexusError("CONFLICT", "Review pending changes to the memory note before saving it here.");
    }
    const saved = fields.baseRevision === null
      ? await service.createNote(path, fields.content)
      : await service.saveNote(path, fields.content, fields.baseRevision);
    return { path: saved.path, content: saved.content, revision: saved.revision };
  });

  app.post(root + "/teach", async (request, reply) => {
    const { source } = parseBody(TeachAgentSkillRequest, request.body);
    const { service, agent } = await target(request.query, request.params);
    const controller = new AbortController();
    const disconnected = () => { if (!reply.raw.writableEnded) controller.abort(); };
    reply.raw.once("close", disconnected);
    try {
      const draft = await draftAgentSkill(aiContext(state), agent, source, controller.signal);
      const current = await target(request.query, request.params);
      if (current.service !== service || current.agent.revision !== agent.revision) {
        throw new NexusError("CONFLICT", "The agent or workspace changed. Draft the skill again.");
      }
      return draft;
    } finally {
      reply.raw.removeListener("close", disconnected);
    }
  });

  app.post(root + "/skills", async (request, reply) => {
    const { name, content } = parseBody(CreateAgentSkill, request.body);
    const { service } = await target(request.query, request.params);
    const path = AgentSkillPath.parse(AGENT_CONTEXT_FOLDER + "/Skills/" + name + ".md");
    const note = await service.createNote(path, content);
    return reply.code(201).send({ path: note.path });
  });

  app.put(root + "/skills", async (request) => {
    const { paths, baseRevision } = parseBody(SaveAgentSkills, request.body);
    const { service, agent } = await target(request.query, request.params);
    await service.updateDataFile(FILE, async (current) => {
      if (state.service !== service) throw new NexusError("CONFLICT", "The workspace changed. Reopen Agents and try again.");
      const file = parseContext(current);
      const previous = file.assignments.find(({ agentId }) => agentId === agent.id);
      if ((previous?.revision ?? null) !== baseRevision) {
        throw new NexusError("REVISION_MISMATCH", "This agent's skills changed. Reload the selection and try again.");
      }
      const library = new Set(await skillPaths(service));
      if (paths.some((path) => !library.has(path) && !previous?.paths.includes(path))) {
        throw new NexusError("VALIDATION", "A selected skill is missing. Reload the library and select an available skill.");
      }
      if (state.service !== service) throw new NexusError("CONFLICT", "The workspace changed. Reopen Agents and try again.");
      const next = { agentId: agent.id, paths, revision: newId("rev") };
      file.assignments = file.assignments.filter(({ agentId }) => agentId !== agent.id);
      file.assignments.push(next);
      return JSON.stringify(file, null, 2) + "\n";
    });
    return readContextView(service, agent);
  });
}
