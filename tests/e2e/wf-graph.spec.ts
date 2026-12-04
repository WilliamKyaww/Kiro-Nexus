// Wireframe features, stream D (.kiro/specs/wireframe-features, Requirement 12): the graph of
// notes and issues, in Edge with AI off, in a temporary copy of the fictional sample.
import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { apiSession, launchUrl, startService, tempDir, type Service } from "./support";

const KICKOFF = "meetings/2026-11-24 kickoff.md";
const KICKOFF_ID = `note:${KICKOFF}`;
const SCRIPT = "planning/demo script.md";
const IDEA = "ideas/graph idea.md";
let base: string;
let svc: Service | null = null;
test.beforeEach(async () => { base = await tempDir("nexus-wf-graph-"); });
test.afterEach(async () => { await svc?.stop(); svc = null; await rm(base, { recursive: true, force: true }).catch(() => undefined); });

const node = (page: Page, name: string) => page.locator(".graph-svg").getByRole("link", { name, exact: true });
const side = (page: Page) => page.getByRole("complementary", { name: "Selected item" });
const summary = (page: Page) => page.locator(".graph-summary");
const graphUrl = (query = "") => `http://127.0.0.1:${svc!.port}/graph${query}`;
/** Opens the graph settings panel (2 December: the filters moved there from the header). */
async function openSettings(page: Page) {
  const gear = page.getByRole("button", { name: "Graph settings", exact: true });
  if ((await gear.getAttribute("aria-expanded")) !== "true") await gear.click();
  const panel = page.getByRole("complementary", { name: "Graph settings" });
  await expect(panel).toBeVisible();
  return panel;
}

