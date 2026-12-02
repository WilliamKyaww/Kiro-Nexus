import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { startProviderDouble } from "../../tools/provider-double/server.mjs";
import { apiSession, launchUrl, startService, type Service } from "./support";

test("open a draft for review, reject it, then accept a fresh change", async ({ page }) => {
  const temp = resolve(".tmp");
  await mkdir(temp, { recursive: true });
  const base = await mkdtemp(join(temp, "mausbot-review-browser-"));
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
    const query = "?workspaceId=" + workspaceId;
    const agent = await api("POST", "/agents" + query, {
      name: "Review agent", persona: "Check fictional commitments.",
      model: { providerId: key.body.providerId, modelId },
      scope: { notes: false, issues: true, calendar: false },
    });
    expect(agent.status).toBe(201);
    const schedule = "/agents/" + agent.body.id + "/schedule" + query;
    expect((await api("PUT", schedule, { enabled: false, intervalMinutes: 60, rule: "draft", baseRevision: null })).status).toBe(200);

    const url = new URL(await launchUrl(service));
    url.pathname = "/agents";
    await page.goto(url.href);
    const run = async () => {
      await page.getByRole("button", { name: "Check Review agent" }).click();
      await page.getByText("Scheduled check-ins", { exact: true }).click();
      await page.getByRole("button", { name: "Run check-in now" }).click();
      await expect(page.getByRole("button", { name: "Open for review" })).toBeEnabled();
      await expect.poll(async () => (await api("GET", schedule)).body.last.status).toBe("finished");
      return (await api("GET", schedule)).body.last.result.suggestions[0].statusChange as { key: string; before: string; after: string };
    };
    const issueFile = join(workspace, ".nexus", "issues.json");
    const original = await readFile(issueFile);
    const first = await run();
    expect(await readFile(issueFile)).toEqual(original);
    expect((await api("GET", "/review/changes")).body.changes).toEqual([]);

    const bar = page.getByRole("region", { name: "Changes awaiting review" });
    const open = async (issue: string) => {
      await page.getByRole("button", { name: "Open for review" }).click();
      await expect(page).toHaveURL(new RegExp("/issues/" + issue + "\\?change=chg_"));
      await expect(bar.getByText("Pending", { exact: true })).toBeVisible();
      await expect(bar.getByText("Review agent · Check-in")).toBeVisible();
    };
    await open(first.key);
    expect((await api("GET", "/issues/" + first.key)).body.status).toBe(first.after);
    const captures = join(temp, "mb-agents-review");
    await mkdir(captures, { recursive: true });
    await page.screenshot({ path: join(captures, "review-desktop.png"), animations: "disabled" });
    await bar.getByRole("button", { name: "Reject", exact: true }).click();
    await expect.poll(async () => (await api("GET", "/issues/" + first.key)).body.status).toBe(first.before);
    await expect(bar.getByText("Pending", { exact: true })).toHaveCount(0);

    await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Agents", exact: true }).click();
    const next = await run();
    await open(next.key);
    await bar.getByRole("button", { name: "Accept", exact: true }).click();
    await expect(bar.getByText("Pending", { exact: true })).toHaveCount(0);
    expect((await api("GET", "/issues/" + next.key)).body.status).toBe(next.after);
    const journal = (await api("GET", "/review/changes?state=all")).body.changes;
    expect(journal.map((change: { state: string }) => change.state).sort()).toEqual(["accepted", "rejected"]);
  } finally {
    await service?.stop();
    await fixture.close();
    await rm(base, { recursive: true, force: true });
  }
});
