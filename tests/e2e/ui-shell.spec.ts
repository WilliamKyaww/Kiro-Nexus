// UI port, phase 1 (.kiro/specs/ui-port/ task 1): the shell, the drawer, the floating review bar
// and the glow, in the wireframe's design. Browser route in Edge with AI off, a temporary copy
// of the fictional sample and an isolated profile.
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { launchUrl, startService, tempDir, type Service } from "./support";

let base: string;
let svc: Service | null = null;
test.beforeEach(async () => {
  base = await tempDir("nexus-ui-shell-");
  svc = await startService(join(base, "profile"), join(base, "ws"), ["--init-sample"]);
});
test.afterEach(async () => { await svc?.stop(); svc = null; await rm(base, { recursive: true, force: true }); });

const banner = (page: Page) => page.getByRole("banner");
const sections = (page: Page) => page.getByRole("navigation", { name: "Sections" });
const menuButton = (page: Page) => page.getByRole("button", { name: "Open navigation" });
const bar = (page: Page) => page.getByRole("region", { name: "Changes awaiting review" });
const box = async (page: Page, selector: string) => (await page.locator(selector).first().boundingBox())!;
/** The computed colour a token resolves to on this page, as rgb(). */
const tokenColour = (page: Page, token: string) => page.evaluate((t) => {
  const probe = document.createElement("div");
  probe.style.color = `var(${t})`;
  document.body.append(probe);
  const value = getComputedStyle(probe).color;
  probe.remove();
  return value;
}, token);

async function open(page: Page) {
  await page.goto(await launchUrl(svc!));
  await expect(page.getByRole("heading", { name: "What do you need?" })).toBeVisible();
}

test("at 1360 px: a sticky 52 px top bar, a 236 px side bar with Settings at the bottom, and the panel as a sheet", async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 900 });
  await page.emulateMedia({ colorScheme: "light" });
  await open(page);

  // The top bar: the brand, search with its shortcut, the Dark mode switch and New.
  const top = (await banner(page).boundingBox())!;
  expect(top.y).toBe(0);
  expect(top.height).toBe(52);
  await expect(banner(page)).toContainText("Nexus");
  const search = banner(page).getByRole("button", { name: "Search", exact: true });
  await expect(search).toHaveAttribute("aria-keyshortcuts", "Control+K");
  await expect(search).toContainText("Search notes and issues");
  await expect(search.locator("kbd")).toHaveText(["Ctrl", "K"]);
  await expect(banner(page).getByRole("switch", { name: "Dark mode" })).toBeVisible();
  await expect(banner(page).getByRole("button", { name: "New", exact: true })).toBeVisible();
  await expect(menuButton(page)).toBeHidden();
  await search.click();
  await expect(page.getByRole("dialog", { name: "Search notes, issues and pages" })).toBeVisible();
  const dialog = (await page.getByRole("dialog", { name: "Search notes, issues and pages" }).boundingBox())!;
  expect(Math.round(dialog.width)).toBe(600);
  await page.keyboard.press("Escape");
  await expect(search).toBeFocused();

  // The side bar: the workspace switcher, the sections with the current one raised, the lists,
  // and Settings pinned to the bottom, all under the top bar.
  const side = await box(page, "#sidebar");
  expect(side.x).toBe(0);
  expect(side.width).toBe(236);
  expect(side.y).toBe(52);
  await expect(sections(page).getByRole("button", { name: /^Workspace:/ })).toBeVisible();
  const home = sections(page).getByRole("link", { name: "Home", exact: true });
  await expect(home).toHaveAttribute("aria-current", "page");
  expect(await home.locator("svg").evaluate((el) => getComputedStyle(el).color)).toBe(await tokenColour(page, "--accent-icon"));
  const settings = (await sections(page).getByRole("link", { name: "Settings", exact: true }).boundingBox())!;
  const recent = (await page.getByRole("navigation", { name: "Recent notes" }).boundingBox())!;
  expect(settings.y).toBeGreaterThan(recent.y + recent.height - 1);
  expect(settings.y + settings.height).toBeGreaterThan(900 - 70); // at the bottom, above the live status

  // The panel: a sheet 10 px in from the right and bottom, a hairline border and 12 px corners.
  const panel = await box(page, "main#main");
  const width = await page.evaluate(() => document.documentElement.clientWidth);
  expect(panel.x).toBe(236);
  expect(Math.round(panel.x + panel.width)).toBe(width - 10);
  expect(panel.y).toBe(52);
  const look = await page.locator("main#main").evaluate((el) => { const s = getComputedStyle(el); return { radius: s.borderTopLeftRadius, border: s.borderTopWidth }; });
  expect(look).toEqual({ radius: "12px", border: "1px" });

  // The window scrolls, not the panel: the top bar and the side bar stay in view.
  await page.goto(`http://127.0.0.1:${svc!.port}/issues/NEX-1`);
  // 440, not 600: the ported issue page puts its properties beside the body, so it is shorter and needs a lower window to scroll.
  await page.setViewportSize({ width: 1360, height: 440 });
  await expect(page.getByRole("heading", { name: "NEX-1 Build calendar view" })).toBeVisible();
  await page.mouse.move(700, 400);
  await page.mouse.wheel(0, 3000);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  expect((await banner(page).boundingBox())!.y).toBe(0);
  expect((await box(page, "#sidebar")).y).toBe(52);
  await expect(sections(page).getByRole("link", { name: "Settings", exact: true })).toBeInViewport();
  expect(await page.locator("main#main").evaluate((el) => getComputedStyle(el).overflowY)).toBe("visible");
});

