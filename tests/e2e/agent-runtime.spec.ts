import { once } from "node:events";
import { copyFile, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, test } from "@playwright/test";
import type { AgentProfile, StartAgentRun } from "@nexus/schema";
import { ulid } from "ulid";
import { startProviderDouble, type ProviderDouble } from "../../tools/provider-double/server.mjs";
import { apiSession, launchUrl, startService, tempDir, type Service } from "./support";

const answer = "Here is a friendly answer without any structure.";
const name = "Lantern keeper";
const scope = { notes: true, issues: false, calendar: false };
const defaultModel = "nexus-test-double-plain";

let base: string;
let profile: string;
let workspace: string;
let svc: Service | null;
let double: ProviderDouble;
const agentRequests = () => double.requests.filter(request => request.body.max_tokens === 1500);

async function configure(modelId = defaultModel, faults: Record<string, string> = {}) {
  base = await tempDir("nexus-agent-runtime-");
  profile = join(base, "profile");
  workspace = join(base, "workspace");
  double = await startProviderDouble();
  svc = await startService(profile, workspace, ["--init-sample"], { NEXUS_VAULT_PROTECTION: "file", ...faults });
  const api = await apiSession(svc);
  const { workspace: opened } = (await api("GET", "/workspace")).body;
  const provider = await api("POST", "/keys", {
    custom: { name: "Fictional provider", baseUrl: double.baseUrl, model: modelId }, key: "nexus-fake-agent-runtime-test",
  });
  expect(provider.status).toBe(201);
  const { providerId } = provider.body;
  const agent = await api("POST", `/agents?workspaceId=${opened.workspaceId}`, {
    name, persona: "Track fictional lantern supplies.", scope, model: { providerId, modelId },
  });
  expect(agent.status).toBe(201);
  const selected = agent.body as AgentProfile;
  const input = (question: string): StartAgentRun => ({
    workspaceId: opened.workspaceId, workspaceRoot: opened.root, agentId: selected.id,
    agentRevision: selected.revision, requestId: ulid(), question,
  });
  return { api, input, providerId };
}

async function crashAndReopen() {
  const exited = once(svc!.child, "exit");
  svc!.child.kill("SIGKILL");
  await exited;
  svc = await startService(profile, workspace, [], { NEXUS_VAULT_PROTECTION: "file" });
  return apiSession(svc);
}

test.afterEach(async () => {
  if (svc?.child.exitCode === null && svc.child.signalCode === null) await svc.stop();
  svc = null;
  await double?.close();
  if (base) await rm(base, { recursive: true, force: true });
});

