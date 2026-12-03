import { AgentId, CapabilitySettings, TOOL_CATALOGUE, type AgentProfile, type AgentToolId, type CapabilitySettings as Settings } from "@nexus/schema";
import { z } from "zod";
import { NexusError } from "../errors";
import type { WorkspaceService } from "../workspace/service";

export const CAPABILITIES_FILE = "agent-capabilities.json";
const SettingsFile = z.strictObject({ schemaVersion: z.literal(1), agents: z.partialRecord(AgentId, CapabilitySettings) });

export function parseCapabilityFile(raw: string | null): z.infer<typeof SettingsFile> {
  if (raw === null) return { schemaVersion: 1, agents: {} };
  try { return SettingsFile.parse(JSON.parse(raw)); }
  catch { throw new NexusError("INVALID_DATA", "Nexus could not read the agent tool settings."); }
}

export async function capabilitySettings(service: WorkspaceService, agentId: string): Promise<Settings> {
  const file = parseCapabilityFile(await service.readDataFile(CAPABILITIES_FILE, true));
  return file.agents[agentId] ?? { revision: null, tools: {} };
}

export function permitsTool(agent: AgentProfile, id: AgentToolId, settings: Settings): boolean {
  return agent.scope[TOOL_CATALOGUE[id].source] === true && settings.tools[id] !== false;
}
