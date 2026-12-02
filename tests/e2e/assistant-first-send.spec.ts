import { readFile, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { startProviderDouble } from "../../tools/provider-double/server.mjs";
import { apiSession, launchUrl, startService, tempDir } from "./support";

test.describe("first-send admission", () => {
  const QUESTION = "Which action from the kickoff still has no issue?";
  const modelId = "nexus-test-double";
  let base: string;
  let workspace: string;
  let double: Awaited<ReturnType<typeof startProviderDouble>>;
  let service: Awaited<ReturnType<typeof startService>>;
  let api: Awaited<ReturnType<typeof apiSession>>;
  let providerId: string;
  const files = (): Promise<string[]> => readdir(join(workspace, ".nexus", "conversations")).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });

  test.beforeEach(async ({ page }) => {
    base = await tempDir("nexus-first-send-");
    workspace = join(base, "workspace");
    double = await startProviderDouble();
    service = await startService(join(base, "profile"), workspace, ["--init-sample"], { NEXUS_VAULT_PROTECTION: "file" });
    api = await apiSession(service);
    const configured = await api("POST", "/keys", {
      custom: { name: "Fictional provider", baseUrl: double.baseUrl, model: modelId },
      key: "nexus-fake-e2e-first-send",
    });
    expect(configured.status).toBe(201);
    providerId = configured.body.providerId;
    await api("POST", `/key-providers/${providerId}/models/test`, { modelId });
    await page.goto(await launchUrl(service));
  });
  test.afterEach(async () => {
    await service?.stop();
    await double?.close();
    if (base) await rm(base, { recursive: true, force: true });
  });

  test("a blank first message is refused without a conversation file, and a short Ask such as hi is answered", async ({ page }) => {
    const composer = page.getByRole("form", { name: "Ask about your notes and projects" });
    const question = composer.getByRole("textbox");
    const send = composer.getByRole("button", { name: "Send", exact: true });
    let before = await files();
    // A blank message cannot be sent at all.
    await question.fill("   ");
    await expect(send).toBeDisabled();
    expect.soft(await files()).toEqual(before);

    // Two letters are a valid Ask (Will, 2 December): it is answered, not refused.
    await question.fill("hi");
    await send.click();
    await expect(page.getByRole("article", { name: "Answer" }).last()).toBeVisible();
    await page.goto(new URL("/", page.url()).toString());
    await expect(composer.getByRole("textbox")).toBeVisible();
    before = await files();

    await question.fill(QUESTION);
    await send.click();
    await expect(page.getByRole("article", { name: "Answer" }).last()).toContainText("has no matching issue");
    const created = (await files()).filter((name) => !before.includes(name));
    expect(created).toHaveLength(1);
    const stored = JSON.parse(await readFile(join(workspace, ".nexus", "conversations", created[0]!), "utf8"));
    expect(stored.schemaVersion).toBe(1);
    expect(stored.messages.map((message: { role: string }) => message.role)).toEqual(["user", "assistant"]);
  });

  test("Chat retries a lost response with the same submission", async ({ page }) => {
    await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Chat", exact: true }).click();
    const composer = page.getByRole("form", { name: "Ask about your notes and projects" });
    await composer.getByRole("button", { name: "Chat", exact: true }).click();
    await page.route("**/api/v1/conversations/start", async (route) => {
      const actual = await route.fetch();
      expect(actual.status()).toBe(202);
      await route.abort("failed");
    }, { times: 1 });
    const question = composer.getByRole("textbox");
    const send = composer.getByRole("button", { name: "Send", exact: true });
    const requests = double.requests.length;
    await question.fill("a");
    await send.click();
    await expect(composer.getByRole("alert")).toBeVisible();
    await expect(question).toHaveValue("a");
    expect(await files()).toHaveLength(1);

    await send.click();
    await expect(page.getByRole("article", { name: "Answer" })).toContainText("Fixture reply.");
    expect(await files()).toHaveLength(1);
    const list = (await api("GET", "/conversations")).body.conversations;
    expect(list).toMatchObject([{ title: "a", messages: 2 }]);
    expect(double.requests).toHaveLength(requests + 1);
  });

  test("dock rejects a route disabled since render and keeps the draft", async ({ page }) => {
    await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Notes", exact: true }).click();
    await page.getByRole("button", { name: "Chat panel" }).click();
    const dock = page.getByRole("dialog", { name: "Chat panel" });
    const composer = dock.getByRole("form", { name: "Ask about your notes and projects" });
    const question = composer.getByRole("textbox");
    const send = composer.getByRole("button", { name: "Send", exact: true });
    await expect(question).toBeEnabled();
    await question.fill(QUESTION);
    const before = await files();
    const requests = double.requests.length;
    await page.route("**/api/v1/conversations/start", async (route) => {
      expect((await api("PATCH", `/key-providers/${providerId}`, { enabled: false })).status).toBe(200);
      await route.continue();
    }, { times: 1 });
    await send.click();
    await expect(composer.getByRole("alert")).toContainText("AI is off");
    await expect(question).toHaveValue(QUESTION);
    expect(await files()).toEqual(before);
    expect(double.requests).toHaveLength(requests);
  });
});
