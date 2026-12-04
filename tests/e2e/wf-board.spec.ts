// Wireframe features, stream B (.kiro/specs/wireframe-features/ task 3): ordering cards within a
// column, adding an issue in a column, the assignee and the issue's activity, with AI off.
// Fictional data only: a temporary copy of the sample, with fictional issues added to its file.
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { apiSession, launchUrl, startService, tempDir, type Service } from "./support";

let base: string;
let ws: string;
let svc: Service | null = null;

type Row = Record<string, any>;
const issuesFile = () => join(ws, ".nexus", "issues.json");
const issuesOnDisk = async () => JSON.parse(await readFile(issuesFile(), "utf8")).issues as Row[];
const issue = async (key: string) => (await issuesOnDisk()).find((i) => i.key === key)!;
const go = (page: Page, path: string) => page.goto(`http://127.0.0.1:${svc!.port}${path}`);
const card = (page: Page, key: string) => page.getByTestId(`card-${key}`);
const column = (page: Page, status: string) => page.getByTestId(`column-${status}`);
const announce = (page: Page) => page.locator(".board-announce");
/** The card keys of a column, top to bottom. */
const order = (page: Page, status: string) => column(page, status).locator('[data-testid^="card-"]')
  .evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.testid!.slice("card-".length)));

/**
 * Adds fictional issues to the sample's NEX project, with the ranks given, while the service is
 * stopped. Ranks such as "a" and "B" are what a hand edit or another tool could write.
 */
async function seed(rows: Array<{ key: string; title: string; status: string; rank: string }>) {
  const file = JSON.parse(await readFile(issuesFile(), "utf8"));
  const nex1 = file.issues[0];
  rows.forEach((r, i) => file.issues.push({
    ...nex1, id: `iss_01KAR5Y3S2M8Q4K7Y2C9X5W00${i + 1}`, key: r.key, title: r.title, description: "",
    status: r.status, priority: "medium", due: null, rank: r.rank, noteLinks: [],
  }));
  await writeFile(issuesFile(), JSON.stringify(file, null, 2) + "\n");
}

test.beforeEach(async () => {
  base = await tempDir("nexus-wf-board-");
  ws = join(base, "ws");
  svc = await startService(join(base, "profile"), ws, ["--init-sample"]);
});
test.afterEach(async () => { await svc?.stop(); svc = null; await rm(base, { recursive: true, force: true }); });

async function restart(page: Page) {
  await svc!.stop();
  svc = await startService(join(base, "profile"), ws);
  await page.goto(await launchUrl(svc));
}

const ORDER_ROWS = [
  { key: "NEX-2", title: "Draft the judging notes", status: "todo", rank: "a" },
  { key: "NEX-3", title: "Book the rehearsal room", status: "todo", rank: "B" },
  { key: "NEX-4", title: "Record the demo video", status: "in_progress", rank: "00000004" },
  { key: "NEX-6", title: "Check the licence list", status: "todo", rank: "00000002" },
];

