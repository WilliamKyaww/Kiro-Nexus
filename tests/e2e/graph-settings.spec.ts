// The graph settings after Obsidian's graph view (2 December): the search filter, tags from the
// notes' properties, attachments and notes not yet written as nodes, colour groups, arrows, node
// size, forces, dragging a node, Animate, settings kept per workspace, and the local graph's
// directions. Edge, AI off, a temporary workspace of fictional notes.
import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { launchUrl, startService, tempDir, type Service } from "./support";

let base: string;
let svc: Service | null = null;
test.beforeEach(async () => { base = await tempDir("nexus-graph-settings-"); });
test.afterEach(async () => { await svc?.stop(); svc = null; await rm(base, { recursive: true, force: true }).catch(() => undefined); });

const NOTES: Record<string, string> = {
  "harbour/Tide table.md": "---\ntags: [harbour, survey]\n---\n# Tide table\n\nSee [[Ferry times]] and [[Lighthouse log]].\n\n![Chart](charts/tide.png)\n",
  "harbour/Ferry times.md": "---\ntags: harbour\n---\n# Ferry times\n\nBack to [[Tide table]].\n",
  "moor/Heather walk.md": "# Heather walk\n\nStarts near [[Ferry times]] and ends past the [[Tide table]].\n",
  "Loose ends.md": "# Loose ends\n\nNothing links here.\n",
};
// A 1 × 1 PNG.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

async function start(page: Page) {
  const ws = join(base, "ws");
  for (const [path, body] of Object.entries(NOTES)) {
    await mkdir(dirname(join(ws, path)), { recursive: true });
    await writeFile(join(ws, path), body);
  }
  await mkdir(join(ws, "harbour", "charts"), { recursive: true });
  await writeFile(join(ws, "harbour", "charts", "tide.png"), PNG);
  svc = await startService(join(base, "profile"), ws);
  await page.goto(await launchUrl(svc));
}
const graphUrl = (query = "") => `http://127.0.0.1:${svc!.port}/graph${query}`;
const nodes = (page: Page) => page.locator(".graph-svg .graph-node");
const byId = (page: Page, id: string) => page.locator(`.graph-svg .graph-node[data-id="${id}"]`);
async function openSettings(page: Page) {
  const gear = page.getByRole("button", { name: "Graph settings", exact: true });
  if ((await gear.getAttribute("aria-expanded")) !== "true") await gear.click();
  const panel = page.getByRole("complementary", { name: "Graph settings" });
  await expect(panel).toBeVisible();
  return panel;
}
async function openSection(panel: ReturnType<Page["getByRole"]>, title: string) {
  const fold = panel.locator("details", { has: panel.page().locator("summary", { hasText: title }) });
  if (!(await fold.evaluate((el) => (el as HTMLDetailsElement).open))) await fold.locator("summary").click();
}
/** Every node's centre, once two readings 250 ms apart agree (the live layout has settled). */
async function settledCentres(page: Page) {
  const read = () => page.locator(".graph-svg .graph-hit").evaluateAll((els) => els.map((el) => `${el.getAttribute("cx")},${el.getAttribute("cy")}`).join(" "));
  let last = "";
  await expect.poll(async () => { const now = await read(); const same = now === last && now !== ""; last = now; return same; }, { intervals: [250], timeout: 15_000 }).toBe(true);
  return last;
}

