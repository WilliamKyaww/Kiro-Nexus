import { createHash } from "node:crypto";
import {
  CreateEventRequest, localDateOf, zonedTimeToUtcChecked, type AgentApproval, type AgentDraft, type DecideAgentApproval,
} from "@nexus/schema";
import { z } from "zod";
import { isAgentContext } from "../agents/context";
import { readAgentProfiles } from "../agents";
import { issueStatusOperation } from "../agents/review-suggestion";
import { safeNotePath } from "../ask/chatRun";
import { toProposedOperations } from "../ask/edit";
import { readOnlyWorkspace } from "../ask/workspace";
import { createEventOnce, eventMatchesDraft, readEvents } from "../calendar/store";
import { NexusError } from "../errors";
import { faultDelay } from "../faults";
import { searchIndexFor } from "../notes";
import { aiContext } from "../providers";
import { redactSecrets } from "../providers/sanitise.mjs";
import { engineFor, requireEngine } from "../review";
import { clock } from "../scheduler";
import type { AppState } from "../state";
import { canonical } from "../util/json";
import { newId, type WorkspaceService } from "../workspace/service";
import type { AgentRunStore, Run } from "./store";
import type { ToolResult } from "./workspace-tools";
import { capabilitySettings, permitsTool } from "./policy";

export const IssueDraftArgs = z.strictObject({ project: z.string().regex(/^[A-Z][A-Z0-9]{1,9}$/i), title: z.string().trim().min(1).max(200),
  description: z.string().max(5000).default(""), priority: z.enum(["low", "medium", "high", "urgent"]).default("medium") });
export const IssueStatusArgs = z.strictObject({ key: z.string().regex(/^[A-Z][A-Z0-9]{1,9}-[1-9]\d{0,8}$/i), status: z.enum(["todo", "in_progress", "done"]) });
const WallTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const EventDraftArgs = z.strictObject({ title: z.string().trim().min(1).max(200), date: z.iso.date(), start: WallTime, end: WallTime,
  reminder: z.boolean().default(false) });
export const NoteDraftArgs = z.strictObject({ path: z.string().max(300), content: z.string().min(1).max(12_000) });

const digestOf = (value: unknown) => createHash("sha256").update(canonical(value)).digest("hex");
const toolOf = { "event.create": "nexus.calendar.preview", "note.create": "nexus.notes.draft", "issue.create": "nexus.issues.draft", "issue.status": "nexus.issues.draft_status" } as const;
const noDraft = (message: string): ToolResult => ({ data: { error: message }, citations: [], refused: true });
const changed = () => new NexusError("CONFLICT", "The destination or agent changed after this preview. Ask for a new draft.");
const expiry = 10 * 60_000;

export class AgentApprovals {
  private readonly active = new Map<string, { service: WorkspaceService; promise: Promise<AgentApproval> }>();

  constructor(private readonly state: AppState) {}

