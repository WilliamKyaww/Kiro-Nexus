import { AgentApprovalId, AgentRunId, DecideAgentApproval, StartAgentRun } from "@nexus/schema";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { RouteContext } from "../app";
import type { AppState } from "../state";
import { runSummary } from "./store";
import { AgentRunWorker } from "./worker";

const RunParams = z.strictObject({ id: AgentRunId });
const ApprovalParams = z.strictObject({ id: AgentApprovalId });
const workers = new WeakMap<AppState, AgentRunWorker>();

export function workerFor(state: AppState) {
  let worker = workers.get(state);
  if (!worker) { worker = new AgentRunWorker(state); workers.set(state, worker); }
  return worker;
}

export function installAgentRuntime(state: AppState) {
  const worker = workerFor(state);
  state.onOpen.push(service => worker.recover(service));
  state.onClose.unshift(service => worker.stop(service));
}

export function agentRuntimeRoutes(state: AppState) {
  return (app: FastifyInstance, rc: RouteContext) => {
    const worker = workerFor(state);
    app.addHook("onClose", () => { worker.close(); return Promise.resolve(); });
    app.post("/api/v1/agent-runs", async (request, reply) => {
      const run = await worker.admit(rc.parse(StartAgentRun, request.body));
      return reply.code(202).send(runSummary(run));
    });
    app.get("/api/v1/agent-runs/:id", async request => {
      return worker.details(rc.parse(RunParams, request.params).id);
    });
    app.post("/api/v1/agent-runs/:id/cancel", async request => {
      return runSummary(await worker.cancel(rc.parse(RunParams, request.params).id));
    });
    app.post("/api/v1/agent-approvals/:id/decision", async request => {
      return worker.decide(rc.parse(ApprovalParams, request.params).id, rc.parse(DecideAgentApproval, request.body));
    });
  };
}
