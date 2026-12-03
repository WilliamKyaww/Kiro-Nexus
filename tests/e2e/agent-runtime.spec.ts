import { once } from "node:events";
import { copyFile, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, test } from "@playwright/test";
import type { AgentApproval, AgentProfile, AgentToolReceipt, StartAgentRun } from "@nexus/schema";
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

async function agentSummaries() {
  const address = new URL(await launchUrl(svc!));
  const launchCode = new URLSearchParams(address.hash.slice(1)).get("launch");
  const session = await fetch(new URL("/api/v1/session", address), {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ launchCode }),
  });
  const { token } = await session.json();
  const abort = new AbortController();
  const stream = await fetch(new URL("/api/v1/events", address), { headers: { authorization: `Bearer ${token}` }, signal: abort.signal });
  const events: Array<Record<string, unknown>> = [];
  const collect = (async () => {
    let buffer = "";
    for await (const chunk of stream.body!.pipeThrough(new TextDecoderStream())) {
      buffer += chunk;
      for (let end = buffer.indexOf("\n\n"); end !== -1; end = buffer.indexOf("\n\n")) {
        const line = buffer.slice(0, end).split("\n").find(value => value.startsWith("data: "));
        buffer = buffer.slice(end + 2);
        if (!line) continue;
        const event = JSON.parse(line.slice(6));
        if (event.type === "agent.run.updated") events.push(event);
      }
    }
  })().catch(error => { if (!abort.signal.aborted) throw error; });
  return { events, close: async () => { abort.abort(); await collect; } };
}

async function configure(modelId = defaultModel, faults: Record<string, string> = {}, grants: AgentProfile["scope"] = scope) {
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
    name, persona: "Track fictional lantern supplies.", scope: grants, model: { providerId, modelId },
  });
  expect(agent.status).toBe(201);
  const selected = agent.body as AgentProfile;
  const input = (question: string): StartAgentRun => ({
    workspaceId: opened.workspaceId, workspaceRoot: opened.root, agentId: selected.id,
    agentRevision: selected.revision, requestId: ulid(), question,
  });
  return { api, input, providerId, selected };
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
  expect(double.requests.at(-1)?.body.tools).toBeUndefined();
  expect(await readdir(join(workspace, ".nexus", "conversations"))).toEqual([`${conversationId}.json`]);
  expect(JSON.parse(await readFile(join(workspace, ".nexus", "conversations", `${conversationId}.json`), "utf8")).messages)
    .toMatchObject([{ authority: "agent", runId }, { authority: "agent", runId, text: answer }]);
  await expect(page).toHaveURL(new RegExp(`/c/${conversationId}$`));
  await page.reload();
  await page.getByText("Run details", { exact: true }).click();
  await expect(page.getByText(runId, { exact: true })).toBeVisible();
  await expect(page.getByText("This model could not use workspace tools.")).toBeVisible();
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

