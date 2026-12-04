// Will, 4 December 2026: Settings' Project management group and Date and time (DEC-143), term
// dates and block types (DEC-144), and the sample data from Home and Settings (DEC-145). In Edge,
// with AI off, an isolated profile and an empty temporary workspace; the sample is fictional.
import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { apiSession, launchUrl, startService, tempDir, type Service } from "./support";

let base: string;
let svc: Service | null = null;

test.beforeEach(async () => { base = await tempDir("nexus-planning-"); });
test.afterEach(async () => {
  await svc?.stop();
  svc = null;
  await rm(base, { recursive: true, force: true });
});

const sections = (page: Page) => page.getByRole("navigation", { name: "Sections" });
const settings = async (page: Page, category: string) => {
  await sections(page).getByRole("link", { name: "Settings", exact: true }).click();
  await page.getByRole("navigation", { name: "Settings categories" }).getByRole("link", { name: category, exact: true }).click();
};

async function emptyWorkspace() {
  const ws = join(base, "ws");
  await mkdir(ws);
  svc = await startService(join(base, "profile"), ws);
  return ws;
}

test("an empty workspace offers the sample data on Home, and Settings removes all of it", async ({ page }) => {
  await emptyWorkspace();
  const api = await apiSession(svc!);
  await page.goto(await launchUrl(svc!));
  const offer = page.getByRole("region", { name: "This workspace is empty" });
  await expect(offer).toBeVisible();
  await offer.getByRole("button", { name: "Add sample data" }).click();
  await expect(page.getByText(/Added the sample data: 14 notes, 3 boards, 19 issues, 10 events and 21 timetable blocks/)).toBeVisible();
  await expect(offer).toHaveCount(0);
  await expect(page.getByText("This workspace has the sample data in it.")).toBeVisible();
  // Home fills from it: today's tasks and the next class.
  await expect(page.getByRole("region", { name: "Today's tasks" })).toContainText("Renew the railcard");
  // The boards are marked as sample data.
  await sections(page).getByRole("link", { name: "Projects", exact: true }).click();
  await expect(page.getByRole("main").getByRole("link", { name: /Harbour Lights hackathon \(sample\)/ })).toBeVisible();

  await settings(page, "Sample data");
  await expect(page.locator("#settings-sample")).toContainText("14 notes, 3 boards, 19 issues, 10 events and 21 timetable blocks are here now");
  await page.getByRole("button", { name: "Remove sample data" }).click();
  const dialog = page.getByRole("dialog", { name: "Remove the sample data?" });
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await dialog.getByRole("button", { name: "Remove sample data" }).click();
  await expect(page.getByText(/Removed the sample data: 14 notes, 3 boards, 19 issues, 10 events and 21 timetable blocks\. The notes are in Recently deleted\./)).toBeVisible();
  expect((await api("GET", "/sample-data")).body).toMatchObject({ state: "none", empty: true });
  expect((await api("GET", "/projects")).body.projects).toEqual([]);
  await expect(page.getByRole("button", { name: "Add sample data" }).first()).toBeVisible();
});

test("Settings' Project management and Date and time change the timetable, calendar and boards", async ({ page }) => {
  await emptyWorkspace();
  const api = await apiSession(svc!);
  expect((await api("POST", "/sample-data")).status).toBe(200);
  await page.goto(await launchUrl(svc!));

  // The timetable as it starts: Monday first, seven days, the teaching week from the sample's term.
  await sections(page).getByRole("link", { name: "Timetable", exact: true }).click();
  const heads = page.getByRole("columnheader");
  await expect(heads).toHaveCount(7);
  await expect(heads.first()).toContainText("MON");
  await expect(page.locator(".tt-week")).toHaveText("Week 10");

  await settings(page, "Date and time");
  await page.getByLabel("First day of the week").selectOption("sunday");
  await page.getByRole("group", { name: "Clock" }).getByRole("button", { name: /12-hour/ }).click();
  await settings(page, "Timetable");
  await page.getByRole("switch", { name: "Show weekends" }).click();
  await expect(page.getByRole("switch", { name: "Show weekends" })).toHaveAttribute("aria-checked", "false");
  // The workspace's term, and its types, with one of its own from the sample.
  await expect(page.getByRole("listitem", { name: "Term Semester 1 (sample)" })).toContainText("this is Week 10");
  await page.getByRole("button", { name: "Add type" }).click();
  const add = page.getByRole("dialog", { name: "Add type" });
  await add.getByLabel("Name").fill("Exam");
  await add.getByRole("button", { name: "Add type" }).click();
  await expect(page.getByRole("list", { name: "Block types" }).getByLabel("Exam name")).toHaveValue("Exam");

  await sections(page).getByRole("link", { name: "Timetable", exact: true }).click();
  // No weekend, so Monday to Friday, even though the week now starts on Sunday.
  await expect(heads).toHaveCount(5);
  await expect(heads.first()).toContainText("MON");
  await expect(page.locator(".tt-hours")).toContainText("9am");

  await settings(page, "Calendar");
  await page.getByLabel("Opens on").selectOption("week");
  await settings(page, "Projects");
  await page.getByRole("group", { name: "A project opens as" }).getByRole("button", { name: "Backlog" }).click();
  await page.getByLabel("Default priority").selectOption("high");

  await sections(page).getByRole("link", { name: "Calendar", exact: true }).click();
  await expect(page.getByRole("group", { name: "Calendar view" }).getByRole("button", { name: "Week" })).toHaveAttribute("aria-pressed", "true");
  await sections(page).getByRole("link", { name: "Projects", exact: true }).click();
  await page.getByRole("main").getByRole("link", { name: /Harbour Lights hackathon/ }).click();
  await expect(page.getByRole("group", { name: "View" }).getByRole("button", { name: "Backlog" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Add issue", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Add issue" }).getByLabel("Priority")).toHaveValue("high");

  // They belong to the profile, so they are there after a reload.
  const prefs = (await api("GET", "/preferences")).body.preferences;
  expect(prefs).toMatchObject({ weekStart: "sunday", clock: "12h", projects: { defaultView: "backlog", defaultPriority: "high" }, calendar: { defaultView: "week" }, timetable: { weekends: false } });
});
