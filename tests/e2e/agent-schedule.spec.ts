import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { startProviderDouble } from "../../tools/provider-double/server.mjs";
import { apiSession, launchUrl, startService, type Service } from "./support";

test("enable a check-in, run draft mode and pause it without changing the board", async ({ page }) => {
  const temp = resolve(".tmp");
  await mkdir(temp, { recursive: true });
  const base = await mkdtemp(join(temp, "mausbot-schedule-browser-"));
  const workspace = join(base, "workspace");
  const fixture = await startProviderDouble();
  let service: Service | undefined;
  try {
    service = await startService(join(base, "profile"), workspace, ["--port", "0", "--init-sample"], { NEXUS_VAULT_PROTECTION: "file" });
    const api = await apiSession(service);
    const modelId = "nexus-test-double-structured";
    const key = await api("POST", "/keys", {
      custom: { name: "Local fixture", baseUrl: fixture.baseUrl, model: modelId },
      key: "nexus-fake-e2e-key-5d1c8a",
    });
    expect(key.status).toBe(201);
    const workspaceId = (await api("GET", "/workspace")).body.workspace.workspaceId;
    expect((await api("POST", "/agents?workspaceId=" + workspaceId, {
      name: "Check-in agent", persona: "Look at fictional deadlines.",
      model: { providerId: key.body.providerId, modelId },
      scope: { notes: false, issues: true, calendar: false },
    })).status).toBe(201);
    const issueFile = join(workspace, ".nexus", "issues.json");
    const before = await readFile(issueFile);
    const url = new URL(await launchUrl(service));
    url.pathname = "/agents";
    await page.goto(url.href);
    await page.getByRole("button", { name: "Check Check-in agent" }).click();
    await page.getByText("Scheduled check-ins", { exact: true }).click();
    const form = page.getByRole("form", { name: "Check-in settings" });
    const toggle = form.getByRole("switch", { name: "Enable scheduled check-ins" });
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await toggle.click();
    await form.getByLabel("Action rule").selectOption("draft");
    await form.getByRole("button", { name: "Save settings" }).click();
    await expect(page.getByText("Check-ins enabled.")).toBeVisible();
    await expect(page.getByText("Next check-in", { exact: false })).toBeVisible();
    await form.getByRole("button", { name: "Run check-in now" }).click();
    await expect(page.getByRole("heading", { name: "Suggestions" })).toBeVisible();
    expect(await readFile(issueFile)).toEqual(before);
    expect((await api("GET", "/review/changes")).body.changes).toEqual([]);

    const captures = join(temp, "mb-agents-review");
    await mkdir(captures, { recursive: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await page.screenshot({ path: join(captures, "schedule-narrow.png"), animations: "disabled", fullPage: true });
    await toggle.click();
    await form.getByRole("button", { name: "Save settings" }).click();
    await expect(page.getByText("Check-ins are paused.")).toBeVisible();
  } finally {
    await service?.stop();
    await fixture.close();
    await rm(base, { recursive: true, force: true });
  }
});
