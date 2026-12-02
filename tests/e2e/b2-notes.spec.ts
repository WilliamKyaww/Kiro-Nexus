// B2 slice: section search and edits made in another editor while Nexus is open.
import { mkdir, readFile, readdir, rm, unlink, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { apiSession, launchUrl, startService, tempDir, type Service } from "./support";

let base: string;
let svc: Service | null = null;
const NOTE = "meetings/2026-11-24 kickoff.md";
test.beforeEach(async () => { base = await tempDir("nexus-b2-"); });
test.afterEach(async () => { await svc?.stop(); svc = null; await rm(base, { recursive: true, force: true }); });

test("tree sorting and repeated expansion preserve duplicate names and quick open", async ({ page }) => {
  const ws = join(base, "ws");
  for (const folder of ["North", "South"]) {
    await mkdir(join(ws, folder), { recursive: true }); await writeFile(join(ws, folder, "Brief.md"), "# " + folder);
  }
  for (const [name, date] of [["A", "2026-09-02"], ["Z", "2026-09-01"]]) {
    const file = join(ws, name + ".md"); await writeFile(file, "# " + name); await utimes(file, new Date(date!), new Date(date!));
  }
  svc = await startService(join(base, "profile"), ws); await page.goto(await launchUrl(svc));
  await page.goto(`http://127.0.0.1:${svc.port}/notes`);
  await page.getByRole("button", { name: "Change sort order" }).click();
  const sort = page.getByLabel("Sort files"), tree = page.getByRole("list", { name: "Note files", exact: true });
  const root = tree.locator(":scope > li > a");
  await sort.selectOption("name-desc"); await expect(root).toHaveText(["Z", "A"]);
  await sort.selectOption("modified-desc"); await expect(root).toHaveText(["A", "Z"]);
  await sort.selectOption("modified-asc"); await expect(root).toHaveText(["Z", "A"]);
  for (let i = 0; i < 2; i++) {
    await page.getByRole("button", { name: "Collapse all" }).click(); await expect(tree.getByRole("link", { name: "Brief" })).toHaveCount(0);
    await page.getByRole("button", { name: "Expand all" }).click(); await expect(tree.getByRole("link", { name: "Brief" })).toHaveCount(2);
  }
  await page.keyboard.press("Control+k"); await expect(page.getByRole("dialog")).toBeVisible();
});

test("outline distinguishes repeated headings and outgoing links expose ambiguous paths", async ({ page }) => {
  const ws = join(base, "ws");
  svc = await startService(join(base, "profile"), ws, ["--init-sample"]);
  const api = await apiSession(svc);
  for (const [path, content] of [["Hill/Map.md", "# Hill"], ["Bay/Map.md", "# Bay\n\n## Site\n\nHarbour"],
    ["Index.md", "# Index\n\n## Walk\n\nFirst\n\n## Walk\n\nSecond\n\n[[Map#Site]] and [[Absent]]"]]) {
    expect((await api("POST", "/notes", { path, content })).status).toBe(201);
  }
  await page.goto(await launchUrl(svc));
  await page.goto(`http://127.0.0.1:${svc.port}/notes?path=Index.md`);
  await page.getByRole("button", { name: "Note details" }).click();
  const outline = page.getByRole("region", { name: "Note outline" });
  await outline.getByRole("link", { name: "Walk" }).nth(1).press("Enter");
  await expect(page.locator("#h-walk-1")).toBeFocused();
  const outgoing = page.getByRole("region", { name: "Outgoing links" });
  await expect(outgoing).toContainText("Unresolved");
  await outgoing.getByRole("link", { name: "Bay/Map.md" }).press("Enter");
  await expect(page.locator("#h-site")).toBeFocused();
  await expect(page.getByText("No outgoing note links.")).toBeVisible();
  await page.goBack();
  await writeFile(join(ws, "Index.md"), "# Replacement\n\n[[Bay/Map#Site]]");
  await expect(outline.getByRole("link", { name: "Replacement" })).toBeVisible();
  await expect(outgoing.getByRole("link", { name: "Bay/Map#Site" })).toBeVisible();
});

for (const width of [1360, 390]) {
  test(`split preview renders the unsaved draft and handles outside edits at ${width}px`, async ({ page }, info) => {
    const ws = join(base, "ws");
    svc = await startService(join(base, "profile"), ws, ["--init-sample"]);
    await page.setViewportSize({ width, height: 844 });
    await page.goto(await launchUrl(svc));
    await page.goto(`http://127.0.0.1:${svc.port}/notes?path=${encodeURIComponent(NOTE)}&heading=actions`);
    const split = page.getByRole("button", { name: "Split", exact: true });
    await split.click();
    await expect(page.locator(".heading-target")).toContainText("Actions");
    const editor = page.getByRole("textbox", { name: /Markdown for/ });
    const file = join(ws, NOTE);
    const original = await readFile(file, "utf8");
    const draft = "# Split sample\n\n| Site | Count |\n| --- | --- |\n| Cove | 3 |\n\n- [x] Survey";
    await editor.fill(draft);
    await expect(page.getByRole("cell", { name: "Cove" })).toBeVisible();
    await expect(page.locator(".preview input[type=checkbox]")).toBeChecked();
    expect(await readFile(file, "utf8")).toBe(original);
    await page.getByRole("button", { name: "Preview", exact: true }).click();
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await expect(editor).toHaveValue(draft);
    await split.click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath("split.png") });
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect.poll(async () => (await readFile(file, "utf8")).replace(/\r\n/g, "\n")).toBe(draft);
    await editor.fill(draft + "\nA local change.");
    await writeFile(file, "# Changed outside\n");
    await page.getByRole("button", { name: "Compare and choose" }).click();
    await expect(page.getByTestId("compare-draft")).toContainText("A local change.");
    await expect(page.getByTestId("compare-disk")).toContainText("Changed outside");
  });
}