test("a long connection list scrolls without shifting or zooming the graph", async ({ page }) => {
  await page.setViewportSize({ width: 1536, height: 816 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  const api = await start(page, false);
  const titles = Array.from({ length: 33 }, (_, i) => `Harbour ${i + 1}`);
  for (const title of titles) {
    expect((await api("POST", "/notes", { path: `${title}.md`, content: `# ${title}` })).status).toBe(201);
  }
  expect((await api("POST", "/notes", {
    path: "Harbour index.md", content: "# Harbour index\n\n" + titles.map(title => `[[${title}]]`).join("\n"),
  })).status).toBe(201);
  await page.goto(graphUrl());
  const svg = page.locator(".graph-svg");
  await expect(svg.locator(".graph-node")).toHaveCount(36);
  const geometry = () => svg.evaluate(el => {
    const box = el.getBoundingClientRect();
    const canvas = el.closest(".graph-canvas")!.getBoundingClientRect();
    return { top: box.top - canvas.top, height: box.height, canvasHeight: canvas.height };
  });
  const initial = await geometry();
  await node(page, "Note: Harbour index, 33 links").focus();
  await expect(side(page)).toContainText("Linked with 33");
  expect(await geometry()).toEqual(initial);

  // The drawing labels the node under the pointer itself, so no hover tip (which comes after
  // 450 ms) covers the labels round it (DEC-135).
  const hub = (await node(page, "Note: Harbour index, 33 links").boundingBox())!;
  await page.mouse.move(hub.x + hub.width / 2, hub.y + hub.height / 2);
  await expect(svg.locator("text.graph-label.is-strong")).toHaveText("Harbour index");
  await page.waitForTimeout(700);
  await expect(page.locator(".hover-tip")).toHaveCount(0);

  const viewBox = await svg.getAttribute("viewBox");
  const connections = await side(page).boundingBox();
  await page.mouse.move(connections!.x + 30, connections!.y + 140);
  await page.mouse.wheel(0, 450);
  await expect.poll(() => side(page).evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  await page.mouse.wheel(0, -600);
  await expect.poll(() => side(page).evaluate(el => el.scrollTop)).toBe(0);
  await expect(svg).toHaveAttribute("viewBox", viewBox!);
  expect(await geometry()).toEqual(initial);
  const shots = process.env.NEXUS_REFINEMENT_SHOTS;
  if (shots) {
    await page.screenshot({ path: join(shots, "graph-connections.png") });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: join(shots, "graph-mobile.png"), fullPage: true });
  }
});

test("explain a connection with directional hops, deterministic ties and filters", async ({ page }) => {
  await start(page);
  const api = await apiSession(svc!);
  for (const [name, body] of [["A", "[[B]] [[C]]"], ["B", ""], ["C", ""], ["D", "[[B]] [[C]]"], ["Alone", ""]]) {
    await api("POST", "/notes", { path: name + ".md", content: "# " + name + "\n\n" + body });
  }
  await page.goto(graphUrl());
  await page.getByText("Explain a connection", { exact: true }).click();
  const target = page.getByLabel("To node");
  await page.getByLabel("From node").selectOption("note:A.md");
  await target.selectOption("note:B.md");
  const path = page.getByRole("list", { name: "Connection path" });
  await expect(path.getByRole("listitem")).toHaveCount(2);
  await target.selectOption("note:D.md");
  await expect(path.getByRole("link")).toHaveText(["A", "B", "D"]);
  await expect(path).toContainText("links here → D");
  await expect(page.locator(".graph-edge.is-hot")).toHaveCount(2);
  await target.selectOption("note:Alone.md");
  await expect(page.getByText("No path between these visible nodes.")).toBeVisible();
  await (await openSettings(page)).getByRole("switch", { name: "Unlinked notes" }).uncheck();
  await expect(page.getByText("A selected node is hidden by the filters.")).toBeVisible();
});

test("local graph shows one and two steps of a cycle without duplicates", async ({ page }) => {
  await start(page);
  const api = await apiSession(svc!);
  for (const [name, links] of [["A", "[[B]]"], ["B", "[[C]]"], ["C", "[[D]]"], ["D", "[[A]]"]]) {
    await api("POST", "/notes", { path: name + ".md", content: "# " + name + "\n\n" + links });
  }
  await page.goto(`http://127.0.0.1:${svc!.port}/notes?path=A.md`);
  await page.getByRole("button", { name: "Note details" }).click();
  const panel = page.getByRole("region", { name: "Local graph" });
  await panel.locator("summary").press("Enter");
  const items = panel.getByRole("list", { name: "Connected items" });
  await expect(items.getByRole("listitem")).toHaveCount(2);
  await expect(items).toContainText("B · linked from here");
  await expect(items).toContainText("D · links here");
  await panel.getByRole("slider", { name: "Depth" }).fill("2");
  await expect(panel.getByRole("slider", { name: "Depth" })).toHaveAttribute("aria-valuetext", "2 steps");
  await expect(items.getByRole("listitem")).toHaveCount(3);
  await expect(items.getByRole("link", { name: "C", exact: true })).toHaveCount(1);
  await expect(panel.locator("svg.local-graph circle")).toHaveCount(4);
  await panel.getByRole("link", { name: "Show in graph" }).click();
  await expect(side(page)).toContainText("A.md");
});

test("find disambiguates paths, reveals a filtered result and retains it on Back", async ({ page }) => {
  await start(page);
  const api = await apiSession(svc!);
  for (const folder of ["Birch", "Cove"]) await api("POST", "/notes", { path: folder + "/Plan.md", content: "# Survey plan" });
  await page.goto(graphUrl());
  const settings = await openSettings(page);
  await settings.getByRole("switch", { name: "Unlinked notes" }).uncheck();
  const search = page.getByRole("searchbox", { name: "Find in graph" });
  await search.fill("never-matches");
  await expect(page.getByText("No matching nodes.")).toBeVisible();
  await search.fill("Survey plan");
  const results = page.getByRole("region", { name: "Graph search results" });
  await expect(results.getByRole("button")).toHaveCount(2);
  await results.getByRole("button", { name: /Cove\/Plan.md.*Hidden by filters/ }).press("Enter");
  await expect(settings.getByRole("switch", { name: "Unlinked notes" })).toBeChecked();
  await expect(page.locator('.graph-node[data-id="note:Cove/Plan.md"]')).toBeFocused();
  await expect.poll(() => page.locator(".graph-svg").evaluate(el => {
    const svg = el as unknown as SVGSVGElement, box = svg.viewBox.baseVal;
    const shape = el.querySelector('.is-selected .graph-hit') as SVGCircleElement;
    return Math.abs(box.x + box.width / 2 - shape.cx.baseVal.value) < 0.01 && Math.abs(box.y + box.height / 2 - shape.cy.baseVal.value) < 0.01;
  })).toBe(true);
  await expect(side(page)).toContainText("Cove/Plan.md");
  await side(page).getByRole("link", { name: "Open note" }).click();
  await page.goBack();
  await expect(side(page)).toContainText("Cove/Plan.md");
});

test("zoom keeps the point under the pointer, pan and centre retain the graph, and Fit restores it", async ({ page }) => {
  await start(page);
  await page.goto(graphUrl("?focus=" + encodeURIComponent(KICKOFF_ID)));
  const svg = page.locator(".graph-svg");
  const nodes = svg.locator(".graph-node");
  await expect(svg.locator(".is-selected")).toHaveAttribute("data-id", KICKOFF_ID);
  const count = await nodes.count();
  // The view box takes the canvas's proportions once the drawing has measured it.
  await expect.poll(async () => {
    const [, , w, h] = (await svg.getAttribute("viewBox"))!.split(" ").map(Number);
    const box = (await svg.boundingBox())!;
    return Math.abs(w! / h! - box.width / box.height) < 0.01;
  }).toBe(true);
  const initial = await svg.getAttribute("viewBox");
  const corner = await svg.boundingBox();
  const x = Math.round(corner!.x + corner!.width * 0.2), y = Math.round(corner!.y + corner!.height * 0.2);
  const point = () => svg.evaluate((e, p) => {
    const screen = (e as unknown as SVGSVGElement).getScreenCTM()!;
    const at = new DOMPoint(p.x, p.y).matrixTransform(screen.inverse());
    return [at.x, at.y];
  }, { x, y });
  const before = await point();
  await page.mouse.move(x, y); await page.mouse.wheel(0, -100);
  await expect(page.getByLabel("Graph zoom")).toHaveText("120%");
  const after = await point();
  expect(after[0]).toBeCloseTo(before[0]!, 2); expect(after[1]).toBeCloseTo(before[1]!, 2);
  const zoomed = await svg.getAttribute("viewBox");
  await page.mouse.move(corner!.x + 3, corner!.y + 3); await page.mouse.down();
  await page.mouse.move(corner!.x + 26, corner!.y + 17); await page.mouse.up();
  await expect(svg).not.toHaveAttribute("viewBox", zoomed!);
  const dragged = await svg.getAttribute("viewBox");
  await svg.focus(); await svg.press("ArrowRight"); await expect(svg).not.toHaveAttribute("viewBox", dragged!);
  await page.getByRole("button", { name: "Centre selected" }).click();
  await page.getByRole("button", { name: "Fit graph" }).click();
  await expect(svg).toHaveAttribute("viewBox", initial!);
  expect(await nodes.count()).toBe(count);
  await expect((await openSettings(page)).getByRole("switch", { name: "Issues", exact: true })).toBeChecked();
});

/** The sample, plus a note linking to the kickoff note and an unlinked note whose only link is in code. */
async function start(page: Page, extra = true) {
  svc = await startService(join(base, "profile"), join(base, "ws"), ["--init-sample"]);
  await page.goto(await launchUrl(svc));
  await expect(page.getByText("AI is off", { exact: true })).toBeVisible();
  const api = await apiSession(svc);
  if (extra) {
    expect((await api("POST", "/notes", { path: SCRIPT, content: "# Demo script\n\nOpen [[2026-11-24 kickoff]] and show the board.\n" })).status).toBe(201);
    expect((await api("POST", "/notes", { path: IDEA, content: "# Graph idea\n\nNothing links here yet.\n\n```\n[[2026-11-24 kickoff]] and NEX-1 in code are not links.\n```\n" })).status).toBe(201);
  }
  return api;
}

test("the sample's kickoff note and NEX-1 are joined, a new [[link]] joins in live, and a link in code does not", async ({ page }) => {
  const api = await start(page, false);
  await page.goto(graphUrl());
  await expect(page.getByRole("heading", { level: 1, name: "Graph" })).toBeVisible();
  await expect(summary(page)).toContainText("1 note, 1 issue and 1 link.");
  await expect(node(page, "Note: Kickoff, 24 November 2026, 1 link")).toBeVisible();
  await expect(node(page, "Issue: NEX-1 Build calendar view, 1 link")).toBeVisible();
  await expect(node(page, "Note: Kickoff, 24 November 2026, 1 link")).toHaveAttribute("href", "/notes?path=meetings%2F2026-11-24%20kickoff.md");
  await expect(node(page, "Issue: NEX-1 Build calendar view, 1 link")).toHaveAttribute("href", "/issues/NEX-1");
  // Notes and issues differ by shape.
  await expect(node(page, "Note: Kickoff, 24 November 2026, 1 link").locator("circle.graph-shape")).toHaveCount(1);
  await expect(node(page, "Issue: NEX-1 Build calendar view, 1 link").locator("rect.graph-shape")).toHaveCount(1);
  await expect(page.locator(".graph-edge")).toHaveCount(1);

  // The service: the session is required, and the sample's note link is the one edge.
  expect((await fetch(`http://127.0.0.1:${svc!.port}/api/v1/graph`)).status).toBe(401);
  const before = await api("GET", "/graph");
  expect(before.status).toBe(200);
  expect(before.body.edges).toEqual([{ from: "issue:NEX-1", to: KICKOFF_ID, kind: "note-link" }]);

  // New notes appear without a reload: one links to the kickoff note, the other only in code.
  await api("POST", "/notes", { path: SCRIPT, content: "# Demo script\n\nOpen [[2026-11-24 kickoff]] and show the board.\n" });
  await api("POST", "/notes", { path: IDEA, content: "# Graph idea\n\nNothing links here yet.\n\n```\n[[2026-11-24 kickoff]] and NEX-1 in code are not links.\n```\n" });
  await expect(summary(page)).toContainText("3 notes, 1 issue and 2 links.", { timeout: 5000 });
  await expect(node(page, "Note: Kickoff, 24 November 2026, 2 links")).toBeVisible();
  await expect(node(page, "Note: Demo script, 1 link")).toBeVisible();
  const idea = node(page, "Note: Graph idea, no links");
  await expect(idea).toBeVisible();
  await expect(idea).toHaveClass(/is-unlinked/);
  const after = await api("GET", "/graph");
  expect(after.body.edges).toEqual([
    { from: "issue:NEX-1", to: KICKOFF_ID, kind: "note-link" },
    { from: `note:${SCRIPT}`, to: KICKOFF_ID, kind: "wikilink" },
  ]);
  expect(after.body.nodes).toContainEqual({ id: `note:${IDEA}`, kind: "note", label: "Graph idea", path: IDEA });
});

test("filters hide issues and unlinked notes; hover and focus show the side panel; arrows follow links; Enter opens", async ({ page }) => {
  await start(page);
  await page.goto(graphUrl());
  const idea = node(page, "Note: Graph idea, no links");
  const kickoff = node(page, "Note: Kickoff, 24 November 2026, 2 links");
  const issue = node(page, "Issue: NEX-1 Build calendar view, 1 link");
  await expect(idea).toBeVisible();

  // Filters, in the settings panel.
  const settings = await openSettings(page);
  const unlinked = settings.getByRole("switch", { name: "Unlinked notes" });
  const issues = settings.getByRole("switch", { name: "Issues", exact: true });
  await unlinked.uncheck();
  await expect(idea).toHaveCount(0);
  await expect(summary(page)).toContainText("1 item is hidden by the filters.");
  await unlinked.check();
  await expect(idea).toBeVisible();
  await issues.uncheck();
  await expect(issue).toHaveCount(0);
  await expect(page.locator(".graph-edge")).toHaveCount(1);
  await issues.check();
  await expect(issue).toBeVisible();
  await expect(page.locator(".graph-edge")).toHaveCount(2);
  // Escape closes the panel and the choices stay.
  await unlinked.press("Escape");
  await expect(settings).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Graph settings", exact: true })).toHaveAttribute("aria-expanded", "false");

  // Tab reaches the nodes, in note then issue order, and the side panel follows.
  await expect(side(page)).toHaveAttribute("aria-live", "polite");
  // The header: Find, Show as list and the chat button (2 December); then the filters, Colour
  // nodes and the clusters' key (DEC-126); then the graph's own controls.
  await page.getByRole("searchbox", { name: "Find in graph" }).focus();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Show as list" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Chat panel" })).toBeFocused();
  for (const name of ["Issues", "Tags", "Attachments", "Unlinked notes"]) {
    await page.keyboard.press("Tab");
    await expect(page.getByRole("checkbox", { name, exact: true })).toBeFocused();
  }
  await page.keyboard.press("Tab");
  await expect(page.getByRole("combobox", { name: "Colour nodes" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("list", { name: "Clusters" }).getByRole("button")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Graph settings", exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Zoom in" })).toBeFocused();
  await page.locator(".graph-svg").focus();
  await page.keyboard.press("Tab");
  await expect(idea).toBeFocused();
  await expect(side(page).getByRole("heading", { name: "Graph idea" })).toBeVisible();
  await expect(side(page)).toContainText(`Note · ${IDEA}`);
  await expect(side(page)).toContainText("No links yet");
  await page.keyboard.press("Tab");
  await expect(kickoff).toBeFocused();
  await expect(side(page)).toContainText("Linked with 2");
  const links = side(page).getByRole("list", { name: "Links of Kickoff, 24 November 2026" }).getByRole("link");
  await expect(links).toHaveText(["Demo script", "NEX-1 Build calendar view"]);
  await expect(side(page).getByRole("listitem")).toHaveText(["Note Demo script links here", "Issue NEX-1 Build calendar view linked issue"]);
  await expect(side(page).getByRole("link", { name: "Open note" })).toHaveAttribute("href", "/notes?path=meetings%2F2026-11-24%20kickoff.md");
  // Highlight: the node, its neighbours and its links.
  await expect(kickoff).toHaveClass(/is-hot/);
  await expect(issue).toHaveClass(/is-near/);
  await expect(idea).not.toHaveClass(/is-near/);
  await expect(page.locator(".graph-edge.is-hot")).toHaveCount(2);

  // Arrow keys move only along links: from the kickoff note, never to the unlinked note.
  for (const key of ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]) {
    await kickoff.focus();
    await page.keyboard.press(key);
    await expect(idea).not.toBeFocused();
  }
  // From NEX-1, the arrow towards the kickoff note (its one link) reaches it.
  const [a, b] = [await issue.locator(".graph-shape").boundingBox(), await kickoff.locator(".graph-shape").boundingBox()];
  const ex = b!.x + b!.width / 2 - (a!.x + a!.width / 2), ey = b!.y + b!.height / 2 - (a!.y + a!.height / 2);
  const towards = Math.abs(ex) >= Math.abs(ey) ? (ex > 0 ? "ArrowRight" : "ArrowLeft") : (ey > 0 ? "ArrowDown" : "ArrowUp");
  await issue.focus();
  await expect(side(page).getByRole("heading", { name: "NEX-1 Build calendar view" })).toBeVisible();
  await expect(side(page)).toContainText("Issue · In progress");
  await page.keyboard.press(towards);
  await expect(kickoff).toBeFocused();

  // Hovering selects too.
  await node(page, "Note: Demo script, 1 link").hover();
  await expect(side(page).getByRole("heading", { name: "Demo script" })).toBeVisible();
  await expect(side(page)).toContainText("linked from here");

  // Enter opens; Back returns to the graph with that node selected and focused.
  await issue.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/issues\/NEX-1$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/graph\?focus=issue%3ANEX-1$/);
  await expect(issue).toBeFocused();
  await expect(side(page).getByRole("heading", { name: "NEX-1 Build calendar view" })).toBeVisible();

  // A click opens a note, and so does the side panel's Open note.
  await node(page, "Note: Demo script, 1 link").click();
  await expect(page).toHaveURL(/\/notes\?path=planning%2Fdemo%20script\.md$/);
  await page.goto(graphUrl());
  await kickoff.focus();
  await side(page).getByRole("link", { name: "Open note" }).click();
  await expect(page.locator("#note-title")).toHaveText(KICKOFF);
});

