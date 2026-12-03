import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { startProviderDouble } from "../../tools/provider-double/server.mjs";
import { apiSession, launchUrl, startService, type Service } from "./support";

test("discard a teaching draft, then edit and save another as Markdown", async ({ page }) => {
  const temp = resolve(".tmp");
  await mkdir(temp, { recursive: true });
  const base = await mkdtemp(join(temp, "mausbot-teach-browser-"));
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
      name: "Skills coach", persona: "Keep fictional procedures.",
      model: { providerId: key.body.providerId, modelId },
      scope: { notes: true, issues: false, calendar: false },
    });
    expect(agent.status).toBe(201);
    const context = "/agents/" + agent.body.id + "/context" + query;
    const url = new URL(await launchUrl(service));
    url.pathname = "/agents";
    await page.goto(url.href);
    await page.getByRole("button", { name: "Memory and skills for Skills coach" }).click();
    await page.getByRole("button", { name: "Teach a task" }).click();
    const source = "Read the fictional meeting note.";
    await page.getByRole("textbox", { name: "Completed exchange or task steps" }).fill(source);
    await page.getByRole("button", { name: "Draft skill" }).click();
    const draft = page.getByRole("form", { name: "Review skill draft" });
    const markdown = draft.getByRole("textbox", { name: "Skill draft Markdown" });
    await expect(markdown).toHaveValue(/Read the fictional meeting note/);
    expect((await api("GET", context)).body.skills).toEqual([]);
    await draft.getByRole("button", { name: "Discard draft" }).click();
    await expect(draft).toHaveCount(0);
    expect((await api("GET", context)).body.skills).toEqual([]);

    await page.getByRole("button", { name: "Draft skill" }).click();
    await expect(markdown).toHaveValue(/Read the fictional meeting note/);
    const edited = "# Meeting follow-up\n\n1. Read the note.\n2. Check which actions are on the board.";
    await markdown.fill(edited);
    await draft.getByRole("textbox", { name: "Skill name" }).fill("Meeting follow-up");
    const captures = join(temp, "mb-agents-review");
    await mkdir(captures, { recursive: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: join(captures, "teach-narrow.png"), animations: "disabled", fullPage: true });
    await draft.getByRole("button", { name: "Save skill" }).click();
    await expect(page.getByText("Skill saved.", { exact: false })).toBeVisible();
    expect(await readFile(join(workspace, "Agent context", "Skills", "Meeting follow-up.md"), "utf8")).toBe(edited);
    await expect(page.getByRole("checkbox", { name: "Meeting follow-up" })).not.toBeChecked();
    await page.getByRole("link", { name: "Open Meeting follow-up.md" }).click();
    await expect(page).toHaveURL(/\/notes\?path=Agent%20context%2FSkills%2FMeeting%20follow-up\.md/);
  } finally {
    await service?.stop();
    await fixture.close();
    await rm(base, { recursive: true, force: true });
  }
});
