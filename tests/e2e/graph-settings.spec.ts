// The graph settings after Obsidian's graph view (2 December): the search filter, tags from the
// notes' properties, attachments and notes not yet written as nodes, colour groups, arrows, node
// size, forces, dragging a node, Animate, settings kept per workspace, and the local graph's
// directions. The second round: searching the notes' text (content:, line:, task-todo:,
// [property:value], /regex/), #tags in the text, a note's opening words in the side panel, tag
// pills in notes, Animate in creation order, and the local graph's tags and colours. Edge, AI
// off, a temporary workspace of fictional notes.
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

async function start(page: Page, extra: Record<string, string> = {}) {
  const ws = join(base, "ws");
  for (const [path, body] of Object.entries({ ...NOTES, ...extra })) {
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
  await settings.getByRole("button", { name: "Add group" }).click();
  await settings.getByLabel("Group 1 search").fill("path:moor");
  await expect(heather).toHaveClass(/is-grouped/);
  await settings.getByRole("radiogroup", { name: "Group 1 colour" }).getByRole("radio", { name: "Rose" }).click();
  await expect(heather).toHaveClass(/hue-rose/);
  // The rest take their cluster's colour (DEC-126), or their folder's, or their type's.
  const colourBy = page.getByRole("combobox", { name: "Colour nodes" });
  await expect(colourBy).toHaveValue("cluster");
  await expect(tide).toHaveClass(/is-clustered/);
  await colourBy.selectOption("folder");
  await expect(tide).toHaveClass(/is-foldered/);
  await colourBy.selectOption("kind");
  await expect(tide).not.toHaveClass(/is-foldered|is-clustered/);
  await expect(heather).toHaveClass(/is-grouped/);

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
  await expect(page.getByRole("combobox", { name: "Colour nodes" })).toHaveValue("kind");
  await expect(nodes(page)).toHaveCount(8);
  await again.getByRole("button", { name: "Restore default settings" }).click();
  await expect(page.getByRole("combobox", { name: "Colour nodes" })).toHaveValue("cluster");
  await expect(again.getByRole("switch", { name: "Tags" })).not.toBeChecked();
  await expect(again.getByLabel("Group 1 search")).toHaveCount(0);
  await expect(nodes(page)).toHaveCount(4);
  await expect(page.locator(".graph-arrow")).toHaveCount(0);
  await again.getByRole("button", { name: "Close graph settings" }).click();
  await expect(again).toHaveCount(0);
});

const FELL: Record<string, string> = {
  "fell/Cairn.md": "# Cairn\n\nAbove the [[Peat bog]], by the [[Sheep fold]], on from [[Heather walk]].\n",
  "fell/Peat bog.md": "# Peat bog\n\nSee [[Sheep fold]] and [[Cairn]].\n",
  "fell/Sheep fold.md": "# Sheep fold\n\nUp to [[Cairn]].\n",
  "fell/Fold notes.md": "# Fold notes\n\nThe [[Peat bog]] drains past the [[Sheep fold]].\n",
};

