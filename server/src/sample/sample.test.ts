// Sample data (DEC-145): added once, beside the user's own notes, boards, events and classes, and
// removed exactly, on a disposable copy of the fictional sample. Every check reads the files.
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { linksIn, resolveNoteTarget } from "@nexus/markdown";
import { addDays, appliesOn, localDateOf, teachingWeek, weekdayOf } from "@nexus/schema";
import { WorkspaceService, copySampleWorkspace } from "../workspace/service";
import { readStore } from "../calendar/store";
import { timetableView } from "../timetable";
import { addSampleData, removeSampleData, sampleView } from ".";

let base: string;
let ws: string;
let service: WorkspaceService;
let n = 0;
const noReview = { unsettledChanges: () => [] };
const json = async (name: string) => JSON.parse(await readFile(join(ws, ".nexus", name), "utf8"));

async function open(root: string) {
  return WorkspaceService.open(root, { lock: { pid: process.pid, instanceId: `sample-${++n}`, port: null, startedAt: new Date().toISOString() } });
}

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), "nexus-sample-"));
  ws = await copySampleWorkspace(join(process.cwd(), "samples", "meeting-workspace"), join(base, "ws"));
  service = await open(ws);
});
afterEach(async () => { await service.close(); await rm(base, { recursive: true, force: true }); });

