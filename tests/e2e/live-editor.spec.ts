import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { apiSession, launchUrl, startService, tempDir } from "./support";

test("format a selection, undo once and inspect a link using the keyboard", async ({ page }) => {
  const dir = await tempDir("nexus-format-");
  const ws = join(dir, "ws");
  const service = await startService(join(dir, "profile"), ws, ["--init-sample"]);
  try {
    const api = await apiSession(service);
    const original = "One\nTwo";
    await api("POST", "/notes", { path: "Format.md", content: original });
    await page.goto(await launchUrl(service));
    await page.goto(`http://127.0.0.1:${service.port}/notes?path=Format.md&edit=1`);
    const source = page.getByRole("textbox", { name: "Markdown for Format.md" });
    await source.press("Control+a");
    await page.getByLabel("Formatting command").selectOption("Task list");
    await page.getByRole("button", { name: "Apply format" }).click();
    await expect(source).toHaveValue("- [ ] One\n- [ ] Two");
    await source.press("Control+z");
    await expect(source).toHaveValue(original);
    await page.getByLabel("Live Markdown").check();
    await page.locator(".cm-content").press("Control+a");
    await page.locator(".cm-content").press("Control+b");
    await page.getByLabel("Live Markdown").uncheck();
    await expect(source).toHaveValue("**One\nTwo**");
    await source.fill("[Map](https://example.org/map)");
    await page.getByRole("button", { name: "Preview", exact: true }).click();
    const url = page.url();
    await page.locator(".preview").getByRole("link", { name: "Map" }).focus();
    await expect(page.locator(".link-destination")).toHaveText("https://example.org/map");
    await expect(page.locator(".link-destination")).toBeVisible();
    expect(page.url()).toBe(url);
    expect(await readFile(join(ws, "Format.md"), "utf8")).toBe(original);
  } finally { await service.stop(); await rm(dir, { recursive: true, force: true }); }
});

test("live syntax follows the selection and composition, completion, undo and saving share one draft", async ({ page }) => {
  const dir = await tempDir("nexus-live-editor-");
  const ws = join(dir, "ws");
  const service = await startService(join(dir, "profile"), ws, ["--init-sample"]);
  try {
    const api = await apiSession(service);
    const original = "# Survey\r\n\r\n**Coast**\r\n\r\nEnd";
    await api("POST", "/notes", { path: "Survey.md", content: original });
    await page.goto(await launchUrl(service));
    await page.goto(`http://127.0.0.1:${service.port}/notes?path=Survey.md&edit=1`);
    const toggle = page.getByLabel("Live Markdown");
    await toggle.check();
    const editor = page.locator(".cm-content");
    await expect(editor).toBeVisible();
    expect(await readFile(join(ws, "Survey.md"), "utf8")).toBe(original);
    await editor.focus();
    await editor.press("Control+Home");
    await expect(editor.locator(".cm-line").first()).toContainText("# Survey");
    await editor.press("Control+End");
    await expect(editor.locator(".cm-line").first()).not.toContainText("#");
    await editor.press("Enter");
    await page.keyboard.type("[[2026");
    await expect(page.getByRole("listbox").getByRole("option", { name: /kickoff/ }).first()).toBeVisible();
    await editor.press("Enter");
    await expect(editor).toContainText("kickoff]]");
    await editor.press("Control+z");
    await expect(editor).not.toContainText("kickoff]]");
    const cdp = await page.context().newCDPSession(page);
    await editor.press("Control+End");
    await cdp.send("Input.imeSetComposition", { text: "海", selectionStart: 1, selectionEnd: 1 });
    await cdp.send("Input.insertText", { text: "海岸" });
    await expect(editor).toContainText("海岸");
    await toggle.uncheck();
    const source = page.getByRole("textbox", { name: "Markdown for Survey.md" });
    const draft = await source.inputValue();
    expect(draft).toContain("**Coast**");
    await toggle.check();
    await editor.press("Control+s");
    await expect.poll(async () => (await readFile(join(ws, "Survey.md"), "utf8")).replace(/\r\n/g, "\n")).toBe(draft);
    const nonce = await page.locator('meta[name="nexus-style"]').evaluate(e => (e as HTMLElement).nonce);
    expect(nonce).toBeTruthy();
    expect(await page.locator("style").evaluateAll((nodes, n) => nodes.some(node => node instanceof HTMLStyleElement && node.nonce === n && !!node.sheet), nonce)).toBe(true);
  } finally {
    await service.stop(); await rm(dir, { recursive: true, force: true });
  }
});
