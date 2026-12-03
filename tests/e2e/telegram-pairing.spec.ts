import { copyFile, mkdir, readFile, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, test } from "@playwright/test";
import { apiSession, launchUrl, startService, tempDir, type Service } from "./support";
import { botUsername, fictionalSender, fictionalToken, telegramDouble, telegramMessage } from "./telegram-fixture";

const initial = "2026-12-02T08:00:00Z";
let root: string;
let profile: string;
let workspace: string;
let svc: Service | null;
let double: Awaited<ReturnType<typeof telegramDouble>>;

async function connect(start = initial, sample = false, sessionOnly = false) {
  svc = await startService(profile, workspace, sample ? ["--init-sample"] : [], { NEXUS_TEST_CLOCK: start, NEXUS_TELEGRAM_FIXTURE_ORIGIN: double.origin,
    ...(sessionOnly ? { NEXUS_CONNECTOR_SESSION_ONLY: "1" } : {}) });
  const api = await apiSession(svc);
  const { workspaceId, root: workspaceRoot } = (await api("GET", "/workspace")).body.workspace;
  const query = new URLSearchParams({ workspaceId, workspaceRoot });
  const endpoint = `/connections?${query}`;
  const view = async () => (await api("GET", endpoint)).body.connection;
  const at = (id: string, action = "") => `/connections/${id}${action}?${query}`;
  return { api, view, endpoint, at, workspaceId };
}

async function setup(sessionOnly = false) {
  root = await tempDir("nexus-telegram-");
  profile = join(root, "profile");
  workspace = join(root, "workspace");
  double = await telegramDouble();
  const current = await connect(initial, true, sessionOnly);
  const agent = await current.api("POST", `/agents?workspaceId=${current.workspaceId}`, { name: "Fictional Telegram agent", persona: "", model: null,
    scope: { notes: false, issues: false, calendar: false } });
  expect(agent.status).toBe(201);
  return { ...current, agentId: agent.body.id as string, newBot: () => current.api("POST", current.endpoint, { token: fictionalToken, agentId: agent.body.id }) };
}

async function tick(now: string) {
  const info = JSON.parse(await readFile(join(profile, "service.json"), "utf8"));
  const response = await fetch(`http://127.0.0.1:${svc!.port}/api/v1/control/clock`, { method: "POST",
    headers: { authorization: `Bearer ${info.controlSecret}`, "content-type": "application/json" }, body: JSON.stringify({ now }) });
  expect(response.ok).toBe(true);
}

async function scans(directory: string): Promise<boolean> {
  for (const file of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, file.name);
    if (file.isDirectory() ? await scans(path) : file.isFile() && (await readFile(path)).includes(fictionalToken)) return true;
  }
  return false;
}

test.afterEach(async () => {
  await svc?.stop(); svc = null;
  await double?.close();
  if (root) await rm(root, { recursive: true, force: true });
});