test("answers with scoped issue and timetable sources, and removes the timetable after revocation", async ({ page }) => {
  const model = "nexus-test-double-agent";
  const { api, input, providerId, selected } = await configure(model, { NEXUS_TEST_CLOCK: "2026-12-02T08:00:00Z" }, { notes: false, issues: true, calendar: false, timetable: true });
  expect((await api("POST", `/key-providers/${providerId}/models/test`, { modelId: model })).status).toBe(200);
  await writeFile(join(workspace, ".nexus", "timetable.json"), JSON.stringify({ schemaVersion: 1, modules: [], entries: [] }));
  const classEntry = { title: "Lantern design class", kind: "lecture", weekday: 3, start: "15:00", end: "16:00" };
  const classSlot = await api("POST", "/timetable/entries", classEntry);
  expect(classSlot.status).toBe(201);
  expect((await api("POST", "/timetable/entries", { ...classEntry, title: "Fictional other-owner sentinel", owner: "Another student", start: "11:00" })).status).toBe(201);
  const baselineDue = (await api("GET", "/issues/NEX-1")).body.due;
  expect((await api("POST", "/review/demo", {})).status).toBe(200);

  const fields = input("What is due before my next class?");
  const started = await api("POST", "/agent-runs", fields);
  expect(started.status).toBe(202);
  const { runId, conversationId } = started.body;
  await expect.poll(async () => (await api("GET", `/agent-runs/${runId}`)).body.status).toBe("succeeded");
  const receipt = (await api("GET", `/agent-runs/${runId}`)).body;
  expect(receipt.tools).toMatchObject([
    { tool: "nexus.issues.query", status: "succeeded", count: 1, citations: [{ kind: "issue", key: "NEX-1" }] },
    { tool: "nexus.timetable.list", status: "succeeded", count: 1, citations: [{ kind: "timetable", id: classSlot.body.id, date: "2026-12-02" }] },
  ]);
  expect(receipt.tools).toHaveLength(2);
  const calls = agentRequests();
  const supplied = calls.at(-1)!.body.messages as Array<{ role: string; content: string }>;
  const issues = supplied.filter(message => message.role === "tool").map(message => JSON.parse(message.content)).find(data => data.issues).issues;
  expect(issues[0].due).toEqual(baselineDue);
  expect(JSON.stringify(supplied)).not.toMatch(/proposedPendingReview|Fictional other-owner sentinel/);

  const address = new URL(await launchUrl(svc!));
  address.pathname = `/c/${conversationId}`;
  await page.goto(address.toString());
  await expect(page.getByRole("article", { name: "Answer" })).toContainText("is due before Lantern design class at 15:00");
  await expect(page.getByRole("article", { name: "Answer" })).not.toContainText("S999");
  const sources = page.getByRole("list", { name: "Answer sources" });
  await expect(sources.getByRole("link", { name: /NEX-1/ })).toHaveAttribute("href", "/issues/NEX-1");
  await sources.getByRole("link", { name: /Lantern design class/ }).click();
  await expect(page.getByRole("dialog", { name: "Lantern design class" })).toBeVisible();

  const edited = await api("PATCH", `/agents/${selected.id}?workspaceId=${fields.workspaceId}`, {
    name, persona: selected.persona, model: selected.model, scope: { ...selected.scope, timetable: false }, baseRevision: selected.revision,
  });
  expect(edited.status).toBe(200);
  const summaries = await agentSummaries();
  let next: Awaited<ReturnType<typeof api>>;
  try {
    next = await api("POST", "/agent-runs", { ...input(fields.question), agentRevision: edited.body.revision });
    expect(next.status).toBe(202);
    await expect.poll(() => summaries.events.find(event => event.runId === next.body.runId && event.status === "succeeded")).toBeDefined();
    expect(summaries.events.map(event => Object.keys(event).sort())).toEqual(Array.from({ length: 3 }, () =>
      ["agentId", "conversationId", "createdAt", "runId", "status", "type", "updatedAt"]));
    const answer = (await api("GET", `/conversations/${next.body.conversationId}`)).body.messages[1];
    expect(answer.text).toContain("The timetable is unavailable.");
    expect(answer.agentSources).toHaveLength(1);
  } finally { await summaries.close(); }
  const afterRevocation = agentRequests().slice(calls.length);
  expect(afterRevocation.flatMap(request => request.body.tools ?? [])).not.toContainEqual(expect.objectContaining({ function: expect.objectContaining({ name: "list_timetable" }) }));
  expect(JSON.stringify(afterRevocation)).not.toContain("Lantern design class");
  expect((await api("GET", `/agent-runs/${next.body.runId}`)).body.tools).toMatchObject([
    { tool: "nexus.issues.query", status: "succeeded" }, { tool: "unavailable", status: "refused", count: 0, citations: [] },
  ]);
});

test("accepted note search hides unsettled notes and flat memory and skill files", async () => {
  const model = "nexus-test-double-agent";
  const { api, input, providerId } = await configure(model);
  expect((await api("POST", `/key-providers/${providerId}/models/test`, { modelId: model })).status).toBe(200);
  await mkdir(join(workspace, "Agent context", "Memory"), { recursive: true });
  await mkdir(join(workspace, "Agent context", "Skills"), { recursive: true });
  await writeFile(join(workspace, "Agent context", "Memory", "Agent-secret.md"), "# Lantern memory sentinel");
  await writeFile(join(workspace, "Agent context", "Skills", "Lantern-secret.md"), "# Lantern skill sentinel");
  await writeFile(join(workspace, "Lantern.md"), "# Lantern supplies\n\nPaper and card.");
  await expect.poll(async () => (await api("GET", "/search?q=lantern")).body.results.map((result: { path: string }) => result.path).sort())
    .toEqual(["Agent context/Memory/Agent-secret.md", "Agent context/Skills/Lantern-secret.md", "Lantern.md"]);
  expect((await api("POST", "/review/demo", {})).status).toBe(200);
  const started = await api("POST", "/agent-runs", input("Check lantern privacy"));
  expect(started.status).toBe(202);
  const { runId } = started.body;
  await expect.poll(async () => (await api("GET", `/agent-runs/${runId}`)).body.status).toBe("succeeded");
  const receipts = (await api("GET", `/agent-runs/${runId}`)).body.tools;
  expect(receipts).toMatchObject([
    { tool: "nexus.notes.search", count: 1 },
    { tool: "nexus.notes.read", status: "refused", count: 0 },
    { tool: "nexus.notes.read", status: "refused", count: 0 },
    { tool: "nexus.notes.read", status: "refused", count: 0 },
    { tool: "unavailable", status: "refused", count: 0 },
  ]);
  const inputToProvider = JSON.stringify(agentRequests());
  expect(inputToProvider).toContain("Lantern supplies");
  expect(inputToProvider).not.toMatch(/Lantern-secret|Agent-secret|sentinel|Hein builds|kickoff\.md|unregistered_test_operation/);
});

