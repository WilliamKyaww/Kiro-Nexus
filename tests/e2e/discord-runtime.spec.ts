import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, test } from "@playwright/test";
import { startProviderDouble } from "../../tools/provider-double/server.mjs";
import { discordBot, discordDm, discordDouble, discordGroup, discordToken, discordUser } from "./discord-fixture";
import { apiSession, launchUrl, startService, tempDir, type Service } from "./support";
import { fictionalToken, telegramDouble } from "./telegram-fixture";

const initial = "2026-12-03T08:00:00Z";

test("pairs a Discord DM, resumes one session, and delivers a later brief to the bound chat", async ({ page }, testInfo) => {
  const base = await tempDir("nexus-discord-fixture-");
  const profile = join(base, "profile");
  const workspace = join(base, "workspace");
  const discord = await discordDouble();
  const telegram = await telegramDouble();
  const model = await startProviderDouble();
  let service: Service | null = null;
  const env = { NEXUS_TEST_CLOCK: initial, NEXUS_VAULT_PROTECTION: "file", NEXUS_DISCORD_FIXTURE_ORIGIN: discord.origin, NEXUS_TELEGRAM_FIXTURE_ORIGIN: telegram.origin };
  try {
    service = await startService(profile, workspace, ["--init-sample"], env);
    const api = await apiSession(service);
    const { workspaceId, root } = (await api("GET", "/workspace")).body.workspace;
    const ws = new URLSearchParams({ workspaceId, workspaceRoot: root }).toString();
    const query = `${ws}&platform=discord`;
    const status = async () => (await api("GET", `/connections?${query}`)).body;
    const requests = () => model.requests.filter(item => item.body.max_tokens === 1500);
    const modelId = "nexus-test-double-agent";
    const key = await api("POST", "/keys", { custom: { name: "Fictional Discord model", baseUrl: model.baseUrl, model: modelId }, key: "nexus-fake-discord-model" });
    const providerId = key.body.providerId;
    expect((await api("POST", `/key-providers/${providerId}/models/test`, { modelId })).status).toBe(200);
    const { body: agent } = await api("POST", `/agents?workspaceId=${workspaceId}`, { name: "Fictional lantern agent", persona: "",
      model: { providerId, modelId }, scope: { notes: false, issues: true, calendar: false } });
    const other = await api("POST", `/connections?${ws}`, { token: fictionalToken, agentId: agent.id });
    expect(other.status).toBe(201);

    const address = new URL(await launchUrl(service)); address.pathname = "/messaging";
    await page.goto(address.toString());
    await page.getByRole("button", { name: "Discord", exact: true }).click();
    const panel = page.getByRole("region", { name: "Discord", exact: true });
    await panel.getByRole("combobox", { name: "Workspace agent" }).selectOption(agent.id);
    await panel.getByLabel("Bot token").fill(discordToken);
    await panel.getByRole("button", { name: "Connect bot" }).click();
    await expect.poll(async () => (await status()).connection?.status).toBe("ready");
    await expect(panel.getByRole("link", { name: "Install in a private Discord server" })).toHaveAttribute("href", /scope=bot&permissions=0/);
    expect(discord.gateway).toEqual([{ op: 2, intents: 4096 }]);
    const connection = (await status()).connection;
    expect(connection.id).not.toBe(other.body.id);
    await panel.getByRole("button", { name: "Create pairing command" }).click();
    const field = panel.getByRole("textbox", { name: "Discord pairing command" });
    await expect(field).toBeVisible();
    const command = await field.inputValue();
    discord.message(command, initial, { guild: true });
    discord.message(command, initial, { channel: discordGroup });
    discord.message(command, initial, { user: discordBot, bot: true });
    await expect.poll(() => discord.calls.some(call => call.path.endsWith(discordGroup))).toBe(true);
    expect((await status()).connection.candidate).toBeNull();
    discord.message(command, initial);
    await expect(panel.getByText(`Private chat ${discordDm}`)).toBeVisible();
    await panel.getByRole("button", { name: "Confirm private chat" }).click();
    await expect.poll(async () => (await status()).connection.peer?.senderId).toBe(discordUser);
    await panel.getByRole("switch", { name: "Morning briefs" }).click();
    await expect(panel.getByRole("switch", { name: "Morning briefs" })).toBeChecked();
    await panel.getByRole("switch", { name: "Personal reminders" }).click();
    await expect(panel.getByRole("switch", { name: "Personal reminders" })).toBeChecked();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator(".sidebar")).toBeHidden();
    expect(await panel.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath("discord-messaging-390.png") });
    await page.setViewportSize({ width: 1360, height: 900 });

    const privateMessage = "Hello from the fictional lantern workshop";
    discord.message("Fictional second guild", initial, { guild: true });
    discord.message("Fictional second sender", initial, { user: "200000000000000002" });
    const incoming = discord.message(privateMessage, initial);
    await expect.poll(() => discord.sent.length).toBe(1);
    expect(discord.sent[0]).toMatchObject({ channel: discordDm, body: { content: "Fixture reply.", allowed_mentions: { parse: [] } } });
    expect(requests()).toHaveLength(1);
    expect(JSON.stringify(requests())).not.toMatch(/second guild|second sender/);
    expect(requests()[0]?.body.tools).toBeUndefined();
    const receipt = (await status()).deliveries[0];
    expect((await api("GET", `/conversations/${receipt.conversationId}`)).body.messages).toMatchObject([{ origin: "discord", text: privateMessage }, { origin: "discord" }]);

    await page.getByRole("link", { name: "Agents", exact: true }).click();
    await page.getByRole("link", { name: "Schedule a morning brief for Fictional lantern agent" }).click();
    const editor = page.getByRole("region", { name: "Morning brief editor" });
    await editor.getByLabel("Local time").fill("08:20");
    await editor.getByLabel("Destination").selectOption("discord");
    await editor.getByRole("button", { name: "Preview schedule" }).click();
    const preview = page.getByRole("region", { name: "Schedule preview" });
    await expect(preview).toContainText("Paired Discord chat · Europe/London");
    await preview.getByRole("button", { name: "Save and enable" }).click();
    await expect(editor).toBeHidden();
    const job = (await api("GET", `/agent-jobs?${ws}`)).body.jobs[0].job;
    discord.settings.gatewayDown = true;
    discord.reconnect();
    await expect.poll(async () => (await status()).connection.status).toBe("offline");
    const info = JSON.parse(await readFile(join(profile, "service.json"), "utf8"));
    const clock = await fetch(`http://127.0.0.1:${info.port}/api/v1/control/clock`, { method: "POST",
      headers: { authorization: `Bearer ${info.controlSecret}`, "content-type": "application/json" }, body: JSON.stringify({ now: "2026-12-03T08:20:00Z" }) });
    expect(clock.ok).toBe(true);
    await expect.poll(async () => (await api("GET", `/agent-jobs/${job.id}/runs?${ws}`)).body.entries[0]?.status).toBe("succeeded");
    expect(discord.sent).toHaveLength(1);
    discord.message(privateMessage, initial, { id: incoming, offline: true });
    discord.settings.gatewayDown = false;
    await expect.poll(() => discord.gateway.find(item => item.op === 6)).toMatchObject({ session: "fictional_session", sequence: expect.any(Number) });
    await expect.poll(async () => (await status()).connection.status).toBe("ready");
    await expect.poll(() => discord.sent.length).toBe(2);
    expect(discord.sent[1]).toMatchObject({ channel: discordDm, body: { content: expect.stringContaining("Your morning brief is ready in Nexus") } });
    expect(discord.sent[1]?.body.content).not.toContain("NEX-1");
    expect((await api("GET", `/artifacts?${ws}&jobId=${job.id}`)).body.entries).toHaveLength(1);

    discord.settings.dmBlocked = true;
    discord.message("Another fictional greeting", "2026-12-03T08:20:00Z");
    await expect.poll(async () => (await status()).deliveries[0]?.status).toBe("failed");
    const failed = (await status()).deliveries[0];
    expect((await api("GET", `/agent-runs/${failed.runId}`)).body.status).toBe("succeeded");
    expect(requests()).toHaveLength(4);
    expect(discord.sent).toHaveLength(2);
    expect((await api("GET", `/connections?${ws}`)).body.connection.id).toBe(other.body.id);
    await service.stop(); service = null;
    {
      using db = new DatabaseSync(join(profile, "agent-runtime.sqlite"), { readOnly: true });
      expect(db.prepare("SELECT externalId FROM inbox WHERE connectionId = ? AND externalId = ?").all(connection.id, incoming)).toHaveLength(1);
      expect(db.prepare("SELECT providerId FROM telegram_outbox WHERE connectionId = ? AND status = 'delivered' ORDER BY rowid").all(connection.id))
        .toMatchObject(discord.sent.map(message => ({ providerId: message.id })));
      expect(db.prepare("SELECT COUNT(*) AS count FROM discord_gateway WHERE connectionId = ?").get(connection.id)?.count).toBe(1);
    }

    discord.settings.dmBlocked = false;
    const afterRestart = "2026-12-03T08:20:10Z";
    discord.message("Remind me tomorrow at 3 pm to count the fictional lanterns", afterRestart, { offline: true });
    service = await startService(profile, workspace, [], { ...env, NEXUS_TEST_CLOCK: afterRestart });
    const reopened = await apiSession(service);
    const endpoint = `/connections?${query}`;
    await expect.poll(async () => (await reopened("GET", endpoint)).body.connection?.status).toBe("ready");
    await expect.poll(() => discord.gateway.map(frame => frame.op)).toEqual([2, 6, 6]);
    await expect.poll(() => discord.sent[2]?.body.content).toContain("4 December 2026, 15:00 (Europe/London)");
    const confirm = String(discord.sent[2]?.body.content).match(/!nexus confirm tdr_[0-9A-Z]{26}/)?.[0];
    expect(confirm).toBeDefined();
    discord.message(confirm!, afterRestart);
    discord.message(confirm!, afterRestart);
    await expect.poll(() => discord.sent[3]?.body.content).toContain("Reminder saved");
    expect((await reopened("GET", `/agent-jobs?${ws}`)).body.jobs.filter((item: { job: { kind: string; destination: string } }) =>
      item.job.kind === "reminder" && item.job.destination === "discord")).toHaveLength(1);
    expect(discord.sent).toHaveLength(4);
    expect(requests()).toHaveLength(4);
    expect((await reopened("DELETE", `/connections/${connection.id}?${query}`)).status).toBe(200);
    expect((await reopened("GET", endpoint)).body.connection).toBeNull();
    expect((await reopened("GET", `/connections?${ws}`)).body.connection.id).toBe(other.body.id);
  } finally {
    await service?.stop();
    await discord.close(); await telegram.close(); await model.close();
    await rm(base, { recursive: true, force: true });
  }
});