test("Home retries one lost 202 and Chat and the narrow dock open the same run", async ({ page }, testInfo) => {
  const { api } = await configure();
  await page.goto(await launchUrl(svc!));
  const composer = page.getByRole("form", { name: "Ask about your notes and projects" });
  await composer.getByRole("button", { name: "Agent", exact: true }).click();
  await composer.getByRole("combobox", { name: "Workspace agent" }).selectOption({ label: name });
  await expect(composer.getByText(/Read-only access to notes/)).toBeVisible();
  const question = "Check the lantern list";
  const count = double.requests.length;
  let request: StartAgentRun | undefined;
  await page.route("**/api/v1/agent-runs", async route => {
    request = route.request().postDataJSON();
    expect((await route.fetch()).status()).toBe(202);
    await route.abort("failed");
  }, { times: 1 });
  await composer.getByRole("textbox").fill(question);
  await composer.getByRole("button", { name: "Send", exact: true }).click();
  await expect(composer.getByRole("alert")).toBeVisible();
  await expect(composer.getByRole("textbox")).toHaveValue(question);
  await composer.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByRole("article", { name: "Answer" })).toContainText(answer);
  expect(request).toBeDefined();
  const repeated = await api("POST", "/agent-runs", request);
  expect(repeated.status).toBe(202);
  const { runId, conversationId } = repeated.body;
  expect(repeated.body.status).toBe("succeeded");
  expect((await api("POST", "/agent-runs", { ...request, question: "Different request" })).status).toBe(409);
  expect(double.requests).toHaveLength(count + 1);
  expect(double.requests.at(-1)?.body.max_tokens).toBe(1500);
  expect(await readdir(join(workspace, ".nexus", "conversations"))).toEqual([`${conversationId}.json`]);
  expect(JSON.parse(await readFile(join(workspace, ".nexus", "conversations", `${conversationId}.json`), "utf8")).messages)
    .toMatchObject([{ authority: "agent", runId }, { authority: "agent", runId, text: answer }]);
  await expect(page).toHaveURL(new RegExp(`/c/${conversationId}$`));
  await page.reload();
  await page.getByText("Run details", { exact: true }).click();
  await expect(page.getByText(runId, { exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("agent-chat.png") });

  const sections = page.getByRole("navigation", { name: "Sections" });
  await sections.getByRole("link", { name: "Notes", exact: true }).click();
  await page.getByRole("button", { name: "Chat panel" }).click();
  const dock = page.getByRole("dialog", { name: "Chat panel" });
  await dock.getByRole("combobox", { name: "Conversation", exact: true }).selectOption(conversationId);
  await expect(dock.getByRole("article", { name: "Answer" })).toContainText(answer);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(dock.getByRole("combobox", { name: "Workspace agent" })).toBeVisible();
  expect(await dock.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("agent-dock-390.png") });
  const followUp = dock.getByRole("form", { name: "Ask about your notes and projects" });
  await followUp.getByRole("textbox").fill("Check the next order");
  await followUp.getByRole("button", { name: "Send", exact: true }).click();
  await expect(dock.getByRole("article", { name: "Answer" })).toHaveCount(2);
  expect((await api("GET", `/conversations/${conversationId}`)).body.messages).toHaveLength(4);
  expect(JSON.stringify(agentRequests().at(-1)?.body.messages)).toContain(question);
  await dock.getByRole("button", { name: "Expand chat" }).click();
  await expect(page).toHaveURL(new RegExp(`/c/${conversationId}$`));
  await expect(page.getByRole("article", { name: "Answer" }).last()).toContainText(answer);
});

test("simultaneous requests share one provider step and a crashed run is interrupted", async () => {
  const { api, input } = await configure("nexus-test-double-slow");
  const fields = input("Check the paper lanterns");
  const first = await Promise.all([api("POST", "/agent-runs", fields), api("POST", "/agent-runs", fields)]);
  expect(first.map(result => result.status)).toEqual([202, 202]);
  expect(first[0]!.body.runId).toBe(first[1]!.body.runId);
  const { conversationId, runId } = first[0]!.body;
  await expect.poll(() => agentRequests().length).toBe(1);
  expect((await api("POST", `/conversations/${conversationId}/ask`, { question: "Concurrent legacy turn" })).status).toBe(409);
  const reopened = await crashAndReopen();
  expect((await reopened("GET", `/agent-runs/${runId}`)).body.status).toBe("interrupted");
  expect((await reopened("GET", `/conversations/${conversationId}`)).body.messages[1].error.code).toBe("INTERRUPTED");
  expect((await reopened("POST", "/agent-runs", fields)).body.runId).toBe(runId);
  expect(agentRequests()).toHaveLength(1);
  await svc!.stop();
  const db = new DatabaseSync(join(profile, "agent-runtime.sqlite"), { readOnly: true });
  try {
    expect(db.prepare("SELECT runId, status FROM steps").all()).toMatchObject([{ runId, status: "interrupted" }]);
    expect(db.prepare("SELECT runId, status, question FROM runs").all()).toMatchObject([{ runId, status: "interrupted", question: null }]);
  } finally { db.close(); }
});

test("Stop cancels a live run and an unclaimed third run never calls the provider", async ({ page }) => {
  const { api, input } = await configure("nexus-test-double-slow");
  const runs = await Promise.all(["One", "Two", "Three"].map(question => api("POST", "/agent-runs", input(question))));
  expect(runs.map(run => run.status)).toEqual([202, 202, 202]);
  await expect.poll(() => agentRequests().length).toBe(2);
  const states = await Promise.all(runs.map(run => api("GET", `/agent-runs/${run.body.runId}`)));
  const queued = states.find(run => run.body.status === "queued")!.body;
  const running = states.find(run => run.body.status === "running")!.body;
  expect((await api("POST", `/agent-runs/${queued.runId}/cancel`)).body.status).toBe("cancelled");
  const address = new URL(await launchUrl(svc!));
  address.pathname = `/c/${running.conversationId}`;
  await page.goto(address.toString());
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(page.getByText(/You stopped this agent run/)).toBeVisible();
  expect((await api("GET", `/agent-runs/${running.runId}`)).body.status).toBe("cancelled");
  expect(agentRequests()).toHaveLength(2);
});

