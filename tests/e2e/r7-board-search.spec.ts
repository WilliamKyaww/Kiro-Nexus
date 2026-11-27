// R7 repairs, stream E: Astra 6.2's board and search findings, reproduced in Edge as the
// reviewer did. R7-10: a move between hand-written ranks with no room between them says where
// the card went. R7-11: a drag keeps the revision it started from, so an edit by another client
// while the card is held stops the move. R7-12: Enter opens only a result for the text now in
// the search field. Fictional data only: temporary copies of the sample.
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { apiSession, launchUrl, startService, tempDir, type Service } from "./support";

let base: string;
let ws: string;
let svc: Service | null = null;

type Row = Record<string, any>;
const issuesFile = () => join(ws, ".nexus", "issues.json");
const issue = async (key: string) => (JSON.parse(await readFile(issuesFile(), "utf8")).issues as Row[]).find((i) => i.key === key)!;
const go = (page: Page, path: string) => page.goto(`http://127.0.0.1:${svc!.port}${path}`);
const card = (page: Page, key: string) => page.getByTestId(`card-${key}`);
const column = (page: Page, status: string) => page.getByTestId(`column-${status}`);
const announce = (page: Page) => page.locator(".board-announce");
const order = (page: Page, status: string) => column(page, status).locator('[data-testid^="card-"]')
  .evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.testid!.slice("card-".length)));

test.beforeEach(async () => {
  base = await tempDir("nexus-r7-e-");
  ws = join(base, "ws");
  svc = await startService(join(base, "profile"), ws, ["--init-sample"]);
});
test.afterEach(async () => { await svc?.stop(); svc = null; await rm(base, { recursive: true, force: true }); });

test("R7-11: an edit by another client while a card is held stops the drop, which says so", async ({ page }) => {
  await page.goto(await launchUrl(svc!));
  await go(page, "/projects/NEX");
  await expect(card(page, "NEX-1")).toBeVisible();
  expect((await issue("NEX-1")).revision).toBe(1);
  const sent: number[] = [];
  page.on("request", (r) => { if (r.method() === "POST" && r.url().includes("/move")) sent.push(r.postDataJSON().baseRevision); });

  // A real pointer gesture: press on NEX-1 and start dragging it.
  const from = (await card(page, "NEX-1").boundingBox())!;
  await page.mouse.move(from.x + 24, from.y + 12);
  await page.mouse.down();
  await page.mouse.move(from.x + 60, from.y + 40, { steps: 5 });
  await expect(card(page, "NEX-1")).toHaveClass(/dragging/);
  // While it is held, another client renames it (revision 2), and the card refreshes.
  const api = await apiSession(svc!);
  const renamed = await api("PATCH", "/issues/NEX-1", { baseRevision: 1, patch: { title: "Pack the cables for the demo" } });
  expect(renamed.status).toBe(200);
  await expect(card(page, "NEX-1")).toContainText("Pack the cables for the demo");
  // The drop in Done.
  const done = (await column(page, "done").boundingBox())!;
  await page.mouse.move(done.x + done.width / 2, done.y + 80, { steps: 8 });
  await page.mouse.up();

  await expect(announce(page)).toHaveText("NEX-1 changed since this board loaded, so it did not move. The board now shows the latest version; try the move again.");
  expect(sent).toEqual([1]); // the revision the drag started from, not the refreshed one
  expect(await issue("NEX-1")).toMatchObject({ status: "in_progress", title: "Pack the cables for the demo", revision: 2 });
  await expect.poll(() => order(page, "in_progress")).toEqual(["NEX-1"]);

  // A new drag of the refreshed card moves it, and the keyboard still does.
  await card(page, "NEX-1").dragTo(column(page, "done"));
  await expect(announce(page)).toHaveText("NEX-1 moved to Done.");
  expect(sent).toEqual([1, 2]);
  expect(await issue("NEX-1")).toMatchObject({ status: "done", title: "Pack the cables for the demo", revision: 3 });
  await card(page, "NEX-1").focus();
  await page.keyboard.press("Alt+ArrowLeft");
  await expect(announce(page)).toHaveText("NEX-1 moved to In progress.");
  await expect(card(page, "NEX-1")).toBeFocused();
});

