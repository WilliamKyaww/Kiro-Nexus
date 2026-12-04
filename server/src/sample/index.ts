// Sample data (Will, 4 December 2026, DEC-145): Settings' Sample data and Home add a fictional
// term to the open workspace, or make a new workspace with it, and Settings removes it again.
//
// Everything goes through WorkspaceService, inside one hold of its write lock, so nothing the
// user does can land half-way through. `.nexus/sample.json` is written first, naming every ID
// and note the import will add, so an import that stops part-way is still removed cleanly, and a
// second Add adds nothing. Remove takes away exactly what the list names: the user's own records
// stay, and so do a board or a folder the user has added to. Sample notes go to Recently deleted.
import { readdir, rmdir, mkdir } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import type { FastifyInstance } from "fastify";
import { linksIn, resolveNoteTarget } from "@nexus/markdown";
import {
  IssuesFile, ProjectsFile, SAMPLE_PACK_VERSION, SampleManifest, SampleWorkspaceStart, localDateOf,
  type SampleCounts, type SampleDataView, type SampleRemoval, type TimetableFile,
} from "@nexus/schema";
import type { RouteContext } from "../app";
import { calendarWithRows, readStore } from "../calendar/store";
import { isNodeError, NexusError } from "../errors";
import { requireEngine } from "../review";
import type { ReviewEngine } from "../review/engine";
import { clock } from "../scheduler";
import type { AppState } from "../state";
import { readTimetableText, writeTimetable } from "../timetable";
import { ensureNoteFolders } from "../workspace/relocate";
import type { WorkspaceService } from "../workspace/service";
import { trashNoteUnlocked } from "../workspace/trash";
import { SAMPLE_FOLDER, buildSamplePack, type SamplePack } from "./pack";

const byName = (a: string, b: string) => a.localeCompare(b, "en-GB");

async function readManifest(service: WorkspaceService): Promise<SampleManifest | null> {
  const text = await service.readDataFile("sample.json");
  if (text === null) return null;
  let json: unknown;
  try { json = JSON.parse(text); } catch { json = null; }
  const parsed = SampleManifest.safeParse(json);
  if (!parsed.success) throw new NexusError("INVALID_DATA", "The list of sample data (.nexus/sample.json) is not in the format Nexus expects, so Nexus will not add or remove the sample.", { file: ".nexus/sample.json" });
  return parsed.data;
}

const writeManifest = (service: WorkspaceService, m: SampleManifest) => service.writeDataFileUnlocked("sample.json", JSON.stringify(SampleManifest.parse(m), null, 2) + "\n");

/** The first key that is free: HBR, then HBR2 to HBR9. */
function freeKey(preferred: string, used: Set<string>): string {
  for (let n = 1; n <= 9; n++) {
    const key = n === 1 ? preferred : `${preferred}${n}`;
    if (!used.has(key)) { used.add(key); return key; }
  }
  throw new NexusError("CONFLICT", `The project keys ${preferred} to ${preferred}9 are all in use, so Nexus added no sample.`);
}

/** "Sample data", or "Sample data 2" and so on when a folder or note already has the name. */
function freeFolder(taken: ReadonlySet<string>): string {
  for (let n = 1; n <= 20; n++) {
    const name = n === 1 ? SAMPLE_FOLDER : `${SAMPLE_FOLDER} ${n}`;
    if (!taken.has(name.toLowerCase())) return name;
  }
  throw new NexusError("CONFLICT", "Folders called Sample data to Sample data 20 already exist, so Nexus added no sample.");
}

const countsOf = (p: Pick<SamplePack, "notes" | "projects" | "issues" | "events" | "entries">): SampleCounts =>
  ({ notes: p.notes.length, projects: p.projects.length, issues: p.issues.length, events: p.events.length, entries: p.entries.length });

/** What the sample adds, for the Settings page before it is added. */
function packCounts(): SampleCounts {
  return countsOf(buildSamplePack({
    today: "2026-01-05", zone: "UTC", at: new Date(0).toISOString(), keys: { hack: "HBR", course: "CW", life: "LIFE" },
    folder: SAMPLE_FOLDER, moduleCodes: new Set(), addTerm: true, hackathonType: null,
  }));
}