test("nodes take their cluster's colour, the key lights a cluster up, and an insight shows the nodes it is about (DEC-126)", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await start(page, FELL);
  await page.goto(graphUrl());
  // Two clusters, the fell's four notes and the harbour's three, each in a hue of its own.
  const clusters = page.getByRole("list", { name: "Clusters" }).getByRole("button");
  await expect(clusters).toHaveCount(2);
  await expect(clusters.first()).toContainText("4");
  await expect(clusters.last()).toContainText("3");
  const cairn = byId(page, "note:fell/Cairn.md"), tide = byId(page, "note:harbour/Tide table.md");
  await expect(cairn).toHaveClass(/is-clustered/);
  await expect(tide).toHaveClass(/is-clustered/);
  const hue = async (node: typeof cairn) => /hue-(\w+)/.exec((await node.getAttribute("class")) ?? "")?.[1];
  expect(await hue(cairn)).not.toBe(await hue(tide));
  await expect(byId(page, "note:Loose ends.md")).not.toHaveClass(/is-clustered/);
  // A mention of nothing here: every line is a link someone made.
  await expect(page.getByRole("list", { name: "Kinds of link" }).getByRole("listitem")).toHaveText(["link"]);

  // A cluster in the key lights its members up; Show all puts them out.
  await clusters.first().click();
  await expect(clusters.first()).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".graph-svg.is-lighting")).toHaveCount(1);
  await expect(page.locator(".graph-node.is-lit")).toHaveCount(4);
  await expect(cairn).toHaveClass(/is-lit/);
  await page.getByRole("button", { name: "Show all", exact: true }).click();
  await expect(page.locator(".graph-node.is-lit")).toHaveCount(0);

  // The Insights panel: two notes that share links but do not link to each other.
  const insights = page.getByRole("region", { name: "Insights" });
  const card = insights.getByRole("listitem").filter({ hasText: "A connection you might have missed" });
  await expect(card).toContainText(/“(Cairn|Fold notes)” and “(Cairn|Fold notes)”/);
  await expect(card).toContainText("Both link with “Peat bog” and “Sheep fold”, but not with each other.");
  // Show in graph selects one of them and lights up the four notes; a click on the empty canvas puts them out.
  await card.getByRole("button", { name: "Show in graph" }).click();
  await expect(page.locator(".graph-node.is-lit")).toHaveCount(4);
  await expect(page.getByRole("complementary", { name: "Selected item" }).getByRole("heading", { level: 2 })).toHaveText(/^(Cairn|Fold notes)$/);
  const corner = (await page.locator(".graph-svg").boundingBox())!;
  await page.mouse.move(corner.x + 3, corner.y + 3);
  await page.mouse.down();
  await page.mouse.up();
  await expect(page.locator(".graph-svg.is-lighting")).toHaveCount(0);
  // Open goes to the note.
  await card.getByRole("link", { name: "Open" }).click();
  await expect(page).toHaveURL(/\/notes\?path=fell%2F(Cairn|Fold%20notes)\.md/);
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

  // Animate draws the nodes in again, one after another, in the order the notes were made.
  const again = await openSettings(page);
  await openSection(again, "Display");
  const createdAsked = page.waitForRequest((r) => r.url().includes("/api/v1/graph/created"));
  await again.getByRole("button", { name: "Animate" }).click();
  await createdAsked;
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

  // Tags add the note's tags, which open the graph searching for them.
  await panel.getByRole("switch", { name: "Tags" }).click();
  await expect(items.getByRole("link")).toHaveText(["Tide table", "Heather walk", "#harbour"]);
  await expect(items.getByRole("link", { name: "#harbour" })).toHaveAttribute("href", "/graph?search=tag%3Aharbour");
  await expect(drawing.locator("g.local-node.is-tag")).toHaveCount(1);
  await panel.getByRole("switch", { name: "Tags" }).click();
  await expect(drawing.locator("g.local-node.is-tag")).toHaveCount(0);

  // A node in the drawing opens its note.
  await drawing.locator("g.local-node:not(.is-root)", { hasText: "Heather walk" }).locator("circle").click();
  await expect(page).toHaveURL(/path=moor%2FHeather%20walk\.md/);
});

const PEAT = { "moor/Peat bog.md": "---\nstatus: draft\n---\n# Peat bog\n\nA #coast walk past the bog.\n\n- [ ] Map the boardwalk\n- [x] Photograph the cotton grass\n" };