test("switching the workspace during a tool read prevents its result reaching the provider", async () => {
  const model = "nexus-test-double-agent";
  const { api, input, providerId } = await configure(model, { NEXUS_FAULT_DELAY: "agent:before-tool-receipt:5000" }, { notes: false, issues: true, calendar: false });
  expect((await api("POST", `/key-providers/${providerId}/models/test`, { modelId: model })).status).toBe(200);
  const started = await api("POST", "/agent-runs", input("What is due before my next class?"));
  expect(started.status).toBe(202);
  await expect.poll(() => agentRequests().length).toBe(1);
  const other = join(base, "other");
  await mkdir(other);
  expect((await api("POST", "/workspace/open", { path: other })).status).toBe(200);
  expect((await api("GET", `/agent-runs/${started.body.runId}`)).status).toBe(404);
  expect(agentRequests()).toHaveLength(1);
  expect((await api("POST", "/workspace/open", { path: workspace })).status).toBe(200);
  expect((await api("GET", `/agent-runs/${started.body.runId}`)).body).toMatchObject({ status: "interrupted", tools: [] });
});

test("a version-one operational store migrates with its receipt and a readable backup", async () => {
  const { api, input } = await configure();
  const fields = input("Find the lantern order");
  const { body: run } = await api("POST", "/agent-runs", fields);
  await expect.poll(async () => (await api("GET", `/agent-runs/${run.runId}`)).body.status).toBe("succeeded");
  await svc!.stop();
  const path = join(profile, "agent-runtime.sqlite");
  const old = new DatabaseSync(path);
  try { old.exec("DROP TABLE discord_gateway; DROP TABLE telegram_job_grants; DROP TABLE telegram_outbox; DROP TABLE telegram_reminder_drafts; DROP TABLE inbox; DROP TABLE peer_bindings; DROP TABLE telegram_pairing; DROP TABLE connections; DROP TABLE agent_outbox; DROP TABLE agent_notifications; DROP TABLE agent_notification_preferences; DROP TABLE job_slots; DROP TABLE job_activations; DROP TABLE approvals; DROP TABLE tool_receipts; PRAGMA user_version = 1"); } finally { old.close(); }
  svc = await startService(profile, workspace, [], { NEXUS_VAULT_PROTECTION: "file" });
  const reopened = await apiSession(svc);
  expect((await reopened("POST", "/agent-runs", fields)).body).toMatchObject({ runId: run.runId, status: "succeeded" });
  expect((await reopened("GET", `/agent-runs/${run.runId}`)).body.tools).toEqual([]);
  const backup = new DatabaseSync(`${path}.v1.bak`, { readOnly: true });
  try {
    expect(backup.prepare("PRAGMA user_version").get()?.user_version).toBe(1);
    expect(backup.prepare("SELECT runId FROM runs").get()).toMatchObject({ runId: run.runId });
  } finally { backup.close(); }
});

