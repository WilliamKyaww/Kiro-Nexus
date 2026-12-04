// A new chat holds still (Will, 4 December 2026, DEC-137): switching between Ask, Edit, Chat and
// Agent changes words, never places, and the example tiles are all one size. The provider test
// double answers; every key and the agent are fictional.
import { join } from "node:path";
import { rm } from "node:fs/promises";
import { expect, test, type Locator } from "@playwright/test";
import { startProviderDouble } from "../../tools/provider-double/server.mjs";
import { apiSession, launchUrl, startService, tempDir, type Service } from "./support";

const place = async (locator: Locator) => {
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  return { x: Math.round(box!.x), y: Math.round(box!.y), width: Math.round(box!.width), height: Math.round(box!.height) };
};

test("a new chat's composer and examples stay where they are in every mode, and the examples are one size", async ({ page }) => {
  const base = await tempDir("nexus-chat-steady-");
  const double = await startProviderDouble();
  let svc: Service | undefined;
  try {
    svc = await startService(join(base, "profile"), join(base, "ws"), ["--init-sample"], { NEXUS_VAULT_PROTECTION: "file" });
    const api = await apiSession(svc);
    const modelId = "nexus-test-double";
    const key = await api("POST", "/keys", { custom: { name: "Fictional provider", baseUrl: double.baseUrl, model: modelId }, key: "nexus-fake-e2e-chat-steady" });
    expect(key.status).toBe(201);
    await api("POST", `/key-providers/${key.body.providerId}/models/test`, { modelId });
    const workspaceId = (await api("GET", "/workspace")).body.workspace.workspaceId;
    const agent = await api("POST", "/agents?workspaceId=" + workspaceId, {
      name: "Board scout", persona: "Read only the fictional board.",
      model: { providerId: key.body.providerId, modelId }, scope: { notes: true, issues: true, calendar: false },
    });
    expect(agent.status).toBe(201);
    await page.goto(await launchUrl(svc));
    await page.goto(`http://127.0.0.1:${svc.port}/chat`);
    const field = page.locator(".chat-new textarea");
    await expect(field).toBeEnabled();
    const modes = page.getByRole("group", { name: "Mode" });
    await modes.getByRole("button", { name: "Ask", exact: true }).click();
    await expect(field).toHaveAttribute("placeholder", "Ask about your notes, issues and projects");
    await expect(page.getByText("Ask only reads. It never changes your notes or issues.")).toBeVisible();

    const parts = { field, box: page.locator(".chat-new .composer"), chips: page.locator(".chat-new .composer-chips"),
      notes: page.locator(".chat-new .composer-notes"), examples: page.locator(".chat-examples") };
    const where = async () => Object.fromEntries(await Promise.all(Object.entries(parts).map(async ([name, locator]) => [name, await place(locator)])));
    const start = await where();
    for (const [mode, placeholder] of [["Edit", "Describe the change to your notes or issues"], ["Chat", "Message the model"], ["Agent", "Choose an agent below"], ["Ask", "Ask about your notes, issues and projects"]] as const) {
      await modes.getByRole("button", { name: mode, exact: true }).click();
      await expect(field).toHaveAttribute("placeholder", placeholder);
      expect(await where(), `${mode} moves nothing`).toEqual(start);
    }
    // Choosing the agent changes the words under the box, not where anything is.
    await modes.getByRole("button", { name: "Agent", exact: true }).click();
    await page.getByRole("combobox", { name: "Workspace agent" }).selectOption({ label: "Board scout" });
    await expect(field).toHaveAttribute("placeholder", "Message Board scout");
    await expect(page.getByText(/Read-only access to notes, issues/)).toBeVisible();
    expect(await where(), "choosing the agent moves nothing").toEqual(start);

    // Six tiles of one size, in rows that line up.
    const tiles = page.locator(".chat-example");
    await expect(tiles).toHaveCount(6);
    const boxes = await Promise.all((await tiles.all()).map(place));
    expect(new Set(boxes.map(box => box.height)).size, "every tile is as tall as the others").toBe(1);
    expect(new Set(boxes.map(box => box.width)).size, "every tile is as wide as the others").toBe(1);
    expect(new Set(boxes.map(box => box.y)).size, "the two groups' tiles share three rows").toBe(3);
  } finally {
    await svc?.stop();
    await double.close();
    await rm(base, { recursive: true, force: true });
  }
});