test("the search reads the notes' text, #tags in the text are tags, and the side panel shows a note's opening words", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await start(page, PEAT);
  const textAsked = () => page.waitForRequest((r) => r.url().includes("/api/v1/graph/text"));
  // The default drawing does not fetch the notes' text.
  let asked = false;
  page.on("request", (r) => { if (r.url().includes("/api/v1/graph/text")) asked = true; });
  await page.goto(graphUrl());
  await expect(nodes(page)).toHaveCount(5);
  const peat = byId(page, "note:moor/Peat bog.md");
  const settings = await openSettings(page);
  const search = settings.getByRole("searchbox", { name: "Search files" });
  await search.fill("path:moor");
  await expect(nodes(page)).toHaveCount(2);
  expect(asked).toBe(false);

  // A plain word searches the text as well as the names, once the text is read.
  const read = textAsked();
  await search.fill("boardwalk");
  await read;
  await expect(nodes(page)).toHaveCount(1);
  await expect(peat).toBeVisible();

  const cases: Array<[string, number]> = [
    ["task-todo:boardwalk", 1], ["task-todo:cotton", 0], ["task-done:cotton", 1], ["task:cotton", 1],
    ["line:(bog walk)", 1], ["section:(coast boardwalk)", 1], ["block:(coast boardwalk)", 0],
    ["[status:draft]", 1], ["[status:final]", 0], ["/f(e|o)rry/", 3], ["content:ferry -path:harbour", 1],
    ["match-case:Boardwalk", 0], ["(content:heather OR content:cotton) path:moor", 2],
  ];
  for (const [query, count] of cases) {
    await search.fill(query);
    await expect(nodes(page), query).toHaveCount(count);
  }
  await search.fill("content:ferry -path:harbour");
  await expect(byId(page, "note:moor/Heather walk.md")).toBeVisible();
  await search.fill("");
  await expect(nodes(page)).toHaveCount(5);

  // #tags written in the text are tags, as those in the properties are.
  await settings.getByRole("switch", { name: "Tags" }).click();
  await expect(byId(page, "tag:coast")).toHaveAttribute("aria-label", "Tag: #coast, 1 link");

  // A group's search reads the text too.
  await openSection(settings, "Groups");
  await settings.getByRole("button", { name: "Add group" }).click();
  await settings.getByLabel("Group 1 search").fill("boardwalk");
  await expect(peat).toHaveClass(/is-grouped/);
  await expect(byId(page, "note:moor/Heather walk.md")).not.toHaveClass(/is-grouped/);
  await settings.getByRole("button", { name: "Close graph settings" }).click();

  // The side panel shows the note's opening words, after its properties and title.
  await peat.focus();
  const side = page.getByRole("complementary", { name: "Selected item" });
  await expect(side.getByRole("heading", { name: "Peat bog" })).toBeVisible();
  await expect(side.locator(".graph-excerpt")).toHaveText("A #coast walk past the bog. Map the boardwalk Photograph the cotton grass");
  await byId(page, "tag:coast").focus();
  await expect(side.locator(".graph-where")).toHaveText("Tag · on 1 note");
  await expect(side.locator(".graph-excerpt")).toHaveCount(0);
});

test("a note shows its #tags as pills that open the graph searching for the tag", async ({ page }) => {
  await start(page, PEAT);
  await page.goto(`http://127.0.0.1:${svc!.port}/notes?path=${encodeURIComponent("moor/Peat bog.md")}`);
  const pill = page.getByRole("link", { name: "#coast" });
  await expect(pill).toHaveClass(/tag-pill/);
  await expect(pill).toHaveAttribute("href", "/graph?search=tag%3Acoast");

  // The live editor marks them too.
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByRole("checkbox", { name: "Live Markdown" }).check();
  await expect(page.locator(".live-markdown .live-tag")).toHaveText(["#coast"]);
  await page.getByRole("button", { name: "Preview", exact: true }).click();

  await page.getByRole("link", { name: "#coast" }).click();
  await expect(page).toHaveURL(/\/graph/);
  const settings = await openSettings(page);
  await expect(settings.getByRole("searchbox", { name: "Search files" })).toHaveValue("tag:coast");
  await expect(nodes(page)).toHaveCount(1);
  await expect(byId(page, "note:moor/Peat bog.md")).toBeVisible();
});