test("tool calls go back with the provider's own fields, so a Gemini-style signature survives", async () => {
  const { api, input, providerId } = await configure("nexus-test-double-signed", {}, { notes: true, issues: true, calendar: false, timetable: true });
  expect((await api("POST", `/key-providers/${providerId}/models/test`, { modelId: "nexus-test-double-signed" })).status).toBe(200);
  const started = await api("POST", "/agent-runs", input("What is due this week?"));
  expect(started.status).toBe(202);
  await expect.poll(async () => (await api("GET", `/agent-runs/${started.body.runId}`)).body.status).toBe("succeeded");
  type Echoed = { id: string; function: { arguments: string }; extra_content?: { google?: { thought_signature?: string } } };
  type Sent = Array<{ role: string; tool_calls?: Echoed[] }>;
  const followUp = double!.requests.map(request => request.body as { model?: string; messages?: Sent })
    .filter(body => body.model === "nexus-test-double-signed" && body.messages?.some(message => message.role === "tool")).at(-1)!;
  const echoed = followUp.messages!.filter(message => message.role === "assistant").flatMap(message => message.tool_calls ?? []);
  // Each call keeps the signature it was issued with, and Nexus still sends its own IDs and no arguments.
  expect(echoed.map(call => call.extra_content?.google?.thought_signature)).toEqual([
    "fixture-signature-call_1_query_issues", "fixture-signature-call_2_list_timetable", "fixture-signature-call_3_query_issues",
  ]);
  expect(echoed.map(call => [call.id, call.function.arguments])).toEqual([["call_1_1", "{}"], ["call_1_2", "{}"], ["call_1_3", "{}"]]);
});

const DRAFT_MODEL = "nexus-test-double-agent";
const DRAFT_CLOCK = "2026-12-02T08:00:00Z";
const draftGrants = { notes: true, issues: true, calendar: true };
const lanternPrompt = "Please draft the lantern task and preview a review meeting";

async function setupDrafts(faults: Record<string, string> = {}) {
  const setup = await configure(DRAFT_MODEL, { NEXUS_TEST_CLOCK: DRAFT_CLOCK, ...faults }, draftGrants);
  const { api, providerId, input } = setup;
  expect((await api("POST", `/key-providers/${providerId}/models/test`, { modelId: DRAFT_MODEL })).status).toBe(200);
  return { ...setup, draft: async (question: string) => {
    const started = await api("POST", "/agent-runs", input(question));
    expect(started.status).toBe(202);
    await expect.poll(async () => (await api("GET", `/agent-runs/${started.body.runId}`)).body.status).toBe("succeeded");
    const run = (await api("GET", `/agent-runs/${started.body.runId}`)).body;
    return { ...run, approvals: run.approvals as AgentApproval[] };
  } };
}

const approvalDecision = (item: AgentApproval) => ({ agentId: item.agentId, digest: item.digest, decision: "confirm" });
const approvalPath = (item: AgentApproval) => `/agent-approvals/${item.id}/decision`;

test("drafts an issue and event, rejects the reviewed issue, and confirms the event once", async ({ page }, testInfo) => {
  const { api, draft } = await setupDrafts();
  const file = join(workspace, ".nexus", "issues.json");
  const before = await readFile(file, "utf8");
  const run = await draft(lanternPrompt);
  expect(run.approvals.map((item: AgentApproval) => item.draft.kind)).toEqual(["issue.create", "event.create"]);
  expect(await readFile(file, "utf8")).toBe(before);
  const events = () => api("GET", "/calendar/events?from=2026-12-03&to=2026-12-03");
  expect((await events()).body.events).not.toContainEqual(expect.objectContaining({ title: "Review lantern supplies" }));
  const address = new URL(await launchUrl(svc!));
  address.pathname = `/c/${run.conversationId}`;
  await page.goto(address.toString());
  const issue = page.getByRole("region", { name: "Issue draft" });
  const event = page.getByRole("region", { name: "Calendar event preview" });
  await expect(issue).toContainText("Count paper lanterns");
  await expect(event).toContainText("3 December 2026, 15:00 (Europe/London)");
  await expect(event).toContainText("15:30 (Europe/London)");
  await page.screenshot({ path: testInfo.outputPath("agent-approvals.png") });
  await issue.getByRole("button", { name: "Open for review" }).click();
  const approval = run.approvals[0]!;
  await expect.poll(async () => (await api("GET", `/agent-runs/${run.runId}`)).body.approvals[0].state).toBe("in_review");
  expect(JSON.parse(await readFile(file, "utf8")).issues).toContainEqual(expect.objectContaining({ title: "Count paper lanterns" }));
  const { review } = (await api("POST", approvalPath(approval), approvalDecision(approval))).body;
  expect((await api("POST", `/review/changes/${review.changeId}/reject`, {})).status).toBe(200);
  expect(JSON.parse(await readFile(file, "utf8")).issues).toEqual(JSON.parse(before).issues);
  const eventDraft = run.approvals[1]!;
  await page.goto(address.origin + address.pathname);
  await expect(issue).toContainText("Rejected");
  await page.route(`**/api/v1${approvalPath(eventDraft)}`, async route => {
    const [response, duplicate] = await Promise.all([route.fetch(), api("POST", approvalPath(eventDraft), approvalDecision(eventDraft))]);
    expect(duplicate.body.state).toBe("accepted");
    expect((await response.json()).reference).toBe(duplicate.body.reference);
    await route.fulfill({ response });
  }, { times: 1 });
  const confirm = event.getByRole("button", { name: "Confirm event" });
  await confirm.evaluate(button => button.scrollIntoView({ block: "center" }));
  await confirm.click();
  await expect(event.getByRole("link", { name: "Open event" })).toBeVisible();
  const matches = (await events()).body.events.filter((row: { title: string }) => row.title === "Review lantern supplies");
  expect(matches).toMatchObject([{ id: eventDraft.draft.kind === "event.create" && eventDraft.draft.eventId, title: "Review lantern supplies" }]);
});

