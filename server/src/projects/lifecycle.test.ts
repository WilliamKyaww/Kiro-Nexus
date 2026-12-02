// Archive, restore and delete a board (DEC-052), against the real service and a copy of the
// fictional kickoff sample.
import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { client, openSession, startService, type RunningService } from "../../test/harness";

let base: string;
let svc: RunningService;
let api: ReturnType<typeof client>;
const workspace = () => join(base, "ws");
const projects = async () => (await api.get("/projects")).body.projects as Array<{ id: string; key: string; revision: number; archivedAt?: string }>;

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), "nexus-boards-"));
  await cp(resolve("samples/meeting-workspace"), workspace(), { recursive: true });
  svc = await startService({ profile: join(base, "profile"), workspace: workspace() });
  api = client(svc, await openSession(svc));
});
afterEach(async () => { await svc.stop(); await rm(base, { recursive: true, force: true }); });

it("archives and restores a board against the revision the user saw, keeping its issues", async () => {
  const [nex] = await projects();
  const archived = await api.post(`/projects/${nex!.id}/archive`, { archived: true, baseRevision: nex!.revision });
  expect(archived.status).toBe(200);
  expect(archived.body.archivedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  expect((await api.get("/issues/NEX-1")).status).toBe(200);
  const stored = JSON.parse(await readFile(join(workspace(), ".nexus", "projects.json"), "utf8"));
  expect(stored.projects[0].archivedAt).toBe(archived.body.archivedAt);
  // A stale revision is refused; restoring with the current one works.
  expect((await api.post(`/projects/${nex!.id}/archive`, { archived: false, baseRevision: nex!.revision })).status).toBe(409);
  const restored = await api.post(`/projects/${nex!.id}/archive`, { archived: false, baseRevision: archived.body.revision });
  expect(restored.status).toBe(200);
  expect(restored.body.archivedAt).toBeUndefined();
});

it("deletes a board and its issues only with its key typed and nothing of it awaiting review", async () => {
  const [nex] = await projects();
  expect((await api.post(`/projects/${nex!.id}/delete`, { baseRevision: nex!.revision, confirmKey: "NOPE" })).status).toBe(400);
  // The fixed demo proposes a change to NEX-1: while it waits, the board cannot be deleted.
  await api.post("/review/demo");
  const blocked = await api.post(`/projects/${nex!.id}/delete`, { baseRevision: nex!.revision, confirmKey: "NEX" });
  expect(blocked.status).toBe(409);
  expect(blocked.body.error.message).toContain("awaits review");
  for (const c of (await api.get("/review/changes")).body.changes as Array<{ changeId: string }>) await api.post(`/review/changes/${c.changeId}/reject`);
  const current = (await projects())[0]!;
  const deleted = await api.post(`/projects/${current.id}/delete`, { baseRevision: current.revision, confirmKey: "NEX" });
  expect(deleted.status).toBe(200);
  expect(deleted.body).toEqual({ key: "NEX", issues: 1 });
  expect(await projects()).toEqual([]);
  expect((await api.get("/issues")).body.issues).toEqual([]);
  expect((await api.get("/issues/NEX-1")).status).toBe(404);
});
