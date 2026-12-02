import { AgentId, AgentToolId, SetCapability, TOOL_CATALOGUE, type CapabilitySettings, type CapabilityView } from "@nexus/schema";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { readAgentProfiles } from "../agents";
import type { RouteContext } from "../app";
import { NexusError } from "../errors";
import { aiContext } from "../providers";
import { usableFor } from "../providers/store";
import type { AppState } from "../state";
import { newId } from "../workspace/service";
import { CAPABILITIES_FILE, capabilitySettings, parseCapabilityFile, permitsTool } from "./policy";

const Workspace = z.strictObject({ workspaceId: z.string().min(1), workspaceRoot: z.string().min(1) });
const Selection = Workspace.extend({ agentId: AgentId });
const AgentParam = z.strictObject({ id: AgentId });
const ToolParam = z.strictObject({ id: AgentToolId });
const initial: CapabilitySettings = { revision: null, tools: {} };

export function capabilityRoutes(state: AppState) {
  return (app: FastifyInstance, { parse }: RouteContext) => {
    async function load(query: z.infer<typeof Selection>) {
      const service = state.requireService();
      const verify = () => {
        if (state.service !== service || service.manifest.workspaceId !== query.workspaceId || service.root !== query.workspaceRoot) {
          throw new NexusError("CONFLICT", "The workspace changed. Reopen Capabilities and retry.");
        }
      };
      verify();
      const agent = (await readAgentProfiles(service)).find(item => item.id === query.agentId);
      verify();
      if (!agent) throw new NexusError("NOT_FOUND", "This workspace agent no longer exists.");
      return { service, agent, verify };
    }

    async function list(query: z.infer<typeof Selection>): Promise<CapabilityView> {
      const { service, agent, verify } = await load(query);
      const settings = await capabilitySettings(service, agent.id);
      verify();
      const { store } = aiContext(state);
      const route = agent.model;
      const available = store.candidates("tools").length > 0;
      const provider = route && store.providers().find(item => item.id === route.providerId && item.enabled);
      const model = provider && provider.models.find(item => item.id === route?.modelId);
      const hasPinnedKey = !!provider && !!model?.enabled && store.keysFor(provider.id)
        .some(key => key.enabled && !!store.secret(key.id) && (!key.modelScope || key.modelScope.includes(model.id)));
      const canUseTools = route ? hasPinnedKey && !!model && usableFor(model, "tools") : available;
      const aiAvailable = route ? hasPinnedKey : store.candidates("text").length > 0;
      return { revision: settings.revision, availability: canUseTools ? "ready" : aiAvailable ? "model-without-tools" : "ai-off", tools: AgentToolId.options.map(id => {
        const enabled = permitsTool(agent, id, settings);
        return { id, ...TOOL_CATALOGUE[id], inScope: agent.scope[TOOL_CATALOGUE[id].source] === true, enabled, available: enabled && canUseTools };
      }) };
    }

    app.get("/api/v1/capabilities", async request => list(parse(Selection, request.query)));
    app.get("/api/v1/capabilities/tools/:id", async request => {
      const { id } = parse(ToolParam, request.params);
      return (await list(parse(Selection, request.query))).tools.find(tool => tool.id === id);
    });
    app.patch("/api/v1/agents/:id/capabilities", async request => {
      const query = { ...parse(Workspace, request.query), agentId: parse(AgentParam, request.params).id };
      const { id, enabled, baseRevision } = parse(SetCapability, request.body);
      const { service, verify } = await load(query);
      await service.updateDataFile(CAPABILITIES_FILE, async raw => {
        const { agent } = await load(query);
        verify();
        const file = parseCapabilityFile(raw);
        const current = file.agents[agent.id] ?? initial;
        if (current.revision !== baseRevision) throw new NexusError("REVISION_MISMATCH", "These settings changed. Reload Capabilities and try again.");
        if (enabled && agent.scope[TOOL_CATALOGUE[id].source] !== true) throw new NexusError("CONFLICT", "Choose this source in the agent's scope before enabling the tool.");
        file.agents[agent.id] = { revision: newId("rev"), tools: { ...current.tools, [id]: enabled } };
        return JSON.stringify(file, null, 2) + "\n";
      });
      return list(query);
    });
  };
}
