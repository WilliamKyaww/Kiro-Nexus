// Stream D (wireframe features, Requirement 12): the graph of notes and issues.
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../app";
import type { AppState } from "../state";
import { buildGraph } from "./build";

export function graphRoutes(state: AppState) {
  return (app: FastifyInstance, _ctx: RouteContext): void => {
    // Needs the session like every /api/v1 route (the onRequest hook in app.ts) and an open workspace.
    // `?files=1` adds the notes' links to attachments (the graph settings' Attachments filter).
    app.get("/api/v1/graph", async (request) => buildGraph(state.requireService(), { files: (request.query as { files?: string } | undefined)?.files === "1" }));
  };
}
