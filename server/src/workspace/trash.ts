import { link, lstat, mkdir, readdir, readFile, realpath, rename, rmdir, unlink } from "node:fs/promises";
import { join, relative } from "node:path";
import { z } from "zod";
import { linksIn, resolveNoteTarget } from "@nexus/markdown";
import type { ReviewEngine } from "../review/engine";
import { isNodeError, NexusError } from "../errors";
import { atomicWrite, sha256 } from "./atomic";
import { checkedFolderPath, checkedNotePath, ensureNoteFolders } from "./relocate";
import { newId, type WorkspaceService } from "./service";

// Two bins with the same record format (Will, 2 December): the trash ("Recently deleted"), which
// forgets an entry 30 days after it arrived, and the archive, which keeps it until restored.
export type Bin = "trash" | "archive";
export const TRASH_DAYS = 30;
const idPattern = /^(trash|arch)_[0-9A-HJKMNP-TV-Z]{26}$/;
const binPrefix = (bin: Bin) => (bin === "archive" ? "arch" : "trash");
const record = z.strictObject({
  schemaVersion: z.literal(1), id: z.string().regex(idPattern), path: z.string(), deletedAt: z.iso.datetime(),
  revision: z.string().regex(/^sha256:[a-f0-9]{64}$/), restoring: z.boolean(),
});
type Entry = z.infer<typeof record>;
const absent = (error: unknown) => isNodeError(error) && error.code === "ENOENT";
const info = (path: string) => lstat(path, { bigint: true }).catch(error => { if (absent(error)) return null; throw error; });
const save = (dir: string, entry: Entry) => atomicWrite(join(dir, entry.id + ".json"), JSON.stringify(entry) + "\n");

export async function archiveMergeSource(service: WorkspaceService, id: string, path: string, revision: string, at: string) {
  if (!idPattern.test(id)) throw new NexusError("INVALID_DATA", "Invalid merge trash identity.");
  const src = await checkedNotePath(service.root, path), dir = (await binDir(service.root, "trash", true))!;
  const target = join(dir, id + ".md"), meta = join(dir, id + ".json");
  const archived = await info(target);
  if (archived) {
    if (!archived.isFile() || sha256(await readFile(target)) !== revision) throw new NexusError("CONFLICT", "The merged note’s trash payload changed.");
    const saved = record.parse(JSON.parse(await readFile(meta, "utf8")));
    if (saved.id !== id || saved.path !== path || saved.revision !== revision) throw new NexusError("CONFLICT", "The merged note’s trash record changed.");
    return;
  }
  const bytes = await service.readNoteRaw(path);
  if (!bytes || bytes.revision !== revision) throw new NexusError("CONFLICT", "The merge source changed before it could be archived.");
  await save(dir, { schemaVersion: 1, id, path, deletedAt: at, revision, restoring: false });
  await rename(src.abs, target);
  service.events.emit("change", { type: "file.changed", path, revision: null, source: "nexus" });
}

export async function mergeArchived(root: string, id: string, revision: string) {
  if (!idPattern.test(id)) throw new NexusError("INVALID_DATA", "Invalid merge trash identity.");
  const dir = await binDir(root, "trash");
  if (!dir) return false;
  const path = join(dir, id + ".md");
  const entry = await info(path);
  if (!entry) return false;
  if (!entry.isFile() || sha256(await readFile(path)) !== revision) throw new NexusError("CONFLICT", "The merge trash payload changed.");
  return true;
}

async function binDir(root: string, bin: Bin, create = false) {
  const dir = join(root, ".nexus", bin);
  if (create) await mkdir(dir, { recursive: true });
  const resolved = await realpath(dir).catch(error => { if (absent(error)) return null; throw error; });
  if (resolved && relative(join(await realpath(root), ".nexus", bin), resolved) !== "") throw new NexusError("BAD_PATH", `The ${bin} folder is linked outside its location.`);
  return resolved;
}

