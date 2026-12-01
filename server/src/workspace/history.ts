import { lstat, readFile, realpath } from "node:fs/promises";
import { join, relative } from "node:path";
import { z } from "zod";
import { isNodeError, NexusError } from "../errors";
import type { ReviewEngine } from "../review/engine";
import { descriptionDiff } from "../issues/activity";
import { atomicWrite, sha256 } from "./atomic";
import type { WorkspaceService } from "./service";

const countLimit = 30, byteLimit = 16 * 1024 * 1024;
const Version = z.strictObject({ at: z.iso.datetime(), revision: z.string().regex(/^sha256:[0-9a-f]{64}$/),
  reason: z.enum(["save", "restore", "merge"]), bytes: z.number().int().min(0).max(byteLimit), data: z.string() });
const History = z.strictObject({ schemaVersion: z.literal(1), path: z.string(), versions: z.array(Version).max(countLimit) });
type Version = z.infer<typeof Version>;

async function readHistory(service: WorkspaceService, path: string) {
  const { rel } = service.notePath(path);
  const root = await realpath(service.root), parent = join(root, ".nexus"), dir = join(parent, "history");
  if (relative(parent, await realpath(parent)) !== "") throw new NexusError("BAD_PATH", "The workspace metadata directory is linked.");
  const key = process.platform === "win32" ? rel.toLowerCase() : rel;
  const file = join(dir, sha256(key).slice(7) + ".json");
  try {
    if (relative(dir, await realpath(dir)) !== "") throw new NexusError("BAD_PATH", "The history folder is linked.");
    const metadata = await lstat(file);
    if (!metadata.isFile() || metadata.nlink !== 1 || metadata.size > byteLimit * 1.4 + 65536) throw new NexusError("INVALID_DATA", "Invalid note history file.");
    const parsed = History.parse(JSON.parse(await readFile(file, "utf8")));
    if ((process.platform === "win32" ? parsed.path.toLowerCase() : parsed.path) !== key) throw new NexusError("INVALID_DATA", "History belongs to a different note path.");
    return { file, rel, versions: parsed.versions };
  } catch (error) {
    if (isNodeError(error) && error.code === "ENOENT") return { file, rel, versions: [] as Version[] };
    throw error;
  }
}
const summary = ({ data: _data, ...fields }: Version) => fields;

/** Call under the workspace writer, before replacing the file. */
export async function keepVersion(service: WorkspaceService, path: string, bytes: Buffer, reason: Version["reason"], opts: { minGapMs?: number } = {}) {
  if (bytes.length > byteLimit) throw new NexusError("WRITE_FAILED", "This file exceeds the 16 MiB history limit. Its original is still on disk.");
  const { file, rel, versions } = await readHistory(service, path);
  // Autosaves (DEC-048) keep a version only when the newest is older than the gap.
  if (opts.minGapMs && versions[0] && Date.now() - Date.parse(versions[0].at) < opts.minGapMs) return;
  const revision = sha256(bytes);
  const next = [{ revision, at: new Date().toISOString(), reason, bytes: bytes.length, data: bytes.toString("base64") }];
  let total = bytes.length;
  for (const version of versions) {
    if (version.revision === revision) continue;
    if (next.length >= countLimit || total + version.bytes > byteLimit) break;
    next.push(version); total += version.bytes;
  }
  await atomicWrite(file, JSON.stringify({ schemaVersion: 1, path: rel, versions: next }) + "\n");
}

export async function noteHistory(service: WorkspaceService, path: string, revision?: string) {
  const { versions } = await readHistory(service, path);
  if (!revision) return { versions: versions.map(summary) };
  const chosen = selectedBytes(versions, revision);
  const current = await service.readNoteRaw(path);
  if (!current) throw new NexusError("NOT_FOUND", "The current note no longer exists.");
  return { content: chosen.toString("utf8"), baseRevision: current.revision, diff: descriptionDiff(chosen.toString("utf8"), current.content) };
}
function selectedBytes(versions: Version[], revision: string) {
  const version = versions.find(v => v.revision === revision);
  if (!version) throw new NexusError("NOT_FOUND", "That version is no longer available.");
  const bytes = Buffer.from(version.data, "base64");
  if (bytes.length !== version.bytes || sha256(bytes) !== revision) throw new NexusError("INVALID_DATA", "The stored version failed its integrity check.");
  return bytes;
}

export function restoreVersion(service: WorkspaceService, engine: ReviewEngine, workspaceId: string, path: string, base: string, revision: string) {
  return service.exclusive(async () => {
    if (workspaceId !== service.manifest.workspaceId) throw new NexusError("CONFLICT", "The workspace changed.");
    const { rel, abs } = service.notePath(path);
    if (engine.unsettledChanges().some(c => c.file.toLowerCase() === rel.toLowerCase())) throw new NexusError("CONFLICT", "Resolve the pending note review before restoring.");
    const current = await service.readNoteRaw(rel);
    if (!current || current.revision !== base) throw new NexusError("REVISION_MISMATCH", "The note changed. Reopen its history and compare again.");
    const chosen = selectedBytes((await readHistory(service, rel)).versions, revision);
    const bytes = await readFile(abs);
    if (sha256(bytes) !== base) throw new NexusError("REVISION_MISMATCH", "The note changed during restoration.");
    if (base !== revision) {
      await keepVersion(service, rel, bytes, "restore");
      await service.writeNoteUnlocked(rel, chosen);
    }
    return service.readNote(rel);
  });
}
