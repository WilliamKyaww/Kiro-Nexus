// Will, 4 December 2026 (DEC-132): a note opens in Edit with live preview, a click in the tree
// shows the note in the tab in view, Ctrl opens a tab of its own, and a workspace's first visit
// shows its folders folded, then the tree opens as it was left. The other browser journeys start
// in Preview with folders open (tests/e2e/support.ts); this one runs with the product's defaults.
// Fictional data only: the kickoff sample in a temporary folder.
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { apiSession, launchUrl, startService, tempDir, type Service } from "./support";

let base: string;
let svc: Service | null = null;
test.beforeEach(async () => { base = await tempDir("nexus-notes-defaults-"); });
test.afterEach(async () => {
  await svc?.stop();
  svc = null;
  await rm(base, { recursive: true, force: true });
});

test("notes open in Edit with live preview, in the tab in view, and a first visit shows folders folded", async ({ page }) => {
  svc = await startService(join(base, "profile"), join(base, "ws"), ["--init-sample"],
    { NEXUS_NOTE_OPENS_IN: "edit", NEXUS_FOLDERS_START: "closed", NEXUS_LIVE_DEFAULT: "on" });
  const api = await apiSession(svc);
  expect((await api("POST", "/notes", { path: "Harbour.md", content: "# Harbour\n\nFictional tide notes.\n" })).status).toBe(201);
  expect((await api("POST", "/notes", { path: "Lights.md", content: "# Lights\n\nFictional lamp notes.\n" })).status).toBe(201);
  await page.goto(await launchUrl(svc));
  await page.goto(`http://127.0.0.1:${svc.port}/notes`);
  const tree = page.getByRole("list", { name: "Note files" });
  const meetings = tree.locator("summary", { hasText: "meetings" });
  const kickoff = tree.getByRole("link", { name: "2026-11-24 kickoff" });

  // Folded on the first visit: the folder shows, its notes do not.
  await expect(meetings).toBeVisible();
  await expect(kickoff).toBeHidden();

  // A note opens in Edit, with live preview on.
  await tree.getByRole("link", { name: "Harbour", exact: true }).click();
  await expect(page.getByRole("button", { name: "Edit", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("Live Markdown")).toBeChecked();
  await expect(page.locator(".cm-content")).toContainText("Fictional tide notes.");
  const tabs = page.getByRole("tablist", { name: "Open notes" });
  await expect(tabs.getByRole("tab")).toHaveCount(1);

  // Another note shows in the same tab.
  await tree.getByRole("link", { name: "Lights", exact: true }).click();
  await expect(tabs.getByRole("tab")).toHaveCount(1);
  await expect(tabs.getByRole("tab", { name: "Lights.md" })).toHaveAttribute("aria-selected", "true");

  // Ctrl opens one in a tab of its own, and a note that has a tab switches to it.
  await tree.getByRole("link", { name: "Harbour", exact: true }).click({ modifiers: ["Control"] });
  await expect(tabs.getByRole("tab")).toHaveCount(2);
  await expect(tabs.getByRole("tab", { name: "Harbour.md" })).toHaveAttribute("aria-selected", "true");
  await tree.getByRole("link", { name: "Lights", exact: true }).click();
  await expect(tabs.getByRole("tab")).toHaveCount(2);
  await expect(tabs.getByRole("tab", { name: "Lights.md" })).toHaveAttribute("aria-selected", "true");

  // The tree opens as it was left: a folder opened here is still open after a reload.
  await meetings.click();
  await expect(kickoff).toBeVisible();
  await page.reload();
  await expect(page.getByRole("list", { name: "Note files" }).getByRole("link", { name: "2026-11-24 kickoff" })).toBeVisible();

  // A heading link still opens the note in Preview, at the heading.
  await page.goto(`http://127.0.0.1:${svc.port}/notes?path=${encodeURIComponent("meetings/2026-11-24 kickoff.md")}&heading=actions`);
  await expect(page.getByRole("button", { name: "Preview", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".heading-target")).toContainText("Actions");
});