test("R7-10: a move between hand-written ranks with no room between them says where the card went", async ({ page }) => {
  // To do: NEX-2 "A", NEX-3 "A0", NEX-4 "Z" and NEX-5 "a". No rank sorts between "A" and "A0".
  await svc!.stop();
  const file = JSON.parse(await readFile(issuesFile(), "utf8"));
  const nex1 = file.issues[0];
  [["NEX-2", "A"], ["NEX-3", "A0"], ["NEX-4", "Z"], ["NEX-5", "a"]].forEach(([key, rank], i) => file.issues.push({
    ...nex1, id: `iss_01KAR5Y3S2M8Q4K7Y2C9X5W10${i + 1}`, key, title: `Label the lamps ${i + 1}`, status: "todo", rank, noteLinks: [],
  }));
  await writeFile(issuesFile(), JSON.stringify(file, null, 2) + "\n");
  svc = await startService(join(base, "profile"), ws);
  await page.goto(await launchUrl(svc));
  await go(page, "/projects/NEX");
  await expect.poll(() => order(page, "todo")).toEqual(["NEX-2", "NEX-3", "NEX-4", "NEX-5"]);
  // Alt+Up asks for NEX-4 between NEX-2 and NEX-3.
  await card(page, "NEX-4").focus();
  await page.keyboard.press("Alt+ArrowUp");
  await expect(announce(page)).toHaveText(
    "NEX-4 moved below NEX-5, at the end of To do. Nexus could not place it between NEX-2 and NEX-3, because the order there was set outside Nexus and leaves no room, so it is now below NEX-5, at the end of To do.");
  await expect.poll(() => order(page, "todo")).toEqual(["NEX-2", "NEX-3", "NEX-5", "NEX-4"]);
  const ranks = (JSON.parse(await readFile(issuesFile(), "utf8")).issues as Row[]).map((i) => i.rank);
  expect(new Set(ranks).size).toBe(ranks.length);
});

const palette = (page: Page) => page.getByRole("dialog", { name: "Search notes, issues and pages" });
const combobox = (page: Page) => palette(page).getByRole("combobox", { name: "Search notes, issues and pages" });
const activeOption = (page: Page) => palette(page).locator('[role="option"][aria-selected="true"]');

test("R7-12: at 390 px, Enter straight after replacing the query opens nothing from the previous results", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(await launchUrl(svc!));
  await expect(page.getByRole("heading", { name: "What do you need?" })).toBeVisible();
  const visited: string[] = [];
  page.on("framenavigated", (f) => { if (f === page.mainFrame()) visited.push(f.url()); });

  await page.keyboard.press("Control+k");
  await expect(combobox(page)).toBeFocused();
  await combobox(page).fill("NEX-1");
  await expect(activeOption(page)).toContainText("NEX-1 Build calendar view");
  // Replace the text and press Enter at once, before the new search has answered.
  await combobox(page).fill("nosuchfictionalitem");
  await page.keyboard.press("Enter");
  await expect(palette(page).getByText("No pages, issues or notes match “nosuchfictionalitem”.")).toBeVisible();
  await expect(palette(page)).toBeVisible();
  await expect(combobox(page)).toBeFocused();
  expect(new URL(page.url()).pathname).toBe("/");
  expect(visited.filter((u) => u.includes("/issues/"))).toEqual([]);
  await page.keyboard.press("Enter"); // nothing matches: still nothing opens
  await expect(palette(page)).toBeVisible();

  // Once the results for the text show, Enter opens the selected one as before.
  await combobox(page).fill("judge instructions");
  await expect(activeOption(page)).toContainText("Kickoff, 24 November 2026 › Actions");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/heading=actions/);
  await expect(palette(page)).toBeHidden();
  expect(visited.filter((u) => u.includes("/issues/"))).toEqual([]);
});
