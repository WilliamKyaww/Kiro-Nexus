import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { apiSession, launchUrl, startService, type Service } from "./support";

let base: string, ws: string, svc: Service, api: Awaited<ReturnType<typeof apiSession>>, workspaceId: string;
test.beforeEach(async ({ page }) => {
  base = await mkdtemp(join(tmpdir(), "nexus-note-files-"));
  ws = join(base, "ws");
  svc = await startService(join(base, "profile"), ws, ["--init-sample"]);
  api = await apiSession(svc);
  workspaceId = (await api("GET", "/workspace")).body.workspace.workspaceId;
  await page.goto(await launchUrl(svc));
});
test.afterEach(async () => { await svc?.stop(); await rm(base, { recursive: true, force: true }); });

test("rename checks the revision, preserves both files on conflicts and follows the renamed note", async ({ page }) => {
  const path = "Plans/Brief.md";
  const content = "# Brief\n\nLantern";
  const revision = (await api("POST", "/notes", { path, content })).body.revision;
  await api("POST", "/notes", { path: "Plans/Taken.md", content: "Original" });
  const change = (name: string, baseRevision = revision) => api("POST", "/notes/rename", { workspaceId, path, name, revision: baseRevision });
  expect((await change("Renamed", "stale")).status).toBe(409);
  expect((await change("Taken")).status).toBe(409);
  expect(await readFile(join(ws, "Plans/Taken.md"), "utf8")).toBe("Original");
  await page.goto(`http://127.0.0.1:${svc.port}/notes?path=${encodeURIComponent(path)}`);
  const trigger = page.getByRole("button", { name: "Rename", exact: true });
  await trigger.click();
  const name = page.getByRole("textbox", { name: "New note name" });
  await name.fill("Cancelled");
  await name.press("Escape");
  await expect(trigger).toBeFocused();
  await trigger.click();
  await name.fill("Summary");
  await name.press("Enter");
  await expect(page.getByTitle("Plans/Summary.md", { exact: true })).toHaveAttribute("aria-current", "page");
  expect(await readFile(join(ws, "Plans/Summary.md"), "utf8")).toBe(content);
  expect(await readdir(join(ws, "Plans"))).not.toContain("Brief.md");
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByRole("textbox", { name: /Markdown for/ }).fill("Unsaved");
  await expect(trigger).toBeDisabled();
  expect((await api("POST", "/notes/rename", { workspaceId, path: "Plans/Summary.md", name: "SUMMARY", revision })).status).toBe(200);
  expect(await readdir(join(ws, "Plans"))).toContain("SUMMARY.md");
});

test("rename preserves resolved and ambiguous references and refuses a note under review", async () => {
  const make = async (path: string, content: string) => (await api("POST", "/notes", { path, content })).body;
  const note = await make("Atlas/Brief.md", "Fictional");
  const rename = () => api("POST", "/notes/rename", { workspaceId, path: note.path, name: "Changed", revision: note.revision });
  await make("Index.md", "[[Brief]]");
  expect((await rename()).body.error.message).toContain("Index.md");
  await make("Bay/Brief.md", "Another note");
  expect((await rename()).status).toBe(409);
  expect(await readFile(join(ws, note.path), "utf8")).toBe("Fictional");
  expect((await api("POST", "/review/demo")).status).toBe(200);
  const kickoff = (await api("GET", "/notes/content?path=meetings%2F2026-11-24%20kickoff.md")).body;
  const blocked = await api("POST", "/notes/rename", { workspaceId, path: kickoff.path, name: "Rescheduled", revision: kickoff.revision });
  expect(blocked.status).toBe(409);
  expect(blocked.body.error.message).toContain("review history");
});
