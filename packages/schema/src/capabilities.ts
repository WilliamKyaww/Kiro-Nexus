import { z } from "zod";
import { AgentRevision, type AgentSource } from "./agents";

export const TOOL_CATALOGUE = {
  "nexus.notes.search": { name: "Search notes", source: "notes", effect: "read", input: "Search text and an optional limit" },
  "nexus.notes.read": { name: "Read note section", source: "notes", effect: "read", input: "Note path and optional heading or line" },
  "nexus.issues.query": { name: "Read issues", source: "issues", effect: "read", input: "Project, status, search text or issue keys" },
  "nexus.calendar.list": { name: "Read calendar", source: "calendar", effect: "read", input: "Start date and up to 14 days" },
  "nexus.timetable.list": { name: "Read timetable", source: "timetable", effect: "read", input: "Start date, up to 14 days and optional classes filter" },
  "nexus.issues.draft": { name: "Draft issue", source: "issues", effect: "draft", input: "Project key, title, priority and description" },
  "nexus.issues.draft_status": { name: "Draft status change", source: "issues", effect: "draft", input: "Issue key and proposed status" },
  "nexus.calendar.preview": { name: "Preview calendar event", source: "calendar", effect: "draft", input: "Title, local date, start and end times, and reminder choice" },
  "nexus.calendar.draft_change": { name: "Draft event change", source: "calendar", effect: "draft", input: "An event from a calendar read, and its new title, date or times" },
  "nexus.timetable.draft": { name: "Draft timetable slot", source: "timetable", effect: "draft", input: "Title, kind, weekday, start and end times, and optional location, module and dates" },
  "nexus.notes.draft": { name: "Draft note", source: "notes", effect: "draft", input: "Workspace-relative note path and Markdown" },
} as const satisfies Record<string, { name: string; source: AgentSource; effect: "read" | "draft"; input: string }>;

export type AgentToolId = keyof typeof TOOL_CATALOGUE;
export const AgentToolId = z.enum(Object.keys(TOOL_CATALOGUE) as AgentToolId[]);
export const CapabilitySettings = z.strictObject({ revision: AgentRevision.nullable(), tools: z.partialRecord(AgentToolId, z.boolean()) });
export type CapabilitySettings = z.infer<typeof CapabilitySettings>;
export const SetCapability = z.strictObject({ id: AgentToolId, enabled: z.boolean(), baseRevision: AgentRevision.nullable() });
export interface CapabilityTool {
  id: AgentToolId;
  name: string;
  source: AgentSource;
  effect: "read" | "draft";
  input: string;
  inScope: boolean;
  enabled: boolean;
  available: boolean;
}
export interface CapabilityView {
  revision: string | null;
  availability: "ready" | "ai-off" | "model-without-tools";
  tools: CapabilityTool[];
}