export async function sampleView(service: WorkspaceService): Promise<SampleDataView> {
  const manifest = await readManifest(service);
  const { notes } = await service.listNoteTree();
  const issues = service.listIssues();
  const calendar = readStore(await service.readDataFile("calendar.json"));
  const timetable = readTimetableText(await service.readDataFile("timetable.json")).file;
  const empty = notes.length === 0 && issues.length === 0 && calendar.events.length === 0 && (timetable?.entries.length ?? 0) === 0;
  if (!manifest) return { state: "none", addedAt: null, folder: null, counts: packCounts(), empty };
  const has = <T>(ids: readonly T[], present: ReadonlySet<T>) => ids.filter((id) => present.has(id)).length;
  const lower = new Set(notes.map((n) => n.toLowerCase()));
  return {
    state: manifest.state, addedAt: manifest.addedAt, folder: manifest.folder, empty,
    counts: {
      notes: manifest.notes.filter((n) => lower.has(n.toLowerCase())).length,
      projects: has(manifest.projects, new Set(service.listProjects().map((p) => p.id))),
      issues: has(manifest.issues, new Set(issues.map((i) => i.id))),
      events: has(manifest.events, new Set(calendar.events.map((e) => e.id))),
      entries: has(manifest.entries, new Set(timetable?.entries.map((e) => e.id) ?? [])),
    },
  };
}

/**
 * Adds the sample to the open workspace. Refused, with nothing written, when the sample is
 * already there, when the calendar or timetable file has a problem, or when one of the user's
 * own links would lead to a sample note instead of the note it leads to now.
 */
export async function addSampleData(service: WorkspaceService): Promise<SampleDataView> {
  await service.exclusive(async () => {
    const existing = await readManifest(service);
    if (existing?.state === "added") throw new NexusError("CONFLICT", "The sample data is already in this workspace.");
    if (existing) throw new NexusError("CONFLICT", "An earlier import of the sample data stopped part-way. Remove the sample data, then add it again.");

    const calendarText = await service.readDataFile("calendar.json");
    const calendar = readStore(calendarText);
    if (!calendar.rows) throw new NexusError("INVALID_DATA", "Nexus will not change the calendar until the problems in .nexus/calendar.json are fixed, so it added no sample.", { file: ".nexus/calendar.json" });
    const timetableRead = readTimetableText(await service.readDataFile("timetable.json"));
    if (!timetableRead.file) throw new NexusError("INVALID_DATA", `${timetableRead.problem ?? "The timetable file cannot be read."} Nexus added no sample.`, { file: ".nexus/timetable.json" });
    const timetable: TimetableFile = timetableRead.file;

    const tree = await service.listNoteTree(true);
    const taken = new Set([...tree.folders, ...tree.notes].map((p) => p.split("/")[0]!.replace(/\.md$/i, "").toLowerCase()));
    const used = new Set(service.listProjects().map((p) => p.key));
    const zone = service.manifest.timeZone;
    const now = clock.now();
    const pack = buildSamplePack({
      today: localDateOf(now, zone), zone, at: now.toISOString(),
      keys: { hack: freeKey("HBR", used), course: freeKey("CW", used), life: freeKey("LIFE", used) },
      folder: freeFolder(taken),
      moduleCodes: new Set(timetable.modules.map((m) => m.code.toLowerCase())),
      addTerm: !(timetable.terms?.length),
      hackathonType: timetable.types?.find((t) => t.label.toLowerCase() === "hackathon") ?? null,
    });

    // A link of the user's that leads somewhere now must still lead there (as for a move, DEC-140).
    const after = [...tree.notes, ...pack.notes.map((n) => n.path)].sort(byName);
    for (const other of tree.notes) {
      const raw = await service.readNoteRaw(other);
      if (!raw) continue;
      for (const ref of linksIn(raw.content)) {
        const was = resolveNoteTarget(ref.target, tree.notes, other);
        if (was.status === "missing") continue;
        if (JSON.stringify(was) !== JSON.stringify(resolveNoteTarget(ref.target, after, other))) {
          throw new NexusError("CONFLICT", `The link ${ref.raw} in “${other}” would lead to a sample note instead. Rename the note it links to, then add the sample again. Nexus added nothing.`);
        }
      }
    }

    // Every next file is worked out, and checked, before anything is written.
    const projects = ProjectsFile.parse({ schemaVersion: 1, projects: [...service.listProjects(), ...pack.projects] });
    const snapshot = service.issuesSnapshot();
    const issues = IssuesFile.parse({ ...snapshot, issues: [...snapshot.issues, ...pack.issues] });
    const nextCalendar = calendarWithRows(calendarText, pack.events, new Set());
    let nextTimetable: string;
    try {
      nextTimetable = writeTimetable({
        ...timetable,
        modules: [...timetable.modules, ...pack.modules], entries: [...timetable.entries, ...pack.entries],
        types: [...(timetable.types ?? []), ...pack.types], terms: [...(timetable.terms ?? []), ...pack.terms],
      });
    } catch {
      throw new NexusError("VALIDATION", "The timetable has too many modules or entries for the sample to fit, so Nexus added no sample.");
    }

    const manifest: SampleManifest = {
      schemaVersion: 1, pack: "term", version: SAMPLE_PACK_VERSION, state: "adding", addedAt: now.toISOString(), folder: pack.notes[0]!.path.split("/")[0]!,
      projects: pack.projects.map((p) => p.id), issues: pack.issues.map((i) => i.id), events: pack.events.map((e) => e.id),
      modules: pack.modules.map((m) => m.id), entries: pack.entries.map((e) => e.id), types: pack.types.map((t) => t.id), terms: pack.terms.map((t) => t.id),
      notes: pack.notes.map((n) => n.path),
    };
    await writeManifest(service, manifest);
    for (const n of pack.notes) {
      await ensureNoteFolders(service.root, n.path);
      await service.createNoteUnlocked(n.path, n.content);
    }
    await service.writeCollectionUnlocked("projects", ProjectsFile, projects);
    await service.writeCollectionUnlocked("issues", IssuesFile, issues);
    if (nextCalendar !== null) await service.writeDataFileUnlocked("calendar.json", nextCalendar);
    await service.writeDataFileUnlocked("timetable.json", nextTimetable);
    await writeManifest(service, { ...manifest, state: "added" });
    service.events.emit("folders.changed");
  });
  return sampleView(service);
}

