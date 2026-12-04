// Add examples on an empty Agents, Scheduled jobs or Capabilities page (Will, 4 December 2026): each
// fills its own page, and a page that needs an agent adds the one it needs. Fictional data only.
import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { launchUrl, startService, tempDir, type Service } from "./support";

let base: string;
let svc: Service | null = null;
test.beforeEach(async () => { base = await tempDir("nexus-examples-"); });
test.afterEach(async () => {
  await svc?.stop();
  svc = null;
  await rm(base, { recursive: true, force: true });
});

const open = async (page: Page, name: string) => {
  await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name, exact: true }).click();
};
const card = (page: Page, text: string) => page.getByTestId("action-toast").filter({ hasText: text });

test("each page's Add examples fills that page", async ({ page }) => {
  svc = await startService(join(base, "profile"), join(base, "ws"), ["--init-sample"]);
  await page.goto(await launchUrl(svc));

  await open(page, "Agents");
  await expect(page.getByRole("heading", { name: "No agents yet" })).toBeVisible();
  await page.getByRole("button", { name: "Add examples" }).click();
  await expect(card(page, "Added 3 example agents")).toBeVisible();
  for (const name of ["Morning briefer", "Project tracker", "Note gardener"]) await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();

  // The brief uses the Morning briefer the roster already has, so no agent is added.
  await open(page, "Scheduled jobs");
  await page.getByRole("button", { name: "Add examples" }).click();
  await expect(card(page, "Added 3 example schedules")).toBeVisible();
  await expect(card(page, "and the agent")).toHaveCount(0);
  const jobs = page.getByRole("list", { name: "Scheduled jobs" });
  // A heading holds the job's category too ("Plan tomorrow Life admin").
  for (const name of ["Morning brief", "Plan tomorrow", "Weekly review"]) await expect(jobs.getByRole("heading", { name: new RegExp(`^${name}`) })).toBeVisible();

  // Skills are switched on for the agent in view.
  await open(page, "Capabilities");
  await expect(page.getByRole("heading", { name: "Morning briefer has no skills yet" })).toBeVisible();
  await page.getByRole("button", { name: "Add examples" }).click();
  await expect(card(page, "Added 3 example skills, switched on for Morning briefer")).toBeVisible();
  for (const name of ["Meeting notes", "Status report", "Weekly review"]) await expect(page.getByRole("switch", { name: `Use ${name} for Morning briefer` })).toBeChecked();
  expect(await readFile(join(base, "ws", "Agent context", "Skills", "Status report.md"), "utf8")).toContain("# Status report");
});

test("a page that needs an agent adds the one it needs", async ({ page }) => {
  svc = await startService(join(base, "profile"), join(base, "ws"), ["--init-sample"]);
  await page.goto(await launchUrl(svc));

  await open(page, "Scheduled jobs");
  await page.getByRole("button", { name: "Add examples" }).click();
  await expect(card(page, "Added 3 example schedules, and the agent Morning briefer for the morning brief")).toBeVisible();

  await open(page, "Capabilities");
  await page.getByLabel("Workspace agent").selectOption({ label: "Morning briefer" });
  await page.getByRole("button", { name: "Add examples" }).click();
  await expect(card(page, "switched on for Morning briefer")).toBeVisible();
});

test("Capabilities with no agent adds the Project tracker with the skills", async ({ page }) => {
  svc = await startService(join(base, "profile"), join(base, "ws"), ["--init-sample"]);
  await page.goto(await launchUrl(svc));
  await open(page, "Capabilities");
  await expect(page.getByRole("heading", { name: "No agents yet" })).toBeVisible();
  await page.getByRole("button", { name: "Add examples" }).click();
  await expect(card(page, "Added 3 example skills and the agent Project tracker, switched on for Project tracker")).toBeVisible();
  await expect(page.getByLabel("Workspace agent")).toHaveValue(/agent_/);
  await expect(page.getByRole("list").filter({ hasText: "Meeting notes" }).first()).toBeVisible();
});
