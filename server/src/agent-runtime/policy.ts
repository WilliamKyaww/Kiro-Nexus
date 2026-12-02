import type { AgentProfile, AgentSource } from "@nexus/schema";

export function permitsWorkspaceRead(agent: AgentProfile, source: AgentSource): boolean {
  return agent.scope[source] === true;
}
