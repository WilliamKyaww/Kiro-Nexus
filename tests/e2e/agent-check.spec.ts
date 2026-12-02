import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { startProviderDouble } from "../../tools/provider-double/server.mjs";
import { apiSession, launchUrl, startService, type Service } from "./support";

test("run a scoped check and open its issue citation", async ({ page }) => {
  const temp = resolve(".tmp");
  await mkdir(temp, { recursive: true });
  const base = await mkdtemp(join(temp, "mausbot-check-browser-"));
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
    const created = await api("POST", "/agents?workspaceId=" + workspaceId, {
      name: "Board scout", persona: "Read only the fictional board.",
      model: { providerId: key.body.providerId, modelId },
      scope: { notes: false, issues: true, calendar: false },
    });
    expect(created.status).toBe(201);
    const issueFile = join(workspace, ".nexus", "issues.json");
    const issuesBefore = await readFile(issueFile);
    const url = new URL(await launchUrl(service));
    url.pathname = "/agents";
    await page.goto(url.href);
    await page.getByRole("button", { name: "Check Board scout" }).click();
    const check = page.getByRole("region", { name: "Check for Board scout" });
    await expect(check.getByText("Running sends excerpts", { exact: false })).toContainText("Issues");
    await check.getByRole("button", { name: "Run check" }).click();
    await expect(check.getByText("(test fixture)", { exact: false })).toBeVisible();
    expect(await readFile(issueFile)).toEqual(issuesBefore);
    const citation = check.getByRole("link", { name: /^NEX-\d+ ·/ });
    await expect(citation).toBeVisible();
    const captures = join(temp, "mb-agents-review");
    await mkdir(captures, { recursive: true });
    await page.screenshot({ path: join(captures, "check-desktop.png") });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await page.screenshot({ path: join(captures, "check-narrow.png"), animations: "disabled" });
    await citation.click();
    await expect(page).toHaveURL(/\/issues\/NEX-\d+$/);
  } finally {
    await service?.stop();
    await fixture.close();
    await rm(base, { recursive: true, force: true });
  }
});
