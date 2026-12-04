import { addDays, appliesOn, isClass, localDateOf, localTimeOf, type AgentRunCitation } from "@nexus/schema";
import { isAgentContext } from "../agents/context";
import { HandleRegistry } from "../ask/handles";
import { makeAskTools, newConsulted, type QueryIssuesArgs, type ReadSectionArgs, type SearchNotesArgs } from "../ask/tools";
import { readOnlyWorkspace } from "../ask/workspace";
import { eventDays, eventsView, readStore } from "../calendar/store";
import { searchIndexFor } from "../notes";
import { requireEngine } from "../review";
import { effectiveAcceptedIssues } from "../scheduler/reminders";
import type { AppState } from "../state";
import { timetableView } from "../timetable";
import type { WorkspaceService } from "../workspace/service";
import type { z } from "zod";

export type ToolResult = { data: object; citations: AgentRunCitation[]; refused?: boolean };
const empty = (message: string): ToolResult => ({ data: { error: message }, citations: [], refused: true });

export function workspaceReads(state: AppState, service: WorkspaceService, now: Date) {
  const index = searchIndexFor(state);
  const engine = requireEngine(state);
  const base = readOnlyWorkspace(service, index, engine);
  const zone = service.manifest.timeZone;
  const today = localDateOf(now, zone);

  function ask() {
    const unsettled = base.unsettledChanges();
    const blockedNotes = new Set(unsettled.filter(change => change.kind === "note.replaceSpan").map(change => change.file.toLowerCase()));
    const allowed = (path: string) => !isAgentContext(path) && !blockedNotes.has(path.toLowerCase());
    const handles = new HandleRegistry();
    const tools = makeAskTools({
      ...base,
      search: (query, limit) => index.searchScoped(query, limit, allowed),
      readNote: async path => allowed(path) ? base.readNote(path) : null,
      listNotes: async () => (await base.listNotes()).filter(allowed),
      issues: () => effectiveAcceptedIssues(base.issues(), unsettled),
      unsettledChanges: () => [],
    }, handles, newConsulted());
    return { tools, handles, allowed };
  }

  const noteCitations = (handles: HandleRegistry): AgentRunCitation[] => handles.all().flatMap(({ label, target }) =>
    target.kind === "note" ? [{ kind: "note", label, path: target.path, headingSlug: target.headingSlug }] : []);

  return {
    async searchNotes(args: z.infer<typeof SearchNotesArgs>): Promise<ToolResult> {
      const { tools, handles } = ask();
      const found = await tools.search_notes(args);
      const results = found.results.map(({ path, headingSlug, headingPath, snippet }) => ({ path, headingSlug, headingPath, snippet }));
      return { data: { results, truncated: found.truncated }, citations: noteCitations(handles) };
    },
    async readNote(args: z.infer<typeof ReadSectionArgs>): Promise<ToolResult> {
      const { tools, handles, allowed } = ask();
      let path: string;
      try { path = service.notePath(args.path).rel; } catch { return empty("Note unavailable."); }
      if (!allowed(path)) return empty("Note unavailable.");
      const result = await tools.read_note_section({ ...args, path });
      if (!("handle" in result) || !result.handle) return empty("Note or section unavailable.");
      return { data: { path: result.path, text: result.text, headingSlug: result.headingSlug, nextFromLine: "nextFromLine" in result ? result.nextFromLine : null }, citations: noteCitations(handles) };
    },
    async queryIssues(args: z.infer<typeof QueryIssuesArgs>): Promise<ToolResult> {
      const { tools, handles } = ask();
      const found = await tools.query_issues(args, { limit: 12 });
      const issues = found.issues.map(({ key, title, status, priority, due, description }) => ({ key, title, status, priority, due, description }));
      const citations = handles.all().flatMap(({ label, target }): AgentRunCitation[] =>
        target.kind === "issue" ? [{ kind: "issue", label, key: target.key }] : []);
      return { data: { issues, returned: issues.length, total: found.total, nextOffset: found.nextOffset, textMatched: found.textMatched }, citations };
    },
    async listCalendar({ from, days }: { from?: string; days?: number }): Promise<ToolResult> {
      const first = from ?? today;
      const last = addDays(first, (days ?? 7) - 1);
      const calendar = readStore(await service.readDataFile("calendar.json", true));
      if (calendar.problems.length) return empty("Calendar unavailable.");
      const visible = eventsView(calendar, zone, { from: first, to: last }).events.slice(0, 20);
      const result = visible.map(({ title, start, end }) => ({ title, start, end }));
      const citations = visible.map((event): AgentRunCitation => ({ kind: "event", label: event.title, id: event.id, month: eventDays(event, zone).first.slice(0, 7) }));
      return { data: { events: result, timeZone: zone }, citations };
    },
    async listTimetable({ from, days, classesOnly }: { from?: string; days?: number; classesOnly?: boolean }): Promise<ToolResult> {
      const view = await timetableView(service);
      if (view.problem) return empty("Timetable unavailable.");
      const modules = new Map(view.modules.map(item => [item.id, item.code]));
      const personal = view.entries.filter(entry => entry.owner === "me" && (!classesOnly || isClass(entry.kind)));
      const localTime = localTimeOf(now, zone);
      const window = Array.from({ length: days ?? 7 }, (_, offset) => addDays(from ?? today, offset));
      const slots = window.flatMap(date => personal.filter(entry => appliesOn(entry, date, view.terms) && (from || date > today || entry.start > localTime))
        .sort((a, b) => a.start.localeCompare(b.start)).map(entry => ({ entry, date }))).slice(0, 20);
      const result = slots.map(({ entry, date }) => ({ title: entry.title, kind: entry.kind, date, start: entry.start, end: entry.end, module: modules.get(entry.moduleId ?? "") ?? null }));
      const citations = slots.map(({ entry, date }): AgentRunCitation => ({ kind: "timetable", label: entry.title, id: entry.id, date }));
      return { data: { slots: result, timeZone: zone }, citations };
    },
  };
}
