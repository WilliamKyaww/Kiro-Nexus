import { z } from "zod";

export const AGENT_SOURCES = ["notes", "issues", "calendar", "timetable"] as const;
export type AgentSource = typeof AGENT_SOURCES[number];

export const AgentModel = z.strictObject({
  providerId: z.string().min(1).max(200),
  modelId: z.string().min(1).max(400),
});
export type AgentModel = z.infer<typeof AgentModel>;

/** The agent avatars (Will, 3 December 2026; DEC-069), in the order the picker shows them. */
export const AGENT_AVATARS = ["red", "orange", "amber", "lime", "leaf-green", "teal", "sky-blue", "blue", "indigo", "violet", "rose-pink", "slate"] as const;
export const AgentAvatar = z.enum(AGENT_AVATARS);
export type AgentAvatar = z.infer<typeof AgentAvatar>;

export const AgentFields = z.strictObject({
  name: z.string().trim().min(1).max(80),
  persona: z.string().trim().max(4000),
  model: AgentModel.nullable(),
  scope: z.strictObject({ notes: z.boolean(), issues: z.boolean(), calendar: z.boolean(), timetable: z.boolean().optional() }),
  // Absent on an agent saved before avatars: Nexus then shows the one its ID picks.
  avatar: AgentAvatar.optional(),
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

export const AgentCitation = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("note"), label: z.string(), path: z.string() }),
  z.strictObject({ kind: z.literal("issue"), label: z.string(), key: z.string() }),
  z.strictObject({ kind: z.literal("event"), label: z.string(), id: z.string(), month: z.string() }),
]);
export type AgentCitation = z.infer<typeof AgentCitation>;

export const AgentFinding = z.strictObject({ text: z.string(), citations: z.array(AgentCitation) });
export const AgentIssueStatus = z.enum(["todo", "in_progress", "done"]);
export const AgentStatusDraft = z.strictObject({
  key: z.string(),
  before: AgentIssueStatus,
  after: AgentIssueStatus,
  baseRevision: z.number().int().positive(),
});
export type AgentStatusDraft = z.infer<typeof AgentStatusDraft>;
export const AgentSuggestion = AgentFinding.extend({ statusChange: AgentStatusDraft.nullable() });
export const ReviewAgentSuggestion = z.strictObject({
  checkId: z.string().regex(/^check_[0-9A-HJKMNP-TV-Z]{26}$/),
  index: z.number().int().min(0).max(3),
});
export type ReviewAgentSuggestion = z.infer<typeof ReviewAgentSuggestion>;
export type AgentSuggestion = z.infer<typeof AgentSuggestion>;

export const AgentCheckResult = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("empty"), reason: z.enum(["no-sources", "no-evidence"]) }),
  z.strictObject({
    status: z.literal("complete"),
    findings: z.array(AgentFinding),
    suggestions: z.array(AgentSuggestion),
    model: z.strictObject({ provider: z.string(), id: z.string(), fixture: z.boolean() }),
  }),
]);
export type AgentCheck = z.infer<typeof AgentCheckResult>;

export const AgentCheckRule = z.enum(["report", "draft"]);
export type AgentCheckRule = z.infer<typeof AgentCheckRule>;
export const AgentCadence = z.union([z.literal(15), z.literal(60), z.literal(180), z.literal(1440)]);
const ScheduleSettings = z.strictObject({ enabled: z.boolean(), intervalMinutes: AgentCadence, rule: AgentCheckRule });
export const SetAgentSchedule = ScheduleSettings.extend({ baseRevision: AgentRevision.nullable() });
export type SetAgentSchedule = z.infer<typeof SetAgentSchedule>;

const CheckInBase = z.strictObject({
  id: z.string().min(1),
  agentRevision: AgentRevision,
  startedAt: z.iso.datetime(),
  trigger: z.enum(["manual", "scheduled"]),
});
export const AgentCheckIn = z.discriminatedUnion("status", [
  CheckInBase.extend({ status: z.literal("running") }),
  CheckInBase.extend({ status: z.literal("finished"), result: AgentCheckResult }),
  CheckInBase.extend({ status: z.literal("failed"), message: z.string() }),
  CheckInBase.extend({ status: z.literal("stale"), message: z.string() }),
  CheckInBase.extend({ status: z.literal("interrupted"), message: z.string() }),
]);
export type AgentCheckIn = z.infer<typeof AgentCheckIn>;

export const AgentSchedule = ScheduleSettings.extend({
  revision: AgentRevision.nullable(),
  nextAt: z.iso.datetime().nullable(),
  last: AgentCheckIn.nullable(),
});
export type AgentSchedule = z.infer<typeof AgentSchedule>;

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

export const TeachAgentSkillRequest = z.strictObject({ source: z.string().trim().min(1).max(AGENT_CONTEXT_LIMIT) });
export interface AgentSkillDraft {
  markdown: string;
  model: { provider: string; id: string; fixture: boolean };
}

export interface AgentContextView {
  memory: { path: string; content: string; revision: string } | null;
  selectionRevision: string | null;
  skills: Array<{ path: string; available: boolean; selected: boolean }>;
}
