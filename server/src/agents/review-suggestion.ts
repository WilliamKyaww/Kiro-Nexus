import type { FastifyInstance } from "fastify";
import { ReviewAgentSuggestion, type AgentProfile, type AgentStatusDraft, type ChangeView, type ProposedOperation } from "@nexus/schema";
import { parseBody } from "../app";
import { NexusError } from "../errors";
import { requireEngine } from "../review";
import type { AppState } from "../state";
import { sameValue } from "../util/json";
import type { WorkspaceService } from "../workspace/service";
import { readAgentSchedule } from "./schedules";

async function selectedDraft(service: WorkspaceService, agent: AgentProfile, selection: ReviewAgentSuggestion) {
  if (!agent.scope.issues) {
    throw new NexusError("CONFLICT", "Issues are outside this agent's scope. Check its settings and run a fresh check-in.");
  }
  const schedule = await readAgentSchedule(service, agent.id);
  const run = schedule.last;
  if (schedule.rule !== "draft" || run?.status !== "finished" || run.id !== selection.checkId
    || run.agentRevision !== agent.revision || run.result.status !== "complete") {
    throw new NexusError("CONFLICT", "This suggestion is out of date. Run a fresh draft check-in.");
  }
  const suggestion = run.result.suggestions[selection.index];
  const change = suggestion?.statusChange;
  if (!change || change.before === change.after
    || !suggestion?.citations.some((citation) => citation.kind === "issue" && citation.key === change.key)) {
    throw new NexusError("VALIDATION", "Only an issue status suggestion can enter review.");
  }
  return { change, model: run.result.model.id };
}

type Target = (query: unknown, params: unknown) => Promise<{ service: WorkspaceService; agent: AgentProfile }>;

export function issueStatusOperation(opId: string, change: AgentStatusDraft): ProposedOperation {
  return { opId, kind: "record.updateField", file: ".nexus/issues.json", recordKey: change.key,
    field: "status", baseRevision: change.baseRevision, before: change.before, after: change.after };
}

export function registerAgentReviewRoute(app: FastifyInstance, state: AppState, target: Target): void {
  app.post("/api/v1/agents/:id/schedule/review", async (request): Promise<ChangeView> => {
    const selection = parseBody(ReviewAgentSuggestion, request.body);
    const { service, agent } = await target(request.query, request.params);
    const { change, model } = await selectedDraft(service, agent, selection);
    if (state.service !== service) throw new NexusError("CONFLICT", "The workspace changed. Open the suggestion again.");

    const operation = issueStatusOperation(selection.checkId + "-suggestion-" + selection.index, change);
    const outcome = await requireEngine(state).propose(
      { kind: "agent", label: agent.name + " · Check-in", model },
      [operation],
      "user",
      {
        guard: async () => {
          const current = await target(request.query, request.params);
          if (current.service !== service) throw new NexusError("CONFLICT", "The workspace changed. Open the suggestion again.");
          const latest = await selectedDraft(service, current.agent, selection);
          if (state.service !== service || !sameValue(latest.change, change)) {
            throw new NexusError("CONFLICT", "This suggestion is out of date. Run a fresh draft check-in.");
          }
        },
      },
    );
    const opened = outcome.changes[0];
    if (!opened) throw new NexusError("WRITE_FAILED", "Nexus could not open the suggested change for review.");
    if (opened.state === "accepted" || opened.state === "rejected") {
      throw new NexusError("CONFLICT", "This suggestion already has a review decision. Run a fresh check-in.");
    }
    return opened;
  });
}
