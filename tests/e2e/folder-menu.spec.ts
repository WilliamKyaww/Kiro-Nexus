// A folder's menu in the notes tree, as Manuscript's (Will, 4 December 2026, DEC-140): Add note,
// Add folder, Move folder to, Bookmark, Copy path, Rename (F2) and Delete (Del), each saying what
// it did in a corner card with Undo. Every note is fictional.
import { join } from "node:path";
import { readdir, rm } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { apiSession, launchUrl, startService, tempDir, type Service } from "./support";

test("a folder's menu moves, renames and deletes it with its notes, each with Undo, and F2 and Delete work on its row", async ({ page }) => {
  const base = await tempDir("nexus-folder-menu-");
  const ws = join(base, "ws");
  let svc: Service | undefined;
  try {
    svc = await startService(join(base, "profile"), ws, ["--init-sample"]);
    const api = await apiSession(svc);
    for (const [path, content] of [["Field/Survey.md", "# Survey"], ["Field/Cove/Tide table.md", "# Tide table"], ["Archive/Old map.md", "# Old map"],
      ["Harbour log.md", "# Harbour log\n\nSee [[Survey]] and [[Tide table]]."]]) expect((await api("POST", "/notes", { path, content })).status).toBe(201);
    await page.setViewportSize({ width: 1360, height: 900 });
    await page.goto(await launchUrl(svc));
    await page.goto(`http://127.0.0.1:${svc.port}/notes?path=${encodeURIComponent("Harbour log.md")}`);
    const toast = (text: string) => page.getByTestId("action-toast").filter({ hasText: text });
    const folder = (path: string) => page.getByTitle(path, { exact: true });
    const menu = page.getByRole("menu", { name: "Folder actions" });

    // The menu, in Manuscript's order, every item with its icon; Delete is red with the bin.
    await folder("Field").click({ button: "right" });
    await expect(menu.getByRole("menuitem")).toHaveText(["Add note", "Add folder", "Move folder to", "Bookmark", "Copy path", "Rename", "Delete"].map(name => new RegExp(`^${name}`)));
    await expect(menu.getByRole("menuitem").locator("svg:first-child")).toHaveCount(7);
    await expect(menu.getByRole("menuitem", { name: "Delete" })).toHaveClass(/is-danger/);
    await expect(menu.getByRole("menuitem", { name: "Rename" })).toHaveAttribute("aria-keyshortcuts", "F2");
    // Copy path opens beside its row: the relative path, or the full path on disk.
    await menu.getByRole("menuitem", { name: "Copy path" }).click();
    const copyMenu = page.getByRole("menu", { name: "Copy path" });
    await expect(copyMenu.getByRole("menuitem")).toHaveText(["Relative path", "Full path"]);
    await copyMenu.getByRole("menuitem", { name: "Relative path" }).click();
    await expect(page.locator(".file-feedback")).toHaveText(/^Relative path (copied\.|is Field)$/);

    // Move folder to: a popup of the other folders; the folder and its notes go, and Undo brings them back.
    await folder("Field").click({ button: "right" });
    await menu.getByRole("menuitem", { name: "Move folder to" }).click();
    const move = page.getByRole("dialog", { name: "Move Field" });
    await expect(move.getByRole("button", { name: "Field/Cove" })).toHaveCount(0); // never into itself
    await move.getByRole("button", { name: "Archive", exact: true }).click();
    await expect(move).toHaveCount(0);
    await expect(toast("Moved the folder “Field” to “Archive”")).toBeVisible();
    expect((await readdir(join(ws, "Archive", "Field"))).sort()).toEqual(["Cove", "Survey.md"]);
    await toast("Moved the folder “Field” to “Archive”").getByRole("button", { name: "Undo" }).click();
    await expect(folder("Field")).toBeVisible();
    expect(await readdir(join(ws, "Archive"))).toEqual(["Old map.md"]);

    // F2 renames in place; links by name still lead to the moved notes, so nothing stops it.
    await folder("Field").focus();
    await page.keyboard.press("F2");
    const name = page.getByRole("textbox", { name: "New folder name" });
    await expect(name).toHaveValue("Field");
    await name.fill("Meadow");
    await name.press("Enter");
    await expect(folder("Meadow")).toBeFocused();
    await expect(toast("Renamed the folder “Field” to “Meadow”")).toBeVisible();
    expect((await readdir(ws)).filter(entry => entry === "Field" || entry === "Meadow")).toEqual(["Meadow"]);

    // Delete asks in a popup; its notes go to Recently deleted, and Undo restores them and the folder.
    await folder("Meadow").focus();
    await page.keyboard.press("Delete");
    const ask = page.getByRole("dialog", { name: "Delete Meadow?" });
    await expect(ask).toContainText("the 2 notes in it move to Recently deleted");
    await expect(ask.getByRole("button", { name: "Cancel" })).toBeFocused();
    await ask.getByRole("button", { name: "Delete folder" }).click();
    await expect(ask).toHaveCount(0);
    await expect(folder("Meadow")).toHaveCount(0);
    expect((await api("GET", "/trash")).body.entries).toHaveLength(2);
    await toast("Moved the folder “Meadow” to Recently deleted").getByRole("button", { name: "Undo" }).click();
    // The folder shows again with its first note back; Undo restores the notes one by one.
    await expect(folder("Meadow")).toBeVisible();
    await expect.poll(async () => (await readdir(join(ws, "Meadow"))).sort()).toEqual(["Cove", "Survey.md"]);
    await expect.poll(async () => (await api("GET", "/trash")).body.entries).toHaveLength(0);
  } finally {
    await svc?.stop();
    await rm(base, { recursive: true, force: true });
  }
});