test("resolves a crash after writing the confirmed event by its reserved ID", async () => {
  const { api, draft } = await setupDrafts({ NEXUS_FAULT_DELAY: "agent:after-event-commit:20000" });
  const run = await draft(lanternPrompt);
  const event = run.approvals[1]!;
  if (event.draft.kind !== "event.create") throw new Error("Expected an event draft.");
  const eventId = event.draft.eventId;
  const confirming = api("POST", approvalPath(event), approvalDecision(event)).catch(() => undefined);
  await expect.poll(async () => (await api("GET", `/events/${eventId}`)).status).toBe(200);
  expect((await api("GET", `/agent-runs/${run.runId}`)).body.approvals[1].state).toBe("processing");
  const reopened = await crashAndReopen();
  await confirming;
  const repeated = await reopened("POST", approvalPath(event), approvalDecision(event));
  expect(repeated.body).toMatchObject({ state: "accepted", reference: eventId });
  const calendar = JSON.parse(await readFile(join(workspace, ".nexus", "calendar.json"), "utf8"));
  expect(calendar.events.filter((row: { id: string }) => row.id === eventId)).toHaveLength(1);
});

// DEC-113: agents also draft a change to an event they read in the run, and a weekly timetable slot.
const changePrompt = "Please move the lantern review and add a lantern workshop slot";
const london = (iso: string) => ({ dateTime: iso, timeZone: "Europe/London" });

async function setupChanges(faults: Record<string, string> = {}) {
  const setup = await configure(DRAFT_MODEL, { NEXUS_TEST_CLOCK: DRAFT_CLOCK, ...faults }, { notes: false, issues: false, calendar: true, timetable: true });
  const { api, providerId, input } = setup;
  expect((await api("POST", `/key-providers/${providerId}/models/test`, { modelId: DRAFT_MODEL })).status).toBe(200);
  const review = await api("POST", "/events", { title: "Lantern battery review", start: london("2026-12-03T15:00:00.000Z"), end: london("2026-12-03T15:30:00.000Z"), reminder: false });
  expect(review.status).toBe(201);
  const walk = await api("POST", "/events", { title: "Weekly lantern walk", start: london("2026-12-04T09:00:00.000Z"), end: london("2026-12-04T09:30:00.000Z"), repeatCount: 2 });
  expect(walk.status).toBe(201);
  const module = await api("POST", "/timetable/modules", { code: "LAN101", name: "Fictional lanterns", hue: "gold" });
  expect(module.status).toBe(201);
  const started = await api("POST", "/agent-runs", input(changePrompt));
  expect(started.status).toBe(202);
  await expect.poll(async () => (await api("GET", `/agent-runs/${started.body.runId}`)).body.status).toBe("succeeded");
  const run: { runId: string; conversationId: string; approvals: AgentApproval[]; tools: AgentToolReceipt[] } = (await api("GET", `/agent-runs/${started.body.runId}`)).body;
  return { api, run, reviewId: review.body.id as string, moduleId: module.body.id as string };
}