test("at 390 px the side bar is a drawer: the menu button opens it, and Escape, the scrim or a link close it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await expect(menuButton(page)).toBeVisible();
  await expect(menuButton(page)).toHaveAttribute("aria-controls", "sidebar");
  await expect(menuButton(page)).toHaveAttribute("aria-expanded", "false");
  await expect(sections(page)).toBeHidden();
  // The panel fills the width, with no margin or corners.
  const panel = await box(page, "main#main");
  expect(panel.x).toBe(0);
  expect(Math.round(panel.width)).toBe(390);
  expect(await page.locator("main#main").evaluate((el) => getComputedStyle(el).borderTopLeftRadius)).toBe("0px");

  // Open: a 268 px drawer over a scrim, with focus inside it.
  await menuButton(page).click();
  await expect(menuButton(page)).toHaveAttribute("aria-expanded", "true");
  await expect(sections(page)).toBeVisible();
  await expect(page.locator(".scrim")).toBeVisible();
  await expect.poll(async () => Math.round((await box(page, "#sidebar")).x)).toBe(0);
  const drawer = await box(page, "#sidebar");
  expect(Math.round(drawer.width)).toBe(268);
  expect([Math.round(drawer.y), Math.round(drawer.y + drawer.height)]).toEqual([52, 844]); // from the top bar to the bottom
  const scrim = await box(page, ".scrim");
  expect([Math.round(scrim.x), Math.round(scrim.y), Math.round(scrim.width), Math.round(scrim.y + scrim.height)]).toEqual([0, 52, 390, 844]);
  expect(await page.evaluate(() => !!document.activeElement?.closest("#sidebar"))).toBe(true);
  await expect(page.getByRole("navigation", { name: "Recent notes" }).getByRole("link")).toHaveText(["Kickoff, 24 November 2026"]);

  // Escape closes it and gives focus back to the menu button.
  await page.keyboard.press("Escape");
  await expect(menuButton(page)).toHaveAttribute("aria-expanded", "false");
  await expect(sections(page)).toBeHidden();
  await expect(menuButton(page)).toBeFocused();

  // So does a press on the scrim.
  await menuButton(page).click();
  await expect(sections(page)).toBeVisible();
  await page.mouse.click(340, 500);
  await expect(sections(page)).toBeHidden();
  await expect(menuButton(page)).toBeFocused();

  // Choosing a link goes there and closes it.
  await menuButton(page).click();
  await sections(page).getByRole("link", { name: "Calendar", exact: true }).click();
  await expect(page).toHaveURL(/\/calendar/);
  await expect(menuButton(page)).toHaveAttribute("aria-expanded", "false");
  await expect(sections(page)).toBeHidden();
  await expect(menuButton(page)).toBeFocused();
});