// The metadata precedes the atomic move into trash. Restoring uses an exclusive
// hard link, so an independently created destination can never be replaced.
export async function readTrashUnlocked(root: string, bin: Bin = "trash", now = Date.now()): Promise<Entry[]> {
  const dir = await binDir(root, bin);
  if (!dir) return [];
  const entries: Entry[] = [];
  for (const file of await readdir(dir, { withFileTypes: true })) {
    const id = file.name.replace(/\.json$/, "");
    if (!file.isFile() || file.name !== id + ".json" || !idPattern.test(id)) continue;
    const metadata = join(dir, file.name);
    const item = record.parse(JSON.parse(await readFile(metadata, "utf8")));
    if (item.id !== id) throw new NexusError("INVALID_DATA", "The trash record has an inconsistent identity.");
    const payload = join(dir, id + ".md");
    const bytes = await info(payload);
    if (!bytes) { await unlink(metadata); continue; }
    if (!bytes.isFile()) throw new NexusError("INVALID_DATA", "The trash entry does not contain an ordinary file.");
    if (item.restoring) {
      const target = await checkedNotePath(root, item.path).catch(() => null);
      const restored = target && await info(target.abs);
      if (restored?.isFile() && bytes.ino !== 0n && bytes.ino === restored.ino && bytes.dev === restored.dev) {
        await unlink(payload);
        await unlink(metadata);
        continue;
      }
      item.restoring = false;
      await save(dir, item);
    }
    // Recently deleted keeps a note for 30 days, then forgets it.
    if (bin === "trash" && now - Date.parse(item.deletedAt) > TRASH_DAYS * 86_400_000) {
      await unlink(payload);
      await unlink(metadata);
      continue;
    }
    entries.push(item);
  }
  return entries.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
}

export function trashNote(service: WorkspaceService, engine: ReviewEngine, workspaceId: string, path: string, revision: string, bin: Bin = "trash") {
  return service.exclusive(() => trashNoteUnlocked(service, engine, workspaceId, path, revision, bin));
}

/**
 * `checkLinks: false` is for removing the sample data (DEC-145), which takes away notes that only
 * the sample links to by name: a link of the user's to one of them reads as missing afterwards.
 */
export async function trashNoteUnlocked(service: WorkspaceService, engine: ReviewEngine, workspaceId: string, path: string, revision: string, bin: Bin = "trash", opts: { checkLinks?: boolean } = {}) {
    if (workspaceId !== service.manifest.workspaceId) throw new NexusError("CONFLICT", "The workspace changed.");
    const src = await checkedNotePath(service.root, path);
    if (!(await info(src.abs))?.isFile()) throw new NexusError("NOT_FOUND", "The note is missing.");
    if (engine.unsettledChanges().some(c => c.file.toLowerCase() === src.rel.toLowerCase())) throw new NexusError("CONFLICT", `Resolve the pending review before ${bin === "archive" ? "archiving this note" : "moving this note to trash"}.`);
    const { notes } = opts.checkLinks === false ? { notes: [] as string[] } : await service.listNoteTree(true);
    const remaining = notes.filter(n => n !== src.rel);
    for (const other of remaining) {
      const raw = await service.readNoteRaw(other);
      if (!raw) throw new NexusError("CONFLICT", "The workspace changed while checking links.");
      for (const ref of linksIn(raw.content)) {
        const previous = resolveNoteTarget(ref.target, notes, other);
        const next = resolveNoteTarget(ref.target, remaining, other);
        if (next.status !== "missing" && JSON.stringify(previous) !== JSON.stringify(next)) {
          throw new NexusError("CONFLICT", `The link ${ref.raw} in ${other} would point elsewhere. Update it first.`);
        }
      }
    }
    if (sha256(await readFile(src.abs)) !== revision) throw new NexusError("REVISION_MISMATCH", "The note changed. Reopen it and try again.");
    const dir = (await binDir(service.root, bin, true))!;
    const entry: Entry = { schemaVersion: 1, id: newId(binPrefix(bin)), path: src.rel, deletedAt: new Date().toISOString(), revision, restoring: false };
    await save(dir, entry);
    await rename(src.abs, join(dir, entry.id + ".md"));
    service.events.emit("change", { type: "file.changed", path: src.rel, source: "nexus", revision: null });
    return entry;
}

export function restoreNote(service: WorkspaceService, workspaceId: string, id: string, bin: Bin = "trash") {
  return service.exclusive(async () => {
    if (workspaceId !== service.manifest.workspaceId) throw new NexusError("CONFLICT", "The workspace changed.");
    const entry = (await readTrashUnlocked(service.root, bin)).find(item => item.id === id);
    if (!entry) throw new NexusError("NOT_FOUND", `This note is no longer in the ${bin}.`);
    const dir = (await binDir(service.root, bin))!;
    const payload = join(dir, id + ".md");
    // A note from a deleted folder brings its folder back (DEC-140).
    await ensureNoteFolders(service.root, entry.path);
    const target = await checkedNotePath(service.root, entry.path);
    if (sha256(await readFile(payload)) !== entry.revision) throw new NexusError("CONFLICT", "The stored note changed. Its bytes are preserved in the trash.");
    await save(dir, { ...entry, restoring: true });
    try { await link(payload, target.abs); } catch (error) {
      await save(dir, entry);
      if (isNodeError(error) && error.code === "EEXIST") throw new NexusError("EXISTS", "The original path is occupied. Move the existing file before restoring.");
      throw error;
    }
    await unlink(payload);
    await unlink(join(dir, id + ".json"));
    service.events.emit("change", { type: "file.changed", path: target.rel, source: "nexus", revision: entry.revision });
    return { path: target.rel };
  });
}