test("the settings panel searches, adds tags, attachments and unwritten notes, colours groups, draws arrows and is kept", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await start(page);
  await page.goto(graphUrl());
  const tide = byId(page, "note:harbour/Tide table.md");
  const heather = byId(page, "note:moor/Heather walk.md");
  await expect(nodes(page)).toHaveCount(4);
  const settings = await openSettings(page);

  // The search filter: fields, leaving out and alternatives.
  const search = settings.getByRole("searchbox", { name: "Search files" });
  await search.fill("path:harbour");
  await expect(nodes(page)).toHaveCount(2);
  await expect(page.locator(".graph-summary")).toContainText("2 items are hidden by the filters.");
  await search.fill("-path:harbour");
  await expect(nodes(page)).toHaveCount(2);
  await expect(tide).toHaveCount(0);
  await search.fill("heather OR loose");
  await expect(nodes(page)).toHaveCount(2);
  await expect(heather).toBeVisible();
  await search.fill("");
  await expect(nodes(page)).toHaveCount(4);

  // Tags from the notes' properties; Enter on a tag searches for its notes.
  await settings.getByRole("switch", { name: "Tags" }).click();
  const harbour = byId(page, "tag:harbour");
  await expect(harbour).toHaveAttribute("aria-label", "Tag: #harbour, 2 links");
  await expect(harbour).toHaveAttribute("href", "/graph?search=tag%3Aharbour");
  await expect(byId(page, "tag:survey")).toHaveAttribute("aria-label", "Tag: #survey, 1 link");
  await harbour.focus();
  await page.keyboard.press("Enter");
  await expect(search).toHaveValue("tag:harbour");
  await expect(nodes(page)).toHaveCount(3);
  await search.fill("");

  // Links to notes not yet written, which open a new note with that title.
  await settings.getByRole("switch", { name: "Existing files only" }).click();
  const log = byId(page, "missing:lighthouse log");
  await expect(log).toHaveAttribute("aria-label", "Note not yet written: Lighthouse log, 1 link");
  await expect(log).toHaveAttribute("href", "/notes?new=note&title=Lighthouse%20log");

  // Attachments, which the page asks the service for only when shown.
  const filesAsked = page.waitForRequest((r) => r.url().includes("/api/v1/graph?files=1"));
  await settings.getByRole("switch", { name: "Attachments" }).click();
  await filesAsked;
  const chart = byId(page, "file:harbour/charts/tide.png");
  await expect(chart).toHaveAttribute("aria-label", "File: tide.png, 1 link");
  await expect(chart.locator("path.graph-shape")).toHaveCount(1);
  await expect(nodes(page)).toHaveCount(8);

  // Groups colour what their search finds; other notes take their folder's colour.
  await openSection(settings, "Groups");
  await settings.getByRole("button", { name: "New group" }).click();
  await settings.getByLabel("Group 1 search").fill("path:moor");
  await expect(heather).toHaveClass(/is-grouped/);
  await settings.getByRole("radiogroup", { name: "Group 1 colour" }).getByRole("radio", { name: "Rose" }).click();
  await expect(heather).toHaveClass(/hue-rose/);
  await expect(tide).toHaveClass(/is-foldered/);
  await settings.getByRole("switch", { name: "Colour by folder" }).click();
  await expect(tide).not.toHaveClass(/is-foldered/);

  // Display: arrows, node size; Animate is off when the system asks for reduced motion.
  await openSection(settings, "Display");
  await expect(page.locator(".graph-arrow")).toHaveCount(0);
  await settings.getByRole("switch", { name: "Arrows" }).click();
  expect(await page.locator(".graph-arrow").count()).toBeGreaterThanOrEqual(5);
  const radius = () => tide.locator("circle.graph-shape").getAttribute("r").then(Number);
  const small = await radius();
  await settings.getByRole("slider", { name: "Node size" }).fill("2");
  await expect.poll(radius).toBeGreaterThan(small * 1.5);
  await expect(settings.getByRole("button", { name: "Animate" })).toBeDisabled();

  // Kept for this workspace across a reload, and Restore puts every setting back.
  await page.reload();
  const again = await openSettings(page);
  await expect(again.getByRole("switch", { name: "Tags" })).toBeChecked();
  await expect(again.getByLabel("Group 1 search")).toHaveValue("path:moor");
  await expect(heather).toHaveClass(/hue-rose/);
  await expect(nodes(page)).toHaveCount(8);
  await again.getByRole("button", { name: "Restore default settings" }).click();
  await expect(again.getByRole("switch", { name: "Tags" })).not.toBeChecked();
  await expect(again.getByLabel("Group 1 search")).toHaveCount(0);
  await expect(nodes(page)).toHaveCount(4);
  await expect(page.locator(".graph-arrow")).toHaveCount(0);
  await again.getByRole("button", { name: "Close graph settings" }).click();
  await expect(again).toHaveCount(0);
});