test("connects and pairs one verified private chat, keeps the credential isolated, and persists the binding", async ({ page }, testInfo) => {
  const { api, view, at, agentId, workspaceId } = await setup();
  const address = new URL(await launchUrl(svc!));
  address.pathname = "/messaging";
  await page.goto(address.toString());
  await page.getByRole("combobox", { name: "Workspace agent" }).selectOption(agentId);
  await page.getByLabel("Bot token").fill(fictionalToken);
  await page.getByRole("button", { name: "Connect bot" }).click();
  await expect(page.getByText(`@${botUsername}`)).toBeVisible();
  await expect.poll(async () => (await view())?.status).toBe("ready");
  const record = await view();
  expect(record.credential).toBe("os-protected");
  expect(double.calls.map(item => item.method)).toEqual(expect.arrayContaining(["getMe", "getWebhookInfo", "getUpdates"]));
  await page.getByRole("button", { name: "Create pairing link" }).click();
  const link = page.getByRole("link", { name: "Open private chat in Telegram" });
  await expect(link).toBeVisible();
  const nonce = new URL((await link.getAttribute("href"))!).searchParams.get("start")!;
  double.updates.push(telegramMessage(1, `/start ${nonce}`, initial, { group: true }), telegramMessage(2, `/start ${nonce}`, initial, { bot: true }),
    telegramMessage(3, `/start ${nonce}`, initial, { forwarded: true }), telegramMessage(4, `/start ${nonce}`, initial),
    telegramMessage(4, `/start ${nonce}`, initial), telegramMessage(5, `/start ${nonce}`, initial, { user: 45678 }));
  await expect(page.getByText(`Private chat ${fictionalSender}`)).toBeVisible();
  await page.getByRole("button", { name: "Confirm private chat" }).click();
  await expect.poll(async () => (await view())?.peer?.chatId).toBe(String(fictionalSender));
  await page.getByRole("switch", { name: "Morning briefs" }).click();
  await expect(page.getByRole("switch", { name: "Morning briefs" })).toBeChecked();
  await page.screenshot({ path: testInfo.outputPath("telegram-paired.png") });
  const paired = await view();
  expect(JSON.stringify(paired)).not.toContain(fictionalToken);
  expect(JSON.stringify(await api("GET", "/keys"))).not.toContain(fictionalToken);
  expect(JSON.stringify(await api("POST", "/keys/export", { format: "json" }))).not.toContain(fictionalToken);
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(fictionalToken);
  expect(await scans(profile)).toBe(false);
  expect(await scans(workspace)).toBe(false);
  const copied = join(root, "copied");
  await mkdir(join(copied, ".nexus"), { recursive: true });
  await copyFile(join(workspace, ".nexus", "workspace.json"), join(copied, ".nexus", "workspace.json"));
  expect((await api("POST", "/workspace/open", { path: copied })).status).toBe(200);
  expect((await api("GET", `/connections?${new URLSearchParams({ workspaceId, workspaceRoot: copied })}`)).body.connection).toBeNull();
  expect((await api("POST", at(record.id, "/confirm"), { generation: paired.peer.generation })).status).toBe(409);
  await svc!.stop(); svc = null;
  const db = new DatabaseSync(join(profile, "agent-runtime.sqlite"), { readOnly: true });
  try {
    expect(db.prepare("SELECT disposition FROM inbox ORDER BY externalId").all().map(row => row.disposition)).toEqual(["ignored", "ignored", "ignored", "pairing", "ignored"]);
    expect(db.prepare("SELECT value FROM peer_bindings").all()).toHaveLength(1);
  } finally { db.close(); }
  const reopened = await connect();
  expect((await reopened.view()).peer.chatId).toBe(String(fictionalSender));
  expect((await reopened.view()).preferences.briefs).toBe(true);
  await expect.poll(async () => (await reopened.view()).status).toBe("ready");
  expect((await reopened.api("DELETE", reopened.at(record.id))).status).toBe(200);
  expect(await reopened.view()).toBeNull();
  const vault = JSON.parse(await readFile(join(profile, "connection-secrets", "keys.vault.json"), "utf8"));
  expect(vault.keys).toEqual({});
});

test("refuses expired, bot and second-sender pairing, and explains webhook, polling and token errors", async () => {
  const { api, view, at, newBot } = await setup(true);
  double.settings.refused = true;
  const refused = await newBot();
  expect(refused.status).toBe(400);
  expect(JSON.stringify(refused.body)).not.toContain(fictionalToken);
  double.settings.refused = false;
  double.settings.webhook = true;
  const { body: connected } = await newBot();
  expect(connected.status).toBe("webhook-conflict");
  expect(double.calls.filter(call => call.method === "getUpdates")).toHaveLength(0);
  double.settings.webhook = false;
  double.settings.conflict = true;
  await api("PATCH", at(connected.id), { paused: false });
  await expect.poll(async () => (await view()).status).toBe("poller-conflict");
  double.settings.conflict = false;
  await api("PATCH", at(connected.id), { paused: false });
  await expect.poll(async () => (await view()).status).toBe("ready");
  const pair = (await api("POST", at(connected.id, "/pair"))).body;
  const nonce = new URL(pair.url).searchParams.get("start");
  await tick("2026-12-02T08:06:00Z");
  double.updates.push(telegramMessage(10, `/start ${nonce}`, "2026-12-02T08:06:00Z"));
  await expect.poll(() => double.calls.some(call => call.method === "getUpdates" && call.body.offset === 11)).toBe(true);
  expect((await view()).candidate).toBeNull();
  expect((await api("POST", at(connected.id, "/confirm"), { generation: `peer_${"1".repeat(26)}` })).status).toBe(409);
  await api("PATCH", at(connected.id), { paused: true });
  expect((await view()).status).toBe("paused");
  expect(await scans(profile)).toBe(false);
  await svc!.stop(); svc = null;
  const reopened = await connect("2026-12-02T08:06:00Z", false, true);
  expect((await reopened.view()).credential).toBe("missing");
  expect((await reopened.api("POST", reopened.at(connected.id, "/reconnect"), { token: fictionalToken })).body.credential).toBe("session");
});