test("drafts a change to an event it read and a timetable slot, and applies each once (DEC-113)", async ({ page }, testInfo) => {
  const { api, run, reviewId, moduleId } = await setupChanges();
  const files = async () => Promise.all(["calendar.json", "timetable.json"].map(name => readFile(join(workspace, ".nexus", name), "utf8").catch(() => null)));
  // Each change repeated once stays one draft, and the repeat is told so.
  expect(run.approvals.map(item => item.draft.kind)).toEqual(["event.update", "timetable.create"]);
  const sent = agentRequests().at(-1)!.body.messages as Array<{ role: string; content: string }>;
  const results = sent.filter(message => message.role === "tool").map(message => JSON.parse(message.content));
  expect(results.filter((result: { message?: string }) => result.message?.startsWith("This change is already drafted"))).toHaveLength(2);
  expect(results).toContainEqual(expect.objectContaining({ draft: '"Lantern battery review": starts 2026-12-03 16:00, ends 2026-12-03 16:30' }));
  expect(results).toContainEqual(expect.objectContaining({ draft: 'A weekly slot, "Lantern workshop", on Thursdays from 14:00 to 16:00' }));
  // The repeating walk and a handle that no read issued are refused.
  expect(run.tools.filter(tool => tool.tool === "nexus.calendar.draft_change").map(tool => tool.status)).toEqual(["succeeded", "succeeded", "refused", "refused"]);
  const [move, slot] = run.approvals as [AgentApproval, AgentApproval];
  expect(move.draft).toMatchObject({ kind: "event.update", eventId: reviewId, baseRevision: 1,
    patch: { start: london("2026-12-03T16:00:00.000Z"), end: london("2026-12-03T16:30:00.000Z") } });
  expect(slot.draft).toMatchObject({ kind: "timetable.create", moduleCode: "LAN101",
    entry: { title: "Lantern workshop", kind: "workshop", owner: "me", weekday: 4, start: "14:00", end: "16:00", moduleId, location: "Fictional hall" } });
  const before = await files();
  const address = new URL(await launchUrl(svc!));
  address.pathname = `/c/${run.conversationId}`;
  await page.goto(address.toString());
  const change = page.getByRole("region", { name: "Event change" });
  const added = page.getByRole("region", { name: "Timetable slot draft" });
  await expect(change).toContainText("Lantern battery review");
  await expect(change).toContainText("3 December 2026, 15:00 (Europe/London) → 3 December 2026, 16:00 (Europe/London)");
  await expect(change).toContainText("3 December 2026, 15:30 (Europe/London) → 3 December 2026, 16:30 (Europe/London)");
  await expect(added).toContainText("Every Thursday, 14:00–16:00");
  await expect(added).toContainText("LAN101");
  await expect(added).toContainText("Fictional hall");
  await page.screenshot({ path: testInfo.outputPath("agent-change-drafts.png"), fullPage: true });
  // Nothing is written until a decision.
  expect(await files()).toEqual(before);
  await change.getByRole("button", { name: "Confirm change" }).click();
  await expect(change.getByRole("link", { name: "Open event" })).toBeVisible();
  expect((await api("GET", `/events/${reviewId}`)).body).toMatchObject({ revision: 2, title: "Lantern battery review", reminder: false,
    start: london("2026-12-03T16:00:00.000Z"), end: london("2026-12-03T16:30:00.000Z") });
  await added.getByRole("button", { name: "Add to timetable" }).click();
  await expect(added.getByRole("link", { name: "Open timetable" })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("agent-change-confirmed.png"), fullPage: true });
  // A repeated confirmation finds the same change and the same slot.
  for (const item of [move, slot]) expect((await api("POST", approvalPath(item), approvalDecision(item))).body.state).toBe("accepted");
  expect((await api("GET", `/events/${reviewId}`)).body.revision).toBe(2);
  const entries = (await api("GET", "/timetable")).body.entries.filter((entry: { title: string }) => entry.title === "Lantern workshop");
  expect(entries).toMatchObject([{ id: slot.draft.kind === "timetable.create" ? slot.draft.entryId : "", owner: "me", moduleId, weekday: 4 }]);
});

test("an event change is refused when the event was edited after the draft (DEC-113)", async () => {
  const { api, run, reviewId } = await setupChanges();
  const move = run.approvals[0]!;
  expect((await api("PATCH", `/events/${reviewId}`, { baseRevision: 1, patch: { title: "Lantern battery check" } })).status).toBe(200);
  expect((await api("POST", approvalPath(move), approvalDecision(move))).body.state).toBe("conflicted");
  expect((await api("GET", `/events/${reviewId}`)).body).toMatchObject({ revision: 2, title: "Lantern battery check", start: london("2026-12-03T15:00:00.000Z") });
});

