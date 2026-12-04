// Watches the workspace for edits made outside Nexus (PRD-023).
import { join, relative, sep } from "node:path";
import { watch, type FSWatcher } from "chokidar";
import { sha256 } from "../workspace/atomic";
import type { ChangeEvent, WorkspaceService } from "../workspace/service";

export function isWatched(root: string, path: string, isFile: boolean | undefined): boolean {
  const rel = relative(root, path);
  if (!rel) return true;
  const segments = rel.split(sep);
  if (segments[0] === ".nexus") return segments.length === 1 || (segments.length === 2 && ["issues.json", "projects.json", "calendar.json"].includes(segments[1] ?? ""));
  if (segments.some((s) => s.startsWith(".") || s === "node_modules")) return false;
  if (isFile && !rel.toLowerCase().endsWith(".md")) return false;
  return true;
}

/**
 * `.nexus/calendar.json` edited outside Nexus (wireframe features, Requirement 4): reported as a
 * `file.changed` event, so the calendar, the Scheduled list and the scheduler follow it. Nexus's
 * own writes are recognised by their hash and not reported twice.
 */
function calendarWatch(service: WorkspaceService): () => Promise<boolean> {
  let ownHash: string | null = null;
  service.events.on("change", (e: ChangeEvent) => { if (e.path === ".nexus/calendar.json" && e.source === "nexus") ownHash = e.revision; });
  return async () => {
    const text = await service.readDataFile("calendar.json");
    const hash = text === null ? null : sha256(text);
    if (hash !== null && hash === ownHash) return false;
    ownHash = hash;
    const event: ChangeEvent = { type: "file.changed", path: ".nexus/calendar.json", source: "external", revision: hash };
    service.events.emit("change", event);
    return true;
  };
}

export async function startWatcher(service: WorkspaceService, log: (l: string) => void): Promise<FSWatcher> {
  const root = service.root;
  const watcher = watch(root, {
    ignoreInitial: true,
    depth: 12,
    awaitWriteFinish: { stabilityThreshold: 150, pollInterval: 50 },
    ignored: (path, stats) => !isWatched(root, path, stats?.isFile()),
  });
  const calendar = calendarWatch(service);
  const handle = (path: string) => {
    const rel = relative(root, path).split(sep).join("/");
    const task = rel === ".nexus/issues.json" ? service.externalCollectionChanged("issues")
      : rel === ".nexus/projects.json" ? service.externalCollectionChanged("projects")
      : rel === ".nexus/calendar.json" ? calendar()
      : rel.toLowerCase().endsWith(".md") ? service.externalNoteChanged(rel)
      : Promise.resolve(false);
    task.then((changed) => { if (changed) log("watcher: change detected outside Nexus"); })
      .catch((e: Error) => log(`watcher: ${e.message.slice(0, 120)}`));
  };
  watcher.on("add", handle).on("change", handle).on("unlink", handle);
  watcher.on("addDir", () => service.events.emit("folders.changed"));
  watcher.on("unlinkDir", () => service.events.emit("folders.changed"));
  watcher.on("error", (e) => log(`watcher: error ${(e as Error).message?.slice(0, 120) ?? e}`));
  await new Promise<void>((resolve) => watcher.once("ready", () => resolve()));
  // Chokidar holds a handle on every folder it watches. Let go of the folder and the ones in it;
  // after the move the parent's watch finds the folder in its new place, and `add` watches the
  // old place again in case it comes back, as an Undo brings it.
  service.releaseWatch = (rel) => {
    const abs = join(root, ...rel.split("/"));
    watcher.unwatch(abs);
    return () => { watcher.add(abs); };
  };
  service.events.on("warning", (msg: string) => log(`workspace: ${msg}`));
  return watcher;
}
