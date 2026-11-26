// Stream B (wireframe features, Requirements 8 to 11): card moves, people and activity routes.
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../app";
import type { AppState } from "../state";

export function issueExtrasRoutes(_state: AppState) {
  return (_app: FastifyInstance, _ctx: RouteContext): void => {
    // Routes are added by stream B.
  };
}
