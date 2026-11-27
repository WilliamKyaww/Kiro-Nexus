// R7-17 (Astra 6.2's review R7): a description change in an issue's Activity shows what changed,
// the lines removed and added, under its sentence. Edge, AI off, a temporary copy of the
// fictional sample.
import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { launchUrl, startService, tempDir, type Service } from "./support";

let base: string;
let ws: string;
let svc: Service | null = null;

test.beforeEach(async () => {
  base = await tempDir("nexus-activity-r7-");
  ws = join(base, "ws");
  svc = await startService(join(base, "profile"), ws, ["--init-sample"]);
});
test.afterEach(async () => { await svc?.stop(); svc = null; await rm(base, { recursive: true, force: true }); });

test("R7-17: a description edit lists the removed and added lines under a disclosure, at desktop and 390 px", async ({ page }) => {
  await page.goto(await launchUrl(svc!));
  await page.goto(`http://127.0.0.1:${svc!.port}/issues/NEX-1`);
  const activity = page.getByRole("region", { name: "Activity" });
  const entries = activity.getByTestId("activity-entry");
  await expect(entries).toHaveCount(1);
  await page.getByLabel("Description").fill("Month view showing dated issues.\nRiley checks the lamps and cables.");
  await page.getByRole("button", { name: "Save issue" }).click();
  const edit = entries.first();
  await expect(edit).toContainText("You edited the description.");
  const show = edit.getByText("Show what changed");
  await expect(show).toBeVisible();
  // Closed until asked for, then the lines, each under its label.
  await expect(edit.getByText("Removed", { exact: true })).toBeHidden();
  await show.click();
  await expect(edit.locator(".activity-diff")).toHaveAttribute("open", "");
  await expect(edit.locator(".activity-diff-side.removed")).toHaveText(/^RemovedMonth view showing dated issues and events\.$/);
  await expect(edit.locator(".activity-diff-side.added pre")).toHaveText("Month view showing dated issues.\nRiley checks the lamps and cables.");
  // By keyboard: the disclosure is a focusable summary that closes with Enter.
  await edit.locator("summary").focus();
  await page.keyboard.press("Enter");
  await expect(edit.locator(".activity-diff")).not.toHaveAttribute("open", "");
  // Stored as a bounded record of the lines, not the whole text.
  const log = JSON.parse(await readFile(join(ws, ".nexus", "activity.json"), "utf8"));
  expect(log.entries.at(-1)).toMatchObject({ field: "description", diff: { removed: ["Month view showing dated issues and events."], added: ["Month view showing dated issues.", "Riley checks the lamps and cables."], truncated: false } });
  // Narrow: the open disclosure fits.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.keyboard.press("Enter");
  await expect(edit.locator(".activity-diff")).toHaveAttribute("open", "");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
