// R7-13 and R7-14 (docs/reviews/2026-11-27-r7-review.md), in Edge with AI off, in a temporary
// copy of the fictional sample: the preview, the backlinks and the graph agree about links, and
// the graph follows a note's content when its modification time is kept.
import { mkdir, rm, stat, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { apiSession, launchUrl, startService, tempDir, type Service } from "./support";

let base: string;
let svc: Service | null = null;
test.beforeEach(async () => { base = await tempDir("nexus-r7-links-"); });
test.afterEach(async () => { await svc?.stop(); svc = null; await rm(base, { recursive: true, force: true }).catch(() => undefined); });
const put = async (ws: string, rel: string, text: string) => {
  await mkdir(join(ws, ...rel.split("/").slice(0, -1)), { recursive: true });
  await writeFile(join(ws, ...rel.split("/")), text);
};
async function openNote(page: Page, rel: string) {
  await page.goto(`http://127.0.0.1:${svc!.port}/notes?path=${encodeURIComponent(rel)}`);
  await expect(page.locator("#note-title")).toHaveText(rel);
}
type Edge = { from: string; to: string; kind: string };

test("R7-14: a formatted alias is a link in the preview, the backlinks and the graph; a key in an address is in none", async ({ page }) => {
  const ws = join(base, "ws");
  svc = await startService(join(base, "profile"), ws, ["--init-sample"]);
  await page.goto(await launchUrl(svc));
  await expect(page.getByText("AI is off", { exact: true })).toBeVisible();
  await put(ws, "Target.md", "# Target\n");
  await put(ws, "Test.md", "# Test\n\nSee [[Target|*meeting*]] and write to NEX-1@example.org.\n");
  await openNote(page, "Test.md");
  const preview = page.locator(".preview");
  const link = preview.getByRole("link", { name: "meeting", exact: true });
  await expect(link).toHaveAttribute("href", "/notes?path=Target.md");
  await expect(link.locator("em")).toHaveText("meeting");
  await expect(preview).not.toContainText("[[");
  await expect(preview.getByRole("link", { name: "NEX-1@example.org" })).toHaveAttribute("href", "mailto:NEX-1@example.org");
  await expect(preview.locator(".issue-mention")).toHaveCount(0);

  await link.click();
  await expect(page.locator("#note-title")).toHaveText("Target.md");
  await page.getByRole("button", { name: "Note details" }).click();
  const items = page.getByRole("region", { name: "Backlinks" }).getByRole("listitem");
  await expect(items).toHaveCount(1);
  await expect(items).toContainText("meeting");
  await expect(items).toContainText("and write to NEX-1@example.org.");

  const api = await apiSession(svc);
  const graph = await api("GET", "/graph");
  expect((graph.body.edges as Edge[]).filter((e) => e.from === "note:Test.md")).toEqual([{ from: "note:Test.md", to: "note:Target.md", kind: "wikilink" }]);
});

test("R7-13: a note's text replaced with its old modification time kept leaves no stale edge", async ({ page }) => {
  const ws = join(base, "ws");
  svc = await startService(join(base, "profile"), ws, ["--init-sample"]);
  await page.goto(await launchUrl(svc));
  const api = await apiSession(svc);
  await put(ws, "Tour.md", "# Tour\nSee NEX-1 for the calendar.\n");
  const tour = (edges: Edge[]) => edges.filter((e) => e.from === "note:Tour.md");
  await expect.poll(async () => tour((await api("GET", "/graph")).body.edges)).toEqual([{ from: "note:Tour.md", to: "issue:NEX-1", kind: "mention" }]);
  const before = await stat(join(ws, "Tour.md"));
  await writeFile(join(ws, "Tour.md"), "See lamps\n");
  await utimes(join(ws, "Tour.md"), before.atime, before.mtime);
  expect((await stat(join(ws, "Tour.md"))).mtime.toISOString()).toBe(before.mtime.toISOString());
  // At once, before the watcher has reported the edit.
  expect(tour((await api("GET", "/graph")).body.edges)).toEqual([]);
  // And on the Graph page: the Tour note has no link.
  await page.goto(`http://127.0.0.1:${svc.port}/graph`);
  await expect(page.locator(".graph-svg").getByRole("link", { name: "Note: Tour, no links", exact: true })).toBeVisible();
});
