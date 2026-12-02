import { copyFile, mkdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, test } from "@playwright/test";
import type { WriteAgentJob } from "@nexus/schema";
import { ulid } from "ulid";
import { startProviderDouble, type ProviderDouble } from "../../tools/provider-double/server.mjs";
import { apiSession, launchUrl, startService, tempDir, type Service } from "./support";

const initial = "2026-12-02T08:00:00Z";
const reminder: WriteAgentJob = { kind: "reminder", name: "Lantern reminder", agentId: null, prompt: "Count the paper lanterns.",
  recurrence: { type: "once", date: "2026-12-02" }, time: "08:01", timeZone: "Europe/London", destination: "local", enabled: true, baseRevision: null };
let root: string;
let profile: string;
let workspace: string;
let service: Service | null;
let double: ProviderDouble | undefined;

async function setup() {
  root = await tempDir("nexus-agent-jobs-");
  profile = join(root, "profile");
  workspace = join(root, "workspace");
  return connect(initial, true);
}

async function connect(now: string, sample = false) {
  service = await startService(profile, workspace, sample ? ["--init-sample"] : [], { NEXUS_TEST_CLOCK: now, NEXUS_VAULT_PROTECTION: "file" });
  const api = await apiSession(service);
  const manifest = (await api("GET", "/workspace")).body.workspace;
  const query = new URLSearchParams({ workspaceId: manifest.workspaceId, workspaceRoot: manifest.root }).toString();
  const endpoint = `/agent-jobs?${query}`;
  const create = async (input: WriteAgentJob) => {
    const response = await api("POST", endpoint, input);
    expect(response.status).toBe(201);
    return response.body;
  };
  const history = async (id: string) => (await api("GET", `/agent-jobs/${id}/runs?${query}`)).body.entries;
  return { api, query, create, history, endpoint, workspaceId: manifest.workspaceId as string };
}

async function clock(now: string) {
  const { controlSecret } = JSON.parse(await readFile(join(profile, "service.json"), "utf8"));
  const response = await fetch(`http://127.0.0.1:${service!.port}/api/v1/control/clock`, { method: "POST",
    headers: { authorization: `Bearer ${controlSecret}`, "content-type": "application/json" }, body: JSON.stringify({ now }) });
  expect(response.ok).toBe(true);
}

async function addAgent(api: Awaited<ReturnType<typeof apiSession>>, workspaceId: string, modelId = "nexus-test-double-agent") {
  double = await startProviderDouble();
  const saved = await api("POST", "/keys", { custom: { name: "Fictional job model", model: modelId, baseUrl: double.baseUrl }, key: "nexus-fake-job-model" });
  expect(saved.status).toBe(201);
  if (!modelId.endsWith("slow")) expect((await api("POST", `/key-providers/${saved.body.providerId}/models/test`, { modelId })).status).toBe(200);
  const agent = await api("POST", `/agents?workspaceId=${workspaceId}`, { name: "Lantern reader", persona: "Look at the accepted fictional issues.",
    model: { providerId: saved.body.providerId, modelId }, scope: { notes: false, issues: true, calendar: false } });
  expect(agent.status).toBe(201);
  return agent.body;
}

test.afterEach(async () => {
  await service?.stop();
  service = null;
  await double?.close();
  double = undefined;
  if (root) await rm(root, { recursive: true, force: true });
});

test("runs one AI-off reminder per slot across simultaneous ticks, a manual run and a backwards clock", async () => {
  const { api, create, query, history } = await setup();
  const { job } = await create(reminder);
  const manualId = ulid();
  const path = `/agent-jobs/${job.id}/run?${query}`;
  const first = await api("POST", path, { requestId: manualId });
  expect(first.body.status).toBe("succeeded");
  expect((await api("POST", path, { requestId: manualId })).body.id).toBe(first.body.id);
  await Promise.all([clock("2026-12-02T08:01:00Z"), clock("2026-12-02T08:01:00Z")]);
  await expect.poll(async () => (await history(job.id)).map((slot: { status: string }) => slot.status)).toEqual(["succeeded", "succeeded"]);
  await clock(initial);
  await clock("2026-12-02T08:01:00Z");
  expect(await history(job.id)).toMatchObject([{ trigger: "scheduled", detail: reminder.prompt }, { trigger: "manual", detail: reminder.prompt }]);
  await service!.stop();
  service = null;
  const db = new DatabaseSync(join(profile, "agent-runtime.sqlite"), { readOnly: true });
  try { expect(db.prepare("SELECT trigger, status FROM job_slots WHERE jobId = ?").all(job.id)).toHaveLength(2); }
  finally { db.close(); }
});

test("skips a missed daily slot once on reopen and leaves a workspace copy inactive", async () => {
  const { create } = await setup();
  const { job } = await create({ ...reminder, recurrence: { type: "daily" } });
  await service!.stop();
  service = null;
  const resumed = await connect("2026-12-02T08:01:30Z");
  await expect.poll(async () => (await resumed.history(job.id)).map((slot: { status: string }) => slot.status)).toEqual(["missed"]);
  expect((await resumed.api("GET", resumed.endpoint)).body.jobs[0].upcoming[0].instant).toBe("2026-12-03T08:01:00.000Z");
  const copied = join(root, "copied");
  await mkdir(join(copied, ".nexus"), { recursive: true });
  for (const filename of ["workspace.json", "conversation-scheduled-prompts.json"]) {
    await copyFile(join(workspace, ".nexus", filename), join(copied, ".nexus", filename));
  }
  expect((await resumed.api("POST", "/workspace/open", { path: copied })).status).toBe(200);
  const copyQuery = new URLSearchParams({ workspaceId: resumed.workspaceId, workspaceRoot: copied }).toString();
  expect((await resumed.api("GET", `/agent-jobs?${copyQuery}`)).body.jobs[0]).toMatchObject({ enabled: false, last: null });
  expect((await resumed.api("POST", `/agent-jobs/${job.id}/run?${copyQuery}`, { requestId: ulid() })).status).toBe(409);
});

