import type { AgentProfile } from "@nexus/schema";
import { NexusError } from "../errors";
import type { AiContext } from "../providers";

export function ensureAgentModel(ctx: AiContext, agent: AgentProfile): void {
  if (agent.model) {
    const selection = agent.model;
    const provider = ctx.store.providers().find(({ id }) => id === selection.providerId);
    const model = provider?.models.find(({ id }) => id === selection.modelId);
    if (!provider?.enabled || !model?.enabled || !ctx.store.keysFor(provider.id).some((key) =>
      key.enabled && ctx.store.secret(key.id) && (!key.modelScope || key.modelScope.includes(selection.modelId)),
    )) {
      throw new NexusError("VALIDATION", "This agent's model is unavailable. Edit the agent and choose Auto or another model.", { reason: "no-route" });
    }
  } else if (!ctx.store.candidates("structured").length) {
    throw new NexusError("VALIDATION", "No model is available for this agent. Set up or test a model in Keys.", { reason: "no-route" });
  }
}
