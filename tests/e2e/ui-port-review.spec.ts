// UI port, task 6 (.kiro/specs/ui-port/): the fixes from the fresh design review of the combined
// port. Browser route in Edge with AI off, a temporary copy of the fictional sample and an
// isolated profile.
import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { launchUrl, startService, tempDir, type Service } from "./support";

let base: string;
let svc: Service | null = null;
test.beforeEach(async () => {
  base = await tempDir("nexus-ui-review-");
  svc = await startService(join(base, "profile"), join(base, "ws"), ["--init-sample"]);
});
test.afterEach(async () => { await svc?.stop(); svc = null; await rm(base, { recursive: true, force: true }); });

const KICKOFF = encodeURIComponent("meetings/2026-11-24 kickoff.md");
const sections = (page: Page) => page.getByRole("navigation", { name: "Sections" });
async function open(page: Page, path = "/") {
  await page.goto(await launchUrl(svc!));
  await expect(page.getByRole("heading", { name: "What do you need?" })).toBeVisible();
  if (path !== "/") await page.goto(`http://127.0.0.1:${svc!.port}${path}`);
}

test("M1: on a phone with a note open, the new-note fields wait behind a button that opens them at the title", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, `/notes?path=${KICKOFF}`);
  const form = page.getByRole("form", { name: "Create a note" });
  const title = form.getByRole("textbox", { name: "Title" });
  await expect(page.locator(".preview h1")).toBeVisible();
  await expect(title).toBeHidden();
  // The note starts near the top: only the search and the chips stand above its bar.
  expect((await page.locator(".note-bar").boundingBox())!.y).toBeLessThan(260);

  await page.getByRole("button", { name: "New note", exact: true }).click();
  await expect(title).toBeVisible();
  await expect(title).toBeFocused();

  // With no note open the page says so and offers Create a note, which opens the fields at the
  // title (nexus-refresh, after Manuscript); the shell's New note still lands on the title.
  await page.goto(`http://127.0.0.1:${svc!.port}/notes`);
  await expect(page.getByRole("heading", { name: "No note is open" })).toBeVisible();
  await page.getByRole("button", { name: "Create a note" }).click();
  await expect(page.getByRole("form", { name: "Create a note" }).getByRole("textbox", { name: "Title" })).toBeFocused();
  await page.keyboard.press("Escape");
  await page.goto(`http://127.0.0.1:${svc!.port}/notes?path=${KICKOFF}`);
  await expect(page.locator(".preview h1")).toBeVisible();
  await page.getByRole("button", { name: "New", exact: true }).click();
  await page.getByRole("menuitem", { name: "New note" }).click();
  await expect(page.getByRole("form", { name: "Create a note" }).getByRole("textbox", { name: "Title" })).toBeFocused();
});

test("M2: at 390 px the backlog fits the screen, and status and priority keep their words for assistive technology", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "/projects/NEX");
  await page.getByRole("button", { name: "Backlog" }).click();
  const table = page.getByRole("table", { name: "Issues in NEX" });
  await expect(table).toBeVisible();
  const fits = await page.locator(".backlog").evaluate((el) => el.scrollWidth <= el.clientWidth);
  expect(fits).toBe(true);
  const row = table.getByRole("row").filter({ hasText: "NEX-1" });
  await expect(row.getByRole("combobox", { name: "Status of NEX-1" })).toHaveValue("in_progress");
  await expect(row.getByRole("cell").nth(2)).toHaveText("High");
  await expect(table.getByRole("columnheader", { name: "Priority" })).toBeInViewport({ ratio: 1 });
  await expect(table.getByRole("columnheader", { name: "Due" })).toBeInViewport({ ratio: 1 });
});

test("m2 and m9: an issue raises Projects without claiming to be its page, and Not found leads back to Home", async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 900 });
  await open(page, "/issues/NEX-1");
  await expect(page.getByRole("heading", { name: /Build calendar view/ })).toBeVisible();
  const projects = sections(page).getByRole("link", { name: "Projects" });
  await expect(projects).toHaveClass(/\bis-within\b/);
  await expect(projects).not.toHaveAttribute("aria-current", /.*/);
  await expect(sections(page).getByRole("link", { name: "Home" })).not.toHaveClass(/\bis-within\b/);

  await page.goto(`http://127.0.0.1:${svc!.port}/no-such-page`);
  await expect(page.getByRole("heading", { name: "Not found" })).toBeVisible();
  await page.getByRole("link", { name: "Go to Home" }).click();
  await expect(page.getByRole("heading", { name: "What do you need?" })).toBeVisible();
});

// The headings' scroll margin (notes.css) allows for the note bar that sticks under the top bar.
test("a heading opened from a link lands below the sticky note bar, not under it", async ({ page }) => {
  // A long fictional note, so the page can scroll the heading right to the top.
  const filler = Array.from({ length: 30 }, (_, i) => `Paragraph ${i + 1} of the fictional planning notes.`).join("\n\n");
  await writeFile(join(base, "ws", "Long plan.md"), `# Long plan\n\n${filler}\n\n## Middle\n\nThe part a link opens.\n\n${filler}\n`);
  await page.setViewportSize({ width: 1360, height: 600 });
  await open(page, `/notes?path=${encodeURIComponent("Long plan.md")}&heading=middle`);
  const heading = page.locator("#h-middle");
  await expect(heading).toBeFocused();
  await expect.poll(async () => {
    const h = await heading.boundingBox();
    const b = await page.locator(".note-bar").boundingBox();
    return !!h && !!b && h.y >= b.y + b.height;
  }).toBe(true);
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
});