test("resolves a crash after writing a confirmed event change by its revision (DEC-113)", async () => {
  const { api, run, reviewId } = await setupChanges({ NEXUS_FAULT_DELAY: "agent:after-event-commit:20000" });
  const move = run.approvals[0]!;
  const confirming = api("POST", approvalPath(move), approvalDecision(move)).catch(() => undefined);
  await expect.poll(async () => (await api("GET", `/events/${reviewId}`)).body.revision).toBe(2);
  expect((await api("GET", `/agent-runs/${run.runId}`)).body.approvals[0].state).toBe("processing");
  const reopened = await crashAndReopen();
  await confirming;
  expect((await reopened("POST", approvalPath(move), approvalDecision(move))).body).toMatchObject({ state: "accepted", reference: reviewId });
  expect((await reopened("GET", `/events/${reviewId}`)).body).toMatchObject({ revision: 2, start: london("2026-12-03T16:00:00.000Z") });
});

test("resolves a crash after writing a confirmed timetable slot by its reserved ID (DEC-113)", async () => {
  const { api, run } = await setupChanges({ NEXUS_FAULT_DELAY: "agent:after-timetable-commit:20000" });
  const slot = run.approvals[1]!;
  if (slot.draft.kind !== "timetable.create") throw new Error("Expected a timetable draft.");
  const entryId = slot.draft.entryId;
  const confirming = api("POST", approvalPath(slot), approvalDecision(slot)).catch(() => undefined);
  await expect.poll(async () => (await api("GET", "/timetable")).body.entries.some((entry: { id: string }) => entry.id === entryId)).toBe(true);
  expect((await api("GET", `/agent-runs/${run.runId}`)).body.approvals[1].state).toBe("processing");
  const reopened = await crashAndReopen();
  await confirming;
  expect((await reopened("POST", approvalPath(slot), approvalDecision(slot))).body).toMatchObject({ state: "accepted", reference: entryId });
  const file = JSON.parse(await readFile(join(workspace, ".nexus", "timetable.json"), "utf8"));
  expect(file.entries.filter((row: { id: string }) => row.id === entryId)).toHaveLength(1);
});

