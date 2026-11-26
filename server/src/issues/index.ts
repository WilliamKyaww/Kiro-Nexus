// Stream B (wireframe features, Requirements 8 to 11): card moves, people and activity routes.
import type { FastifyInstance } from "fastify";
import { MoveIssueRequest, type ActivityView, type PeopleView } from "@nexus/schema";
import type { RouteContext } from "../app";
import { engineFor } from "../review";
import type { AppState } from "../state";
import { issueActivity, peopleOf, readActivityLog } from "./activity";

export function issueExtrasRoutes(state: AppState) {
  return (app: FastifyInstance, ctx: RouteContext): void => {
    const key = (request: { params: unknown }) => (request.params as { key: string }).key;

    // Only that issue's rank and status are written; a stale baseRevision is 409 with the current issue.
    app.post("/api/v1/issues/:key/move", async (request) => {
      const body = ctx.parse(MoveIssueRequest, request.body);
      return state.requireService().moveIssue(key(request), body);
    });

    // Manual entries from .nexus/activity.json, and agent entries read from the review journal
    // (read only), newest first.
    app.get("/api/v1/issues/:key/activity", async (request): Promise<ActivityView> => {
      const service = state.requireService();
      const issue = await service.getIssue(key(request));
      const log = readActivityLog(await service.readDataFile("activity.json"));
      const journal = engineFor(state)?.allChanges() ?? [];
      return { entries: issueActivity(issue, log.entries, journal), problem: log.problem };
    });

    app.get("/api/v1/people", async (): Promise<PeopleView> => ({ names: peopleOf(state.requireService().listIssues()) }));
  };
}
