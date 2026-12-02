import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { startProviderDouble, type ProviderDouble } from "../../../tools/provider-double/server.mjs";
import { client, openSession, startService, type RunningService } from "../../test/harness";
import { copySampleWorkspace } from "../workspace/service";

// Polls wait up to 15 s: under load (two agents' suites at once) the provider double can take
// longer than Vitest's one-second default to answer.
const POLL = { timeout: 15_000, interval: 50 };

const start = "2026-12-02T09:00:00.000Z";
let base: string;
let workspace: string;
let fixture: ProviderDouble;
let service: RunningService | undefined;
let api: ReturnType<typeof client>;
let suffix: string;

async function startAt(now: string) {
  service = await startService({ profile: join(base, "profile"), workspace, port: 0, env: { NEXUS_TEST_CLOCK: now } });
  api = client(service, await openSession(service));
  const workspaceId = (await api.get("/workspace")).body.workspace.workspaceId;
  suffix = "?workspaceId=" + workspaceId;
}

beforeEach(async () => {
  const temp = resolve(".tmp");
  await mkdir(temp, { recursive: true });
  base = await mkdtemp(join(temp, "mausbot-schedule-"));
  workspace = await copySampleWorkspace(resolve("samples/meeting-workspace"), join(base, "workspace"));
  fixture = await startProviderDouble();
  await startAt(start);
});

afterEach(async () => {
  await service?.stop();
  service = undefined;
  await fixture?.close();
  await rm(base, { recursive: true, force: true });
});

async function setClock(now: string) {
  const response = await fetch("http://127.0.0.1:" + service!.port + "/api/v1/control/clock", {
    method: "POST",
    headers: { authorization: "Bearer " + service!.controlSecret, "content-type": "application/json" },
    body: JSON.stringify({ now }),
  });
  expect(response.status).toBe(200);
}

async function agentWithModel(modelId: string) {
  const key = await api.post("/keys", {
    custom: { name: "Schedule fixture", baseUrl: fixture.baseUrl, model: modelId },
    key: "nexus-fake-ask-key-3b9e",
  });
  expect(key.status).toBe(201);
  const created = await api.post("/agents" + suffix, {
    name: "Local checker", persona: "Look at fictional issues.",
    model: { providerId: key.body.providerId, modelId },
    scope: { notes: false, issues: true, calendar: false },
  });
  expect(created.status).toBe(201);
  return "/agents/" + created.body.id + "/schedule";
}

const view = async (path: string) => (await api.get(path + suffix)).body;
const runNow = (path: string) => api.post(path + "/run" + suffix);
const update = async (path: string, baseRevision: string | null, enabled: boolean, rule: "report" | "draft") =>
  api.put(path + suffix, { enabled, rule, intervalMinutes: 15, baseRevision });

it("runs once per due slot, obeys pause, and saves suggestions without staging a workspace write", async () => {
  const path = await agentWithModel("nexus-test-double-structured");
  const issues = join(workspace, ".nexus", "issues.json");
  const before = await readFile(issues);
  expect(await view(path)).toMatchObject({ enabled: false, nextAt: null, last: null });
  expect((await runNow(path)).status).toBe(202);
  await expect.poll(() => view(path), POLL).toMatchObject({
    enabled: false,
    last: { status: "finished", trigger: "manual", result: { status: "complete", suggestions: [] } },
  });
  const count = fixture.requests.length;
  const enabled = await update(path, null, true, "draft");
  expect(enabled.body.nextAt).toBe("2026-12-02T09:15:00.000Z");
  await setClock("2026-12-02T09:15:00.000Z");
  await expect.poll(() => view(path), POLL).toMatchObject({
    nextAt: "2026-12-02T09:30:00.000Z",
    last: { status: "finished", trigger: "scheduled", result: { suggestions: [{ statusChange: { after: "done" } }] } },
  });
  const completed = (await view(path)).last;
  await setClock("2026-12-02T09:16:00.000Z");
  expect((await view(path)).last).toEqual(completed);
  const paused = await update(path, enabled.body.revision, false, "draft");
  expect(paused.body).toMatchObject({ enabled: false, nextAt: null });
  await setClock("2026-12-02T10:00:00.000Z");
  expect((await view(path)).last).toEqual(completed);
  expect(fixture.requests).toHaveLength(count + 1);
  expect((await api.get("/review/changes")).body.changes).toEqual([]);
  expect(await readFile(issues)).toEqual(before);
});

it("invalidates an in-flight result when the rule changes and recovers interrupted runs after switching workspace", async () => {
  const path = await agentWithModel("nexus-test-double-slow");
  const enabled = await update(path, null, true, "draft");
  let count = fixture.requests.length;
  expect((await runNow(path)).status).toBe(202);
  await expect.poll(() => fixture.requests.length, POLL).toBeGreaterThan(count);
  expect((await runNow(path)).status).toBe(409);
  const changed = await update(path, enabled.body.revision, true, "report");
  expect(changed.body.last).toMatchObject({ status: "stale" });
  await expect.poll(async () => (await view(path)).last.status, POLL).toBe("stale");

  // A fresh service with the same clock reopens the workspace and retains that decision.
  await service!.stop();
  service = undefined;
  await startAt(start);
  expect((await view(path)).last.status).toBe("stale");
  count = fixture.requests.length;
  expect((await runNow(path)).status).toBe(202);
  await expect.poll(() => fixture.requests.length, POLL).toBeGreaterThan(count);
  const other = join(base, "Other workspace");
  await mkdir(other);
  expect((await api.post("/workspace/open", { path: other })).status).toBe(200);
  await setClock("2026-12-02T10:10:00.000Z");
  expect((await api.get(path + suffix)).status).toBe(409);
  expect((await api.post("/workspace/open", { path: workspace })).status).toBe(200);
  expect(await view(path)).toMatchObject({
    nextAt: "2026-12-02T10:15:00.000Z",
    last: { status: "interrupted" },
  });
  expect(fixture.requests).toHaveLength(count + 1);
});

