// Stream D (wireframe features, Requirement 12): the graph of notes and issues.
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../app";
import type { AppState } from "../state";

export function graphRoutes(_state: AppState) {
  return (_app: FastifyInstance, _ctx: RouteContext): void => {
    // Routes are added by stream D.
  };
}