test("forces move the layout, a dragged node moves without opening, and Animate builds the drawing again", async ({ page }) => {
  await start(page);
  await page.goto(graphUrl());
  await expect(nodes(page)).toHaveCount(4);
  const before = await settledCentres(page);

  // Forces.
  const settings = await openSettings(page);
  await openSection(settings, "Forces");
  await settings.getByRole("slider", { name: "Link distance" }).fill("30");
  await settings.getByRole("slider", { name: "Repel force" }).fill("2");
  const after = await settledCentres(page);
  expect(after).not.toBe(before);
  await settings.getByRole("button", { name: "Close graph settings" }).click();

  // Drag the unlinked note: it moves, and the page stays on the graph.
  const loose = byId(page, "note:Loose ends.md");
  const hit = loose.locator(".graph-hit");
  const from = { x: Number(await hit.getAttribute("cx")), y: Number(await hit.getAttribute("cy")) };
  const box = (await loose.locator(".graph-shape").boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(x + i * 8, y + i * 5);
  await page.mouse.up();
  await expect(page).toHaveURL(/\/graph$/);
  await settledCentres(page);
  const to = { x: Number(await hit.getAttribute("cx")), y: Number(await hit.getAttribute("cy")) };
  expect(Math.hypot(to.x - from.x, to.y - from.y)).toBeGreaterThan(10);

  // Animate draws the nodes in again, one after another.
  const again = await openSettings(page);
  await openSection(again, "Display");
  await again.getByRole("button", { name: "Animate" }).click();
  await expect.poll(() => nodes(page).count(), { intervals: [50] }).toBeLessThan(4);
  await expect(nodes(page)).toHaveCount(4);
});

test("the local graph leaves out incoming or outgoing links and adds neighbour links", async ({ page }) => {
  await start(page);
  await page.goto(`http://127.0.0.1:${svc!.port}/notes?path=${encodeURIComponent("harbour/Ferry times.md")}`);
  await page.getByRole("button", { name: "Note details" }).click();
  const panel = page.getByRole("region", { name: "Local graph" });
  await panel.locator("summary").click();
  const items = panel.getByRole("list", { name: "Connected items" });
  const drawing = panel.locator("svg.local-graph");
  await expect(items.getByRole("link")).toHaveText(["Tide table", "Heather walk"]);
  await expect(drawing.locator("circle")).toHaveCount(3);
  await expect(drawing.locator("line")).toHaveCount(2);
  // Few items: every node is labelled.
  await expect(drawing.locator("text")).toHaveText(["Ferry times", "Tide table", "Heather walk"]);

  await panel.getByRole("switch", { name: "Neighbour links" }).click();
  await expect(drawing.locator("line")).toHaveCount(3);
  await panel.getByRole("switch", { name: "Neighbour links" }).click();

  await panel.getByRole("switch", { name: "Incoming links" }).click();
  await expect(items.getByRole("link")).toHaveText(["Tide table"]);
  await panel.getByRole("switch", { name: "Incoming links" }).click();
  await panel.getByRole("switch", { name: "Outgoing links" }).click();
  await expect(items.getByRole("link")).toHaveText(["Tide table", "Heather walk"]);
  await expect(items).toContainText("Heather walk · links here");

  // A node in the drawing opens its note.
  await drawing.locator("g.local-node:not(.is-root)", { hasText: "Heather walk" }).locator("circle").click();
  await expect(page).toHaveURL(/path=moor%2FHeather%20walk\.md/);
});