test("project filters and sort stay in sync across Board and Backlog", async ({ page }) => {
  await openSeeded(page, ORDER_ROWS);
  const filters = page.getByRole("group", { name: "Issue filters" });
  await filters.getByLabel("Search issues").fill("calendar");
  await filters.getByRole("combobox", { name: "Priority", exact: true }).selectOption("high");
  await filters.getByRole("combobox", { name: "Status", exact: true }).selectOption("in_progress");
  await expect(card(page, "NEX-1")).toBeVisible();
  await expect(card(page, "NEX-1")).toHaveAttribute("draggable", "false");
  await expect(column(page, "todo")).toHaveCount(0);
  await expect(page.getByText(/1 of 5 issues shown/)).toBeVisible();
  await page.getByRole("button", { name: "Backlog" }).click();
  await expect(page.getByRole("table").getByRole("row")).toHaveCount(2);
  const savedRank = (await issue("NEX-1")).rank;
  await page.getByLabel("Status of NEX-1").selectOption("done");
  await expect(page.getByText(/0 of 5 issues shown/)).toBeVisible();
  expect((await issue("NEX-1")).rank).toBe(savedRank);
  expect((await issue("NEX-1")).status).toBe("done");
  await filters.getByRole("button", { name: "Reset filters" }).click();
  await filters.getByLabel("Sort by").selectOption("priority");
  await expect(page.getByRole("table").getByRole("row").nth(1)).toContainText("NEX-1");
  await page.reload();
  await expect(filters.getByLabel("Sort by")).toHaveValue("priority");
  await page.getByRole("button", { name: "Board", exact: true }).click();
  await filters.getByRole("button", { name: "Reset filters" }).click();
  await expect(card(page, "NEX-1")).toHaveAttribute("draggable", "true");
  if (process.env.NEXUS_TEMPORAL_SHOTS) {
    await page.screenshot({ path: `${process.env.NEXUS_TEMPORAL_SHOTS}/board.png` });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(filters.getByLabel("Deadline")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("issue labels and checklist progress are saved and visible on the board", async ({ page }) => {
  await openSeeded(page, ORDER_ROWS);
  await card(page, "NEX-1").getByRole("link").click();
  const label = page.getByRole("textbox", { name: "New label" });
  await label.fill("Operations");
  await label.press("Enter");
  await label.fill("operations");
  await expect(page.getByRole("button", { name: "Add label" })).toBeDisabled();
  await label.clear();
  const check = page.getByRole("textbox", { name: "New checklist item" });
  await check.fill("Confirm delivery window");
  await check.press("Enter");
  await check.fill("Confirm equipment");
  await check.press("Enter");
  await page.getByRole("checkbox", { name: "Complete Confirm delivery window" }).check();
  await page.getByRole("textbox", { name: "Checklist item 2" }).fill("Check spare equipment");
  await page.getByRole("button", { name: "Save issue" }).click();
  await expect(page.locator(".save-state")).toHaveText(/Saved/);
  const saved = await issue("NEX-1");
  expect(saved.labels).toEqual(["Operations"]);
  expect(saved.checklist).toMatchObject([{ text: "Confirm delivery window", done: true }, { text: "Check spare equipment", done: false }]);
  const client = await apiSession(svc!);
  const other = await apiSession(svc!);
  expect((await client("PATCH", "/issues/NEX-1", {
    baseRevision: saved.revision, patch: { priority: "urgent" }, baseValues: { priority: saved.priority },
  })).status).toBe(200);
  expect((await other("PATCH", "/issues/NEX-1", {
    baseRevision: saved.revision, patch: { labels: ["Operations", "Shipping"] }, baseValues: { labels: saved.labels },
  })).status).toBe(200);
  expect(await client("PATCH", "/issues/NEX-1", {
    baseRevision: saved.revision, patch: { labels: ["Facilities"] }, baseValues: { labels: saved.labels },
  })).toMatchObject({ status: 409, body: { error: { details: { conflictingFields: ["labels"] } } } });
  expect(await issue("NEX-1")).toMatchObject({ priority: "urgent", labels: ["Operations", "Shipping"] });
  await restart(page);
  await go(page, "/projects/NEX");
  const filters = page.getByRole("group", { name: "Issue filters" });
  await filters.getByRole("combobox", { name: "Label", exact: true }).selectOption("operations");
  const entry = card(page, "NEX-1");
  await expect(entry.getByRole("progressbar", { name: "Checklist completed" })).toHaveAttribute("value", "1");
  await expect(entry).toContainText("Operations");
  await expect(card(page, "NEX-2")).toHaveCount(0);
  await entry.getByRole("button", { name: "Complete NEX-1" }).click();
  await expect(column(page, "done").getByTestId("card-NEX-1")).toBeVisible();
  await entry.getByRole("button", { name: "Reopen NEX-1" }).click();
  await expect(column(page, "todo").getByTestId("card-NEX-1")).toBeVisible();
  if (process.env.NEXUS_TEMPORAL_SHOTS) await page.screenshot({ path: `${process.env.NEXUS_TEMPORAL_SHOTS}/board-labels.png` });
});

test("project rename keeps the board URL, issue numbers and project links", async ({ page }) => {
  await openSeeded(page, ORDER_ROWS);
  const api = await apiSession(svc!);
  const [project] = (await api("GET", "/projects")).body.projects;
  await page.getByRole("button", { name: "Rename project" }).click();
  const edit = page.getByRole("dialog", { name: "Rename project" });
  await edit.getByRole("textbox", { name: "Project name" }).fill("Exhibition delivery");
  await edit.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByRole("heading", { name: "NEX Exhibition delivery" })).toBeVisible();
  await expect(page).toHaveURL(/\/projects\/NEX$/);
  expect(await api("PATCH", `/projects/${project.id}`, { name: "Stale rename", baseName: project.name })).toMatchObject({ status: 409 });
  await restart(page);
  await go(page, "/projects/NEX");
  await card(page, "NEX-1").getByRole("link").click();
  await expect(page.getByRole("link", { name: "Exhibition delivery" }).last()).toHaveAttribute("href", "/projects/NEX");
  const [saved] = (await apiSession(svc!).then((client) => client("GET", "/projects"))).body.projects;
  expect(saved).toMatchObject({ name: "Exhibition delivery", id: project.id, key: project.key, nextIssueNumber: project.nextIssueNumber });
});

async function openSeeded(page: Page, rows: Parameters<typeof seed>[0]) {
  await svc!.stop();
  await seed(rows);
  svc = await startService(join(base, "profile"), ws);
  await page.goto(await launchUrl(svc));
  await go(page, "/projects/NEX");
}

test("order: each column follows its ranks by code unit, not by locale", async ({ page }) => {
  await openSeeded(page, ORDER_ROWS);
  // "B" sorts before "a" by code unit, as ranks are compared everywhere.
  await expect.poll(() => order(page, "todo")).toEqual(["NEX-6", "NEX-3", "NEX-2"]);
  await expect.poll(() => order(page, "in_progress")).toEqual(["NEX-1", "NEX-4"]);
});

test("order: Alt+Right puts the card at the end of the next column, kept after a restart", async ({ page }) => {
  await openSeeded(page, ORDER_ROWS);
  await expect.poll(() => order(page, "in_progress")).toEqual(["NEX-1", "NEX-4"]);
  // Keyboard: the card goes to the end of In progress, whatever its old rank was.
  await card(page, "NEX-6").focus();
  await page.keyboard.press("Alt+ArrowRight");
  await expect(announce(page)).toHaveText("NEX-6 moved to In progress.");
  await expect.poll(() => order(page, "in_progress")).toEqual(["NEX-1", "NEX-4", "NEX-6"]);
  await expect(card(page, "NEX-6")).toBeFocused();
  const moved = await issue("NEX-6");
  expect(moved.status).toBe("in_progress");
  expect(moved.rank > "00000004").toBe(true);
  await restart(page);
  await go(page, "/projects/NEX");
  await expect.poll(() => order(page, "in_progress")).toEqual(["NEX-1", "NEX-4", "NEX-6"]);
  await expect.poll(() => order(page, "todo")).toEqual(["NEX-3", "NEX-2"]);
});
const THREE_IN_TODO = [
  { key: "NEX-2", title: "Draft the judging notes", status: "todo", rank: "00000002" },
  { key: "NEX-3", title: "Book the rehearsal room", status: "todo", rank: "00000003" },
  { key: "NEX-4", title: "Record the demo video", status: "todo", rank: "00000004" },
];

test("reorder: Alt+Up and Alt+Down move a card within its column, keep focus, and write only its rank", async ({ page }) => {
  await openSeeded(page, THREE_IN_TODO);
  await expect.poll(() => order(page, "todo")).toEqual(["NEX-2", "NEX-3", "NEX-4"]);
  const before = await issuesOnDisk();
  await card(page, "NEX-4").focus();
  await page.keyboard.press("Alt+ArrowUp");
  await expect(announce(page)).toHaveText("NEX-4 moved above NEX-3 in To do.");
  await expect.poll(() => order(page, "todo")).toEqual(["NEX-2", "NEX-4", "NEX-3"]);
  await expect(card(page, "NEX-4")).toBeFocused();
  await page.keyboard.press("Alt+ArrowUp");
  await expect(announce(page)).toHaveText("NEX-4 moved above NEX-2 in To do.");
  await expect.poll(() => order(page, "todo")).toEqual(["NEX-4", "NEX-2", "NEX-3"]);
  await expect(card(page, "NEX-4")).toBeFocused();
  await page.keyboard.press("Alt+ArrowUp");
  await expect(announce(page)).toHaveText("NEX-4 is already at the top of To do.");
  await page.keyboard.press("Alt+ArrowDown");
  await expect(announce(page)).toHaveText("NEX-4 moved above NEX-3 in To do.");
  await expect.poll(() => order(page, "todo")).toEqual(["NEX-2", "NEX-4", "NEX-3"]);
  await card(page, "NEX-3").focus();
  await page.keyboard.press("Alt+ArrowDown");
  await expect(announce(page)).toHaveText("NEX-3 is already at the bottom of To do.");
  // Only NEX-4's rank, time and revision changed on disk; every other issue is byte for byte the same.
  const after = await issuesOnDisk();
  for (const row of after) {
    const was = before.find((b) => b.id === row.id)!;
    if (row.key !== "NEX-4") { expect(row).toEqual(was); continue; }
    expect({ ...row, rank: was.rank, updatedAt: was.updatedAt, revision: was.revision }).toEqual(was);
    expect(row.revision).toBe(was.revision + 3);
  }
  await restart(page);
  await go(page, "/projects/NEX");
  await expect.poll(() => order(page, "todo")).toEqual(["NEX-2", "NEX-4", "NEX-3"]);
});

test("drag: a card drops between the cards under the pointer, in its column and in another", async ({ page }) => {
  await openSeeded(page, THREE_IN_TODO);
  await expect.poll(() => order(page, "todo")).toEqual(["NEX-2", "NEX-3", "NEX-4"]);
  // The top edge of NEX-2: above it.
  await card(page, "NEX-4").dragTo(card(page, "NEX-2"), { targetPosition: { x: 24, y: 4 } });
  await expect(announce(page)).toHaveText("NEX-4 moved above NEX-2 in To do.");
  await expect.poll(() => order(page, "todo")).toEqual(["NEX-4", "NEX-2", "NEX-3"]);
  // Into In progress, above NEX-1.
  await card(page, "NEX-3").dragTo(card(page, "NEX-1"), { targetPosition: { x: 24, y: 4 } });
  await expect(announce(page)).toHaveText("NEX-3 moved to In progress.");
  await expect.poll(() => order(page, "in_progress")).toEqual(["NEX-3", "NEX-1"]);
  // The bottom edge of NEX-1: below it, at the end.
  await card(page, "NEX-2").dragTo(card(page, "NEX-1"), { targetPosition: { x: 24, y: 2 + ((await card(page, "NEX-1").boundingBox())!.height - 6) } });
  await expect.poll(() => order(page, "in_progress")).toEqual(["NEX-3", "NEX-1", "NEX-2"]);
  expect((await issue("NEX-3")).status).toBe("in_progress");
  await restart(page);
  await go(page, "/projects/NEX");
  await expect.poll(() => order(page, "in_progress")).toEqual(["NEX-3", "NEX-1", "NEX-2"]);
  await expect.poll(() => order(page, "todo")).toEqual(["NEX-4"]);
});

test("add in a column: the plus opens Add issue with the column's status, adds at the end without leaving the board, Escape adds nothing, and ?new=issue opens it", async ({ page }) => {
  await page.goto(await launchUrl(svc!));
  await go(page, "/projects/NEX");
  // A column's plus asks in the board's Add issue popup, like every Add (DEC-139).
  const dialog = page.getByRole("dialog", { name: "Add issue" });
  const field = dialog.getByRole("textbox", { name: "Issue title" });
  await page.getByRole("button", { name: "Add an issue to In progress" }).click();
  await expect(field).toBeFocused();
  await expect(dialog.getByLabel("Status")).toHaveValue("in_progress");
  await field.fill("Draft the judging notes");
  await field.press("Control+Enter");
  await expect(dialog).toHaveCount(0);
  await expect(announce(page)).toHaveText("NEX-2 created in In progress.");
  await expect.poll(() => order(page, "in_progress")).toEqual(["NEX-1", "NEX-2"]);
  expect(new URL(page.url()).pathname).toBe("/projects/NEX"); // the board stays
  await expect(page.getByRole("button", { name: "Add an issue to In progress" })).toBeFocused();
  await page.getByRole("button", { name: "Add an issue to In progress" }).click();
  await expect(field).toHaveValue("");
  await field.fill("Book the rehearsal room");
  await dialog.getByRole("button", { name: "Add issue" }).click();
  await expect.poll(() => order(page, "in_progress")).toEqual(["NEX-1", "NEX-2", "NEX-3"]);
  expect((await issue("NEX-3")).status).toBe("in_progress");
  // Escape adds nothing, and focus goes back to the plus.
  await page.getByRole("button", { name: "Add an issue to Done" }).click();
  await expect(dialog.getByLabel("Status")).toHaveValue("done");
  await field.fill("Not this one");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add an issue to Done" })).toBeFocused();
  await expect(column(page, "done").locator('[data-testid^="card-"]')).toHaveCount(0);
  expect(await issuesOnDisk()).toHaveLength(3);
  // The shell's Add issue link: the board's Add issue popup, its title focused.
  await go(page, "/projects/NEX?new=issue");
  await expect(page.getByRole("dialog", { name: "Add issue" }).getByRole("textbox", { name: "Issue title" })).toBeFocused();
  await expect.poll(() => new URL(page.url()).search).toBe("");
});

test("assignee: set with suggestions, shown on cards and the backlog, cleared to null; older files open unchanged", async ({ page }) => {
  const untouched = await readFile(issuesFile(), "utf8");
  expect(untouched).not.toContain("assignee");
  await page.goto(await launchUrl(svc!));
  await go(page, "/projects/NEX");
  await expect(card(page, "NEX-1")).toBeVisible();
  expect(await readFile(issuesFile(), "utf8")).toBe(untouched); // opening the board writes nothing
  await go(page, "/issues/NEX-1");
  const assignee = page.getByRole("combobox", { name: "Assignee" });
  await expect(assignee).toHaveValue("");
  await assignee.fill("Hein");
  await page.getByRole("button", { name: "Save issue" }).click();
  await expect(page.locator(".save-state")).toHaveText(/Saved/);
  expect((await issue("NEX-1")).assignee).toBe("Hein");
  // A second issue suggests the name already used.
  await go(page, "/projects/NEX");
  await page.getByRole("button", { name: "Add an issue to To do" }).click();
  await page.getByRole("dialog", { name: "Add issue" }).getByRole("textbox", { name: "Issue title" }).fill("Draft the judging notes");
  await page.keyboard.press("Control+Enter");
  await expect.poll(() => order(page, "todo")).toEqual(["NEX-2"]);
  await go(page, "/issues/NEX-2");
  await expect.poll(() => page.locator("datalist option").evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value))).toEqual(["Hein"]);
  // The card shows the initial, named for assistive technology, and the backlog the name.
  await go(page, "/projects/NEX");
  const badge = card(page, "NEX-1").getByTestId("assignee");
  await expect(badge).toHaveAttribute("title", "Assigned to Hein");
  await expect(badge.locator(".avatar")).toHaveText("H");
  await expect(card(page, "NEX-1")).toHaveAccessibleName("NEX-1 Build calendar view, In progress, assigned to Hein");
  await expect(card(page, "NEX-2").getByTestId("assignee")).toHaveCount(0);
  const ratio = await badge.locator(".avatar").evaluate((el) => {
    const probe = document.createElement("canvas").getContext("2d")!;
    const rgb = (v: string) => { probe.fillStyle = v; probe.fillRect(0, 0, 1, 1); const d = probe.getImageData(0, 0, 1, 1).data; return [d[0]! / 255, d[1]! / 255, d[2]! / 255]; };
    const lum = (c: number[]) => { const l = c.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * l[0]! + 0.7152 * l[1]! + 0.0722 * l[2]!; };
    const s = getComputedStyle(el);
    const [a, b] = [lum(rgb(s.color)), lum(rgb(s.backgroundColor))].sort((x, y) => y - x);
    return (a! + 0.05) / (b! + 0.05);
  });
  expect(ratio).toBeGreaterThanOrEqual(4.5);
  await page.getByRole("button", { name: "Backlog" }).click();
  await expect(page.getByRole("row", { name: /NEX-1/ })).toContainText("Hein");
  await expect(page.getByRole("row", { name: /NEX-2/ })).toContainText("Unassigned");
  // Clearing the field unassigns: null on disk.
  await go(page, "/issues/NEX-1");
  await page.getByRole("combobox", { name: "Assignee" }).fill("");
  await page.getByRole("button", { name: "Save issue" }).click();
  await expect(page.locator(".save-state")).toHaveText(/Saved/);
  await expect.poll(async () => (await issue("NEX-1")).assignee).toBeNull();
  await go(page, "/projects/NEX");
  await expect(card(page, "NEX-1").getByTestId("assignee")).toHaveCount(0);
});

test("activity: creation, manual changes, a move and the demo's proposal with its decision, newest first", async ({ page }) => {
  await page.goto(await launchUrl(svc!));
  await go(page, "/issues/NEX-1");
  const activity = page.getByRole("region", { name: "Activity" });
  const entries = activity.getByTestId("activity-entry");
  // The sample's issue is from before the log: its creation comes from createdAt.
  await expect(entries).toHaveCount(1);
  await expect(entries.first()).toContainText("This issue was created.");
  await expect(entries.first().locator("time")).toHaveAttribute("datetime", "2026-11-24T09:00:00.000Z");
  await page.getByLabel("Priority").selectOption("urgent");
  await page.getByRole("button", { name: "Save issue" }).click();
  await expect(entries.first()).toContainText("You changed the priority from High to Urgent.");
  // A move on the board.
  await go(page, "/projects/NEX");
  await card(page, "NEX-1").focus();
  await page.keyboard.press("Alt+ArrowRight");
  await expect(announce(page)).toHaveText("NEX-1 moved to Done.");
  // The fixed demo proposes a due date; the activity follows the review.
  await go(page, "/");
  await page.getByRole("button", { name: "Apply demo changes (fixed, not AI)" }).click();
  const bar = page.getByRole("region", { name: "Changes awaiting review" });
  await expect(bar).toContainText("Change 1 of 2");
  await bar.getByRole("button", { name: "Accept" }).click(); // the note line; the bar moves to NEX-1
  await expect(page.getByRole("heading", { name: "NEX-1 Build calendar view" })).toBeVisible();
  await expect(entries.first()).toContainText("Demo operations (fixed, not AI) proposed the due date 3 Dec 2026, awaiting review.");
  await bar.getByRole("button", { name: "Accept" }).click();
  await expect(entries.first()).toContainText("Demo operations (fixed, not AI) proposed the due date 3 Dec 2026, accepted.");
  await expect(entries).toHaveCount(4);
  await expect(entries.nth(1)).toContainText("You moved it from In progress to Done.");
  await expect(entries.nth(2)).toContainText("You changed the priority from High to Urgent.");
  await expect(entries.nth(3)).toContainText("This issue was created.");
  // Only manual changes are stored; the agent's come from the review journal.
  const log = JSON.parse(await readFile(join(ws, ".nexus", "activity.json"), "utf8"));
  expect(log.schemaVersion).toBe(1);
  expect(log.entries.map((e: Row) => [e.actor.kind, e.action, e.field])).toEqual([["you", "changed", "priority"], ["you", "moved", "status"]]);
  // Losing the log loses no data: the issue keeps its values and its review history.
  await svc!.stop();
  await rm(join(ws, ".nexus", "activity.json"));
  svc = await startService(join(base, "profile"), ws);
  await page.goto(await launchUrl(svc));
  await go(page, "/issues/NEX-1");
  await expect(entries).toHaveCount(2);
  await expect(entries.first()).toContainText("proposed the due date 3 Dec 2026, accepted.");
  expect(await issue("NEX-1")).toMatchObject({ priority: "urgent", status: "done", due: { date: "2026-12-03" } });
});

test("narrow 390 × 844: add in a column and reorder by keyboard, with nothing cut off", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(await launchUrl(svc!));
  await go(page, "/projects/NEX");
  await page.getByRole("button", { name: "Add an issue to In progress" }).click();
  const dialog = page.getByRole("dialog", { name: "Add issue" });
  // The popup fits the narrow window: its title field and Add issue are both in view.
  await expect(dialog.getByRole("button", { name: "Add issue" })).toBeInViewport();
  const field = dialog.getByRole("textbox", { name: "Issue title" });
  await field.fill("Draft the judging notes");
  await field.press("Control+Enter");
  await expect.poll(() => order(page, "in_progress")).toEqual(["NEX-1", "NEX-2"]);
  await expect(page.getByRole("button", { name: "Add an issue to In progress" })).toBeFocused();
  await card(page, "NEX-2").focus();
  await page.keyboard.press("Alt+ArrowUp");
  await expect(announce(page)).toHaveText("NEX-2 moved above NEX-1 in In progress.");
  await expect.poll(() => order(page, "in_progress")).toEqual(["NEX-2", "NEX-1"]);
  await expect(card(page, "NEX-2")).toBeFocused();
  for (const path of ["/projects/NEX", "/issues/NEX-1"]) {
    await go(page, path);
    await expect(page.locator("main")).not.toBeEmpty();
    if (path.startsWith("/issues")) await expect(page.getByRole("region", { name: "Activity" })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
});

test("evidence: screenshots of the board and an issue's activity in both themes, at desktop and 390 px", async ({ page }) => {
  const shots = process.env.NEXUS_WF_BOARD_SHOTS ?? "";
  test.skip(!shots, "set NEXUS_WF_BOARD_SHOTS to a folder to capture the screenshots");
  test.setTimeout(180_000);
  const { mkdir } = await import("node:fs/promises");
  await mkdir(shots, { recursive: true });
  await openSeeded(page, THREE_IN_TODO);
  await go(page, "/issues/NEX-1");
  await page.getByRole("combobox", { name: "Assignee" }).fill("Hein");
  await page.getByLabel("Priority").selectOption("urgent");
  await page.getByRole("button", { name: "Save issue" }).click();
  await expect(page.locator(".save-state")).toHaveText(/Saved/);
  for (const [key, name] of [["NEX-2", "Will"], ["NEX-3", "Ada"]] as const) {
    await go(page, `/issues/${key}`);
    await page.getByRole("combobox", { name: "Assignee" }).fill(name);
    await page.getByRole("button", { name: "Save issue" }).click();
    await expect(page.locator(".save-state")).toHaveText(/Saved/);
  }
  await go(page, "/projects/NEX");
  await card(page, "NEX-4").focus();
  await page.keyboard.press("Alt+ArrowUp");
  await expect(announce(page)).toHaveText("NEX-4 moved above NEX-3 in To do.");
  for (const [w, h, size] of [[1360, 900, "desktop"], [390, 844, "mobile"]] as const) {
    await page.setViewportSize({ width: w, height: h });
    for (const theme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: theme });
      await go(page, "/settings");
      await page.getByRole("group", { name: "Mode" }).getByRole("radio", { name: /Match system/ }).check();
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      const shoot = async (name: string) => { await page.waitForTimeout(250); await page.screenshot({ path: join(shots, `${size}-${theme}-${name}.png`), fullPage: true }); };
      await go(page, "/projects/NEX");
      await shoot("board");
      await page.getByRole("button", { name: "Backlog" }).click();
      await shoot("backlog");
      await go(page, "/issues/NEX-1");
      await shoot("issue");
    }
  }
});
