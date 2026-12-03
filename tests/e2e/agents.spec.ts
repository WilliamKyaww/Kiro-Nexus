import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { startProviderDouble } from "../../tools/provider-double/server.mjs";
import { apiSession, launchUrl, startService, type Service } from "./support";

const temp = resolve(".tmp");
const modelId = "nexus-test-double";
const fixtureKey = "nexus-fake-e2e-key-5d1c8a";

test("agents keep separate profiles, show a missing model and work at phone width", async ({ page }) => {
  await mkdir(temp, { recursive: true });
  const base = await mkdtemp(join(temp, "mausbot-roster-browser-"));
  const profile = join(base, "profile");
  const workspace = join(base, "workspace");
  const evidence = join(temp, "mb-agents-review");
  const provider = await startProviderDouble();
  let service: Service | null = null;

  try {
    service = await startService(profile, workspace, ["--port", "0", "--init-sample"], { NEXUS_VAULT_PROTECTION: "file" });
    let api = await apiSession(service);
    await page.goto(await launchUrl(service));
    await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Agents", exact: true }).click();
    await expect(page.getByRole("heading", { name: "No agents yet" })).toBeVisible();
    await page.getByRole("button", { name: "New agent" }).click();
    const create = page.getByRole("dialog", { name: "New agent" });
    await expect(create.getByText("No models are available.", { exact: false })).toBeVisible();
    // A new agent is offered the first avatar no agent shows, and any of the twelve can be chosen (DEC-069).
    await expect(create.getByRole("radio", { name: "Red" })).toBeChecked();
    await expect(create.getByRole("group", { name: "Avatar" }).getByRole("radio")).toHaveCount(12);
    await create.getByRole("radio", { name: "Teal" }).check();
    // Each picture's name shows on hover, drawn inside the modal dialog so the dialog cannot cover it.
    await create.getByRole("radio", { name: "Sky blue" }).hover();
    await expect(create.locator(".hover-tip")).toHaveText("Sky blue");
    await create.getByLabel("Name").fill("Notes steward");
    await create.getByLabel("Persona").fill("Read fictional meeting decisions.");
    await create.getByRole("checkbox", { name: "Notes" }).check();
    await create.getByRole("button", { name: "Save agent" }).click();
    await expect(page.getByRole("heading", { name: "Notes steward" })).toBeVisible();
    const avatar = (name: string) => page.getByRole("list", { name: "Workspace agents" }).getByRole("listitem")
      .filter({ has: page.getByRole("heading", { name }) }).locator("img.agent-avatar");
    await expect(avatar("Notes steward")).toHaveAttribute("data-avatar", "teal");

    const key = await api("POST", "/keys", {
      custom: { name: "Fixture provider", baseUrl: provider.baseUrl, model: modelId },
      key: fixtureKey,
    });
    expect(key.status).toBe(201);
    await page.getByRole("button", { name: "New agent" }).click();
    await expect(create.getByRole("radio", { name: "Red" })).toBeChecked();
    await create.getByLabel("Name").fill("Schedule scout");
    await create.getByLabel("Persona").fill("Track upcoming fictional deadlines.");
    await create.getByRole("checkbox", { name: "Issues" }).check();
    await create.getByRole("checkbox", { name: "Calendar" }).check();
    await create.getByLabel("Model").selectOption({ label: modelId });
    await create.getByRole("button", { name: "Save agent" }).click();
    await expect(page.getByRole("heading", { name: "Schedule scout" })).toBeVisible();

    const stored = await readFile(join(workspace, ".nexus", "agents.json"), "utf8");
    expect(stored).not.toContain(fixtureKey);
    expect(JSON.parse(stored).agents).toMatchObject([
      { name: "Notes steward", model: null, scope: { notes: true, issues: false, calendar: false }, avatar: "teal" },
      { name: "Schedule scout", model: { providerId: key.body.providerId, modelId }, scope: { notes: false, issues: true, calendar: true }, avatar: "red" },
    ]);
    expect((await api("GET", "/keys")).body.routing.mode).toBe("auto");
    await mkdir(evidence, { recursive: true });
    await page.screenshot({ path: join(evidence, "desktop.png") });

    await service.stop();
    service = null;
    service = await startService(profile, workspace, ["--port", "0"], { NEXUS_VAULT_PROTECTION: "file" });
    api = await apiSession(service);
    const url = new URL(await launchUrl(service));
    url.pathname = "/agents";
    await page.goto(url.href);
    await expect(page.getByRole("heading", { name: "Notes steward" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Schedule scout" })).toBeVisible();

    expect((await api("DELETE", "/key-providers/" + key.body.providerId)).status).toBe(200);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "Edit Schedule scout" }).click();
    const edit = page.getByRole("dialog", { name: "Edit agent" });
    await expect(edit.getByRole("option", { name: modelId + " (unavailable)" })).toBeAttached();
    await expect(edit.getByText("The saved model is unavailable.", { exact: false })).toBeVisible();
    await expect(edit.getByRole("checkbox", { name: "Calendar" })).toBeChecked();
    await expect(edit.getByRole("checkbox", { name: "Notes" })).not.toBeChecked();
    await page.screenshot({ path: join(evidence, "narrow-editor.png") });
    await edit.getByLabel("Model").selectOption("");
    await expect(edit.getByRole("radio", { name: "Red" })).toBeChecked();
    await edit.getByRole("radio", { name: "Violet" }).check();
    await edit.getByLabel("Name").fill("Diary scout");
    await edit.getByRole("button", { name: "Save agent" }).click();
    await expect(page.getByRole("heading", { name: "Diary scout" })).toBeVisible();
    await expect(avatar("Diary scout")).toHaveAttribute("data-avatar", "violet");
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await page.screenshot({ path: join(evidence, "narrow.png") });

    await page.getByRole("button", { name: "Delete Notes steward" }).click();
    const remove = page.getByRole("dialog", { name: "Delete agent" });
    await remove.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("heading", { name: "Notes steward" })).toBeVisible();
    await page.getByRole("button", { name: "Delete Notes steward" }).click();
    await remove.getByRole("button", { name: "Delete agent" }).click();
    await expect(page.getByRole("heading", { name: "Notes steward" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Diary scout" })).toBeVisible();
    expect(JSON.parse(await readFile(join(workspace, ".nexus", "agents.json"), "utf8")).agents).toMatchObject([{ name: "Diary scout", model: null, avatar: "violet" }]);
  } finally {
    await service?.stop();
    await provider.close();
    await rm(base, { recursive: true, force: true });
  }
});
