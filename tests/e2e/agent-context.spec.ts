import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { apiSession, launchUrl, startService, type Service } from "./support";

test("write Markdown memory and choose a skill across restart", async ({ page }) => {
  const temp = resolve(".tmp");
  await mkdir(temp, { recursive: true });
  const base = await mkdtemp(join(temp, "mausbot-context-browser-"));
  const workspace = join(base, "workspace");
  const profile = join(base, "profile");
  let service: Service | undefined;
  const openContext = async (running: Service) => {
    const url = new URL(await launchUrl(running));
    url.pathname = "/agents";
    await page.goto(url.href);
    await page.getByRole("button", { name: "Memory and skills for Briefing agent" }).click();
    return page.getByRole("region", { name: "Memory and skills for Briefing agent" });
  };
  try {
    service = await startService(profile, workspace, ["--port", "0", "--init-sample"]);
    const api = await apiSession(service);
    const workspaceId = (await api("GET", "/workspace")).body.workspace.workspaceId;
    const created = await api("POST", "/agents?workspaceId=" + workspaceId, {
      name: "Briefing agent", persona: "", model: null, scope: { notes: true, issues: false, calendar: false },
    });
    expect(created.status).toBe(201);
    const panel = await openContext(service);
    const memory = "# Weekly focus\n\nCheck fictional decisions.";
    await panel.getByRole("textbox", { name: "Memory", exact: true }).fill(memory);
    await panel.getByRole("button", { name: "Save memory" }).click();
    await expect(panel.getByText("Memory saved.")).toBeVisible();

    // Add skill asks in a popup (DEC-139).
    await panel.getByRole("button", { name: "Add skill" }).click();
    const addSkill = page.getByRole("dialog", { name: "Add skill" });
    const skill = "# Weekly review\n\n1. Read decisions.\n2. Check the matching issue.";
    await expect(addSkill.getByLabel("Skill name")).toBeFocused();
    await addSkill.getByLabel("Skill name").fill("Weekly review");
    await addSkill.getByLabel("Skill Markdown").fill(skill);
    await addSkill.getByRole("button", { name: "Add skill" }).click();
    await expect(addSkill).toHaveCount(0);
    const selected = panel.getByRole("checkbox", { name: "Weekly review" });
    await expect(selected).not.toBeChecked();
    await selected.check();
    await panel.getByRole("button", { name: "Save skills" }).click();
    await expect(panel.getByText("Skill selection saved.")).toBeVisible();
    expect(await readFile(join(workspace, "Agent context", "Memory", created.body.id + ".md"), "utf8")).toBe(memory);
    expect(await readFile(join(workspace, "Agent context", "Skills", "Weekly review.md"), "utf8")).toBe(skill);

    await service.stop();
    service = undefined;
    service = await startService(profile, workspace, ["--port", "0"]);
    const reopened = await openContext(service);
    await expect(reopened.getByRole("textbox", { name: "Memory", exact: true })).toHaveValue(memory);
    await expect(reopened.getByRole("checkbox", { name: "Weekly review" })).toBeChecked();
    const revised = memory + "\n\nReview the fictional release decision.";
    await reopened.getByRole("textbox", { name: "Memory", exact: true }).fill(revised);
    await reopened.getByRole("button", { name: "Save memory" }).click();
    await expect(reopened.getByText("Memory saved.")).toBeVisible();
    expect(await readFile(join(workspace, "Agent context", "Memory", created.body.id + ".md"), "utf8")).toBe(revised);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    const evidence = join(temp, "mb-agents-review");
    await mkdir(evidence, { recursive: true });
    await page.screenshot({ path: join(evidence, "context-narrow.png"), animations: "disabled", fullPage: true });
    await reopened.getByRole("link", { name: "Open Weekly review.md" }).click();
    await expect(page).toHaveURL(/\/notes\?path=Agent%20context%2FSkills%2FWeekly%20review\.md/);
  } finally {
    await service?.stop();
    await rm(base, { recursive: true, force: true });
  }
});
