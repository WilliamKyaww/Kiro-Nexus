// Stream A (wireframe features, Requirements 4 to 7): calendar event routes.
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "../app";
import type { AppState } from "../state";

export function calendarRoutes(_state: AppState) {
  return (_app: FastifyInstance, _ctx: RouteContext): void => {
    // Routes are added by stream A.
  };
}
