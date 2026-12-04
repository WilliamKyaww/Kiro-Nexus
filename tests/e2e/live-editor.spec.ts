import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { apiSession, launchUrl, startService, tempDir } from "./support";

test("editor actions format the draft and split preview stays aligned", async ({ page }) => {
  const dir = await tempDir("nexus-note-chrome-");
  const ws = join(dir, "ws");
  const service = await startService(join(dir, "profile"), ws, ["--init-sample"]);
  try {
    const api = await apiSession(service);
    await api("POST", "/notes", { path: "Survey.md", content: "# Survey\n\nHarbour lights" });
    await page.setViewportSize({ width: 1536, height: 816 });
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await page.goto(await launchUrl(service));
    await page.goto(`http://127.0.0.1:${service.port}/notes?path=Survey.md`);
    await expect(page.getByRole("tab", { name: "Survey.md" })).toBeVisible();
    await expect(page.getByRole("complementary", { name: "About this note" })).toBeHidden();
    await page.getByRole("button", { name: "Focus on note" }).click();
    await expect(page.getByRole("navigation", { name: "Sections" })).toBeHidden();
    const shots = process.env.NEXUS_REFINEMENT_SHOTS;
    if (shots) await page.screenshot({ path: join(shots, "notes-preview.png") });

    await page.getByRole("button", { name: "Edit", exact: true }).click();
    const editor = page.getByRole("textbox", { name: "Markdown for Survey.md" });
    const source = (await editor.boundingBox())!;
    const lineHeight = await editor.evaluate(el => Number.parseFloat(getComputedStyle(el).lineHeight));
    const lineY = source.y + 2.5 * lineHeight;
    await page.mouse.move(source.x + 2, lineY);
    await page.mouse.down();
    await page.mouse.move(source.x + 90, lineY, { steps: 4 });
    await page.mouse.up();
    await expect(page.getByRole("group", { name: "Selection shortcuts" })).toBeVisible();
    if (shots) await page.screenshot({ path: join(shots, "notes-selection.png") });
    await editor.click({ button: "right" });
    const menu = page.getByRole("menu", { name: "Editor actions" });
    await expect(menu).toBeVisible();
    if (shots) await page.screenshot({ path: join(shots, "notes-context.png") });
    // Format, Paragraph and Insert open beside the menu on hover (DEC-132), inside the window.
    await menu.getByRole("menuitem", { name: "Paragraph", exact: true }).hover();
    const paragraph = page.getByRole("menu", { name: "Paragraph" });
    await expect(paragraph.getByRole("menuitem", { name: "Heading 2" })).toBeVisible();
    const fly = (await paragraph.boundingBox())!;
    expect(fly.y + fly.height).toBeLessThanOrEqual(page.viewportSize()!.height);
    expect(fly.x + fly.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    await menu.getByRole("menuitem", { name: "Format", exact: true }).click();
    await expect(page.getByRole("menu", { name: "Format" }).getByRole("menuitem", { name: "Strikethrough" })).toBeVisible();
    await expect(page.getByRole("menu", { name: "Format" }).getByRole("menuitem", { name: /^Bold/ })).toBeFocused();
    await expect(paragraph).toBeHidden();
    // Escape closes the group first, then the menu.
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu", { name: "Format" })).toBeHidden();
    await expect(menu.getByRole("menuitem", { name: "Format", exact: true })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(editor).toBeFocused();
    await editor.press("Control+End");
    await editor.press("Shift+Home");
    await editor.press("Shift+F10");
    await menu.getByRole("menuitem", { name: "Format", exact: true }).click();
    await page.getByRole("menuitem", { name: "Strikethrough" }).click();
    await expect(editor).toHaveValue("# Survey\n\n~~Harbour lights~~");

    await page.getByLabel("Live Markdown").check();
    await expect(page.locator(".live-h1")).toBeVisible();
    if (shots) await page.screenshot({ path: join(shots, "notes-edit.png") });
    await page.getByRole("button", { name: "Split", exact: true }).click();
    const heading = page.locator(".preview h1");
    const liveHeading = page.locator(".live-h1");
    const left = (await liveHeading.boundingBox())!, right = (await heading.boundingBox())!;
    expect(Math.abs(left.y - right.y)).toBeLessThan(4);
    expect(left.x).toBeLessThan(right.x);
    await expect(page.locator(".preview del")).toHaveText("Harbour lights");
    await expect(page.locator(".live-strike")).toHaveText("Harbour lights");
    if (shots) await page.screenshot({ path: join(shots, "notes-split.png") });
    await page.setViewportSize({ width: 390, height: 844 });
    expect((await heading.boundingBox())!.y).toBeGreaterThan((await liveHeading.boundingBox())!.y);
    expect(await page.locator(".notes").evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    if (shots) await page.screenshot({ path: join(shots, "notes-mobile.png"), fullPage: true });
    await expect(page.locator(".save-state")).toHaveText("Unsaved changes");
    expect(await readFile(join(ws, "Survey.md"), "utf8")).toBe("# Survey\n\nHarbour lights");
  } finally { await service.stop(); await rm(dir, { recursive: true, force: true }); }
});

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

test("the editor's menu has an icon on every item, searches for the selection and extracts it to a new note", async ({ page }) => {
  const dir = await tempDir("nexus-editor-menu-");
  const ws = join(dir, "ws");
  const service = await startService(join(dir, "profile"), ws, ["--init-sample"]);
  try {
    const api = await apiSession(service);
    await api("POST", "/folders", { workspaceId: (await api("GET", "/workspace")).body.workspace.workspaceId, parent: "", name: "Field" });
    await api("POST", "/notes", { path: "Field/Harbour.md", content: "# Harbour\n\nTide tables\n\nKeep the rest.\n" });
    await page.goto(await launchUrl(service));
    await page.goto(`http://127.0.0.1:${service.port}/notes?path=${encodeURIComponent("Field/Harbour.md")}&edit=1`);
    const source = page.getByRole("textbox", { name: /^Markdown for / });
    const pick = async () => {
      await source.click();
      await source.press("Control+Home");
      await source.press("ArrowDown");
      await source.press("ArrowDown");
      await source.press("Home");
      await source.press("Shift+End");
    };
    // As Manuscript's (DEC-125): an icon on every item, then Search for the selection.
    await pick();
    await source.press("Shift+F10");
    const menu = page.getByRole("menu", { name: "Editor actions" });
    await expect(menu.getByRole("menuitem")).toHaveText([/^Add note link/, /^Add external link/, "Search for “Tide tables”", "Extract selection to a new note",
      "Ask about the selection", "Format", "Paragraph", "Insert", /^Cut/, /^Copy/, /^Paste/, /^Select all/]);
    await expect(menu.locator('[role="menuitem"]:not(:has(svg))')).toHaveCount(0);
    await menu.getByRole("menuitem", { name: "Search for “Tide tables”" }).click();
    await expect(page.getByRole("dialog", { name: "Search notes, issues and pages" }).getByRole("combobox")).toHaveValue("Tide tables");
    await page.keyboard.press("Escape");

    // Extract: the selection becomes a note beside this one, and a link takes its place.
    await pick();
    await source.press("Shift+F10");
    await menu.getByRole("menuitem", { name: "Extract selection to a new note" }).click();
    const extract = page.getByRole("dialog", { name: "Extract to a new note" });
    await expect(extract.getByLabel("Note name")).toHaveValue("Tide tables");
    await extract.getByRole("button", { name: "Add note" }).click();
    await expect(extract).toBeHidden();
    await expect(source).toHaveValue("# Harbour\n\n[[Tide tables]]\n\nKeep the rest.\n");
    await expect(page.getByTestId("action-toast").filter({ hasText: "Added “Tide tables”" })).toBeVisible();
    expect(await readFile(join(ws, "Field", "Tide tables.md"), "utf8")).toBe("Tide tables\n");
  } finally { await service.stop(); await rm(dir, { recursive: true, force: true }); }
});

test("GitHub addresses show as GitHub's mark and a short name, and tables as tables, in the preview and the live editor", async ({ page }) => {
  const dir = await tempDir("nexus-live-github-");
  const ws = join(dir, "ws");
  const service = await startService(join(dir, "profile"), ws, ["--init-sample"]);
  try {
    const api = await apiSession(service);
    const text = "# Links\n\nCode: https://github.com/fictional-lab/harbour-survey/tree/main\n\n| Tide | Height |\n| :--- | ---: |\n| High | 4.2 |\n\nAfter.\n";
    await api("POST", "/notes", { path: "Links.md", content: text });
    await page.goto(await launchUrl(service));
    await page.goto(`http://127.0.0.1:${service.port}/notes?path=Links.md`);
    // As Manuscript shows them (DEC-123).
    await expect(page.locator(".preview .gh-chip.is-bare")).toHaveText("harbour-survey (main)");
    await expect(page.locator(".preview a").filter({ hasText: "harbour-survey (main)" })).toHaveAttribute("href", "https://github.com/fictional-lab/harbour-survey/tree/main");
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await page.getByLabel("Live Markdown").check();
    const content = page.locator(".cm-content");
    await content.click({ position: { x: 4, y: 4 } });
    await expect(page.locator(".live-gh")).toHaveText("harbour-survey (main)");
    await expect(page.locator(".live-table th")).toHaveText(["Tide", "Height"]);
    await expect(page.locator(".live-table td").nth(1)).toHaveCSS("text-align", "right");
    // A click in the table puts the cursor there, which shows its Markdown to edit.
    await page.locator(".live-table").click();
    await expect(page.locator(".live-table")).toHaveCount(0);
    await expect(content).toContainText("| :--- | ---: |");
    expect(await readFile(join(ws, "Links.md"), "utf8")).toBe(text);
  } finally { await service.stop(); await rm(dir, { recursive: true, force: true }); }
});
