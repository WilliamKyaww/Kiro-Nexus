import { AddArtifact, AgentJobId, AgentRunId, ArtifactId } from "@nexus/schema";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { workerFor } from "../agent-runtime/routes";
import type { RouteContext } from "../app";
import { NexusError } from "../errors";
import type { AppState } from "../state";
import { addReference, artifactAvailability, readArtifactBytes, readArtifacts, recoverArtifactsUnlocked, removeReference } from "./store";

const Workspace = z.strictObject({ workspaceId: z.string().min(1), workspaceRoot: z.string().min(1) });
const Param = z.strictObject({ id: ArtifactId });
const Query = Workspace.extend({ q: z.string().max(120).default(""), origin: z.enum(["generated", "workspace", "link"]).optional(),
  kind: z.enum(["markdown", "pdf", "csv", "file", "link"]).optional(), sort: z.enum(["recent", "title"]).default("recent"), runId: AgentRunId.optional(), jobId: AgentJobId.optional() });
const missing = () => new NexusError("NOT_FOUND", "The artefact is unavailable in this workspace.");

export function installArtifacts(state: AppState) {
  state.onOpen.push(async service => {
    try { await service.exclusive(async () => recoverArtifactsUnlocked(service, await readArtifacts(service))); }
    catch { state.log("artefacts: the library requires attention"); }
  });
}

export function artifactRoutes(state: AppState) {
  return (app: FastifyInstance, { parse }: RouteContext) => {
    function scope(workspace: z.infer<typeof Workspace>) {
      const service = state.requireService();
      const verify = () => {
        if (state.service !== service || service.root !== workspace.workspaceRoot || service.manifest.workspaceId !== workspace.workspaceId) throw missing();
      };
      verify();
      return { service, verify };
    }
    const target = (query: unknown) => scope(parse(Workspace, query));
    async function find(id: string, query: unknown) {
      const { service, verify } = target(query);
      const entry = (await readArtifacts(service)).entries.find(item => item.workspaceId === service.manifest.workspaceId && item.id === id);
      verify();
      if (!entry) throw missing();
      return { entry, service, verify };
    }
    const idOf = (request: { params: unknown }) => parse(Param, request.params).id;
    app.get("/api/v1/artifacts", async request => {
      const query = parse(Query, request.query);
      const { service, verify } = scope(query);
      const matches = (await readArtifacts(service)).entries.filter(entry => {
        if (entry.workspaceId !== service.manifest.workspaceId || (query.origin && entry.origin !== query.origin)) return false;
        if (query.runId && entry.runId !== query.runId) return false;
        if (query.jobId && entry.jobId !== query.jobId) return false;
        if (!entry.title.toLowerCase().includes(query.q.toLowerCase().trim())) return false;
        if (!query.kind) return true;
        if (entry.location.type !== "file") return query.kind === (entry.location.type === "managed" ? "markdown" : "link");
        return query.kind === "file" || entry.location.extension === query.kind;
      });
      verify();
      matches.sort(query.sort === "title" ? (a, b) => a.title.localeCompare(b.title, "en-GB") || a.id.localeCompare(b.id)
        : (a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
      return { entries: matches };
    });
    app.get("/api/v1/artifacts/:id", async request => (await find(idOf(request), request.query)).entry);
    app.get("/api/v1/artifacts/:id/availability", async request => {
      const { service, entry, verify } = await find(idOf(request), request.query);
      const status = await artifactAvailability(service, entry);
      verify();
      return { status };
    });
    app.post("/api/v1/artifacts", async (request, reply) => {
      const { service, verify } = target(request.query);
      const input = parse(AddArtifact, request.body);
      const run = input.runId ? await workerFor(state).status(input.runId) : null;
      verify();
      const saved = await addReference(service, input, { runId: run?.runId ?? null, conversationId: run?.conversationId ?? null, jobId: null }, verify);
      return reply.code(201).send(saved);
    });
    app.delete("/api/v1/artifacts/:id", async request => {
      const { service, verify } = target(request.query);
      return removeReference(service, idOf(request), verify);
    });
    for (const mode of ["content", "download"] as const) {
      app.get(`/api/v1/artifacts/:id/${mode}`, async (request, reply) => {
        const { service, entry, verify } = await find(idOf(request), request.query);
        const { bytes, name } = await readArtifactBytes(service, entry, mode);
        verify();
        return reply.header("content-disposition", `attachment; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, character => `%${character.charCodeAt(0).toString(16)}`)}`)
          .type("application/octet-stream").send(bytes);
      });
    }
  };
}
