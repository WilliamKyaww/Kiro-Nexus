// Stream B's routes over HTTP against the real service process: moves, people and activity
// (wireframe features, Requirements 8, 10 and 11). Fictional data only.
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { client, openSession, startService, type RunningService } from "../../test/harness";
import { copySampleWorkspace } from "../workspace/service";

let base: string;
let ws: string;
const running: RunningService[] = [];
const start = async () => {
  const svc = await startService({ profile: join(base, "profile"), workspace: ws });
  running.push(svc);
  return { svc, api: client(svc, await openSession(svc)) };
};
const issuesBytes = () => readFile(join(ws, ".nexus", "issues.json"), "utf8");

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), "nexus-issues-http-"));
  ws = await copySampleWorkspace(join(process.cwd(), "samples", "meeting-workspace"), join(base, "ws"));
});
afterEach(async () => {
  for (const svc of running.splice(0)) if (svc.child.exitCode === null) await svc.stop();
  await rm(base, { recursive: true, force: true });
});

describe("issue extras over HTTP", () => {
  it("moves a card, refuses a stale move with the current issue, and needs a session", async () => {
    const { svc, api } = await start();
    expect((await fetch(`http://127.0.0.1:${svc.port}/api/v1/issues/NEX-1/move`, { method: "POST" })).status).toBe(401);
    expect((await fetch(`http://127.0.0.1:${svc.port}/api/v1/people`)).status).toBe(401);
    expect((await fetch(`http://127.0.0.1:${svc.port}/api/v1/issues/NEX-1/activity`)).status).toBe(401);
    const project = (await api.get("/projects")).body.projects[0];
    const nex2 = (await api.post("/issues", { projectId: project.id, title: "Draft the judging notes", status: "in_progress" })).body;
    expect(nex2.rank).toBe("00000002");
    const moved = await api.post("/issues/NEX-2/move", { baseRevision: 1, status: "in_progress", above: null, below: "NEX-1" });
    expect(moved.status).toBe(200);
    expect(moved.body).toMatchObject({ key: "NEX-2", status: "in_progress", revision: 2, landed: { above: null, below: "NEX-1", asked: true } });
    const bytes = await issuesBytes();
    const stale = await api.post("/issues/NEX-2/move", { baseRevision: 1, status: "done", above: null, below: null });
    expect(stale.status).toBe(409);
    expect(stale.body.error).toMatchObject({ code: "REVISION_MISMATCH", details: { current: { key: "NEX-2", revision: 2, status: "in_progress" } } });
    expect(await issuesBytes()).toBe(bytes);
    // The body is validated: a rank cannot be sent, and the keys must be issue keys.
    expect((await api.post("/issues/NEX-2/move", { baseRevision: 2, status: "done", above: null, below: null, rank: "0" })).status).toBe(400);
    expect((await api.post("/issues/NEX-2/move", { baseRevision: 2, status: "done", above: "nope", below: null })).status).toBe(400);
    expect((await api.post("/issues/NEX-9/move", { baseRevision: 1, status: "done", above: null, below: null })).status).toBe(404);
  });

  it("lists people from assignees, and the activity of manual and demo changes, newest first", async () => {
    const { api } = await start();
    expect((await api.get("/people")).body).toEqual({ names: [] });
    await api.patch("/issues/NEX-1", { baseRevision: 1, patch: { assignee: "  Hein " } });
    const project = (await api.get("/projects")).body.projects[0];
    await api.post("/issues", { projectId: project.id, title: "Book the rehearsal room", assignee: "Will" });
    expect((await api.get("/people")).body).toEqual({ names: ["Hein", "Will"] });
    expect(JSON.parse(await issuesBytes()).issues[0].assignee).toBe("Hein"); // trimmed
    const demo = (await api.post("/review/demo")).body;
    const due = demo.changes.find((c: { field: string | null }) => c.field === "due");
    expect((await api.post(`/review/changes/${due.changeId}/accept`)).body.state).toBe("accepted");
    const activity = (await api.get("/issues/NEX-1/activity")).body;
    expect(activity.problem).toBeNull();
    expect(activity.entries.map((e: { actor: { kind: string; label?: string }; action: string; field?: string; outcome?: string }) => [e.actor.kind, e.actor.label ?? null, e.action, e.field ?? null, e.outcome ?? null])).toEqual([
      ["demo", "Demo operations (fixed, not AI)", "changed", "due", "accepted"],
      ["you", null, "changed", "assignee", null],
      ["unrecorded", null, "created", null, null],
    ]);
    expect((await api.get("/issues/NEX-9/activity")).status).toBe(404);
  });
});
