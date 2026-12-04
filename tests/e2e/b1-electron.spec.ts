// B1 Electron smoke: secure window, same UI, note persists across quit and relaunch, lock released.
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { _electron as electron, expect, test, type ElectronApplication } from "@playwright/test";
import { tempDir } from "./support";
import { fictionalPdf } from "./pdf-fixture";

const require = createRequire(import.meta.url);
const electronPath = require("electron") as string;
const mainEntry = resolve("apps/desktop/dist/main.cjs");

let base: string;
test.beforeEach(async () => { base = await tempDir("nexus-electron-"); });
test.afterEach(async () => { await rm(base, { recursive: true, force: true }); });

test("Electron opens a read-only text attachment beside the workspace tree", async () => {
  const ws = join(base, "ws");
  await mkdir(ws);
  await writeFile(join(ws, "Field.txt"), "Fictional field notes.");
  await writeFile(join(ws, "Survey.pdf"), fictionalPdf());
  const app = await launch(join(base, "profile"), ws);
  try {
    const win = await app.firstWindow();
    await win.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Notes" }).click();
    await win.getByLabel("Attachments", { exact: true }).check();
    await win.getByRole("link", { name: "Field.txt" }).click();
    await expect(win.getByRole("region", { name: "File preview: Field.txt" })).toContainText("Fictional field notes.");
    expect(await readFile(join(ws, "Field.txt"), "utf8")).toBe("Fictional field notes.");
    await win.getByRole("link", { name: "Survey.pdf" }).click();
    await win.getByRole("button", { name: "Next page" }).click();
    await win.getByText("Page text", { exact: true }).click();
    await expect(win.getByText("Harbour findings", { exact: true })).toBeVisible();
  } finally { await app.close(); }
});

async function launch(profile: string, workspace: string): Promise<ElectronApplication> {
  const env = { ...process.env, NEXUS_PROFILE_DIR: profile, NEXUS_WORKSPACE: workspace, NEXUS_AUTOSAVE_DEFAULT: "off" } as Record<string, string>;
  delete env.ELECTRON_RUN_AS_NODE;
  return electron.launch({ executablePath: electronPath, args: [mainEntry], env, timeout: 60_000 });
}

test("desktop window is sandboxed, shows the same UI and keeps a note across relaunch", async () => {
  const profile = join(base, "profile");
  const ws = join(base, "workspace");
  await mkdir(ws);

  let app = await launch(profile, ws);
  let win = await app.firstWindow();
  await expect(win.getByRole("heading", { name: "What do you need?" })).toBeVisible({ timeout: 30_000 });
  expect(win.url()).not.toContain("launch=");

  const prefs = await app.evaluate(({ BrowserWindow }) => {
    // Present at runtime but missing from Electron 45's type definitions.
    type Prefs = { sandbox?: boolean; contextIsolation?: boolean; nodeIntegration?: boolean; webSecurity?: boolean };
    const wc = BrowserWindow.getAllWindows()[0]!.webContents as unknown as { getLastWebPreferences(): Prefs | null };
    const p = wc.getLastWebPreferences();
    return { sandbox: p?.sandbox, contextIsolation: p?.contextIsolation, nodeIntegration: p?.nodeIntegration, webSecurity: p?.webSecurity };
  });
  expect(prefs).toEqual({ sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true });
  // No menu bar (DEC-129), yet Ctrl+= still zooms and Ctrl+0 resets, as the default menu did.
  expect(await app.evaluate(({ Menu }) => Menu.getApplicationMenu() === null)).toBe(true);
  // Keys are sent as Electron's own input, as a keyboard's are: Playwright's skip before-input-event.
  const zoom = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.webContents.getZoomLevel());
  const press = (keyCode: string) => app.evaluate(({ BrowserWindow }, key) => { BrowserWindow.getAllWindows()[0]!.webContents.sendInputEvent({ type: "keyDown", keyCode: key, modifiers: ["control"] }); }, keyCode);
  await press("=");
  await expect.poll(zoom).toBe(0.5);
  await press("0");
  await expect.poll(zoom).toBe(0);
  expect(await win.evaluate(() => typeof (window as unknown as { require?: unknown }).require)).toBe("undefined");
  // onNavigate (B4) only receives reminder paths from main; it cannot reach anything else.
  expect(await win.evaluate(() => Object.keys(window.nexusNative ?? {}).sort())).toEqual(["appInfo", "onNavigate", "pickWorkspaceFolder", "showFolder"]); // keys go to the service vault over HTTP (DEC-045)

  await win.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Notes" }).click();
  await win.getByRole("button", { name: "Add a note" }).click();
  await win.getByRole("textbox", { name: "Title" }).fill("Desktop note");
  await win.getByRole("form", { name: "Add a note" }).getByRole("button", { name: "Add note" }).click();
  await win.getByRole("textbox", { name: /Markdown for Desktop note\.md/ }).fill("# Desktop note\n\n## Agenda\n\nWritten in Electron.\n");
  await win.getByRole("button", { name: "Save", exact: true }).click();
  await expect(win.getByRole("status").filter({ hasText: /^Saved$/ })).toBeVisible();
  expect(await readdir(join(ws, ".nexus"))).toContain("lock");

  await app.close();
  expect(await readdir(join(ws, ".nexus"))).not.toContain("lock");
  expect(await readFile(join(ws, "Desktop note.md"), "utf8")).toBe("# Desktop note\n\n## Agenda\n\nWritten in Electron.\n");

  app = await launch(profile, ws);
  win = await app.firstWindow();
  await win.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Notes" }).click();
  // Scoped to the note list: the shell's Recent notes now links to this note too (wireframe features 4.4).
  await win.getByRole("complementary", { name: "Notes" }).getByRole("link", { name: "Desktop note" }).click();
  await expect(win.getByText("Written in Electron.")).toBeVisible();
  await app.close();
});

test("desktop app refuses a workspace the browser service already holds, and says why", async () => {
  const { startService } = await import("./support");
  const ws = join(base, "workspace");
  await mkdir(ws);
  const browserService = await startService(join(base, "browser-profile"), ws);
  try {
    const lockBefore = await readFile(join(ws, ".nexus", "lock"), "utf8");
    const app = await launch(join(base, "desktop-profile"), ws);
    const win = await app.firstWindow();
    await expect(win.getByRole("heading", { name: "Workspace", exact: true })).toBeVisible({ timeout: 30_000 }); // Settings' Workspace (DEC-130)
    await expect(win.getByRole("alert")).toContainText(`open in another Nexus instance (pid ${browserService.child.pid}, port ${browserService.port})`);
    await app.close();
    expect(await readFile(join(ws, ".nexus", "lock"), "utf8")).toBe(lockBefore);
  } finally {
    await browserService.stop();
  }
});

test("the chat trigger stays single in the desktop page header across pages", async () => {
  const ws = join(base, "ws");
  await mkdir(ws);
  const app = await launch(join(base, "profile"), ws);
  try {
    const win = await app.firstWindow();
    await expect(win.getByRole("heading", { name: "What do you need?" })).toBeVisible({ timeout: 30_000 });
    const sections = win.getByRole("navigation", { name: "Sections" });
    // The button sits in the header of note and project pages only (2 December).
    for (const name of ["Notes", "Projects", "Calendar", "Graph", "Home", "Settings", "Notes"]) {
      await sections.getByRole("link", { name, exact: true }).click();
      await expect(win.getByRole("button", { name: "Chat panel" })).toHaveCount(["Notes", "Projects", "Graph"].includes(name) ? 1 : 0);
    }
  } finally { await app.close(); }
});
