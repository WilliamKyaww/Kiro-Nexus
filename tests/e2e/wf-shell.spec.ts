// Wireframe features, stream C (.kiro/specs/wireframe-features/ task 4): the shell with no
// workspace, search from anywhere (Ctrl+K), recent notes and note times, and the shell's New
// menu, workspace switcher and Projects list. Fictional data only: temporary copies of the sample.
import { cp, rm } from "node:fs/promises";
import { basename, join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { apiSession, launchUrl, startService, tempDir, type Service } from "./support";

let base: string;
let svc: Service | null = null;

test.beforeEach(async () => { base = await tempDir("nexus-wf-shell-"); });
test.afterEach(async () => {
  await svc?.stop();
  svc = null;
  await rm(base, { recursive: true, force: true });
});

const sections = (page: Page) => page.getByRole("navigation", { name: "Sections" });

async function sampleCopy(name = "ws"): Promise<string> {
  const ws = join(base, name);
  await cp(join(process.cwd(), "samples", "meeting-workspace"), ws, { recursive: true });
  return ws;
}

test.describe("with no workspace open", () => {
  test("the sections that need a workspace say why, and lead to Settings' Workspace and its first field", async ({ page }) => {
    svc = await startService(join(base, "profile"));
    await page.goto(await launchUrl(svc));
    // Home welcomes a new user with the sample data and Open a folder (DEC-145).
    await expect(page.getByRole("heading", { name: "Welcome to Nexus", level: 1 })).toBeVisible();
    await expect(sections(page).getByRole("link", { name: "Home", exact: true })).not.toHaveAttribute("aria-disabled", "true");
    await page.getByRole("link", { name: "Open a folder" }).click();
    // The Workspace page is Settings' Workspace now (DEC-130).
    await expect(page).toHaveURL(/\/settings#settings-workspace$/);
    await expect(page.getByRole("heading", { name: "Workspace", level: 2 })).toBeVisible();
    for (const name of ["Notes", "Graph", "Projects", "Calendar", "Notifications"]) {
      const link = sections(page).getByRole("link", { name, exact: true });
      await expect(link, name).toHaveAttribute("aria-disabled", "true");
      await expect(link, name).toHaveAccessibleDescription("Open a workspace first");
    }
    await expect(sections(page).getByText("Open a workspace first")).toBeVisible();
    await expect(sections(page).getByRole("link", { name: "Settings", exact: true })).not.toHaveAttribute("aria-disabled", "true");

    // From another category, by keyboard: the link leads to Settings' Workspace and moves focus.
    await sections(page).getByRole("link", { name: "Settings", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
    await expect(page.getByLabel("Folder path")).toHaveCount(0);
    await sections(page).getByRole("link", { name: "Notes", exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/settings#settings-workspace$/);
    await expect(page.getByLabel("Folder path")).toBeFocused();
    // And by pointer, from Settings' Workspace itself.
    await page.getByRole("heading", { name: "Settings", level: 1 }).click();
    await sections(page).getByRole("link", { name: "Calendar", exact: true }).click({ force: true });
    await expect(page).toHaveURL(/\/settings#settings-workspace$/);
    await expect(page.getByLabel("Folder path")).toBeFocused();

    // A direct address goes there too, and so does the old Workspace page's address.
    await page.goto(`http://127.0.0.1:${svc.port}/notes`);
    await expect(page).toHaveURL(/\/settings#settings-workspace$/);
    await page.goto(`http://127.0.0.1:${svc.port}/workspace`);
    await expect(page).toHaveURL(/\/settings#settings-workspace$/);
  });

  test("Settings works: appearance and providers, and says no workspace is open for the rest", async ({ page }) => {
    svc = await startService(join(base, "profile"));
    await page.goto(await launchUrl(svc));
    await page.goto(`http://127.0.0.1:${svc.port}/settings`);
    await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
    await expect(page).toHaveURL(/\/settings$/);
    await page.getByRole("group", { name: "Mode" }).getByRole("radio", { name: /Dark/ }).check();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    // One category at a time (2 December); Editing needs a workspace, so it is not offered. The
    // Project management group follows the rest (DEC-143).
    const categories = page.getByRole("navigation", { name: "Settings categories" });
    await expect(categories.getByRole("link")).toHaveText(["Appearance", "Date and time", "Workspace", "AI", "Reminders", "Sample data", "Projects", "Calendar", "Timetable"]);
    await categories.getByRole("link", { name: "AI" }).click();
    await expect(page.getByRole("button", { name: "Add provider" })).toBeVisible();
    await expect(page.getByRole("group", { name: "Mode" })).toHaveCount(0);
    await categories.getByRole("link", { name: "Workspace" }).click();
    await expect(page.locator("#settings-workspace")).toContainText("No workspace is open");
    await categories.getByRole("link", { name: "Reminders" }).click();
    await expect(page.locator("#reminders")).toContainText("No workspace is open");
    await expect(page.getByRole("form", { name: "Reminder settings" })).toHaveCount(0);
  });

  test("Home's sample field starts with the suggested folder, which can be changed, and opens the sample there", async ({ page }) => {
    svc = await startService(join(base, "profile"));
    const api = await apiSession(svc);
    const suggested = (await api("GET", "/workspace")).body.suggestedSamplePath as string;
    expect(suggested).toMatch(/Nexus sample/);
    await page.goto(await launchUrl(svc));
    const field = page.getByLabel("New folder for the sample workspace");
    await expect(field).toHaveValue(suggested);
    // The suggestion is only a start: a temporary folder is used here, never the real Documents.
    const target = join(base, "sample-copy");
    await field.fill(target);
    await page.getByRole("button", { name: "Add sample data" }).click();
    // The corner card comes once the sample is in; Home may show the workspace a moment before.
    await expect(page.getByText(/^Opened “sample-copy” with the sample data: 14 notes/)).toBeVisible();
    await expect(page.getByRole("heading", { name: "What do you need?", level: 1 })).toBeVisible();
    await expect(sections(page).getByRole("link", { name: "Notes", exact: true })).not.toHaveAttribute("aria-disabled", "true");
    expect((await api("GET", "/workspace")).body.workspace.root).toBe(target);
    expect((await api("GET", "/sample-data")).body.state).toBe("added");
  });

  test("search offers only the pages that open without a workspace", async ({ page }) => {
    svc = await startService(join(base, "profile"));
    await page.goto(await launchUrl(svc));
    await page.getByRole("button", { name: "Search", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Search notes, issues and pages" });
    await expect(dialog.getByRole("option")).toHaveText([/Home/, /Keys/, /Settings/, /Workspace/]);
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Keys", level: 1 })).toBeVisible(); // the second page that opens without a workspace
  });
});

const SHOTS = process.env.NEXUS_SHELL_SHOTS;
const KICKOFF = "meetings/2026-11-24 kickoff.md";
const palette = (page: Page) => page.getByRole("dialog", { name: "Search notes, issues and pages" });
const combobox = (page: Page) => palette(page).getByRole("combobox", { name: "Search notes, issues and pages" });
const activeOption = (page: Page) => palette(page).locator('[role="option"][aria-selected="true"]');

test.describe("search from anywhere", () => {
  test("Ctrl+K and the Search button open a dialog of pages, issues and notes that the keys drive", async ({ page }) => {
    svc = await startService(join(base, "profile"), await sampleCopy());
    await page.goto(await launchUrl(svc));
    await expect(page.getByRole("heading", { name: "What do you need?" })).toBeVisible();

    // The button, with its shortcut, then Escape back to it.
    const button = page.getByRole("button", { name: "Search", exact: true });
    await expect(button).toHaveAttribute("aria-keyshortcuts", "Control+K");
    await button.click();
    await expect(palette(page)).toBeVisible();
    await expect(combobox(page)).toBeFocused();
    await expect(combobox(page)).toHaveAttribute("aria-expanded", "true");
    await expect(combobox(page)).toHaveAttribute("aria-controls", "palette-list");
    await expect(palette(page).getByRole("group", { name: "Pages" }).getByRole("option"))
      .toHaveText([/^Home/, /^Chat/, /^Agents/, /^Capabilities/, /^Scheduled jobs/, /^Artefacts/, /^Messaging/, /^Notes/, /^Graph/, /^Projects/, /^Calendar/, /^Timetable/, /^Notifications/, /^Keys/, /^Settings/, /^Workspace/]);
    await expect(activeOption(page)).toContainText("Home");
    await page.keyboard.press("ArrowDown");
    await expect(activeOption(page)).toContainText("Chat");
    const activeId = await activeOption(page).getAttribute("id");
    await expect(combobox(page)).toHaveAttribute("aria-activedescendant", activeId!);
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowUp");
    await expect(activeOption(page)).toContainText("Workspace"); // wraps
    await page.keyboard.press("Escape");
    await expect(palette(page)).toBeHidden();
    await expect(button).toBeFocused();

    // From inside a text field: the note editor keeps its text and gets focus back.
    await page.goto(`http://127.0.0.1:${svc.port}/notes?path=${encodeURIComponent(KICKOFF)}`);
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    const editor = page.getByRole("textbox", { name: /Markdown for/ });
    await editor.focus();
    await page.keyboard.press("Control+k");
    await expect(combobox(page)).toBeFocused();
    await page.keyboard.type("calendar");
    await expect(palette(page).getByRole("group", { name: "Pages" }).getByRole("option")).toHaveText([/^Calendar/]);
    await expect(palette(page).getByRole("group", { name: "Issues" }).getByRole("option")).toHaveText([/NEX-1 Build calendar view.*In progress/]);
    await expect(palette(page).getByRole("group", { name: "Notes" }).getByRole("option").first()).toContainText("Kickoff, 24 November 2026 › Actions");
    await page.keyboard.press("Escape");
    await expect(editor).toBeFocused();
    await expect(editor).toHaveValue(/Hein builds the calendar view/);

    // Cmd+K too; an issue opens its page.
    await page.keyboard.press("Meta+k");
    await expect(combobox(page)).toBeFocused();
    await page.keyboard.type("NEX-1");
    await expect(activeOption(page)).toContainText("NEX-1 Build calendar view");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/issues\/NEX-1$/);
    await expect(page.getByRole("heading", { name: "NEX-1 Build calendar view" })).toBeVisible();
    await expect(palette(page)).toBeHidden();

    // A note section opens the note at that heading.
    await page.keyboard.press("Control+k");
    await page.keyboard.type("judge instructions");
    await expect(activeOption(page)).toContainText("Kickoff, 24 November 2026 › Actions");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/heading=actions/);
    await expect(page.locator(".heading-target")).toContainText("Actions");
    await expect(page.locator(".heading-target")).toBeFocused();
  });

  test("issues created or renamed meanwhile are found without a restart, and nothing matching says so", async ({ page }) => {
    svc = await startService(join(base, "profile"), await sampleCopy());
    const api = await apiSession(svc);
    await page.goto(await launchUrl(svc));
    await expect(page.getByRole("heading", { name: "What do you need?" })).toBeVisible();
    const projectId = (await api("GET", "/projects")).body.projects[0].id;
    expect((await api("POST", "/issues", { projectId, title: "Order fictional quince crates" })).status).toBe(201);
    await page.keyboard.press("Control+k");
    await page.keyboard.type("quince");
    await expect(palette(page).getByRole("group", { name: "Issues" }).getByRole("option")).toHaveText([/NEX-2 Order fictional quince crates.*To do/]);
    await palette(page).getByRole("option", { name: /quince/ }).click();
    await expect(page).toHaveURL(/\/issues\/NEX-2$/);

    await page.keyboard.press("Control+k");
    await page.keyboard.type("zzyzx");
    await expect(palette(page).getByText("No pages, issues or notes match “zzyzx”.")).toBeVisible();
    await expect(combobox(page)).toHaveAttribute("aria-expanded", "false");
    // A press on the backdrop closes it too.
    await page.mouse.click(5, 5);
    await expect(palette(page)).toBeHidden();
  });
});

test.describe("recent notes and note times", () => {
  test("the shell lists recent notes, newest first, and follows saves and outside edits", async ({ page }) => {
    const ws = await sampleCopy();
    svc = await startService(join(base, "profile"), ws);
    const api = await apiSession(svc);
    await page.goto(await launchUrl(svc));
    const recent = page.getByRole("navigation", { name: "Recent notes" });
    await expect(recent.getByRole("link")).toHaveText(["Kickoff, 24 November 2026"]);

    expect((await api("POST", "/notes", { path: "plans/retro.md", content: "# Fictional retrospective\n\nText.\n" })).status).toBe(201);
    await expect(recent.getByRole("link")).toHaveText(["Fictional retrospective", "Kickoff, 24 November 2026"]);
    const { writeFile } = await import("node:fs/promises");
    await writeFile(join(ws, "outside.md"), "Written in another editor, with no heading.\n");
    await expect(recent.getByRole("link").first()).toHaveText("outside", { timeout: 5000 });
    await recent.getByRole("link", { name: "Fictional retrospective" }).click();
    await expect(page).toHaveURL(/path=plans%2Fretro\.md/);
    await expect(recent.getByRole("link", { name: "Fictional retrospective" })).toHaveAttribute("aria-current", "page");
    // The section links are still the only links in "Sections".
    await expect(sections(page).getByRole("link")).toHaveText(["Home", "Chat", "Agents", "Capabilities", "Scheduled jobs", "Artefacts", "Messaging", "Notes", "Graph", "Projects", "Calendar", "Timetable", "Notifications", "Keys", "Settings"]);
  });

  test("a note says when it was edited, exactly on hover and for assistive technology, next to Saved", async ({ page }) => {
    const ws = await sampleCopy();
    const { utimes } = await import("node:fs/promises");
    const file = join(ws, ...KICKOFF.split("/"));
    await utimes(file, new Date("2025-11-23T09:00:00Z"), new Date("2025-11-23T09:00:00Z"));
    svc = await startService(join(base, "profile"), ws);
    await page.goto(await launchUrl(svc));
    await page.goto(`http://127.0.0.1:${svc.port}/notes?path=${encodeURIComponent(KICKOFF)}`);
    const edited = page.getByTestId("note-edited");
    await expect(page.locator(".save-state")).toHaveText("Saved");
    await expect(edited).toContainText("edited 23 Nov 2025");
    const time = edited.locator("time");
    await expect(time).toHaveAttribute("datetime", "2025-11-23T09:00:00.000Z");
    await expect(time).toHaveAttribute("title", /^Sunday 23 November 2025 at \d\d:\d\d$/);
    await expect(edited.locator(".visually-hidden")).toHaveText(/^, on Sunday 23 November 2025 at \d\d:\d\d$/);

    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await page.getByRole("textbox", { name: /Markdown for/ }).press("Control+End");
    await page.keyboard.type(" Edited in a fictional test.");
    await page.keyboard.press("Control+s");
    await expect(page.getByRole("status").filter({ hasText: /^Saved$/ })).toBeVisible();
    await expect(edited).toContainText("edited just now");
    await expect(page.getByRole("navigation", { name: "Recent notes" }).getByRole("link").first()).toHaveText("Kickoff, 24 November 2026");
  });
});

test.describe("the shell's New menu, workspace switcher and projects", () => {
  test("New opens the note, issue and event forms, by keyboard and pointer", async ({ page }) => {
    svc = await startService(join(base, "profile"), await sampleCopy());
    await page.goto(await launchUrl(svc));
    const newButton = page.getByRole("button", { name: "Add", exact: true });
    await expect(newButton).toHaveAttribute("aria-haspopup", "menu");
    await expect(newButton).toHaveAttribute("aria-expanded", "false");
    await newButton.focus();
    await page.keyboard.press("Enter");
    await expect(newButton).toHaveAttribute("aria-expanded", "true");
    const menu = page.getByRole("menu");
    await expect(menu.getByRole("menuitem")).toHaveText(["Add note", "Add issue", "Add event"]);
    await expect(menu.getByRole("menuitem", { name: "Add note" })).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(menu.getByRole("menuitem", { name: "Add issue" })).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowUp");
    await expect(menu.getByRole("menuitem", { name: "Add event" })).toBeFocused(); // wraps
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(newButton).toBeFocused();

    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter"); // Add note
    await expect(page).toHaveURL(/\/notes$/);
    await expect(page.getByRole("textbox", { name: "Title" })).toBeFocused();
    await page.keyboard.press("Escape"); // the new-note form is a dialog (nexus-refresh)

    await newButton.click();
    await page.getByRole("menuitem", { name: "Add issue" }).click();
    await expect(page).toHaveURL(/\/projects\/NEX(\?new=issue)?$/);
    await expect(page.getByRole("dialog", { name: "Add issue" })).toBeVisible();
    await page.keyboard.press("Escape");

    await newButton.click();
    await page.getByRole("menuitem", { name: "Add event" }).click();
    await expect(page).toHaveURL(/\/calendar(\?new=event)?$/);
  });

  test("the Projects list opens each board, and the workspace switcher moves between recent workspaces", async ({ page }) => {
    const first = await sampleCopy("first");
    const second = await sampleCopy("second");
    const { readFile, writeFile } = await import("node:fs/promises");
    const manifest = join(second, ".nexus", "workspace.json");
    await writeFile(manifest, JSON.stringify({ ...JSON.parse(await readFile(manifest, "utf8")), name: "Fictional second team" }, null, 2) + "\n");
    svc = await startService(join(base, "profile"), first);
    const api = await apiSession(svc);
    expect((await api("POST", "/workspace/open", { path: second })).status).toBe(200);
    expect((await api("POST", "/workspace/open", { path: first })).status).toBe(200);
    const firstName = (await api("GET", "/workspace")).body.workspace.name as string;
    await page.goto(await launchUrl(svc));

    await sections(page).getByRole("link", { name: "Projects", exact: true }).click();
    await page.getByRole("list", { name: "Boards" }).getByRole("link", { name: /Nexus hackathon/ }).click();
    await expect(page).toHaveURL(/\/projects\/NEX$/);

    const switcher = page.getByRole("button", { name: `Workspace: ${firstName}` });
    await expect(switcher).toHaveAttribute("aria-haspopup", "menu");
    await switcher.click();
    // As Manuscript's vault menu (DEC-130): the workspace open now, its folder, the recent ones,
    // Open folder as workspace and Manage workspaces. A browser tab copies the folder's path.
    const menu = page.getByRole("menu");
    await expect(menu.locator(".menu-heading")).toHaveText(["Open now", "Recent workspaces"]);
    await expect(menu.locator(".menu-note")).toContainText(first);
    await expect(menu.getByRole("menuitem")).toHaveText(["Copy the folder path", /^second/, "Open folder as workspace", "Manage workspaces"]);
    await expect(menu.getByRole("menuitem", { name: /^second/ })).toContainText(second);
    await menu.getByRole("menuitem", { name: /^second/ }).click();
    await expect(page.getByRole("button", { name: "Workspace: Fictional second team" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "What do you need?" })).toBeVisible();
    await expect(page.getByTestId("action-toast")).toContainText("Opened “second”");
    expect((await api("GET", "/workspace")).body.workspace.root).toBe(second);

    await page.getByRole("button", { name: "Workspace: Fictional second team" }).click();
    // Open folder as workspace is a popup, as Manuscript's (2 December): choose a folder in Nexus's
    // own folder browser (a browser tab cannot learn a picked folder's path), then open it.
    await page.getByRole("menuitem", { name: "Open folder as workspace" }).click();
    const dialog = page.getByRole("dialog", { name: "Open folder as workspace" });
    await expect(dialog.getByLabel("Or type its path")).toBeFocused();
    await dialog.getByRole("button", { name: "Choose a folder" }).click();
    const listing = dialog.getByRole("list", { name: /^Folders in / });
    await expect(listing.getByRole("button", { name: /Nexus workspace/ })).toHaveCount(2);
    await listing.getByRole("button", { name: new RegExp(`^${basename(first)}`) }).click();
    await dialog.getByRole("button", { name: "Use this folder" }).click();
    await expect(dialog.getByLabel("Or type its path")).toHaveValue(first);
    await dialog.getByRole("button", { name: "Open", exact: true }).click();
    await expect(page.getByRole("button", { name: `Workspace: ${firstName}` })).toBeVisible();
    expect((await api("GET", "/workspace")).body.workspace.root).toBe(first);

    // Remove from the list (DEC-122): the folder stays on disk, and the open one cannot go.
    // Manage workspaces is Settings' Workspace (DEC-130).
    await page.getByRole("button", { name: `Workspace: ${firstName}` }).click();
    await page.getByRole("menuitem", { name: "Manage workspaces" }).click();
    await expect(page).toHaveURL(/\/settings#settings-workspace$/);
    const recent = page.getByRole("list", { name: "Recent workspaces" });
    await expect(recent.getByRole("button", { name: `Remove ${first} from the list` })).toHaveCount(0);
    await recent.getByRole("button", { name: `Remove ${second} from the list` }).click();
    // A corner card says so, with Undo, which puts it back; Redo takes it off again (DEC-131).
    const card = page.getByTestId("action-toast").filter({ hasText: "Removed “second” from the list. The folder is still on disk." });
    await expect(card).toBeVisible();
    await expect(recent.getByText(second)).toHaveCount(0);
    expect((await api("GET", "/workspace")).body.recent.map((r: { path: string }) => r.path)).toEqual([first]);
    await card.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByTestId("action-toast").filter({ hasText: "Undone: Removed “second”" })).toBeVisible();
    await expect(recent.getByText(second)).toBeVisible();
    expect((await api("GET", "/workspace")).body.recent.map((r: { path: string }) => r.path)).toEqual([first, second]);
    await page.getByTestId("action-toast").filter({ hasText: "Undone:" }).getByRole("button", { name: "Redo" }).click();
    await expect(recent.getByText(second)).toHaveCount(0);
    expect((await api("GET", "/workspace")).body.recent.map((r: { path: string }) => r.path)).toEqual([first]);
    await expect(readFile(manifest, "utf8")).resolves.toContain("Fictional second team");
    const refused = await api("POST", "/workspace/forget", { path: first });
    expect([refused.status, refused.body.error.code]).toEqual([409, "CONFLICT"]);
    await page.getByRole("button", { name: `Workspace: ${firstName}` }).click();
    await expect(page.getByRole("menu").getByRole("menuitem")).toHaveText(["Copy the folder path", "Open folder as workspace", "Manage workspaces"]);
  });

  test("at 390 px the shell stays usable: search, New, the lists behind one button and the Dark mode switch", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    svc = await startService(join(base, "profile"), await sampleCopy());
    await page.goto(await launchUrl(svc));
    await expect(page.getByRole("button", { name: "Search", exact: true })).toBeInViewport();
    await expect(page.getByRole("button", { name: "Add", exact: true })).toBeInViewport();
    await expect(page.getByRole("link", { name: "Open the kickoff meeting note" })).toBeInViewport();
    // UI port: at 390 px the lists are in the navigation drawer, so the one button is the top
    // bar's menu button (it replaced "Recent notes and projects").
    const more = page.getByRole("button", { name: "Open navigation" });
    await expect(more).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByRole("navigation", { name: "Recent notes" })).toBeHidden();
    await more.click();
    await expect(more).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("navigation", { name: "Recent notes" }).getByRole("link")).toHaveText(["Kickoff, 24 November 2026"]);
    await page.keyboard.press("Escape"); // UI port: close the drawer again before the rest of the checks
    await expect(page.getByRole("navigation", { name: "Recent notes" })).toBeHidden();
    await page.getByRole("switch", { name: "Dark mode" }).scrollIntoViewIfNeeded();
    await expect(page.getByRole("switch", { name: "Dark mode" })).toBeInViewport();

    await page.keyboard.press("Control+k");
    const box = await palette(page).boundingBox();
    expect(box && box.x >= 0 && box.x + box.width <= 390).toBe(true);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    const menuBox = await page.getByRole("menu").boundingBox();
    expect(menuBox && menuBox.x >= 0 && menuBox.x + menuBox.width <= 390).toBe(true);
  });
});

test("evidence: screenshots of the shell in both themes, at desktop and 390 px", async ({ page }) => {
  test.skip(!SHOTS, "set NEXUS_SHELL_SHOTS to a folder to capture the screenshots");
  test.setTimeout(240_000);
  const { mkdir } = await import("node:fs/promises");
  await mkdir(SHOTS!, { recursive: true });
  svc = await startService(join(base, "profile"), await sampleCopy());
  await page.goto(await launchUrl(svc));
  const shoot = async (name: string) => { await page.waitForTimeout(250); await page.screenshot({ path: join(SHOTS!, `${name}.png`) }); };
  for (const [w, h, size] of [[1360, 900, "desktop"], [390, 844, "mobile"]] as const) {
    await page.setViewportSize({ width: w, height: h });
    for (const theme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: theme });
      const prefix = `${size}-${theme}`;
      await page.goto(`http://127.0.0.1:${svc.port}/`);
      await expect(page.getByRole("heading", { name: "What do you need?" })).toBeVisible();
      await shoot(`${prefix}-home`);
      // UI port: on a phone the lists and the workspace switcher are in the navigation drawer.
      if (size === "mobile") { await page.getByRole("button", { name: "Open navigation" }).click(); await shoot(`${prefix}-lists`); await page.keyboard.press("Escape"); }
      await page.getByRole("button", { name: "Add", exact: true }).click();
      await shoot(`${prefix}-new-menu`);
      await page.keyboard.press("Escape");
      if (size === "mobile") await page.getByRole("button", { name: "Open navigation" }).click();
      await page.locator("#sidebar").getByRole("button", { name: /^Workspace:/ }).click();
      await shoot(`${prefix}-workspace-menu`);
      await page.keyboard.press("Escape");
      if (size === "mobile") await page.keyboard.press("Escape");
      await page.keyboard.press("Control+k");
      await page.keyboard.type("calendar");
      await expect(palette(page).getByRole("group", { name: "Notes" })).toBeVisible();
      await shoot(`${prefix}-search`);
      await page.keyboard.press("Escape");
      await page.goto(`http://127.0.0.1:${svc.port}/notes?path=${encodeURIComponent(KICKOFF)}`);
      await expect(page.getByTestId("note-edited")).toBeVisible();
      await shoot(`${prefix}-note`);
    }
  }
  // No workspace: a second service on a fresh profile.
  const bare = await startService(join(base, "bare-profile"));
  try {
    await page.setViewportSize({ width: 1360, height: 900 });
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto(await launchUrl(bare));
    await expect(page.getByRole("heading", { name: "Workspace", level: 2 })).toBeVisible();
    await shoot("desktop-light-no-workspace");
    await page.setViewportSize({ width: 390, height: 844 });
    await shoot("mobile-light-no-workspace");
  } finally {
    await bare.stop();
  }
});
