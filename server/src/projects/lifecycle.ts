// Archive, restore and delete a board (DEC-052). A board is a project; deleting it deletes its
// issues too, so it is refused while any change on them awaits review.
import type { FastifyInstance } from "fastify";
import { ArchiveProjectRequest, DeleteIssueRequest, DeleteProjectRequest } from "@nexus/schema";
import type { RouteContext } from "../app";
import { NexusError } from "../errors";
import { requireEngine } from "../review";
import type { AppState } from "../state";

export function projectLifecycleRoutes(state: AppState) {
  return (app: FastifyInstance, { parse }: RouteContext) => {
    const id = (request: { params: unknown }) => (request.params as { id: string }).id;

    app.post("/api/v1/projects/:id/archive", async (request) => {
      const body = parse(ArchiveProjectRequest, request.body);
      return state.requireService().setProjectArchived(id(request), body.archived, body.baseRevision);
    });

    app.post("/api/v1/projects/:id/delete", async (request) => {
      const body = parse(DeleteProjectRequest, request.body);
      const service = state.requireService();
      const project = service.listProjects().find((p) => p.id === id(request));
      if (!project) throw new NexusError("NOT_FOUND", "Project not found.");
      const waiting = (await requireEngine(state).views("open")).filter((c) => c.recordKey?.startsWith(`${project.key}-`));
      if (waiting.length) {
        throw new NexusError("CONFLICT", `${waiting.length === 1 ? "A change" : `${waiting.length} changes`} on ${project.key}'s issues ${waiting.length === 1 ? "awaits" : "await"} review. Accept or reject ${waiting.length === 1 ? "it" : "them"} first, or archive the board instead.`);
      }
      return service.deleteProject(project.id, body.baseRevision, body.confirmKey);
    });

    // Delete one issue (Will, 2 December). Refused while a change to it awaits review, as a board
    // is, so the review journal never points at a record that has gone.
    app.post("/api/v1/issues/:key/delete", async (request) => {
      const key = (request.params as { key: string }).key;
      const body = parse(DeleteIssueRequest, request.body);
      const waiting = (await requireEngine(state).views("open")).filter((c) => c.recordKey === key);
      if (waiting.length) throw new NexusError("CONFLICT", `A change to ${key} awaits review. Accept or reject it first.`);
      return state.requireService().deleteIssue(key, body.baseRevision);
    });
  };
}