test("at 390 px search and New are 34 px icon buttons that keep their names, and the switch keeps its name", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const search = banner(page).getByRole("button", { name: "Search", exact: true });
  const add = banner(page).getByRole("button", { name: "New", exact: true });
  const toggle = banner(page).getByRole("switch", { name: "Dark mode" });
  for (const [name, control] of [["Search", search], ["New", add]] as const) {
    const b = (await control.boundingBox())!;
    expect(Math.round(b.width), name).toBe(34);
    expect(b.x + b.width, name).toBeLessThanOrEqual(390);
  }
  await expect(search.locator(".keys")).toBeHidden();
  await expect(toggle).toBeInViewport();
  // The label is off screen but still names the switch; the icon and the knob show the state.
  expect(await toggle.locator(".theme-switch-label").evaluate((el) => el.getBoundingClientRect().width)).toBeLessThanOrEqual(1);
  await toggle.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await search.click();
  await expect(page.getByRole("dialog", { name: "Search notes, issues and pages" })).toBeVisible();
  await page.keyboard.press("Escape");
  await add.click();
  await expect(page.getByRole("menu")).toBeVisible();
});

for (const [label, viewport] of [["1360 px", { width: 1360, height: 900 }], ["390 px", { width: 390, height: 844 }]] as const) {
  test(`at ${label} the review bar floats over the panel and never covers its target or the panel's end`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.emulateMedia({ colorScheme: "light" });
    await open(page);
    await page.getByRole("button", { name: "Apply demo changes (fixed, not AI)" }).click();
    await expect(bar(page)).toContainText("Change 1 of 2");
    const block = page.locator(".pending-block");
    await expect(block).toBeFocused();

    // Floating: 10 px above the bottom, 14 px corners, centred over the panel, at most 860 px.
    const b = (await bar(page).boundingBox())!;
    expect(Math.round(b.y + b.height)).toBe(viewport.height - 10);
    expect(b.width).toBeLessThanOrEqual(860);
    const panel = await box(page, "main#main");
    expect(Math.abs((b.x + b.width / 2) - (panel.x + panel.width / 2))).toBeLessThanOrEqual(2);
    expect(await bar(page).evaluate((el) => getComputedStyle(el).borderTopLeftRadius)).toBe("14px");
    expect(await bar(page).evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(await tokenColour(page, "--rb-bg"));
    await expect(bar(page).getByText("Pending", { exact: true })).toBeVisible();
    for (const name of ["Previous", "Next", "Reject", "Accept"]) await expect(bar(page).getByRole("button", { name, exact: true })).toBeInViewport();

    // The target sits between the top bar and the review bar.
    await expect.poll(async () => {
      const t = await block.boundingBox();
      const r = await bar(page).boundingBox();
      return !!t && !!r && t.y >= 52 && t.y + t.height <= r.y;
    }).toBe(true);

    // Scrolled to the end, the panel still ends above the bar (the Bar Never Covers Rule).
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect.poll(async () => {
      const m = await page.locator("main#main").boundingBox();
      const r = await bar(page).boundingBox();
      return !!m && !!r && m.y + m.height <= r.y + 0.5;
    }).toBe(true);

    // In the dark theme the bar is the raised surface with a strong edge.
    await page.getByRole("switch", { name: "Dark mode" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    expect(await bar(page).evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(await tokenColour(page, "--raised"));
    expect(await bar(page).evaluate((el) => getComputedStyle(el).borderTopColor)).toBe(await tokenColour(page, "--line-strong"));
    await expect(bar(page)).toContainText("Change 1 of 2");
  });
}

test("the glow: a change's target glows amber once, and with reduced motion it is a static 2 px amber outline", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Apply demo changes (fixed, not AI)" }).click();
  const block = page.locator(".pending-block");
  await expect(block).toBeFocused();
  await expect(block).toHaveClass(/\bflash\b/);
  const moving = await block.evaluate((el) => { const s = getComputedStyle(el); return { name: s.animationName, duration: s.animationDuration }; });
  expect(moving).toEqual({ name: "nx-glow", duration: "1.9s" });

  // Reduced motion: back to the first change from the second, so its target is marked again.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await bar(page).getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.locator("label.pending-field")).toBeFocused();
  await bar(page).getByRole("button", { name: "Previous", exact: true }).click();
  await expect(block).toBeFocused();
  await expect(block).toHaveClass(/\bflash\b/);
  const still = await block.evaluate((el) => {
    const s = getComputedStyle(el);
    return { name: s.animationName, style: s.outlineStyle, width: s.outlineWidth, offset: s.outlineOffset, colour: s.outlineColor };
  });
  expect(still).toEqual({ name: "none", style: "solid", width: "2px", offset: "3px", colour: await tokenColour(page, "--pend") });
});
