import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { startProviderDouble } from "../../tools/provider-double/server.mjs";
import { apiSession, launchUrl, startService, tempDir, type Service } from "./support";

test("copies a real grounded answer and exports its citations to a Markdown file", async ({ page, context }) => {
  const base = await tempDir("nexus-transcript-ask-");
  const double = await startProviderDouble();
  let service: Service | undefined;
  try {
    service = await startService(join(base, "profile"), join(base, "workspace"), ["--init-sample"]);
    const api = await apiSession(service);
    const model = "nexus-test-double";
    const added = await api("POST", "/keys", {
      custom: { name: "Fictional provider", baseUrl: double.baseUrl, model },
      key: "nexus-fake-e2e-transcript-key",
    });
    expect(added.status).toBe(201);
    await api("POST", `/key-providers/${added.body.providerId}/models/test`, { modelId: model });
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto(await launchUrl(service));
    const prompt = "Which action from the kickoff still has no issue?";
    await page.getByRole("textbox", { name: "Ask about your notes and projects" }).fill(prompt);
    await page.getByRole("button", { name: "Send", exact: true }).click();
    const answer = page.getByRole("article", { name: "Answer" });
    await expect(answer).toContainText("has no matching issue");
    await answer.getByRole("button", { name: "Copy answer" }).click();
    await expect(answer.getByRole("status")).toHaveText("Copied.");
    const clipboard = (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, "\n");
    expect(clipboard).toContain("has no matching issue");
    expect(clipboard).toContain("kickoff.md");
    expect(clipboard).toContain("local provider test double");

    await page.getByText("Conversation actions", { exact: true }).click();
    const messages = page.getByRole("combobox", { name: "Choose a message" });
    await messages.focus();
    await page.keyboard.press("ArrowDown");
    const copy = page.getByRole("button", { name: "Copy message" });
    await copy.focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(prompt);

    const downloaded = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download Markdown" }).click();
    const file = await downloaded;
    expect(file.suggestedFilename()).toMatch(/^nexus-[\w-]+\.md$/);
    const bytes = await readFile((await file.path())!, "utf8");
    expect(bytes).toContain(prompt);
    expect(bytes).toContain(clipboard);
    expect(bytes).not.toContain("nexus-fake-e2e-transcript-key");

    const id = new URL(page.url()).pathname.split("/").at(-1)!;
    await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Notes", exact: true }).click();
    await page.getByRole("button", { name: "Chat panel" }).click({ timeout: 10000 });
    const dock = page.getByRole("dialog", { name: "Chat panel" });
    await dock.getByRole("combobox", { name: "Conversation", exact: true }).selectOption(id);
    const chip = dock.getByRole("button", { name: "Explain the evidence" });
    await expect(chip).toBeVisible();
    const textbox = dock.getByRole("textbox", { name: "Ask about your notes and projects" });
    await textbox.fill("Keep this draft");
    await expect(chip).toHaveCount(0);
    await expect(textbox).toHaveValue("Keep this draft");
    await textbox.fill("");
    const requests = double.requests.length;
    await chip.focus();
    await page.keyboard.press("Enter");
    await expect(textbox).toBeFocused();
    const suggested = await textbox.inputValue();
    expect(suggested).toContain("Which sources support this finding");
    expect(double.requests).toHaveLength(requests);
    await dock.getByRole("button", { name: "Expand chat" }).click();
    await expect(page.getByRole("textbox", { name: "Ask about your notes and projects" })).toHaveValue(suggested);
    expect(double.requests).toHaveLength(requests);
  } finally {
    await service?.stop();
    await double.close();
    await rm(base, { recursive: true, force: true });
  }
});

test("copies both fenced blocks from a saved AI-off chat at 390 px and falls back to selectable text", async ({ page, context }) => {
  const base = await tempDir("nexus-transcript-chat-");
  const workspace = join(base, "workspace");
  let service: Service | undefined;
  try {
    service = await startService(join(base, "profile"), workspace, ["--init-sample"]);
    const api = await apiSession(service);
    const created = (await api("POST", "/conversations", { title: "Fictional code examples" })).body;
    const blockA = "  const word = 'café';\n\n  word;";
    const blockB = "    two words\n\n";
    const text = `An inline \`word\`.\n\n~~~js\n${blockA}\n~~~\n\n~~~text\n${blockB}\n~~~`;
    const baseTurn = { at: created.createdAt, runId: "fixture-run", status: "complete", authority: "chat", answer: null, meta: null, error: null };
    await writeFile(join(workspace, ".nexus", "conversations", `${created.id}.json`), JSON.stringify({
      ...created,
      messages: [
        { ...baseTurn, id: "fixture-user", role: "user", text: "Show two examples." },
        { ...baseTurn, id: "fixture-reply", role: "assistant", text },
      ],
    }));
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.setViewportSize({ width: 390, height: 850 });
    await page.goto(await launchUrl(service));
    // The chat beside the page lives in a page's header; Home has its own composer (2 December).
    await page.getByRole("button", { name: "Open navigation" }).click();
    await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Notes", exact: true }).click();
    await page.getByRole("button", { name: "Chat panel" }).click();
    const dock = page.getByRole("dialog", { name: "Chat panel" });
    await dock.getByRole("combobox", { name: "Conversation", exact: true }).selectOption(created.id);
    const code = dock.getByRole("button", { name: "Copy code" });
    await expect(code).toHaveCount(2);
    await code.nth(0).click();
    await expect.poll(() => page.evaluate(async () => (await navigator.clipboard.readText()).replace(/\r\n/g, "\n"))).toBe(blockA);
    await code.nth(1).click();
    await expect.poll(() => page.evaluate(async () => (await navigator.clipboard.readText()).replace(/\r\n/g, "\n"))).toBe(blockB);
    await expect(dock.getByText("AI is off", { exact: true }).first()).toBeVisible();

    await page.evaluate(() => Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async () => { throw new DOMException("Denied", "NotAllowedError"); } },
    }));
    await code.nth(0).focus();
    await page.keyboard.press("Enter");
    const manual = page.getByRole("dialog", { name: "Copy text manually" });
    await expect(manual.getByRole("textbox")).toHaveValue(blockA);
    await manual.getByRole("textbox").focus();
    expect(await manual.getByRole("textbox").evaluate((el: HTMLTextAreaElement) => el.selectionEnd - el.selectionStart)).toBe(blockA.length);
    await page.keyboard.press("Escape");
    await expect(code.nth(0)).toBeFocused();
    await dock.getByText("Conversation actions", { exact: true }).click();
    await expect(dock.getByRole("button", { name: "Download Markdown" })).toBeEnabled();
  } finally {
    await service?.stop();
    await rm(base, { recursive: true, force: true });
  }
});