test("create empty folders at root and nested destinations, then reuse one after restart", async ({ page }) => {
  const ws = join(base, "ws");
  const profile = join(base, "profile");
  await mkdir(ws);
  svc = await startService(profile, ws);
  const visit = async () => {
    await page.goto(await launchUrl(svc!));
    await page.goto(`http://127.0.0.1:${svc!.port}/notes`);
  };
  await visit();
  const open = page.getByRole("button", { name: "New folder", exact: true });
  const dialog = page.getByRole("dialog", { name: "New folder" });
  const name = dialog.getByLabel("Folder name");
  const create = dialog.getByRole("button", { name: "Create folder" });
  await open.click();
  await name.fill("Survey");
  await create.click();
  await expect(page.getByTitle("Survey", { exact: true })).toBeVisible();
  await open.click();
  await name.fill("Survey");
  await create.click();
  await expect(dialog.getByText(/already has that name/)).toBeVisible();
  await name.fill(".private");
  await create.click();
  await expect(dialog.getByText(/Invalid workspace path/)).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await open.click();
  await dialog.getByLabel("Inside").selectOption("Survey");
  await name.fill("North");
  await create.click();
  await expect(page.getByTitle("Survey/North", { exact: true })).toBeVisible();
  expect(await readdir(join(ws, "Survey", "North"))).toEqual([]);
  await svc.stop();
  svc = await startService(profile, ws);
  await visit();
  await expect(page.getByTitle("Survey/North", { exact: true })).toBeVisible();
  // With no note open, the page offers Create a note, which opens the form (nexus-refresh).
  await page.getByRole("button", { name: "Create a note" }).click();
  const form = page.getByRole("form", { name: "Create a note" });
  await form.getByLabel("Title").fill("Brief");
  await form.getByLabel("Folder (optional)").fill("Survey/North");
  await form.getByRole("button", { name: "Create note" }).click();
  await expect(page.getByTitle("Survey/North/Brief.md", { exact: true })).toHaveAttribute("aria-current", "page");
  expect(await readFile(join(ws, "Survey", "North", "Brief.md"), "utf8")).toBe("# Brief\n\n");
});

test("search lands on the matching heading", async ({ page }) => {
  svc = await startService(join(base, "profile"), join(base, "ws"), ["--init-sample"]);
  await page.goto(await launchUrl(svc));
  await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Notes" }).click();
  await page.getByRole("searchbox", { name: "Search notes" }).fill("judge");
  const result = page.getByRole("region", { name: "Search results" }).getByRole("link", { name: /Kickoff, 24 November 2026 › Actions/ });
  await expect(result).toBeVisible();
  await result.click();
  await expect(page.locator(".heading-target")).toContainText("Actions");
  expect(page.url()).toContain("heading=actions");
});

