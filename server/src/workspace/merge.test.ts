import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { writeFileSync } from "node:fs";
import { afterEach, beforeEach, expect, it } from "vitest";
import { createEvent, readEvents } from "../calendar/store";
import { setFaultInjector } from "../faults";
import { ReviewEngine } from "../review/engine";
import { confirmMerge, previewMerge } from "./merge";
import { noteHistory } from "./history";
import { readTrashUnlocked } from "./trash";
import { WorkspaceService } from "./service";

let root: string, s: WorkspaceService, engine: ReviewEngine;
const opts = { lock: { pid: process.pid, instanceId: "merge", port: null, startedAt: new Date().toISOString() } };
async function open() { s = await WorkspaceService.open(root, opts); engine = await ReviewEngine.load(s, () => {}, () => {}); }
const preview = () => previewMerge(s, engine, s.manifest.workspaceId, "Source.md", "Target.md");
const confirm = (id: string) => confirmMerge(s, engine, s.manifest.workspaceId, id);
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "nexus-merge-")); await open();
  await s.createNote("Source.md", "# Source\n\n## Bay\n\nSource text.");
  await s.createNote("Target.md", "# Target");
  await s.createNote("Index.md", "Read [[Source#Bay|field notes]].");
});
afterEach(async () => { setFaultInjector(null); await s.close(); await rm(root, { recursive: true, force: true }); });

it.each(["merge:after-file", "merge:after-trash"])("recovers %s and recognises confirmation retries", async point => {
  const project = await s.createProject("CO", "Coastal work");
  await s.createIssue({ projectId: project.id, title: "Survey", noteLinks: [{ notePath: "Source.md", headingSlug: "bay", headingText: "Bay" }] });
  await createEvent(s, { title: "Field visit", start: { date: "2026-12-01" }, notePath: "Source.md" });
  const plan = await preview();
  expect(plan.records).toEqual(["CO-1", "Field visit"]); expect(plan.backlinks).toContain("Index.md");
  setFaultInjector(at => { if (at === point) throw new Error("Simulated interruption"); });
  await expect(confirm(plan.id)).rejects.toThrow("Simulated interruption");
  setFaultInjector(null); await s.close(); await open();
  expect(await confirm(plan.id)).toEqual({ path: "Target.md" });
  expect(await readFile(join(root, "Target.md"), "utf8")).toBe("# Target\n\n# Source\n\n## Bay\n\nSource text.");
  expect(await readFile(join(root, "Index.md"), "utf8")).toBe("Read [[Target#bay|field notes]].");
  expect(s.listIssues()[0]!.noteLinks[0]?.notePath).toBe("Target.md");
  expect((await readEvents(s)).events[0]?.notePath).toBe("Target.md");
  const trash = await readTrashUnlocked(root); expect(trash).toHaveLength(1);
  expect(await readFile(join(root, ".nexus", "trash", trash[0]!.id + ".md"), "utf8")).toContain("Source text.");
  expect((await noteHistory(s, "Target.md")).versions).toHaveLength(1);
});
it("refuses a stale preview without changing the source or destination", async () => {
  const plan = await preview();
  await writeFile(join(root, "Index.md"), "[[Source]] and a newer edit");
  await expect(confirm(plan.id)).rejects.toThrow("Preview the merge again");
  expect(await s.listNotes()).toContain("Source.md");
  expect(await readFile(join(root, "Target.md"), "utf8")).toBe("# Target");
});

it("preserves ordinary Markdown links, reference definitions and relative attachment destinations", async () => {
  await s.createNote("Field/Survey.md", "# Field\n\n![Map](files/map.png) and [web](https://example.test)");
  await s.createNote("Plans/Guide.md", "# Guide");
  await s.createNote("References.md", "[Report](Field/Survey.md#field) and [reference][field]\n\n[field]: <Field/Survey.md> \"Source title\"\n\n`[ignore](Field/Survey.md)`");
  const plan = await previewMerge(s, engine, s.manifest.workspaceId, "Field/Survey.md", "Plans/Guide.md");
  await confirm(plan.id);
  expect(await readFile(join(root, "Plans/Guide.md"), "utf8")).toContain("![Map](../Field/files/map.png)");
  const actual = await readFile(join(root, "References.md"), "utf8");
  expect(actual).toContain("[Report](Plans/Guide.md#field)"); expect(actual).toContain('[field]: <Plans/Guide.md> "Source title"');
  expect(actual).toContain("`[ignore](Field/Survey.md)`");
});

it("preserves later files manually edited to match a planned result before the writer reaches them", async () => {
  const plan = await preview();
  setFaultInjector(at => { if (at === "merge:after-file") throw new Error("Paused"); });
  await expect(confirm(plan.id)).rejects.toThrow("Paused");
  setFaultInjector(null); await s.close();
  const changed = "Read [[Target#bay|field notes]].";
  await writeFile(join(root, "Index.md"), changed);
  await writeFile(join(root, "Source.md"), "An outside edit");
  await open(); await expect(confirm(plan.id)).rejects.toThrow("outside edit");
  expect(await readFile(join(root, "Index.md"), "utf8")).toBe(changed);
  expect(await readFile(join(root, "Target.md"), "utf8")).toBe("# Target");
});
it("rolls back known writes and preserves a newer outside edit during restart", async () => {
  const plan = await preview();
  setFaultInjector(at => { if (at === "merge:after-file") throw new Error("Paused"); });
  await expect(confirm(plan.id)).rejects.toThrow("Paused");
  setFaultInjector(null); await s.close();
  await writeFile(join(root, "Index.md"), "Manual update");
  await open();
  await expect(confirm(plan.id)).rejects.toThrow("outside edit");
  expect(await readFile(join(root, "Index.md"), "utf8")).toBe("Manual update");
  expect(await readFile(join(root, "Target.md"), "utf8")).toBe("# Target");
  expect(await s.listNotes()).toContain("Source.md");
});

it("keeps the source if the destination is edited while a later backlink is written", async () => {
  const plan = await preview();
  let writes = 0;
  setFaultInjector(at => {
    if (at === "merge:after-file" && ++writes === 2) writeFileSync(join(root, "Target.md"), "New destination text");
  });
  await expect(confirm(plan.id)).rejects.toThrow("outside edit");
  expect(await readFile(join(root, "Target.md"), "utf8")).toBe("New destination text");
  expect(await readFile(join(root, "Index.md"), "utf8")).toBe("Read [[Source#Bay|field notes]].");
  expect(await s.listNotes()).toContain("Source.md");
});