describe("adding the sample data", () => {
  it("adds linked notes, boards, events and classes beside the user's own, and lists them", async () => {
    const before = { projects: service.listProjects(), issues: service.listIssues(), notes: await service.listNotes(), entries: (await timetableView(service)).entries };
    const view = await addSampleData(service);
    expect(view.state).toBe("added");
    expect(view.counts).toEqual({ notes: 14, projects: 3, issues: 19, events: 10, entries: 21 });

    // The user's own data is all still there, unchanged.
    const projects = service.listProjects();
    for (const p of before.projects) expect(projects).toContainEqual(p);
    for (const i of before.issues) expect(service.listIssues()).toContainEqual(i);
    const notes = await service.listNotes();
    for (const path of before.notes) expect(notes).toContain(path);
    const tt = await timetableView(service);
    for (const e of before.entries) expect(tt.entries).toContainEqual(e);

    // Marked as sample data: their own folder, "(sample)" boards, the Sample label.
    expect(notes.filter((p) => p.startsWith("Sample data/"))).toHaveLength(14);
    const boards = projects.filter((p) => p.name.endsWith("(sample)"));
    expect(boards.map((p) => p.key).sort()).toEqual(["CW", "HBR", "LIFE"]);
    const sampleIssues = service.listIssues().filter((i) => boards.some((b) => b.id === i.projectId));
    expect(sampleIssues).toHaveLength(19);
    expect(sampleIssues.every((i) => i.labels?.includes("Sample"))).toBe(true);

    // Linked: every issue's note link and every event's note exists; the notes' wikilinks resolve.
    for (const i of sampleIssues) for (const l of i.noteLinks) expect(notes).toContain(l.notePath);
    const calendar = readStore(await service.readDataFile("calendar.json"));
    const events = calendar.events.filter((e) => e.description?.includes("sample data"));
    expect(events).toHaveLength(10);
    for (const e of events) if (e.notePath) expect(notes).toContain(e.notePath);
    for (const path of notes.filter((p) => p.startsWith("Sample data/"))) {
      const raw = await service.readNoteRaw(path);
      for (const ref of linksIn(raw!.content)) expect(resolveNoteTarget(ref.target, notes, path).status, `${ref.raw} in ${path}`).toBe("ok");
    }

    // The timetable: modules, a type of its own, a term, and a class in odd weeks only.
    expect(tt.terms).toHaveLength(1);
    expect(tt.types.map((t) => t.label)).toEqual(["Hackathon"]);
    const today = localDateOf(new Date(), service.manifest.timeZone);
    expect(teachingWeek(today, tt.terms)?.week).toBe(10);
    // This copy of the sample workspace has a Formal Methods seminar of its own, every week.
    const seminar = tt.entries.find((e) => e.title === "Formal Methods seminar" && e.weeks)!;
    expect(seminar.weeks).toEqual([1, 3, 5, 7, 9, 11, 13, 15]);
    const wednesday = addDays(today, 3 - weekdayOf(today));
    expect(appliesOn(seminar, wednesday, tt.terms)).toBe(false); // week 10
    expect(appliesOn(seminar, addDays(wednesday, 7), tt.terms)).toBe(true); // week 11

    const manifest = await json("sample.json");
    expect(manifest).toMatchObject({ state: "added", folder: "Sample data", pack: "term" });
    expect(manifest.issues).toHaveLength(19);
  });

  it("adds nothing a second time", async () => {
    await addSampleData(service);
    const issues = service.listIssues().length;
    await expect(addSampleData(service)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(service.listIssues()).toHaveLength(issues);
  });

  it("takes free keys and a free folder when the user's are in the way", async () => {
    await service.createProject("HBR", "My own board");
    await mkdir(join(ws, "Sample data"));
    await writeFile(join(ws, "Sample data", "Mine.md"), "# Mine\n");
    await addSampleData(service);
    expect(service.listProjects().find((p) => p.name.startsWith("Harbour Lights"))!.key).toBe("HBR2");
    expect(existsSync(join(ws, "Sample data 2", "Start here.md"))).toBe(true);
    const start = (await service.readNoteRaw("Sample data 2/Start here.md"))!.content;
    expect(start).toContain("HBR2");
  });

  it("refuses, and adds nothing, when a link of the user's would lead to a sample note", async () => {
    await mkdir(join(ws, "notes"));
    await writeFile(join(ws, "notes", "Glossary.md"), "# Glossary\n");
    await mkdir(join(ws, "other"));
    await writeFile(join(ws, "other", "Links.md"), "See [[Glossary]].\n");
    const issues = service.listIssues().length;
    await expect(addSampleData(service)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(service.listIssues()).toHaveLength(issues);
    expect(existsSync(join(ws, ".nexus", "sample.json"))).toBe(false);
    expect(existsSync(join(ws, "Sample data"))).toBe(false);
  });
});

describe("removing the sample data", () => {
  it("takes away exactly what it added, keeps the user's additions, and the notes go to Recently deleted", async () => {
    const before = { projects: service.listProjects(), issues: service.listIssues(), notes: await service.listNotes(), timetable: await timetableView(service) };
    await addSampleData(service);
    // The sample's module codes are the user's own here, so its modules take a "-S".
    expect((await timetableView(service)).modules.filter((m) => m.code.endsWith("-S"))).toHaveLength(5);
    // The user adds an issue to a sample board and a note in the sample folder.
    const hbr = service.listProjects().find((p) => p.key === "HBR")!;
    await service.createIssue({ projectId: hbr.id, title: "My own idea" });
    await writeFile(join(ws, "Sample data", "My note.md"), "# Mine\n");

    const removed = await removeSampleData(noReview, service);
    expect(removed.removed).toMatchObject({ notes: 14, issues: 19, projects: 2, events: 10, entries: 21 });
    expect(removed.keptProjects).toEqual(["HBR"]);
    expect(removed.keptFolder).toBe("Sample data");

    expect(service.listIssues().map((i) => i.title)).toEqual([...before.issues.map((i) => i.title), "My own idea"]);
    expect(service.listProjects().map((p) => p.key)).toEqual([...before.projects.map((p) => p.key), "HBR"]);
    expect((await service.listNotes()).sort()).toEqual([...before.notes, "Sample data/My note.md"].sort());
    const tt = await timetableView(service);
    expect(tt.terms).toEqual([]);
    expect(tt.types).toEqual([]);
    expect(tt.modules).toEqual(before.timetable.modules);
    expect(tt.entries).toEqual(before.timetable.entries);
    expect(readStore(await service.readDataFile("calendar.json")).events).toEqual([]);
    expect(existsSync(join(ws, ".nexus", "sample.json"))).toBe(false);
    expect((await readdir(join(ws, ".nexus", "trash"))).filter((f) => f.endsWith(".md"))).toHaveLength(14);
    expect((await sampleView(service)).state).toBe("none");
  });

  it("removes the folder when nothing of the user's is in it, and can be added again", async () => {
    await addSampleData(service);
    await removeSampleData(noReview, service);
    expect(existsSync(join(ws, "Sample data"))).toBe(false);
    const again = await addSampleData(service);
    expect(again.state).toBe("added");
    expect(service.listProjects().filter((p) => p.name.endsWith("(sample)"))).toHaveLength(3);
  });

  it("refuses while a change to a sample note awaits review", async () => {
    await addSampleData(service);
    const waiting = { unsettledChanges: () => [{ file: "Sample data/Glossary.md", target: {} }] } as never;
    await expect(removeSampleData(waiting, service)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(existsSync(join(ws, "Sample data", "Glossary.md"))).toBe(true);
  });

  it("reports that an empty workspace is empty", async () => {
    const empty = join(base, "empty");
    await mkdir(empty);
    const other = await open(empty);
    try {
      expect((await sampleView(other)).empty).toBe(true);
      await addSampleData(other);
      expect((await sampleView(other)).empty).toBe(false);
    } finally { await other.close(); }
  });
});