/** Takes away what the sample's list names, and keeps what the user added to it. */
export async function removeSampleData(engine: Pick<ReviewEngine, "unsettledChanges">, service: WorkspaceService): Promise<SampleRemoval> {
  return service.exclusive(async () => {
    const m = await readManifest(service);
    if (!m) throw new NexusError("NOT_FOUND", "There is no sample data in this workspace.");
    const notes = new Set(m.notes.map((n) => n.toLowerCase()));
    const issueIds = new Set(m.issues);
    const waiting = engine.unsettledChanges().find((c) => notes.has(c.file.toLowerCase()) || (c.target.recordId && issueIds.has(c.target.recordId)));
    if (waiting) throw new NexusError("CONFLICT", "A change to the sample data awaits review. Accept or reject it first, then remove the sample data.");

    // Both files are read, and checked, before anything is written.
    const calendarText = await service.readDataFile("calendar.json");
    const nextCalendar = calendarWithRows(calendarText, [], new Set(m.events));
    const timetableRead = readTimetableText(await service.readDataFile("timetable.json"));
    if (!timetableRead.file) throw new NexusError("INVALID_DATA", `${timetableRead.problem ?? "The timetable file cannot be read."} Nexus removed nothing.`, { file: ".nexus/timetable.json" });

    const snapshot = service.issuesSnapshot();
    const remainingIssues = snapshot.issues.filter((i) => !issueIds.has(i.id));
    const sampleBoards = new Set(m.projects);
    const kept = service.listProjects().filter((p) => sampleBoards.has(p.id) && remainingIssues.some((i) => i.projectId === p.id));
    const keptIds = new Set(kept.map((p) => p.id));
    const gone = new Set(service.listProjects().filter((p) => sampleBoards.has(p.id) && !keptIds.has(p.id)).map((p) => p.id));
    const removed: SampleCounts = { notes: 0, projects: gone.size, issues: snapshot.issues.length - remainingIssues.length, events: 0, entries: 0 };

    // Issues first: a stop between the two writes leaves an empty board, never issues without one.
    if (removed.issues) await service.writeCollectionUnlocked("issues", IssuesFile, { ...snapshot, issues: remainingIssues });
    if (gone.size) await service.writeCollectionUnlocked("projects", ProjectsFile, { schemaVersion: 1, projects: service.listProjects().filter((p) => !gone.has(p.id)) });
    if (nextCalendar !== null) {
      removed.events = readStore(calendarText).events.length - readStore(nextCalendar).events.length;
      await service.writeDataFileUnlocked("calendar.json", nextCalendar);
    }

    const t = timetableRead.file;
    const entries = new Set(m.entries), modules = new Set(m.modules), types = new Set(m.types), terms = new Set(m.terms);
    const at = new Date().toISOString();
    const left = t.entries.filter((e) => !entries.has(e.id)).map((e) => {
      const loseModule = e.moduleId !== null && modules.has(e.moduleId), loseType = !!e.typeId && types.has(e.typeId);
      return loseModule || loseType ? { ...e, ...(loseModule ? { moduleId: null } : {}), ...(loseType ? { typeId: null } : {}), revision: e.revision + 1, updatedAt: at } : e;
    });
    removed.entries = t.entries.length - left.length;
    const nextTimetable = { ...t, entries: left, modules: t.modules.filter((x) => !modules.has(x.id)), types: t.types?.filter((x) => !types.has(x.id)), terms: t.terms?.filter((x) => !terms.has(x.id)) };
    if (removed.entries || nextTimetable.modules.length !== t.modules.length || nextTimetable.types?.length !== t.types?.length || nextTimetable.terms?.length !== t.terms?.length) {
      await service.writeDataFileUnlocked("timetable.json", writeTimetable(nextTimetable));
    }

    for (const path of m.notes) {
      const raw = await service.readNoteRaw(path).catch(() => null);
      if (!raw) continue;
      await trashNoteUnlocked(service, engine as ReviewEngine, service.manifest.workspaceId, raw.rel, raw.revision, "trash", { checkLinks: false });
      removed.notes += 1;
    }
    const keptFolder = await removeEmptyFolders(service, m.folder) ? null : m.folder;
    await service.deleteDataFileUnlocked("sample.json");
    service.events.emit("folders.changed");
    return { removed, keptProjects: kept.map((p) => p.key), keptFolder };
  });
}

