import { z } from "zod";
import type { AgentProfile, AgentRunCitation, AgentToolId, AgentToolReceipt } from "@nexus/schema";
import { QueryIssuesArgs, ReadSectionArgs, SearchNotesArgs } from "../ask/tools";
import { faultDelay } from "../faults";
import type { AppState } from "../state";
import type { WorkspaceService } from "../workspace/service";
import { EventChangeArgs, EventDraftArgs, IssueDraftArgs, IssueStatusArgs, NoteDraftArgs, TimetableDraftArgs, type AgentApprovals } from "./approvals";
import { capabilitySettings, permitsTool } from "./policy";
import { workspaceReads, type ToolResult } from "./workspace-tools";

const ResultWindow = z.strictObject({ from: z.iso.date().optional(), days: z.number().int().min(1).max(14).optional() });
const toolNames = ["search_notes", "read_note_section", "query_issues", "list_calendar", "list_timetable", "draft_issue", "draft_issue_status", "preview_event",
  "draft_event_change", "draft_timetable_slot", "draft_note"] as const;
type ToolName = typeof toolNames[number];

function operation<T>(name: ToolName, id: AgentToolId, description: string, args: z.ZodType<T>, run: (args: T) => Promise<ToolResult>) {
  return {
    id, name,
    descriptor: { type: "function" as const, function: { name, description, parameters: z.toJSONSchema(args) } },
    parse: (input: unknown) => args.safeParse(input),
    execute: (input: unknown) => run(args.parse(input)),
  };
}

export function toolRegistry(state: AppState, service: WorkspaceService, now: Date, current: () => Promise<AgentProfile>, receipt: (entry: AgentToolReceipt) => void, drafts: ReturnType<AgentApprovals["draftTools"]> | null) {
  const reads = workspaceReads(state, service, now);
  const citations = new Map<string, AgentRunCitation>();
  const tools = [
    operation("search_notes", "nexus.notes.search", "Find headings and previews from the permitted notes. Read the section for citation evidence.", SearchNotesArgs.strict(), reads.searchNotes),
    operation("read_note_section", "nexus.notes.read", "Read a note or one section by its path and heading slug. Use nextFromLine to continue.", ReadSectionArgs.strict(), reads.readNote),
    operation("query_issues", "nexus.issues.query", "List accepted issues with due dates. Use status, text, keys or projectKey to narrow the list. Use nextOffset to continue.", QueryIssuesArgs.strict(), reads.queryIssues),
    operation("list_calendar", "nexus.calendar.list", "List calendar occurrences for up to 14 local dates, starting today by default.", ResultWindow, reads.listCalendar),
    operation("list_timetable", "nexus.timetable.list", "List my timetable slots for up to 14 local dates. Without a start date, return upcoming slots from now. Use classesOnly for questions about classes.", ResultWindow.extend({ classesOnly: z.boolean().optional() }), reads.listTimetable),
    ...(drafts ? [
    operation("draft_issue", "nexus.issues.draft", "Draft a new issue for the user to open for review. You cannot write it yourself. Use the project key the user identified.", IssueDraftArgs, drafts.issue),
    operation("draft_issue_status", "nexus.issues.draft_status", "Draft a status change for an existing issue. The user reviews the change in Nexus.", IssueStatusArgs, drafts.status),
    operation("preview_event", "nexus.calendar.preview", "Preview a one-off calendar event with a date, start and end in workspace local time. Ask for missing or ambiguous values. The user must confirm it.", EventDraftArgs, drafts.calendar),
    operation("draft_event_change", "nexus.calendar.draft_change", "Draft a change to one existing one-off event: a new title, date, start or end in workspace local time. Name the event by its source handle from list_calendar in this run. A new start keeps the event's length unless you give an end. The user must confirm it.",
      EventChangeArgs, args => drafts.eventChange(args, citations.get(args.source))),
    operation("draft_timetable_slot", "nexus.timetable.draft", "Draft a new weekly slot in my timetable, such as a class or a personal block, with a weekday and start and end in workspace local time. Use a module code only from the timetable. Ask for missing or ambiguous values. The user must confirm it.",
      TimetableDraftArgs, drafts.timetable),
    operation("draft_note", "nexus.notes.draft", "Draft a new Markdown note for the user to create. Provide a relative path ending in .md and Markdown content.", NoteDraftArgs, drafts.note),
    ] : []),
  ];
  const byName = new Map(tools.map(tool => [String(tool.name), tool]));
  const previous = new Map<string, string>();
  const unavailable = JSON.stringify({ error: "This operation is unavailable in this run." });
  const config = async (agent: AgentProfile) => {
    const settings = await capabilitySettings(service, agent.id);
    return tools.filter(tool => permitsTool(agent, tool.id, settings)).map(tool => tool.descriptor);
  };

  async function dispatch(name: string, json: string) {
    const agent = await current();
    const tool = byName.get(name);
    const settings = await capabilitySettings(service, agent.id);
    if (!tool || !permitsTool(agent, tool.id, settings)) {
      receipt({ tool: "unavailable", status: "refused", count: 0, citations: [] });
      return unavailable;
    }
    let raw: unknown;
    try { if (json.length <= 10_000) raw = JSON.parse(json); } catch { /* use the same validation response */ }
    const parsed = tool.parse(raw);
    if (!parsed.success) {
      receipt({ tool: tool.id, status: "refused", count: 0, citations: [] });
      return JSON.stringify({ error: "The tool arguments did not match its input schema." });
    }
    const key = JSON.stringify([tool.id, parsed.data]);
    const old = previous.get(key);
    if (old !== undefined) return old;
    let result: ToolResult;
    try {
      result = await service.exclusive(async () => {
        const latest = await current();
        const grant = await capabilitySettings(service, latest.id);
        if (!permitsTool(latest, tool.id, grant)) return { data: { error: "This operation is unavailable in this run." }, citations: [], refused: true };
        return tool.execute(parsed.data);
      });
    } catch {
      await current();
      receipt({ tool: tool.id, status: "failed", count: 0, citations: [] });
      return JSON.stringify({ error: "Nexus could not read this source." });
    }
    await faultDelay("agent:before-tool-receipt");
    await current();
    const entries = tool.name === "search_notes" ? [] : result.citations.map(citation => {
      const handle = `S${citations.size + 1}`;
      citations.set(handle, citation);
      return { handle, label: citation.label };
    });
    const payload = JSON.stringify({ ...result.data, ...(entries.length ? { sources: entries } : {}) });
    receipt({ tool: tool.id, status: result.refused ? "refused" : "succeeded", count: result.citations.length, citations: tool.name === "search_notes" ? [] : result.citations });
    previous.set(key, payload);
    return payload;
  }

  function resolve(text: string) {
    const used = new Map<string, AgentRunCitation>();
    const clean = text.replace(/\[(S\d+)\](?!\()/g, (_, handle: string) => {
      const item = citations.get(handle);
      if (!item) return "";
      used.set(handle, item);
      return `[${handle}]`;
    });
    return { text: clean, sources: [...used].map(([handle, target]) => ({ handle, target })) };
  }

  return { config, dispatch, resolve };
}