test("fires a weekly slot at the spring adjustment and only at the first autumn fold", async () => {
  const { api, create, query, history } = await setup();
  await clock("2027-03-27T08:00:00Z");
  const weekly: WriteAgentJob = { ...reminder, recurrence: { type: "weekly", weekday: 7 }, time: "01:30" };
  const { job, upcoming } = await create(weekly);
  expect(upcoming[0]).toMatchObject({ instant: "2027-03-28T01:30:00.000Z", adjustedTo: "02:30" });
  await clock("2027-03-28T01:30:00Z");
  await expect.poll(async () => (await history(job.id))[0]?.status).toBe("succeeded");
  const paused = await api("PATCH", `/agent-jobs/${job.id}?${query}`, { ...weekly, enabled: false, baseRevision: job.revision });
  expect(paused.status).toBe(200);
  await clock("2027-10-30T08:00:00Z");
  const resumed = await api("PATCH", `/agent-jobs/${job.id}?${query}`, { ...weekly, baseRevision: paused.body.job.revision });
  expect(resumed.body.upcoming[0].instant).toBe("2027-10-31T00:30:00.000Z");
  await clock("2027-10-31T00:30:00Z");
  await expect.poll(async () => (await history(job.id)).length).toBe(2);
  await clock("2027-10-31T01:30:00Z");
  expect((await history(job.id)).map((slot: { intendedAt: string }) => slot.intendedAt)).toEqual(["2027-10-31T00:30:00.000Z", "2027-03-28T01:30:00.000Z"]);
});

test("previews a preselected Morning brief without saving, then runs a scoped brief", async ({ page }, testInfo) => {
  const { api, query, history, endpoint, workspaceId } = await setup();
  const agent = await addAgent(api, workspaceId);
  const address = new URL(await launchUrl(service!));
  address.pathname = "/agents";
  await page.goto(address.toString());
  await page.getByRole("link", { name: "Schedule a morning brief for Lantern reader" }).click();
  const editor = page.getByRole("region", { name: "Morning brief editor" });
  await expect(editor.getByRole("combobox", { name: "Workspace agent" })).toHaveValue(agent.id);
  await editor.getByLabel("Local time").fill("08:02");
  await expect(editor.getByRole("combobox", { name: "Destination" })).toHaveValue("local");
  await editor.getByRole("button", { name: "Preview schedule" }).click();
  const preview = page.getByRole("region", { name: "Schedule preview" });
  await expect(preview).toContainText("Europe/London");
  await expect(preview).toContainText("Lantern reader can read issues");
  await expect(preview.getByRole("listitem")).toHaveCount(3);
  await page.screenshot({ path: testInfo.outputPath("morning-brief-preview.png") });
  await editor.getByRole("button", { name: "Cancel" }).click();
  expect((await api("GET", endpoint)).body.jobs).toEqual([]);
  await expect(readFile(join(profile, "agent-runtime.sqlite"))).rejects.toMatchObject({ code: "ENOENT" });
  await page.getByRole("button", { name: "Morning brief", exact: true }).click();
  await editor.getByLabel("Local time").fill("08:02");
  await editor.getByRole("button", { name: "Preview schedule" }).click();
  await preview.getByRole("button", { name: "Save and enable" }).click();
  await expect(editor).toBeHidden();
  const { job } = (await api("GET", endpoint)).body.jobs[0];
  await clock("2026-12-02T08:02:00Z");
  await expect.poll(async () => (await history(job.id))[0]?.status).toBe("succeeded");
  const slot = (await history(job.id))[0];
  const run = (await api("GET", `/agent-runs/${slot.runId}`)).body;
  expect(run.tools).toMatchObject([{ tool: "nexus.issues.query", status: "succeeded", count: 1 }, { tool: "unavailable", status: "refused" }]);
  expect(JSON.stringify(double!.requests.filter(request => request.body.max_tokens === 1500))).not.toMatch(/"name":"draft_|"name":"preview_event"/);
  expect((await api("POST", `/agent-jobs/${job.id}/run?${query}`, { requestId: ulid() })).status).toBe(202);
});

test("editing replaces the next slot, and pausing or deleting cancels waiting work", async () => {
  const { api, query, create, history, workspaceId } = await setup();
  const agent = await addAgent(api, workspaceId, "nexus-test-double-slow");
  const brief: WriteAgentJob = { ...reminder, kind: "morning_brief", agentId: agent.id, prompt: "", recurrence: { type: "daily" } };
  const { job } = await create(brief);
  const edit = await api("PATCH", `/agent-jobs/${job.id}?${query}`, { ...brief, time: "08:02", baseRevision: job.revision });
  expect(edit.status).toBe(200);
  await clock("2026-12-02T08:01:00Z");
  expect(await history(job.id)).toEqual([]);
  await clock("2026-12-02T08:02:00Z");
  await expect.poll(async () => (await history(job.id))[0]?.status).toBe("running");
  const paused = await api("PATCH", `/agent-jobs/${job.id}?${query}`, { ...brief, enabled: false, time: "08:02", baseRevision: edit.body.job.revision });
  expect(paused.body.enabled).toBe(false);
  expect((await history(job.id))[0].status).toBe("cancelled");
  expect((await api("DELETE", `/agent-jobs/${job.id}?${query}&revision=${paused.body.job.revision}`)).status).toBe(200);
  expect(await history(job.id)).toHaveLength(1);
});