  draftTools(service: WorkspaceService, run: Run, store: AgentRunStore) {
    const keep = async (draft: AgentDraft, id = newId("apr")): Promise<ToolResult> => {
      draft.grantRevision = (await capabilitySettings(service, run.agentId)).revision;
      const encoded = JSON.stringify(draft);
      if (encoded !== redactSecrets(encoded, aiContext(this.state).deps.known?.())) return noDraft("The draft contained a credential.");
      if (store.approvalsFor(run.runId).length >= 4) return noDraft("This run has reached its draft limit.");
      const digest = digestOf(draft);
      const approval = store.saveApproval({ id, digest, runId: run.runId, agentId: run.agentId, state: "pending", draft,
        reference: null, expiresAt: new Date(clock.now().getTime() + expiry).toISOString() });
      return { data: { approvalId: approval.id, status: "pending", expiresAt: approval.expiresAt, message: "The user can review the draft in Nexus." }, citations: [] };
    };
    return {
      issue: async (args: z.infer<typeof IssueDraftArgs>): Promise<ToolResult> => {
        const project = service.listProjects().find(p => p.key === args.project.toUpperCase() && !p.archivedAt);
        if (!project) return noDraft("Choose an open project for the issue.");
        return keep({ kind: "issue.create", projectId: project.id, projectKey: project.key, projectName: project.name,
          title: args.title, description: args.description, priority: args.priority });
      },
      status: async ({ key, status }: z.infer<typeof IssueStatusArgs>): Promise<ToolResult> => {
        const issue = service.listIssues().find(item => item.key === key.toUpperCase());
        if (!issue || issue.status === status || requireEngine(this.state).unsettledChanges().some(change => change.target.recordId === issue.id)) {
          return noDraft("The issue is unavailable for a status draft.");
        }
        return keep({ kind: "issue.status", issueId: issue.id, key: issue.key, title: issue.title,
          before: issue.status, after: status, baseRevision: issue.revision });
      },
      calendar: async ({ title, date, start, end, reminder }: z.infer<typeof EventDraftArgs>): Promise<ToolResult> => {
        const zone = service.manifest.timeZone;
        const begins = zonedTimeToUtcChecked(date, start, zone);
        const finishes = zonedTimeToUtcChecked(date, end, zone);
        if (begins.adjustedTo || finishes.adjustedTo || date < localDateOf(clock.now(), zone)) return noDraft("Choose an available future local time.");
        const event = CreateEventRequest.safeParse({ title, reminder,
          start: { dateTime: begins.instant.toISOString(), timeZone: zone }, end: { dateTime: finishes.instant.toISOString(), timeZone: zone } });
        if (!event.success) return noDraft("The end time must follow the start time.");
        const id = newId("apr");
        return keep({ kind: "event.create", eventId: `evt_${id.slice(4)}`, zone, event: event.data }, id);
      },
      note: async ({ path: requested, content }: z.infer<typeof NoteDraftArgs>): Promise<ToolResult> => {
        const path = safeNotePath(requested);
        if (!path || isAgentContext(path) || await service.readNoteRaw(path)) return noDraft("Choose an unused note path in the workspace.");
        return keep({ kind: "note.create", path, content });
      },
    };
  }

  view(approval: AgentApproval, service: WorkspaceService): AgentApproval {
    if (approval.state === "pending" && Date.parse(approval.expiresAt) <= clock.now().getTime()) return { ...approval, state: "expired" };
    if (!approval.reference || !approval.draft.kind.startsWith("issue.")) return approval;
    const change = engineFor(this.state)?.allChanges().find(item => item.change.changeId === approval.reference)?.change;
    if (!change || this.state.service !== service) return approval;
    const state = change.state === "accepted" || change.state === "rejected" || change.state === "conflicted" ? change.state : "in_review";
    return { ...approval, state, review: { changeId: change.changeId, key: change.target.recordKey } };
  }

  async decide(service: WorkspaceService, store: AgentRunStore, binding: string, id: string, body: DecideAgentApproval): Promise<AgentApproval> {
    const approval = store.approval(binding, id);
    if (!approval) throw new NexusError("NOT_FOUND", "This approval is unavailable in the open workspace.");
    if (approval.agentId !== body.agentId || approval.digest !== body.digest || digestOf(approval.draft) !== approval.digest) throw changed();
    if (this.state.service !== service) throw changed();
    const run = store.byId(binding, approval.runId)!;
    const active = this.active.get(id);
    if (active) {
      if (body.decision !== "confirm") throw new NexusError("CONFLICT", "This approval is being applied.");
      return active.promise;
    }
    if (approval.state !== "pending") return this.view(approval, service);
    if (body.decision === "reject") {
      store.transitionApproval(id, "pending", "rejected");
      this.changed(run, id);
      return this.view(store.approval(binding, id)!, service);
    }
    const promise = this.confirm(service, store, run, approval).finally(() => this.active.delete(id));
    this.active.set(id, { service, promise });
    return promise;
  }

  private changed(run: Run, id: string) {
    this.state.publish({ type: "agent.approval.updated", runId: run.runId, conversationId: run.conversationId, approvalId: id });
  }

