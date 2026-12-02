import { z } from "zod";

export const AGENT_SOURCES = ["notes", "issues", "calendar"] as const;
export type AgentSource = typeof AGENT_SOURCES[number];

export const AgentModel = z.strictObject({
  providerId: z.string().min(1).max(200),
  modelId: z.string().min(1).max(400),
});
export type AgentModel = z.infer<typeof AgentModel>;

export const AgentFields = z.strictObject({
  name: z.string().trim().min(1).max(80),
  persona: z.string().trim().max(4000),
  model: AgentModel.nullable(),
  scope: z.strictObject({ notes: z.boolean(), issues: z.boolean(), calendar: z.boolean() }),
});
export type AgentFields = z.infer<typeof AgentFields>;

export const AgentId = z.string().regex(/^agent_[0-9A-HJKMNP-TV-Z]{26}$/);
export const AgentRevision = z.string().regex(/^rev_[0-9A-HJKMNP-TV-Z]{26}$/);
export const AgentProfile = AgentFields.extend({ id: AgentId, revision: AgentRevision });
export type AgentProfile = z.infer<typeof AgentProfile>;

export const AgentsFile = z.strictObject({
  schemaVersion: z.literal(1),
  agents: z.array(AgentProfile).refine(
    (agents) => new Set(agents.map((agent) => agent.id)).size === agents.length,
    { error: "Agent IDs must be unique." },
  ),
});
export type AgentsFile = z.infer<typeof AgentsFile>;

export const UpdateAgent = AgentFields.extend({ baseRevision: AgentRevision });

export const RunAgentCheck = z.strictObject({ baseRevision: AgentRevision });

export type AgentCitation =
  | { kind: "note"; label: string; path: string }
  | { kind: "issue"; label: string; key: string }
  | { kind: "event"; label: string; id: string; month: string };

export type AgentCheck =
  | { status: "empty"; reason: "no-sources" | "no-evidence" }
  | {
    status: "complete";
    findings: Array<{ text: string; citations: AgentCitation[] }>;
    model: { provider: string; id: string; fixture: boolean };
  };
