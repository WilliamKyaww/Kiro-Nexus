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

export const AGENT_CONTEXT_FOLDER = "Agent context";
export const AGENT_CONTEXT_LIMIT = 12_000;

export const AgentSkillPath = z.string().regex(/^Agent context\/Skills\/[^<>:"/\\|?*\u0000-\u001f]{1,80}\.md$/);
export const SaveAgentMemory = z.strictObject({ baseRevision: z.string().min(1).nullable(), content: z.string().max(AGENT_CONTEXT_LIMIT) });
export const CreateAgentSkill = z.strictObject({
  name: z.string().trim().min(1).max(80).regex(/^[^<>:"/\\|?*\u0000-\u001f]+$/).refine((name) => !name.startsWith(".") && !name.endsWith(".")),
  content: z.string().max(AGENT_CONTEXT_LIMIT).refine((text) => text.trim().length > 0),
});
export const SaveAgentSkills = z.strictObject({
  baseRevision: AgentRevision.nullable(),
  paths: z.array(AgentSkillPath).max(6).refine((paths) => new Set(paths).size === paths.length),
});

export interface AgentContextView {
  memory: { path: string; content: string; revision: string } | null;
  selectionRevision: string | null;
  skills: Array<{ path: string; available: boolean; selected: boolean }>;
}