test("rejects changed targets, expired previews, wrong agents, digests and workspaces", async () => {
  const { api, draft } = await setupDrafts();
  const issue = (await draft("Please change the lantern status")).approvals[0]!;
  expect((await api("POST", approvalPath(issue), { ...approvalDecision(issue), agentId: `agent_${ulid()}` })).status).toBe(409);
  expect((await api("POST", approvalPath(issue), { ...approvalDecision(issue), digest: "f".repeat(64) })).status).toBe(409);
  const current = (await api("GET", "/issues/NEX-1")).body;
  expect((await api("PATCH", "/issues/NEX-1", { baseRevision: current.revision, patch: { title: "Renamed lantern issue" } })).status).toBe(200);
  expect(await api("POST", approvalPath(issue), approvalDecision(issue))).toMatchObject({ status: 200, body: { state: "conflicted" } });
  const event = (await draft(lanternPrompt)).approvals[1]!;
  const info = JSON.parse(await readFile(join(profile, "service.json"), "utf8"));
  const tick = await fetch(`http://127.0.0.1:${svc!.port}/api/v1/control/clock`, {
    method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${info.controlSecret}` },
    body: JSON.stringify({ now: "2026-12-02T08:11:00Z" }),
  });
  expect(tick.ok).toBe(true);
  expect((await api("POST", approvalPath(event), approvalDecision(event))).body.state).toBe("expired");
  const other = join(base, "other");
  await mkdir(other);
  expect((await api("POST", "/workspace/open", { path: other })).status).toBe(200);
  expect((await api("POST", approvalPath(event), approvalDecision(event))).status).toBe(404);
});

test("uses the Chat note-draft gesture and saves the exact Markdown only on creation", async ({ page }) => {
  const { draft } = await setupDrafts();
  const run = await draft("Please draft a lantern note");
  const target = join(workspace, "Lantern stock.md");
  await expect(readFile(target)).rejects.toMatchObject({ code: "ENOENT" });
  const address = new URL(await launchUrl(svc!));
  address.pathname = `/c/${run.conversationId}`;
  await page.goto(address.toString());
  await page.getByRole("button", { name: "Create note", exact: true }).click();
  await expect(page.getByRole("link", { name: "Open note" })).toBeVisible();
  expect(await readFile(target, "utf8")).toBe("# Lantern stock\n\nTwelve paper lanterns.\n");
});

test("Capabilities inspects an installed skill and revokes one write while an open run keeps reading", async ({ page }, testInfo) => {
  const { api, input, selected, providerId } = await configure("nexus-test-double-agent", { NEXUS_FAULT_DELAY: "agent:before-tool-receipt:3500" }, { notes: false, issues: true, calendar: false });
  expect((await api("POST", `/key-providers/${providerId}/models/test`, { modelId: "nexus-test-double-agent" })).status).toBe(200);
  const fields = input("Run capability dispatch");
  const ws = new URLSearchParams({ workspaceId: fields.workspaceId, workspaceRoot: fields.workspaceRoot });
  const endpoint = `/agents/${selected.id}/capabilities?${ws}`;
  const viewPath = `/capabilities?${ws}&agentId=${selected.id}`;
  expect((await api("POST", `/agents/${selected.id}/context/skills?workspaceId=${fields.workspaceId}`, {
    name: "Lantern inventory", content: "# Lantern inventory\n\nCount the paper lanterns before the meeting.",
  })).status).toBe(201);

  await page.goto(await launchUrl(svc!));
  await expect(page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Capabilities" })).toBeVisible();
  await page.locator("body").press("Control+k");
  const palette = page.getByRole("dialog", { name: "Search notes, issues and pages" });
  await palette.getByRole("combobox").fill("Capabilities");
  await palette.getByRole("option", { name: /Capabilities/ }).click();
  await expect(page.getByRole("heading", { name: "Capabilities", exact: true })).toBeVisible();
  await page.getByRole("searchbox", { name: "Search skills" }).fill("inventory");
  const skill = page.getByRole("button", { name: /Lantern inventory/ });
  await skill.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText(/Count the paper lanterns before/)).toBeVisible();
  await page.getByRole("switch", { name: "Enable Lantern inventory" }).click();
  await expect(page.getByRole("switch", { name: "Enable Lantern inventory" })).toBeChecked();
  await page.screenshot({ path: testInfo.outputPath("capabilities-skills-light.png") });

  await page.getByRole("button", { name: "Tools", exact: true }).click();
  const group = page.getByRole("button", { name: /Issues.*enabled/ });
  await group.click();
  const read = page.getByRole("switch", { name: "Enable read issues" });
  const write = page.getByRole("switch", { name: "Enable draft issue", exact: true });
  await expect(read).toBeChecked();
  await expect(write).toBeChecked();
  expect((await api("GET", viewPath)).body.revision).toBeNull();

  const run = await api("POST", "/agent-runs", fields);
  expect(run.status).toBe(202);
  await expect.poll(() => agentRequests().length).toBe(1);
  await write.click();
  await expect(write).not.toBeChecked();
  await expect(read).toBeChecked();
  expect((await api("PATCH", endpoint, { id: "nexus.issues.query", enabled: false, baseRevision: null })).body.error.code).toBe("REVISION_MISMATCH");
  const listed = (await api("GET", `/capabilities/tools/nexus.issues.draft?${ws}&agentId=${selected.id}`)).body;
  expect(listed).toMatchObject({ effect: "draft", enabled: false });
  const inspect = async (runId: string) => {
    await expect.poll(async () => (await api("GET", `/agent-runs/${runId}`)).body.status).toBe("succeeded");
    const result = (await api("GET", `/agent-runs/${runId}`)).body;
    expect(result.tools).toMatchObject([{ tool: "nexus.issues.query", status: "succeeded" }, { tool: "unavailable", status: "refused" }]);
    expect(result.approvals).toEqual([]);
  };
  await inspect(run.body.runId);
  const next = await api("POST", "/agent-runs", { ...input(fields.question), conversationId: run.body.conversationId });
  expect(next.status).toBe(202);
  await inspect(next.body.runId);
  expect(JSON.stringify(agentRequests().at(-1)?.body.tools)).not.toContain('"name":"draft_issue"');

  await page.getByRole("switch", { name: "Dark mode" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("button", { name: "Back to tools" })).toBeVisible();
  await expect(group).toBeHidden();
  expect(await page.locator(".capability-page").evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("capabilities-tools-dark-390.png") });
  await page.getByRole("button", { name: "Back to tools" }).click();
  await expect(group).toBeFocused();
  await group.click();
  expect((await api("PATCH", `/key-providers/${providerId}`, { enabled: false })).status).toBe(200);
  await expect(page.getByText(/AI is off for this agent/)).toBeVisible();
});