test("?focus= selects a node, the list view has the same links, and it fits a 390 px screen", async ({ page }) => {
  await start(page);
  await page.goto(graphUrl(`?focus=${encodeURIComponent(KICKOFF_ID)}`));
  const kickoff = node(page, "Note: Kickoff, 24 November 2026, 2 links");
  await expect(kickoff).toBeFocused();
  await expect(kickoff).toHaveClass(/is-selected/);
  await expect(side(page).getByRole("heading", { name: "Kickoff, 24 November 2026" })).toBeVisible();
  await page.goto(graphUrl(`?focus=${encodeURIComponent("note:nowhere.md")}`));
  await expect(page.getByRole("status").filter({ hasText: "The item asked for is not in this workspace’s graph." })).toBeVisible();

  // The list view: every item with its links, and the filters still apply.
  const toggle = page.getByRole("button", { name: "Show as list" });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".graph-svg")).toHaveCount(0);
  const notes = page.getByRole("region", { name: "Notes", exact: true });
  const issues = page.getByRole("region", { name: "Issues", exact: true });
  await expect(notes.locator(".graph-list-head").getByRole("link", { name: "Kickoff, 24 November 2026", exact: true })).toHaveAttribute("href", "/notes?path=meetings%2F2026-11-24%20kickoff.md");
  await expect(notes.getByRole("list", { name: "Links of Kickoff, 24 November 2026" }).getByRole("link")).toHaveText(["Demo script", "NEX-1 Build calendar view"]);
  await expect(notes).toContainText("Note · ideas/graph idea.md, no links");
  await expect(issues.locator(".graph-list-head").getByRole("link", { name: "NEX-1 Build calendar view", exact: true })).toHaveAttribute("href", "/issues/NEX-1");
  await expect(issues.getByRole("list", { name: "Links of NEX-1 Build calendar view" })).toContainText("linked note");
  const settings = await openSettings(page);
  await settings.getByRole("switch", { name: "Unlinked notes" }).uncheck();
  await expect(notes.locator(".graph-list-head").getByRole("link", { name: "Graph idea", exact: true })).toHaveCount(0);
  await settings.getByRole("switch", { name: "Issues", exact: true }).uncheck();
  await expect(issues).toHaveCount(0);
  await settings.getByRole("button", { name: "Restore default settings" }).click();
  await settings.getByRole("button", { name: "Close graph settings" }).click();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator(".graph-svg")).toBeVisible();

  // 390 px: the drawing turns to portrait and fits, and the side panel goes below it.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(graphUrl());
  const svg = page.locator(".graph-svg");
  await expect(svg).toBeVisible();
  const box = (await svg.boundingBox())!;
  expect(box.width).toBeLessThanOrEqual(390);
  expect(box.height).toBeGreaterThan(box.width);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  const panel = (await side(page).boundingBox())!;
  expect(panel.y).toBeGreaterThanOrEqual(box.y + box.height - 1);
  for (const name of ["Note: Kickoff, 24 November 2026, 2 links", "Note: Demo script, 1 link", "Note: Graph idea, no links", "Issue: NEX-1 Build calendar view, 1 link"]) {
    const n = (await node(page, name).locator(".graph-shape").boundingBox())!;
    expect(n.x, name).toBeGreaterThanOrEqual(box.x);
    expect(n.x + n.width, name).toBeLessThanOrEqual(box.x + box.width);
  }
  // The side panel below the drawing follows focus here too.
  await node(page, "Note: Graph idea, no links").focus();
  await expect(side(page).getByRole("heading", { name: "Graph idea" })).toBeVisible();
  if (process.env.NEXUS_WF_GRAPH_SHOTS) {
    await page.screenshot({ path: join(process.env.NEXUS_WF_GRAPH_SHOTS, "mobile-graph.png"), fullPage: true });
    await page.setViewportSize({ width: 1360, height: 900 });
    await page.goto(graphUrl(`?focus=${encodeURIComponent(KICKOFF_ID)}`));
    await expect(kickoff).toBeFocused();
    await page.screenshot({ path: join(process.env.NEXUS_WF_GRAPH_SHOTS, "desktop-graph.png") });
    await page.emulateMedia({ colorScheme: "dark" });
    await page.screenshot({ path: join(process.env.NEXUS_WF_GRAPH_SHOTS, "desktop-graph-dark.png") });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: join(process.env.NEXUS_WF_GRAPH_SHOTS, "mobile-graph-dark.png"), fullPage: true });
    await page.emulateMedia({ colorScheme: "light" });
  }
});

