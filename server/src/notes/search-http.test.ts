// Wireframe features, stream C: GET /notes/recent and GET /search/all through the real service
// process, on disposable copies of the fictional sample (Requirements 2.3, 3.1, 3.2 and 3.7).
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { RecentNotesView, SearchAllView } from "@nexus/schema";
import { client, fakeWebDist, openSession, startService, type RunningService } from "../../test/harness";
import { copySampleWorkspace } from "../workspace/service";

let base: string;
let svc: RunningService;
let api: ReturnType<typeof client>;
const KICKOFF = "meetings/2026-11-24 kickoff.md";

beforeAll(async () => {
  base = await mkdtemp(join(tmpdir(), "nexus-search-http-"));
  const ws = await copySampleWorkspace(join(process.cwd(), "samples", "meeting-workspace"), join(base, "ws"));
  svc = await startService({ profile: join(base, "profile"), workspace: ws, webDist: await fakeWebDist(join(base, "web")), env: { NEXUS_NO_WATCH: "1" } });
  api = client(svc, await openSession(svc));
});
afterAll(async () => {
  await svc?.stop();
  await rm(base, { recursive: true, force: true });
});

describe("GET /notes/recent", () => {
  it("returns the notes newest first, titled by their first level-one heading", async () => {
    const created = await api.post("/notes", { path: "plans/later.md", content: "# Fictional later plan\n" });
    expect(created.status).toBe(201);
    const res = await api.get("/notes/recent");
    expect(res.status).toBe(200);
    const body = res.body as RecentNotesView;
    expect(body.notes.map((n) => [n.path, n.title])).toEqual([["plans/later.md", "Fictional later plan"], [KICKOFF, "Kickoff, 24 November 2026"]]);
    expect(Date.parse(body.notes[0]!.modifiedAt)).toBeGreaterThanOrEqual(Date.parse(body.notes[1]!.modifiedAt));
    expect((await api.get("/notes/recent?limit=1")).body.notes).toHaveLength(1);
  });

  it("refuses a limit outside 1 to 20", async () => {
    for (const limit of ["0", "21", "x"]) {
      const res = await api.get(`/notes/recent?limit=${limit}`);
      expect(res.status, limit).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION");
    }
  });
});

describe("GET /search/all", () => {
  it("returns note sections and issues in separate ranked groups", async () => {
    const res = await api.get("/search/all?q=calendar");
    expect(res.status).toBe(200);
    const body = res.body as SearchAllView;
    expect(body.issues[0]).toEqual({ key: "NEX-1", title: "Build calendar view", status: "in_progress", projectKey: "NEX", snippet: "Month view showing dated issues and events." });
    expect(body.notes.map((n) => `${n.path}#${n.headingSlug}`)).toContain(`${KICKOFF}#actions`);
    expect(body.notes.every((n) => typeof n.score === "number")).toBe(true);
  });

  it("gives the same note group as GET /search, which still returns notes only", async () => {
    for (const q of ["calendar", "judge", "free model", "NEX-1"]) {
      const all = (await api.get(`/search/all?q=${encodeURIComponent(q)}&limit=20`)).body as SearchAllView;
      const notes = (await api.get(`/search?q=${encodeURIComponent(q)}`)).body.results;
      expect(all.notes, q).toEqual(notes);
      expect(notes.every((r: { path: string }) => r.path.endsWith(".md")), q).toBe(true);
    }
  });

  it("follows a new issue straight away, and honours the limit", async () => {
    const projects = (await api.get("/projects")).body.projects;
    for (const title of ["Fictional turnip audit", "Fictional turnip delivery", "Fictional turnip tasting"]) {
      expect((await api.post("/issues", { projectId: projects[0].id, title })).status).toBe(201);
    }
    const res = (await api.get("/search/all?q=turnip&limit=2")).body as SearchAllView;
    expect(res.issues).toHaveLength(2);
    expect(res.issues.every((i) => i.title.includes("turnip") && i.status === "todo" && i.projectKey === "NEX")).toBe(true);
    expect(res.notes).toEqual([]);
  });

  it("returns nothing for an empty query, and refuses a bad limit", async () => {
    expect((await api.get("/search/all?q=")).body).toEqual({ notes: [], issues: [] });
    expect((await api.get("/search/all")).body).toEqual({ notes: [], issues: [] });
    expect((await api.get("/search/all?q=calendar&limit=50")).status).toBe(400);
  });

  it("searches the workspace that is open now, after a switch", async () => {
    const second = await copySampleWorkspace(join(process.cwd(), "samples", "meeting-workspace"), join(base, "second"));
    expect((await api.post("/workspace/open", { path: second })).status).toBe(200);
    const res = (await api.get("/search/all?q=turnip")).body as SearchAllView;
    expect(res.issues).toEqual([]);
    expect(((await api.get("/search/all?q=calendar")).body as SearchAllView).issues[0]?.key).toBe("NEX-1");
  });
});

describe("without a workspace or a session", () => {
  it("answers 409 NO_WORKSPACE with no workspace, and 401 with no session", async () => {
    const bare = await startService({ profile: join(base, "bare-profile"), webDist: await fakeWebDist(join(base, "web-bare")), env: { NEXUS_NO_WATCH: "1" } });
    try {
      const c = client(bare, await openSession(bare));
      for (const path of ["/notes/recent", "/search/all?q=calendar"]) {
        const res = await c.get(path);
        expect(res.status, path).toBe(409);
        expect(res.body.error.code).toBe("NO_WORKSPACE");
        expect((await fetch(`http://127.0.0.1:${bare.port}/api/v1${path}`)).status, path).toBe(401);
      }
    } finally {
      await bare.stop();
    }
  });
});