it("records a quiet check and a provider failure with separate outcomes", async () => {
  const quiet = await agentWithModel("nexus-test-double-agent-quiet");
  expect((await runNow(quiet)).status).toBe(202);
  await expect.poll(() => view(quiet), POLL).toMatchObject({
    last: { status: "finished", result: { findings: [], suggestions: [] } },
  });
  const refused = await agentWithModel("nexus-test-double-none");
  expect((await runNow(refused)).status).toBe(202);
  await expect.poll(() => view(refused), POLL).toMatchObject({
    last: { status: "failed", message: expect.stringContaining("supports neither") },
  });
});

async function latestDraft(path: string) {
  expect((await runNow(path)).status).toBe(202);
  await expect.poll(() => view(path), POLL).toMatchObject({
    last: { status: "finished", result: { suggestions: [expect.any(Object)] } },
  });
  const latest = (await view(path)).last;
  return { selection: { checkId: latest.id, index: 0 }, suggestion: latest.result.suggestions[0] };
}

it("stages a selected issue status through review exactly once and reuses journal rejection", async () => {
  const path = await agentWithModel("nexus-test-double-structured");
  const issuesFile = join(workspace, ".nexus", "issues.json");
  const original = await readFile(issuesFile);
  expect((await update(path, null, false, "draft")).status).toBe(200);
  const { selection, suggestion } = await latestDraft(path);
  expect(await readFile(issuesFile)).toEqual(original);
  expect((await api.get("/review/changes")).body.changes).toEqual([]);

  const opened = await Promise.all([api.post(path + "/review" + suffix, selection), api.post(path + "/review" + suffix, selection)]);
  expect(opened.map(({ status }) => status)).toEqual([200, 200]);
  const first = opened[0]!.body;
  expect(opened[1]!.body.changeId).toBe(first.changeId);
  expect(first).toMatchObject({ field: "status", state: "pending", recordKey: suggestion.statusChange.key });
  expect((await api.get("/review/changes")).body.changes).toHaveLength(1);
  expect((await api.get("/issues/" + first.recordKey)).body.status).toBe(suggestion.statusChange.after);
  expect((await api.post("/review/changes/" + first.changeId + "/reject")).status).toBe(200);
  expect((await api.get("/issues/" + first.recordKey)).body.status).toBe(suggestion.statusChange.before);
  expect((await api.post(path + "/review" + suffix, selection)).status).toBe(409);
});

it("keeps stale issues, report-only rules and out-of-scope drafts out of the journal", async () => {
  const path = await agentWithModel("nexus-test-double-structured");
  const enabled = await update(path, null, false, "draft");
  const draft = await latestDraft(path);
  const issueUrl = "/issues/" + draft.suggestion.statusChange.key;
  const original = (await api.get(issueUrl)).body;
  expect((await api.patch(issueUrl, { baseRevision: original.revision, patch: { title: "Manually changed fictional issue" } })).status).toBe(200);
  expect((await api.post(path + "/review" + suffix, draft.selection)).status).toBe(400);
  expect((await api.get(issueUrl)).body).toMatchObject({ status: original.status, title: "Manually changed fictional issue" });

  const fresh = await latestDraft(path);
  const reportOnly = await update(path, enabled.body.revision, false, "report");
  expect(reportOnly.status).toBe(200);
  expect((await api.post(path + "/review" + suffix, fresh.selection)).status).toBe(409);

  expect((await update(path, reportOnly.body.revision, false, "draft")).status).toBe(200);
  const scoped = await latestDraft(path);
  const { id, revision, ...agent } = (await api.get("/agents" + suffix)).body.agents[0];
  expect((await api.patch("/agents/" + id + suffix, {
    ...agent, baseRevision: revision, scope: { notes: true, issues: false, calendar: false },
  })).status).toBe(200);
  const refused = await api.post(path + "/review" + suffix, scoped.selection);
  expect(refused.body.error.message).toContain("outside this agent's scope");
  expect((await api.get("/review/changes")).body.changes).toEqual([]);
});

it("keeps an advisory suggestion out of the journal", async () => {
  const path = await agentWithModel("nexus-test-double-agent-advice");
  expect((await update(path, null, false, "draft")).status).toBe(200);
  const { selection, suggestion } = await latestDraft(path);
  expect(suggestion.statusChange).toBeNull();
  const refused = await api.post(path + "/review" + suffix, selection);
  expect(refused.status).toBe(400);
  expect((await api.get("/review/changes")).body.changes).toEqual([]);
});