test("refuses AI-off, oversized and stale copied-workspace requests before inference", async () => {
  const { api, input, providerId } = await configure();
  expect((await api("POST", "/agent-runs", input("x".repeat(8001)))).status).toBe(400);
  expect((await api("PATCH", `/key-providers/${providerId}`, { enabled: false })).status).toBe(200);
  expect((await api("POST", "/agent-runs", input("AI is off"))).body.error.details.reason).toBe("no-route");
  const copied = join(base, "copy");
  await mkdir(join(copied, ".nexus"), { recursive: true });
  await copyFile(join(workspace, ".nexus", "workspace.json"), join(copied, ".nexus", "workspace.json"));
  expect((await api("POST", "/workspace/open", { path: copied })).status).toBe(200);
  expect((await api("POST", "/agent-runs", input("Stale tab"))).body.error.details.reason).toBe("workspace-changed");
  expect(agentRequests()).toHaveLength(0);
});

test("a crash after the SQLite intent restores the interrupted conversation without inference", async () => {
  const { api, input } = await configure(defaultModel, { NEXUS_FAULT: "agent:after-admission-intent" });
  const fields = input("Check tomorrow's lantern supplies");
  const exited = once(svc!.child, "exit");
  await expect(api("POST", "/agent-runs", fields)).rejects.toThrow();
  expect((await exited)[0]).toBe(86);
  svc = await startService(profile, workspace, [], { NEXUS_VAULT_PROTECTION: "file" });
  const reopened = await apiSession(svc);
  const receipt = (await reopened("POST", "/agent-runs", fields)).body;
  expect(receipt.status).toBe("interrupted");
  const exchange = (await reopened("GET", `/conversations/${receipt.conversationId}`)).body.messages;
  expect(exchange).toMatchObject([{ runId: receipt.runId, text: fields.question }, { runId: receipt.runId, error: { code: "INTERRUPTED" } }]);
  expect(agentRequests()).toHaveLength(0);
});

test("a crash after saving the answer recovers success without a second model call", async () => {
  const { api, input } = await configure(defaultModel, { NEXUS_FAULT_DELAY: "agent:after-answer-commit:30000" });
  const fields = input("Check the completed list");
  const { body: admitted } = await api("POST", "/agent-runs", fields);
  await expect.poll(async () => (await api("GET", `/conversations/${admitted.conversationId}`)).body.messages[1].status).toBe("complete");
  expect((await api("GET", `/agent-runs/${admitted.runId}`)).body.status).toBe("running");
  const reopened = await crashAndReopen();
  const receipt = (await reopened("POST", "/agent-runs", fields)).body;
  expect(receipt.status).toBe("succeeded");
  expect((await reopened("GET", `/conversations/${receipt.conversationId}`)).body.messages[1])
    .toMatchObject({ runId: receipt.runId, status: "complete", text: answer });
  expect(agentRequests()).toHaveLength(1);
});

test("a damaged operational store leaves the workspace and its notes available", async () => {
  const { input } = await configure();
  await svc!.stop();
  const file = join(profile, "agent-runtime.sqlite");
  const damaged = "Fictional damaged execution store";
  await writeFile(file, damaged);
  svc = await startService(profile, workspace, [], { NEXUS_VAULT_PROTECTION: "file" });
  const reopened = await apiSession(svc);
  expect((await reopened("GET", "/workspace")).body.workspace.root).toBe(workspace);
  expect((await reopened("GET", "/notes")).status).toBe(200);
  const refused = await reopened("POST", "/agent-runs", input("Check the lanterns"));
  expect(refused.body.error.details.reason).toBe("execution-store-unavailable");
  expect(await readFile(file, "utf8")).toBe(damaged);
  expect(agentRequests()).toHaveLength(0);
});