  private async confirm(service: WorkspaceService, store: AgentRunStore, run: Run, approval: AgentApproval) {
    const read = () => this.view(store.approval(run.binding, approval.id)!, service);
    const { id, draft } = approval;
    const guard = async () => {
      const agent = (await readAgentProfiles(service)).find(candidate => candidate.id === run.agentId);
      const grant = await capabilitySettings(service, run.agentId);
      if (this.state.service !== service || !agent || agent.revision !== run.agentRevision || grant.revision !== (draft.grantRevision ?? null) || !permitsTool(agent, toolOf[draft.kind], grant)) throw changed();
      if (Date.parse(approval.expiresAt) <= clock.now().getTime()) throw new NexusError("CONFLICT", "This approval expired. Ask for a new draft.");
    };
    if (Date.parse(approval.expiresAt) <= clock.now().getTime()) {
      store.transitionApproval(id, "pending", "expired");
      this.changed(run, id);
      return read();
    }
    if (run.status !== "succeeded" && run.status !== "failed") throw new NexusError("CONFLICT", "This run is unavailable for approval.");
    await guard();
    if (!store.transitionApproval(id, "pending", "processing")) return read();
    try {
      if (draft.kind === "event.create") {
        const event = await createEventOnce(service, draft.eventId, draft.event, async () => {
          await guard();
          if (service.manifest.timeZone !== draft.zone) throw changed();
        });
        await faultDelay("agent:after-event-commit");
        store.transitionApproval(id, "processing", "accepted", event.id);
      } else if (draft.kind === "note.create") {
        const note = await service.createNote(draft.path, draft.content, guard);
        store.transitionApproval(id, "processing", "accepted", note.path);
      } else {
        const engine = requireEngine(this.state);
        const view = readOnlyWorkspace(service, searchIndexFor(this.state), engine);
        const mapping = draft.kind === "issue.create" ? await toProposedOperations([
          { op: "create_issue", ref: "draft", project: draft.projectKey, title: draft.title, description: draft.description, priority: draft.priority },
        ], view, id) : { operations: [issueStatusOperation(`${id}-1`, draft)] };
        if ("error" in mapping) throw changed();
        const outcome = await engine.propose({ kind: "agent", label: run.agentName, conversationId: run.conversationId }, mapping.operations, "user", {
          guard: async () => {
            await guard();
            if (draft.kind === "issue.create") {
              const project = service.listProjects().find(p => p.id === draft.projectId && p.key === draft.projectKey && !p.archivedAt);
              if (!project || project.name !== draft.projectName) throw changed();
            } else {
              const issue = service.listIssues().find(item => item.id === draft.issueId);
              if (!issue || issue.key !== draft.key || issue.revision !== draft.baseRevision || issue.status !== draft.before || issue.title !== draft.title) throw changed();
            }
          },
        });
        const first = outcome.changes[0];
        if (!first) throw new NexusError("WRITE_FAILED", "Nexus could not open the draft for review.");
        store.transitionApproval(id, "processing", "in_review", first.changeId);
      }
    } catch (error) {
      const expected = error instanceof NexusError && ["CONFLICT", "REVISION_MISMATCH", "EXISTS", "VALIDATION"].includes(error.code);
      if (expected) store.transitionApproval(id, "processing", Date.parse(approval.expiresAt) <= clock.now().getTime() ? "expired" : "conflicted");
      else await this.recoverOne(service, store, approval);
      const current = read();
      if (current.state === "conflicted" && !expected) throw error;
    } finally { this.changed(run, id); }
    return read();
  }

  private async recoverOne(service: WorkspaceService, store: AgentRunStore, approval: AgentApproval) {
    const { id, draft } = approval;
    if (draft.kind === "event.create") {
      const event = (await readEvents(service)).events.find(candidate => candidate.id === draft.eventId);
      if (event && eventMatchesDraft(event, draft.event)) {
        store.transitionApproval(id, "processing", "accepted", event.id);
        return;
      }
    } else if (draft.kind === "note.create") {
      const note = await service.readNoteRaw(draft.path);
      if (note?.content === draft.content) {
        store.transitionApproval(id, "processing", "accepted", note.rel);
        return;
      }
    } else {
      const entry = engineFor(this.state)?.allChanges().find(({ change }) => change.opId === `${id}-1`);
      if (entry) {
        store.transitionApproval(id, "processing", "in_review", entry.change.changeId);
        return;
      }
    }
    store.transitionApproval(id, "processing", "conflicted");
  }

  async recover(service: WorkspaceService, store: AgentRunStore, binding: string) {
    for (const approval of store.processingApprovals(binding)) await this.recoverOne(service, store, approval);
  }

  async settle(service: WorkspaceService) {
    await Promise.allSettled([...this.active.values()].filter(item => item.service === service).map(item => item.promise));
  }
}
