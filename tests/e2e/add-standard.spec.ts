// Every Add asks in a popup, opened from the top right (Will, 4 December 2026, DEC-139).
// Artefacts has one Add whose menu offers a workspace file or an HTTPS link, each in its own
// popup; Projects' and Settings' Adds sit at the right of their heads. Every file, link and name
// is fictional.
import { join } from "node:path";
import { rm, writeFile } from "node:fs/promises";
import { expect, test, type Locator } from "@playwright/test";
import { launchUrl, startService, tempDir, type Service } from "./support";

const right = async (locator: Locator) => { const box = await locator.boundingBox(); expect(box).not.toBeNull(); return box!.x + box!.width; };

test("Artefacts' one Add offers a workspace file or an HTTPS link, each in a popup; Projects' and Settings' Adds are at the right of their heads", async ({ page }) => {
  const base = await tempDir("nexus-add-standard-");
  let svc: Service | undefined;
  try {
    svc = await startService(join(base, "profile"), join(base, "ws"), ["--init-sample"]);
    await writeFile(join(base, "ws", "Lanterns.csv"), "Item,Count\r\nPaper lantern,12\r\n");
    await page.setViewportSize({ width: 1360, height: 900 });
    await page.goto(await launchUrl(svc));
    await page.goto(`http://127.0.0.1:${svc.port}/artefacts`);

    // One Add in the page's head, at its right, in place of two buttons and a form.
    const head = page.locator(".artefacts-page .page-head");
    const add = head.getByRole("button", { name: "Add artefact" });
    await expect(head.getByRole("button")).toHaveCount(1);
    expect(await right(add), "Add is at the top right of the page").toBeGreaterThan(1360 - 64);
    await add.click();
    const menu = page.getByRole("menu");
    await expect(menu.getByRole("menuitem")).toHaveText(["Workspace file", "HTTPS link"]);
    await expect(menu.locator(".menu-icon")).toHaveCount(2);

    // A workspace file: its popup, its first field ready, then the new reference is shown.
    await menu.getByRole("menuitem", { name: "Workspace file" }).click();
    const fileDialog = page.getByRole("dialog", { name: "Add workspace file" });
    await expect(fileDialog.getByLabel("Title")).toBeFocused();
    await fileDialog.getByLabel("Title").fill("Fictional lantern list");
    await fileDialog.getByLabel("Workspace file path").fill("Lanterns.csv");
    await fileDialog.getByRole("button", { name: "Add workspace file" }).click();
    await expect(fileDialog).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Artefact details" }).getByRole("heading", { name: "Fictional lantern list" })).toBeVisible();

    // An HTTPS link, the same way.
    await add.click();
    await page.getByRole("menuitem", { name: "HTTPS link" }).click();
    const linkDialog = page.getByRole("dialog", { name: "Add HTTPS link" });
    await expect(linkDialog.getByLabel("Title")).toBeFocused();
    await linkDialog.getByLabel("Title").fill("Fictional lantern source");
    await linkDialog.getByLabel("HTTPS URL").fill("https://example.test/lanterns");
    await linkDialog.getByRole("button", { name: "Add HTTPS link" }).click();
    await expect(linkDialog).toHaveCount(0);
    const library = page.getByRole("region", { name: "Artefact library" });
    await expect(library.getByRole("button", { name: /Fictional lantern list/ })).toBeVisible();
    await expect(library.getByRole("button", { name: /Fictional lantern source/ })).toBeVisible();

    // Escape adds nothing and puts focus back on Add.
    await add.click();
    await page.getByRole("menuitem", { name: "Workspace file" }).click();
    await expect(fileDialog.getByLabel("Title")).toBeFocused();
    await fileDialog.getByLabel("Title").fill("Not this one");
    await page.keyboard.press("Escape");
    await expect(fileDialog).toHaveCount(0);
    await expect(add).toBeFocused();
    await expect(library.getByRole("listitem")).toHaveCount(2);

    // Projects: Add project is the last control at the right of the head, and asks in a popup.
    await page.goto(`http://127.0.0.1:${svc.port}/projects`);
    const addProject = page.locator(".projects-view .view-head").getByRole("button", { name: "Add project" });
    expect(await right(addProject), "Add project is at the top right of the page").toBeGreaterThan(1360 - 64);
    await expect(page.getByRole("form", { name: "Add a project" })).toHaveCount(0);
    await addProject.click();
    const projectDialog = page.getByRole("dialog", { name: "Add project" });
    await expect(projectDialog.getByLabel("Key")).toBeFocused();
    await projectDialog.getByRole("button", { name: "Cancel" }).click();
    await expect(projectDialog).toHaveCount(0);
    await expect(addProject).toBeFocused();

    // Settings: Add provider sits at the right of the AI provider heading.
    await page.goto(`http://127.0.0.1:${svc.port}/settings#settings-ai`);
    const aiHead = page.locator("#settings-ai .set-group-head");
    const addProvider = aiHead.getByRole("button", { name: "Add provider" });
    await expect(addProvider).toBeVisible();
    expect(await right(aiHead) - await right(addProvider)).toBeLessThan(2);
    await expect(page.getByRole("form", { name: "Add a provider" })).toHaveCount(0);
  } finally {
    await svc?.stop();
    await rm(base, { recursive: true, force: true });
  }
});