test("stays usable with 500 notes and 1,000 links", async ({ page }) => {
  const ws = join(base, "big");
  await cp(join(process.cwd(), "samples", "meeting-workspace"), ws, { recursive: true });
  const name = (i: number) => `Note ${String(i).padStart(3, "0")}`;
  for (let f = 0; f < 10; f++) await mkdir(join(ws, `bulk ${f}`), { recursive: true });
  for (let i = 0; i < 500; i++) {
    await writeFile(join(ws, `bulk ${i % 10}`, `${name(i)}.md`), `# Fictional ${name(i)}\n\nSee [[${name((i * 7 + 1) % 500)}]] and [[${name((i * 13 + 5) % 500)}]].\n`);
  }
  svc = await startService(join(base, "profile"), ws);
  await page.goto(await launchUrl(svc));
  const started = Date.now();
  await page.goto(graphUrl());
  await expect(page.locator(".graph-svg .graph-node")).toHaveCount(502, { timeout: 15_000 });
  const loaded = Date.now() - started;
  await expect(summary(page)).toContainText("501 notes, 1 issue and");
  expect(loaded, "the page drew 502 nodes").toBeLessThan(8000);
  // Hover and keyboard stay quick, and only the highlighted nodes are labelled.
  // Shapes may touch in so dense a drawing, so the pointer goes to a node's centre and whichever
  // node is on top there is the one highlighted.
  const target = page.locator(".graph-svg .graph-node.is-note").nth(250);
  const centre = (await target.locator(".graph-shape").boundingBox())!;
  const hovered = Date.now();
  await page.mouse.move(centre.x + centre.width / 2, centre.y + centre.height / 2);
  await expect(page.locator(".graph-node.is-hot")).toHaveCount(1);
  await expect(side(page).getByRole("heading", { level: 2 })).toHaveText(/^Fictional Note \d{3}$/);
  expect(Date.now() - hovered, "the hover highlight").toBeLessThan(2000);
  expect(await page.locator(".graph-label").count()).toBeLessThan(40);
  // Leaving the node for the empty canvas, still inside the drawing, ends the highlight after a
  // moment; the node stays selected (DEC-135).
  const svgBox = (await page.locator(".graph-svg").boundingBox())!;
  const empty = { x: svgBox.x + 3, y: svgBox.y + 3 };
  expect(await page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest(".graph-svg"), empty)).toBe(true);
  await page.mouse.move(empty.x, empty.y);
  await expect(page.locator(".graph-svg.is-focusing")).toHaveCount(0);
  await expect(page.locator(".graph-node.is-hot")).toHaveCount(0);
  await expect(side(page).getByRole("heading", { level: 2 })).toHaveText(/^Fictional Note \d{3}$/);
  await target.focus();
  await page.keyboard.press("Tab");
  await expect(page.locator(".graph-svg .graph-node.is-note").nth(251)).toBeFocused();
});

test("an empty workspace says there is nothing to draw yet", async ({ page }) => {
  const ws = join(base, "empty");
  await mkdir(ws, { recursive: true });
  svc = await startService(join(base, "profile"), ws);
  await page.goto(await launchUrl(svc));
  await page.goto(graphUrl());
  await expect(page.getByText("There is nothing to draw yet. Notes and issues appear here, joined by their links.")).toBeVisible();
  await expect(page.locator(".graph-svg")).toHaveCount(0);
});
