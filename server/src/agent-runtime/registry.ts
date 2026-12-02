import { z } from "zod";
import type { AgentProfile, AgentRunCitation, AgentSource, AgentToolReceipt } from "@nexus/schema";
import { QueryIssuesArgs, ReadSectionArgs, SearchNotesArgs } from "../ask/tools";
import { faultDelay } from "../faults";
import type { AppState } from "../state";
import type { WorkspaceService } from "../workspace/service";
import { permitsWorkspaceRead } from "./policy";
import { workspaceReads, type ToolResult } from "./workspace-tools";

const ResultWindow = z.strictObject({ from: z.iso.date().optional(), days: z.number().int().min(1).max(14).optional() });
const toolNames = ["search_notes", "read_note_section", "query_issues", "list_calendar", "list_timetable"] as const;
type ToolName = typeof toolNames[number];

function operation<T>(name: ToolName, id: string, source: AgentSource, description: string, args: z.ZodType<T>, run: (args: T) => Promise<ToolResult>) {
  return {
    id, source, name,
    descriptor: { type: "function" as const, function: { name, description, parameters: z.toJSONSchema(args) } },
    parse: (input: unknown) => args.safeParse(input),
    execute: (input: unknown) => run(args.parse(input)),
  };
}

export function toolRegistry(state: AppState, service: WorkspaceService, now: Date, current: () => Promise<AgentProfile>, receipt: (entry: AgentToolReceipt) => void) {
  const reads = workspaceReads(state, service, now);
  const tools = [
    operation("search_notes", "nexus.notes.search", "notes", "Find headings and previews from the permitted notes. Read the section for citation evidence.", SearchNotesArgs.strict(), reads.searchNotes),
    operation("read_note_section", "nexus.notes.read", "notes", "Read a note or one section by its path and heading slug. Use nextFromLine to continue.", ReadSectionArgs.strict(), reads.readNote),
    operation("query_issues", "nexus.issues.query", "issues", "List accepted issues with due dates. Use status, text, keys or projectKey to narrow the list. Use nextOffset to continue.", QueryIssuesArgs.strict(), reads.queryIssues),
    operation("list_calendar", "nexus.calendar.list", "calendar", "List calendar occurrences for up to 14 local dates, starting today by default.", ResultWindow, reads.listCalendar),
    operation("list_timetable", "nexus.timetable.list", "timetable", "List my timetable slots for up to 14 local dates. Without a start date, return upcoming slots from now. Use classesOnly for questions about classes.", ResultWindow.extend({ classesOnly: z.boolean().optional() }), reads.listTimetable),
  ];
  const byName = new Map(tools.map(tool => [String(tool.name), tool]));
  const citations = new Map<string, AgentRunCitation>();
  const previous = new Map<string, string>();
  const unavailable = JSON.stringify({ error: "This operation is unavailable in this run." });
  const config = (agent: AgentProfile) => tools.filter(tool => permitsWorkspaceRead(agent, tool.source)).map(tool => tool.descriptor);

  async function dispatch(name: string, json: string) {
    const agent = await current();
    const tool = byName.get(name);
    if (!tool || !permitsWorkspaceRead(agent, tool.source)) {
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
      result = await service.exclusive(() => tool.execute(parsed.data));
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