test("an outside edit reloads a clean view, never discards a draft, and a deleted note can be recreated", async ({ page }) => {
  const ws = join(base, "ws");
  svc = await startService(join(base, "profile"), ws, ["--init-sample"]);
  const file = join(ws, ...NOTE.split("/"));
  await page.goto(await launchUrl(svc));
  await page.goto(`http://127.0.0.1:${svc.port}/notes?path=${encodeURIComponent(NOTE)}`);
  await expect(page.getByText("Will writes the judge instructions")).toBeVisible();

  // 1. No draft: the preview follows the file.
  await writeFile(file, (await readFile(file, "utf8")) + "\n## Added in VS Code\n\nOutside line one.\n");
  await expect(page.getByText("Outside line one.")).toBeVisible({ timeout: 4000 });

  // 2. With a draft: the draft stays, Nexus says the file changed.
  await page.getByRole("button", { name: "Edit" }).click();
  const editor = page.getByRole("textbox", { name: /Markdown for/ });
  const draft = (await editor.inputValue()) + "\nMy unsaved paragraph.\n";
  await editor.fill(draft);
  await writeFile(file, (await readFile(file, "utf8")) + "\nOutside line two.\n");
  await expect(page.getByTestId("disk-changed")).toBeVisible({ timeout: 4000 });
  await expect(editor).toHaveValue(draft);

  // Compare, then keep mine: the file gets the draft (the outside line is knowingly overwritten).
  await page.getByRole("button", { name: "Compare and choose" }).click();
  await page.getByRole("button", { name: "Overwrite with mine" }).click();
  await expect(page.getByRole("status").filter({ hasText: /^Saved$/ })).toBeVisible();
  expect(await readFile(file, "utf8")).toBe(draft);

  // 3. Deleted outside while a draft is open: the text is kept and can recreate the note.
  const draft2 = draft + "\nSecond draft.\n";
  await editor.fill(draft2);
  await unlink(file);
  await expect(page.getByTestId("deleted-outside")).toBeVisible({ timeout: 4000 });
  await expect(editor).toHaveValue(draft2);
  await page.getByRole("button", { name: "Recreate with my text" }).click();
  await expect.poll(async () => readFile(file, "utf8").catch(() => null), { timeout: 4000 }).toBe(draft2);
});

for (const width of [1360, 390]) {
  test(`the note tree reveals nested search targets and keeps duplicate names and drafts distinct at ${width}px`, async ({ page }, info) => {
    const ws = join(base, "ws");
    await mkdir(ws);
    svc = await startService(join(base, "profile"), ws);
    await page.setViewportSize({ width, height: 844 });
    await page.goto(await launchUrl(svc));
    await page.goto(`http://127.0.0.1:${svc.port}/notes`);
    await expect(page.getByText("No notes yet. Create one below.")).toBeVisible();

    const api = await apiSession(svc);
    const deep = "Atlas/Survey/North/Brief.md";
    const other = "Harbour/Brief.md";
    for (const [path, content] of [[deep, "# Ridge survey\n\n## Lantern\n\nMeet at the beacon."], [other, "# Harbour survey\n\nCheck the quay."]]) {
      expect((await api("POST", "/notes", { path, content })).status).toBe(201);
    }
    const tree = page.getByRole("list", { name: "Note files", exact: true });
    const disclosure = tree.getByTitle("Atlas", { exact: true });
    const north = tree.getByTitle("Atlas/Survey/North", { exact: true });
    const deepLink = tree.getByTitle(deep, { exact: true });
    const otherLink = tree.getByTitle(other, { exact: true });
    await expect(tree.getByRole("list", { name: "Atlas/Survey/North", exact: true }).getByRole("link", { name: "Brief" })).toBeVisible();
    await otherLink.click();
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    const editor = page.getByRole("textbox", { name: /Markdown for/ });
    await editor.fill("# Harbour draft");
    await expect(otherLink).toHaveAccessibleName(/unsaved draft/);

    await disclosure.focus();
    await page.keyboard.press("Enter");
    await expect(deepLink).toBeHidden();
    await expect(disclosure).toBeFocused();
    await page.keyboard.press("Space");
    await expect(deepLink).toBeVisible();
    await north.click();
    await disclosure.click();

    const search = page.getByRole("searchbox", { name: "Search notes" });
    await search.fill("Lantern");
    const result = page.getByRole("region", { name: "Search results" }).getByRole("link", { name: /Lantern/ });
    await result.click();
    await expect(page.locator(".heading-target")).toContainText("Lantern");
    await expect(deepLink).toHaveAttribute("aria-current", "page");
    await expect(deepLink).toBeInViewport({ ratio: 0.95 });
    await expect(otherLink).toHaveAccessibleName(/unsaved draft/);
    await expect(deepLink).toHaveAccessibleName("Brief");
    await search.fill("");
    await expect(result).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath("note-tree.png") });

    await north.click();
    await search.fill("Lantern");
    await result.click();
    await expect(deepLink).toBeVisible();
    await otherLink.click();
    await expect(editor).toHaveValue("# Harbour draft");
    expect(await readFile(join(ws, other), "utf8")).toContain("# Harbour survey");
  });
}