/**
 * Deletes a folder from the notes tree's folder menu, as Manuscript's (Will, 4 December 2026,
 * DEC-140): every note in it goes to Recently deleted, each its own entry, then the emptied
 * folders go. Restoring a note brings its folder back. A folder holding anything but notes and
 * folders is refused, so nothing goes that Recently deleted cannot bring back, and so is one whose
 * notes are under review or would leave a link pointing elsewhere; then nothing moves.
 */
export function trashFolder(service: WorkspaceService, engine: ReviewEngine, workspaceId: string, path: string) {
  return service.exclusive(async () => {
    if (workspaceId !== service.manifest.workspaceId) throw new NexusError("CONFLICT", "The workspace changed.");
    const folder = await checkedFolderPath(service.root, path);
    if (!(await info(folder.abs))?.isDirectory()) throw new NexusError("NOT_FOUND", "The folder is missing.");
    const notes: string[] = [];
    const folders: string[] = [folder.abs];
    const walk = async (abs: string, rel: string) => {
      for (const entry of await readdir(abs, { withFileTypes: true })) {
        const childRel = rel + "/" + entry.name, childAbs = join(abs, entry.name);
        const hidden = entry.name.startsWith(".") || entry.name.toLowerCase() === "node_modules";
        if (!hidden && entry.isDirectory()) { folders.push(childAbs); await walk(childAbs, childRel); }
        else if (!hidden && entry.isFile() && entry.name.toLowerCase().endsWith(".md")) notes.push(childRel);
        else throw new NexusError("CONFLICT", `“${childRel}” is not a note, and Recently deleted keeps only notes. Move it out of the folder first.`);
      }
    };
    await walk(folder.abs, folder.rel);
    const gone = new Set(notes.map(note => note.toLowerCase()));
    const pending = engine.unsettledChanges().find(change => gone.has(change.file.toLowerCase()));
    if (pending) throw new NexusError("CONFLICT", `Resolve the pending review of “${pending.file}” before deleting this folder.`);
    const all = (await service.listNoteTree(true)).notes;
    const remaining = all.filter(note => !gone.has(note.toLowerCase()));
    for (const other of remaining) {
      const raw = await service.readNoteRaw(other);
      if (!raw) throw new NexusError("CONFLICT", "The workspace changed while checking links.");
      for (const ref of linksIn(raw.content)) {
        const previous = resolveNoteTarget(ref.target, all, other);
        const next = resolveNoteTarget(ref.target, remaining, other);
        if (next.status !== "missing" && JSON.stringify(previous) !== JSON.stringify(next)) {
          throw new NexusError("CONFLICT", `The link ${ref.raw} in ${other} would point elsewhere. Update it first.`);
        }
      }
    }
    const dir = (await binDir(service.root, "trash", true))!;
    const deletedAt = new Date().toISOString();
    const entries: Entry[] = [];
    // Let go of the watch first, or Windows keeps the folders half-deleted until the watcher
    // notices, and an Undo could not make them again.
    const watchAgain = service.releaseWatch(folder.rel);
    try {
      for (const rel of notes) {
        const src = await checkedNotePath(service.root, rel);
        const entry: Entry = { schemaVersion: 1, id: newId("trash"), path: src.rel, deletedAt, revision: sha256(await readFile(src.abs)), restoring: false };
        await save(dir, entry);
        await rename(src.abs, join(dir, entry.id + ".md"));
        entries.push(entry);
        service.events.emit("change", { type: "file.changed", path: src.rel, source: "nexus", revision: null });
      }
      // The deepest folders first. One that will not go (another program has it open) stays, empty.
      for (const abs of folders.reverse()) await rmdir(abs).catch(() => undefined);
    } finally {
      watchAgain();
    }
    service.events.emit("folders.changed");
    return { entries };
  });
}

/** Delete a note in Recently deleted for good, before its 30 days are up (Will, 2 December). */
export function purgeNote(service: WorkspaceService, workspaceId: string, id: string) {
  return service.exclusive(async () => {
    if (workspaceId !== service.manifest.workspaceId) throw new NexusError("CONFLICT", "The workspace changed.");
    const entry = (await readTrashUnlocked(service.root, "trash")).find(item => item.id === id);
    if (!entry) throw new NexusError("NOT_FOUND", "This note is no longer in Recently deleted.");
    const dir = (await binDir(service.root, "trash"))!;
    await unlink(join(dir, id + ".md"));
    await unlink(join(dir, id + ".json"));
    return { path: entry.path };
  });
}
