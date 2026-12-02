import { copyFile, cp, mkdir, readFile, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { _electron as electron, expect, test } from "@playwright/test";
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

test("an offline desktop leaves one readable local receipt across restart", async ({ page }) => {
  const { api, create, history, workspaceId } = await setup();
  const { job } = await create(reminder);
  await clock("2026-12-02T08:01:00Z");
  await expect.poll(async () => (await history(job.id))[0]?.status).toBe("succeeded");
  const notices = (await api("GET", "/agent-notifications")).body.notifications;
  expect(notices).toMatchObject([{ kind: "reminder", delivery: "offline", target: { jobId: job.id } }]);
  await service!.stop();
  service = null;
  const reopened = await connect("2026-12-02T08:02:00Z");
  const address = new URL(await launchUrl(service!));
  address.pathname = "/notifications";
  await page.goto(address.toString());
  const notice = page.getByTestId("agent-notification");
  await expect(notice).toHaveCount(1);
  await expect(notice).toContainText("Desktop offline");
  await notice.getByRole("link", { name: "Personal reminder" }).click();
  await expect(page).toHaveURL(new RegExp(`/scheduled-jobs\\?job=${job.id}`));
  await expect(page.getByText("Count the paper lanterns.")).toBeVisible();
  expect((await reopened.api("GET", "/agent-notifications")).body.notifications[0].readAt).toBeTruthy();
  const other = join(root, "other");
  await mkdir(other);
  expect((await reopened.api("POST", "/workspace/open", { path: other })).status).toBe(200);
  expect((await reopened.api("GET", `/agent-notifications/${notices[0].id}`)).status).toBe(404);
  await page.goto(`${address.origin}/notifications/open?agent=${notices[0].id}&ws=${workspaceId}`);
  await expect(page.getByRole("heading", { name: "Notification from another workspace" })).toBeVisible();
});

test("desktop notifications share one receipt, honour quiet hours and open the correct brief", async () => {
  root = await tempDir("nexus-job-native-");
  profile = join(root, "profile");
  workspace = join(root, "workspace");
  const log = join(root, "native.jsonl");
  await cp(resolve("samples/meeting-workspace"), workspace, { recursive: true });
  const env: NodeJS.ProcessEnv = { ...process.env, NEXUS_PROFILE_DIR: profile, NEXUS_WORKSPACE: workspace, NEXUS_TEST_CLOCK: initial,
    NEXUS_E2E_NOTIFY_LOG: log, NEXUS_VAULT_PROTECTION: "file" };
  delete env.ELECTRON_RUN_AS_NODE;
  const electronPath = (await import("electron")).default as unknown as string;
  for (const mode of ["quiet", "failed", "unknown", "denied", "reopen"] as const) {
    const app = await electron.launch({ executablePath: electronPath, args: [resolve("apps/desktop/dist/main.cjs")], env: {
      ...env, ...(mode === "failed" || mode === "unknown" ? { NEXUS_E2E_AGENT_NATIVE: mode } : {}),
      ...(mode === "denied" ? { NEXUS_NATIVE_NOTIFICATIONS: "denied" } : {}),
      ...(mode === "reopen" ? { NEXUS_TEST_CLOCK: "2026-12-02T08:15:00Z" } : {}),
    }, timeout: 45_000 });
    try {
      const win = await app.firstWindow();
      await expect(win.getByRole("heading", { name: "What do you need?" })).toBeVisible();
      const info = JSON.parse(await readFile(join(profile, "service.json"), "utf8"));
      const api = await apiSession({ port: info.port, profile } as Service);
      const { workspaceId } = (await api("GET", "/workspace")).body.workspace;
      const query = new URLSearchParams({ workspaceId, workspaceRoot: workspace });
      const updateClock = async (now: string) => {
        const result = await fetch(`http://127.0.0.1:${info.port}/api/v1/control/clock`, { method: "POST",
          headers: { authorization: `Bearer ${info.controlSecret}`, "content-type": "application/json" }, body: JSON.stringify({ now }) });
        expect(result.ok).toBe(true);
      };
      const notices = async () => (await api("GET", "/agent-notifications")).body.notifications;
      if (mode === "reopen") {
        expect((await notices()).filter((notice: { delivery: string }) => notice.delivery === "delivered")).toHaveLength(1);
        expect((await readFile(log, "utf8")).trim().split("\n")).toHaveLength(1);
        continue;
      }
      if (mode === "quiet") await api("PUT", "/agent-notifications/settings", { desktop: true, summaryOnly: true, quietFrom: "07:00", quietTo: "08:03" });
      else await api("PUT", "/agent-notifications/settings", { desktop: true, summaryOnly: true, quietFrom: null, quietTo: null });
      const agent = mode === "quiet" ? await addAgent(api, workspaceId) : null;
      const at = mode === "quiet" ? "08:01" : mode === "failed" ? "08:04" : mode === "unknown" ? "08:06" : "08:08";
      const input = { ...reminder, time: at, ...(agent ? { kind: "morning_brief", agentId: agent.id, name: "Fictional brief" } : {}) };
      const { body: created } = await api("POST", `/agent-jobs?${query}`, input);
      await updateClock(`2026-12-02T${at}:00Z`);
      const history = async () => (await api("GET", `/agent-jobs/${created.job.id}/runs?${query}`)).body.entries;
      await expect.poll(async () => (await history())[0]?.status).toBe("succeeded");
      if (mode === "quiet") {
        await expect.poll(async () => (await notices())[0]?.delivery).toBe("quiet");
        expect(await readFile(log, "utf8").catch(() => "")).toBe("");
        await updateClock("2026-12-02T08:03:00Z");
        await expect.poll(async () => (await notices())[0]?.delivery).toBe("delivered");
        const [{ id, target }] = await notices();
        expect(JSON.parse((await readFile(log, "utf8")).trim())).toMatchObject({ id, body: "Open Nexus to see this notification." });
        await win.getByRole("link", { name: /^Notifications/ }).click();
        await expect(win.getByTestId("agent-notification")).toHaveCount(1);
        await app.evaluate(({ app: desktop }, id) => { (desktop as unknown as NodeJS.EventEmitter).emit("nexus:test-notification-click", id); }, id);
        await expect(win).toHaveURL(new RegExp(`/c/${target.conversationId}$`));
        expect((await notices())[0].readAt).toBeTruthy();
      } else {
        const expected = mode === "failed" ? "failed" : mode === "unknown" ? "sending" : "unavailable";
        await expect.poll(async () => (await notices())[0]?.delivery).toBe(expected);
        if (mode === "unknown") {
          await updateClock("2026-12-02T08:07:00Z");
          await expect.poll(async () => (await notices())[0]?.delivery).toBe("outcome_unknown");
          expect((await api("POST", `/deliveries/${(await notices())[0].id}/retry`, {})).status).toBe(409);
        }
        expect((await history())[0].status).toBe("succeeded");
      }
    } finally { await app.close(); }
  }
});
