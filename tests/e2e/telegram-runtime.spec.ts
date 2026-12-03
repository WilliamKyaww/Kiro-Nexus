import { once } from "node:events";
import { mkdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { ulid } from "ulid";
import { startProviderDouble, type ProviderDouble } from "../../tools/provider-double/server.mjs";
import { apiSession, launchUrl, startService, tempDir, type Service } from "./support";
import { fictionalSender, fictionalToken, telegramDouble, telegramMessage, telegramTap } from "./telegram-fixture";

const now = "2026-12-02T08:00:00Z";
let base: string;
let profile: string;
let workspace: string;
let svc: Service | null;
let telegram: Awaited<ReturnType<typeof telegramDouble>>;
let provider: ProviderDouble | null;

async function start(at = now, sample = false, extra: Record<string, string> = {}) {
  svc = await startService(profile, workspace, sample ? ["--init-sample"] : [], { NEXUS_TEST_CLOCK: at, NEXUS_TELEGRAM_FIXTURE_ORIGIN: telegram.origin, NEXUS_VAULT_PROTECTION: "file", ...extra });
  const api = await apiSession(svc);
  const { workspaceId, root } = (await api("GET", "/workspace")).body.workspace;
  const query = new URLSearchParams({ workspaceId, workspaceRoot: root });
  const view = async () => (await api("GET", `/connections?${query}`)).body;
  return { api, view, workspaceId, query };
}

async function setup(extra: Record<string, string> = {}, withModel = false) {
  base = await tempDir("nexus-telegram-runs-");
  profile = join(base, "profile"); workspace = join(base, "workspace");
  telegram = await telegramDouble();
  const current = await start(now, true, extra);
  const { api, view, workspaceId, query } = current;
  let model = null;
  if (withModel) {
    provider = await startProviderDouble();
    const modelId = "nexus-test-double-agent";
    const saved = await api("POST", "/keys", { custom: { name: "Fictional brief model", baseUrl: provider.baseUrl, model: modelId }, key: "nexus-fake-telegram-model" });
    model = { providerId: saved.body.providerId, modelId };
    expect((await api("POST", `/key-providers/${model.providerId}/models/test`, { modelId })).status).toBe(200);
  }
  const { body: agent } = await api("POST", `/agents?workspaceId=${workspaceId}`, { name: "Fictional lantern assistant", persona: "", model,
    scope: { notes: false, issues: true, calendar: false } });
  const { body: connection } = await api("POST", `/connections?${query}`, { token: fictionalToken, agentId: agent.id });
  const path = `/connections/${connection.id}`;
  await expect.poll(async () => (await view()).connection.status).toBe("ready");
  const { body: pair } = await api("POST", `${path}/pair?${query}`);
  telegram.updates.push(telegramMessage(1, `/start ${new URL(pair.url).searchParams.get("start")}`, now));
  await expect.poll(async () => (await view()).connection.candidate?.chatId).toBe(String(fictionalSender));
  const candidate = (await view()).connection.candidate;
  expect((await api("POST", `${path}/confirm?${query}`, { generation: candidate.generation })).status).toBe(200);
  expect((await api("PATCH", `${path}?${query}`, { preferences: { replies: true, reminders: true, briefs: true, progress: false } })).status).toBe(200);
  return { ...current, path, agent };
}

async function tick(at: string) {
  const info = JSON.parse(await readFile(join(profile, "service.json"), "utf8"));
  const response = await fetch(`http://127.0.0.1:${svc!.port}/api/v1/control/clock`, { method: "POST",
    headers: { authorization: `Bearer ${info.controlSecret}`, "content-type": "application/json" }, body: JSON.stringify({ now: at }) });
  expect(response.ok).toBe(true);
}

async function crash() {
  const exited = once(svc!.child, "exit");
  svc!.child.kill("SIGKILL");
  await exited; svc = null;
}

test.afterEach(async () => {
  if (svc?.child.exitCode === null && svc.child.signalCode === null) await svc.stop();
  svc = null;
  await telegram?.close();
  await provider?.close(); provider = null;
  if (base) await rm(base, { recursive: true, force: true });
});

test("recovers a received private message and confirms tomorrow at 15:00 once", async ({ page }, testInfo) => {
  const { path } = await setup({ NEXUS_FAULT_DELAY: "telegram:after-receipt:20000" });
  telegram.updates.push(telegramMessage(2, "Remind me tomorrow at 3 pm to count the green lanterns", now),
    telegramMessage(3, "Remind me tomorrow at 3 pm to check the red lanterns", now, { user: 9999 }));
  const file = join(profile, "agent-runtime.sqlite");
  await expect.poll(async () => (await readFile(file)).includes("count the green lanterns")).toBe(true);
  expect(telegram.sent).toHaveLength(0);
  await crash();
  const { api, view, query } = await start();
  await expect.poll(() => telegram.sent.length).toBe(1);
  expect(telegram.sent[0]).toMatchObject({ chat_id: String(fictionalSender), text: expect.stringContaining("3 December 2026, 15:00 (Europe/London)") });
  expect(JSON.stringify(telegram.sent)).not.toContain("red lanterns");
  const message = telegram.sent[0] as { reply_markup: { inline_keyboard: [[{ callback_data: string }]] } };
  const button = message.reply_markup.inline_keyboard[0][0].callback_data;
  telegram.updates.push(telegramTap(4, button, 9999), telegramTap(5, button), telegramTap(6, button));
  await expect.poll(async () => (await api("GET", `/agent-jobs?${query}`)).body.jobs.length).toBe(1);
  await expect.poll(() => telegram.sent.length).toBe(2);
  const job = (await api("GET", `/agent-jobs?${query}`)).body.jobs[0].job;
  expect(job).toMatchObject({ destination: "telegram", recurrence: { type: "once", date: "2026-12-03" }, time: "15:00", prompt: "count the green lanterns" });
  const received = (await view()).deliveries.find((item: { conversationId: string | null }) => item.conversationId);
  const transcript = await api("GET", `/conversations/${received.conversationId}`);
  expect(transcript.body.messages).toMatchObject([{ origin: "telegram" }, { origin: "telegram", text: expect.stringContaining("15:00") }]);
  const address = new URL(await launchUrl(svc!)); address.pathname = "/messaging";
  await page.goto(address.toString());
  await expect(page.getByRole("region", { name: "Telegram deliveries" })).toContainText("Reminder confirmation · Delivered");
  await page.screenshot({ path: testInfo.outputPath("telegram-reminder-delivery.png") });
  await tick("2026-12-03T15:00:00Z");
  await expect.poll(() => telegram.sent.length).toBe(3);
  expect(telegram.sent[2]).toMatchObject({ chat_id: String(fictionalSender), text: "Reminder: count the green lanterns" });
  telegram.updates.push(telegramMessage(7, "Message another person about lanterns", "2026-12-03T15:00:00Z"));
  await expect.poll(() => telegram.sent.length).toBe(4);
  expect(telegram.sent[3]?.text).toContain("Open Nexus to review a message for another recipient");
  expect((await api("GET", "/conversations")).body.conversations).toHaveLength(1);
  expect((await api("DELETE", `${path}?${query}`)).status).toBe(200);
});

test("brief delivery retries 429 and keeps lost provider outcomes quiet across restart", async ({ page }, testInfo) => {
  const { api, view, query, agent, path } = await setup({}, true);
  const address = new URL(await launchUrl(svc!)); address.pathname = "/agents";
  await page.goto(address.toString());
  await page.getByRole("link", { name: "Schedule a morning brief for Fictional lantern assistant" }).click();
  const editor = page.getByRole("region", { name: "Morning brief editor" });
  await expect(editor.getByRole("combobox", { name: "Workspace agent" })).toHaveValue(agent.id);
  await editor.getByLabel("Local time").fill("08:01");
  await editor.getByLabel("Destination").selectOption("telegram");
  await editor.getByRole("button", { name: "Preview schedule" }).click();
  const preview = page.getByRole("region", { name: "Schedule preview" });
  await expect(preview).toContainText("Paired Telegram chat · Europe/London");
  await expect(preview).toContainText("can read issues");
  await preview.getByRole("button", { name: "Save and enable" }).click();
  await expect(editor).toBeHidden();
  const job = (await api("GET", `/agent-jobs?${query}`)).body.jobs[0].job;
  const runs = () => provider!.requests.filter(request => request.body.max_tokens === 1500);
  telegram.settings.send = "rate";
  await tick("2026-12-02T08:01:00Z");
  await expect.poll(() => telegram.calls.filter(call => call.method === "sendMessage").length).toBe(1);
  expect(telegram.sent).toHaveLength(0);
  telegram.settings.send = "lost";
  await tick("2026-12-02T08:01:02Z");
  await expect.poll(async () => (await view()).deliveries[0]?.status).toBe("outcome_unknown");
  expect(telegram.sent).toHaveLength(1);
  expect(telegram.sent[0]?.text).toContain("Your morning brief is ready");
  expect(telegram.sent[0]?.text).not.toContain("NEX-1");
  const delivery = (await view()).deliveries[0];
  expect(runs()).toHaveLength(2);
  expect((await api("POST", `${path}/deliveries/${delivery.id}/retry?${query}`, {})).status).toBe(409);
  await svc!.stop(); svc = null;
  telegram.settings.send = "ok";
  const restarted = await start("2026-12-02T08:01:04Z");
  await expect.poll(async () => (await restarted.view()).connection.status).toBe("ready");
  expect((await restarted.view()).deliveries[0].status).toBe("outcome_unknown");
  expect(telegram.sent).toHaveLength(1);
  expect((await restarted.api("POST", `${path}/deliveries/${delivery.id}/retry?${query}`, { confirmUnknown: true })).status).toBe(200);
  await expect.poll(async () => (await restarted.view()).deliveries[0]?.status).toBe("delivered");
  expect(telegram.sent).toHaveLength(2);
  expect(runs()).toHaveLength(2);
  expect((await restarted.api("GET", `/artifacts?${query}&jobId=${job.id}`)).body.entries).toHaveLength(1);
  const notifications = new URL(await launchUrl(svc!)); notifications.pathname = "/notifications";
  await page.goto(notifications.toString());
  const brief = page.getByTestId("agent-notification").filter({ hasText: "Morning brief is ready" });
  await expect(brief).toContainText("Telegram · Delivered");
  await brief.getByRole("link", { name: "Morning brief is ready" }).click();
  await expect(page).toHaveURL(new RegExp(`/c/${delivery.conversationId}$`));
  await page.getByText("Run details", { exact: true }).click();
  const report = page.getByRole("list", { name: "Artefacts from this run" }).getByRole("link", { name: "Morning brief" });
  await report.click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByLabel("Markdown preview")).toContainText("NEX-1");
  await page.getByLabel("Markdown preview").scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("pilot-telegram-brief-390.png") });
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download", exact: true }).click();
  expect((await download).suggestedFilename()).toBe("Morning brief.md");
});

test("disconnected or switched workspaces stop pending Telegram delivery", async () => {
  const { api, query, view, path } = await setup();
  telegram.settings.send = "rate";
  telegram.updates.push(telegramMessage(2, "Remind me tomorrow at 3 pm", now));
  await expect.poll(() => telegram.calls.filter(call => call.method === "sendMessage").length).toBe(1);
  const other = join(base, "other");
  await mkdir(other);
  expect((await api("POST", "/workspace/open", { path: other })).status).toBe(200);
  await tick("2026-12-02T08:00:10Z");
  expect(telegram.sent).toHaveLength(0);
  expect((await api("POST", "/workspace/open", { path: workspace })).status).toBe(200);
  await expect.poll(async () => (await view()).connection.status).toBe("ready");
  expect((await api("DELETE", `${path}?${query}`)).status).toBe(200);
  telegram.settings.send = "ok";
  await tick("2026-12-02T08:01:00Z");
  expect(telegram.sent).toHaveLength(0);
  expect((await view()).deliveries).toHaveLength(0);
});