/** Removes the sample's folder and its subfolders once they are empty. True when it has gone. */
async function removeEmptyFolders(service: WorkspaceService, folder: string): Promise<boolean> {
  const root = join(service.root, folder);
  const dirs: string[] = [];
  const walk = async (abs: string) => {
    dirs.push(abs);
    for (const entry of await readdir(abs, { withFileTypes: true }).catch(() => [])) if (entry.isDirectory()) await walk(join(abs, entry.name));
  };
  await walk(root);
  // Windows will not remove a folder that the watcher holds open (DEC-140).
  const watchAgain = service.releaseWatch(folder);
  try {
    for (const abs of dirs.reverse()) await rmdir(abs).catch(() => undefined);
  } finally {
    watchAgain();
  }
  const stillThere = await readdir(root).then(() => true, (e) => !(isNodeError(e) && e.code === "ENOENT"));
  return !stillThere;
}

/** Makes a new, empty folder for a sample workspace; refuses a folder that holds anything. */
async function emptyFolder(path: string): Promise<string> {
  const target = resolve(path);
  const existing = await readdir(target).catch((e) => {
    if (isNodeError(e) && e.code === "ENOENT") return null;
    throw new NexusError("BAD_PATH", "Nexus cannot use that folder. Choose another one.");
  });
  if (existing && existing.length > 0) throw new NexusError("EXISTS", `The folder is not empty: ${target}`);
  await mkdir(target, { recursive: true });
  return target;
}

export function sampleRoutes(state: AppState) {
  return (app: FastifyInstance, { parse }: RouteContext): void => {
    app.get("/api/v1/sample-data", async () => sampleView(state.requireService()));
    app.post("/api/v1/sample-data", async () => addSampleData(state.requireService()));
    app.post("/api/v1/sample-data/remove", async () => removeSampleData(requireEngine(state), state.requireService()));
    // Home's welcome with no workspace open (DEC-145): a new folder, opened, with the sample in it.
    app.post("/api/v1/sample-data/workspace", async (request) => {
      const { targetPath } = parse(SampleWorkspaceStart, request.body);
      if (!isAbsolute(targetPath)) throw new NexusError("BAD_PATH", "Enter the full path of a new, empty folder.");
      const target = await emptyFolder(targetPath);
      const service = await state.open(target);
      return { path: target, sample: await addSampleData(service) };
    });
  };
}
