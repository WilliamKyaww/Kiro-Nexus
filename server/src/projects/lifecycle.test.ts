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

it("creates an issue with labels and a checklist, and deletes one only against its revision and with nothing awaiting review", async () => {
  const [nex] = await projects();
  const made = await api.post("/issues", {
    projectId: nex!.id, title: "Fictional poster", priority: "high", labels: ["design"],
    checklist: [{ id: "5b1f0a52-6a43-4d55-9c39-0f3d1f9f2a11", text: "Draft", done: false }],
  });
  expect(made.status).toBe(201);
  expect(made.body).toMatchObject({ key: "NEX-2", priority: "high", labels: ["design"], checklist: [{ text: "Draft", done: false }] });

  expect((await api.post("/issues/NEX-2/delete", { baseRevision: 99 })).status).toBe(409);
  expect((await api.post("/issues/NEX-2/delete", { baseRevision: 1 })).body).toEqual({ key: "NEX-2" });
  expect((await api.get("/issues/NEX-2")).status).toBe(404);
  // Its key is not given to the next issue.
  expect((await api.post("/issues", { projectId: nex!.id, title: "Fictional follow-up" })).body.key).toBe("NEX-3");

  // The fixed demo proposes a change to NEX-1: it cannot be deleted while that waits.
  await api.post("/review/demo");
  const nex1 = (await api.get("/issues/NEX-1")).body;
  const blocked = await api.post("/issues/NEX-1/delete", { baseRevision: nex1.revision });
  expect(blocked.status).toBe(409);
  expect(blocked.body.error.message).toContain("awaits review");
});
