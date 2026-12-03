import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { lstat, mkdir, open, readdir, realpath, rmdir, unlink } from "node:fs/promises";
import { basename, dirname, join, relative } from "node:path";
import { ArtifactEntry, ArtifactFile, ArtifactId, type ArtifactEntry as Entry, type AddArtifact } from "@nexus/schema";
import { NexusError, isNodeError } from "../errors";
import { faultDelay } from "../faults";
import { clock } from "../scheduler";
import { openAttachment, previewLimit } from "../workspace/attachments";
import { atomicWrite, sha256 } from "../workspace/atomic";
import { newId, type WorkspaceService } from "../workspace/service";

const FILE = "conversation-artifacts.json";
const TOP = 500;
const MARKDOWN_LIMIT = 96_000;
const FILE_LIMIT = 50_000_000;
const missing = () => new NexusError("NOT_FOUND", "The artefact is unavailable in this workspace.");

export function safeArtifactLink(input: string): string {
  let parsed: URL;
  try { parsed = new URL(input); } catch { throw new NexusError("VALIDATION", "Enter a valid HTTPS link."); }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || !parsed.hostname || parsed.href.length > 2048) {
    throw new NexusError("VALIDATION", "Use an HTTPS link without credentials.");
  }
  return parsed.href;
}

async function directory(service: WorkspaceService, path: string, create: boolean) {
  const parent = join(service.root, ".nexus");
  const expected = join(await realpath(service.root), ".nexus");
  if (relative(expected, await realpath(parent)) || !(await lstat(parent)).isDirectory()) throw missing();
  if (create) await mkdir(path).catch(error => { if (!isNodeError(error) || error.code !== "EEXIST") throw error; });
  if (!(await lstat(path)).isDirectory() || relative(join(expected, relative(parent, path)), await realpath(path))) throw missing();
}

async function payload(service: WorkspaceService, id: string, create = false) {
  ArtifactId.parse(id);
  const root = join(service.root, ".nexus", "artifacts");
  const item = join(root, id);
  await directory(service, root, create);
  await directory(service, item, create);
  return join(item, "report.md");
}

async function managedBytes(service: WorkspaceService, entry: Entry) {
  let bytes: Buffer;
  try {
    const target = await payload(service, entry.id);
    const info = await lstat(target, { bigint: true });
    if (!info.isFile() || info.nlink !== 1n || info.size < 1n || info.size > BigInt(MARKDOWN_LIMIT)) throw missing();
    const handle = await open(target, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
    try {
      const actual = await handle.stat({ bigint: true });
      if (!actual.isFile() || actual.nlink !== 1n || actual.dev !== info.dev || actual.ino !== info.ino || actual.size !== info.size) throw missing();
      bytes = Buffer.alloc(Number(info.size));
      if ((await handle.read(bytes, 0, bytes.length, 0)).bytesRead !== bytes.length) throw missing();
    } finally { await handle.close(); }
  } catch (error) {
    if (isNodeError(error) && error.code === "ENOENT") throw missing();
    throw error;
  }
  if (bytes.length !== entry.bytes || sha256(bytes) !== entry.digest) throw new NexusError("CONFLICT", "The saved artefact bytes have changed.");
  return bytes;
}

async function fileIdentity(service: WorkspaceService, path: string, mode?: "content" | "download") {
  const { handle, meta } = await openAttachment(service, path, service.manifest.workspaceId);
  try {
    if (meta.bytes > FILE_LIMIT) throw new NexusError("VALIDATION", "Reference a file of 50 MB or less.");
    if (mode === "content" && meta.bytes > previewLimit(meta.extension)) throw new NexusError("VALIDATION", "This file is too large to preview.");
    const hash = createHash("sha256");
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of handle.createReadStream({ autoClose: false, ...(meta.bytes ? { start: 0, end: meta.bytes - 1 } : {}) })) {
      const bytes = Buffer.from(chunk as Uint8Array);
      size += bytes.length;
      if (size > meta.bytes) throw new NexusError("CONFLICT", "This file changed during reading.");
      hash.update(bytes);
      if (mode) chunks.push(bytes);
    }
    const last = await handle.stat();
    if (size !== meta.bytes || last.size !== meta.bytes) throw new NexusError("CONFLICT", "This file changed during reading.");
    return { ...meta, digest: `sha256:${hash.digest("hex")}`, data: mode ? Buffer.concat(chunks, size) : null };
  } finally { await handle.close(); }
}

export async function readArtifacts(service: WorkspaceService): Promise<ArtifactFile> {
  const raw = await service.readDataFile(FILE, true);
  if (raw === null) return { schemaVersion: 1, entries: [], pending: null };
  try {
    const file = ArtifactFile.parse(JSON.parse(raw));
    if (new Set(file.entries.map(entry => entry.id)).size !== file.entries.length) throw new Error();
    return file;
  } catch { throw new NexusError("INVALID_DATA", "Nexus could not read the artefact library."); }
}
const save = (service: WorkspaceService, file: ArtifactFile) => service.writeDataFileUnlocked(FILE, JSON.stringify(file, null, 2) + "\n");

export async function recoverArtifactsUnlocked(service: WorkspaceService, file: ArtifactFile) {
  if (!file.pending) return;
  const entry = file.pending;
  if (entry.location.type === "managed" && entry.workspaceId === service.manifest.workspaceId) {
    try {
      await managedBytes(service, entry);
      if (!file.entries.some(item => item.id === entry.id)) file.entries.push(entry);
    } catch (error) {
      if (!(error instanceof NexusError && (error.code === "NOT_FOUND" || error.code === "CONFLICT"))) throw error;
      if (error.code === "NOT_FOUND") await removeOwnedStaging(service, entry.id);
    }
  }
  file.pending = null;
  await save(service, file);
}

async function removeOwnedStaging(service: WorkspaceService, id: string) {
  const target = await payload(service, id).catch(() => null);
  if (!target) return;
  const folder = dirname(target);
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    if (entry.isFile() && /^\.report\.md\.nexus-tmp-[0-9a-f]{12}$/.test(entry.name)) await unlink(join(folder, entry.name));
  }
  await rmdir(folder).catch(error => { if (!isNodeError(error) || !["ENOENT", "ENOTEMPTY"].includes(error.code ?? "")) throw error; });
}

type Provenance = Pick<Entry, "runId" | "jobId" | "conversationId">;
function newEntry(service: WorkspaceService, fields: Omit<Entry, "workspaceId" | "createdAt" | "revision">): Entry {
  return ArtifactEntry.parse({ ...fields, workspaceId: service.manifest.workspaceId, createdAt: clock.now().toISOString(), revision: 1 });
}

export function publishReport(service: WorkspaceService, markdown: string, origin: Provenance, verify: () => void) {
  const bytes = Buffer.from(markdown, "utf8");
  if (!bytes.length || bytes.length > MARKDOWN_LIMIT || markdown.includes("\0")) throw new NexusError("VALIDATION", "The Markdown report is outside the supported size or format.");
  return service.exclusive(async () => {
    const file = await readArtifacts(service);
    await recoverArtifactsUnlocked(service, file);
    const existing = file.entries.find(item => item.origin === "generated" && item.runId === origin.runId);
    if (existing) return existing;
    if (file.entries.length >= TOP) throw new NexusError("CONFLICT", "The artefact library is full.");
    const entry = newEntry(service, { ...origin, id: newId("art"), title: "Morning brief", origin: "generated",
      bytes: bytes.length, digest: sha256(bytes), mime: "text/markdown", location: { type: "managed" } });
    verify();
    file.pending = entry;
    await save(service, file);
    verify();
    const path = await payload(service, entry.id, true);
    await faultDelay("artifact:before-managed-payload");
    verify();
    await atomicWrite(path, bytes);
    await faultDelay("artifact:after-managed-payload");
    await recoverArtifactsUnlocked(service, file);
    if (!file.entries.some(item => item.id === entry.id)) throw new NexusError("WRITE_FAILED", "Nexus could not publish the report.");
    return entry;
  });
}

export async function addReference(service: WorkspaceService, input: AddArtifact, origin: Provenance, verify: () => void) {
  const details = input.type === "file" ? await fileIdentity(service, input.path) : null;
  const url = input.type === "link" ? safeArtifactLink(input.url) : null;
  return service.exclusive(async () => {
    verify();
    const file = await readArtifacts(service);
    await recoverArtifactsUnlocked(service, file);
    if (file.entries.length >= TOP) throw new NexusError("CONFLICT", "The artefact library is full.");
    const entry = newEntry(service, { ...origin, id: newId("art"), title: input.title, origin: details ? "workspace" : "link",
      bytes: details?.bytes ?? null, digest: details?.digest ?? null, mime: details ? "application/octet-stream" : "text/uri-list",
      location: details ? { type: "file", path: details.path, extension: details.extension } : { type: "link", url: url! } });
    file.entries.push(entry);
    await save(service, file);
    return entry;
  });
}

export async function removeReference(service: WorkspaceService, id: string, verify: () => void) {
  return service.exclusive(async () => {
    verify();
    const file = await readArtifacts(service);
    const entry = file.entries.find(item => item.id === id && item.workspaceId === service.manifest.workspaceId);
    if (!entry) throw missing();
    if (entry.location.type === "managed") throw new NexusError("CONFLICT", "A managed report is retained with its run.");
    file.entries = file.entries.filter(item => item.id !== id);
    await save(service, file);
    return { ok: true };
  });
}

export async function readArtifactBytes(service: WorkspaceService, entry: Entry, mode: "content" | "download") {
  if (entry.location.type === "managed") return { bytes: await managedBytes(service, entry), name: "Morning brief.md", extension: "md" };
  if (entry.location.type === "link") throw new NexusError("VALIDATION", "Open the HTTPS link in your browser.");
  const { extension, path } = entry.location;
  if (mode === "content" && !["pdf", "csv", "png", "svg", "txt", "json", "html", "htm", "py", "ts", "css"].includes(extension)) {
    throw new NexusError("VALIDATION", "This file type is available for download only.");
  }
  const result = await fileIdentity(service, path, mode);
  if (result.digest !== entry.digest || result.bytes !== entry.bytes) throw new NexusError("CONFLICT", "This file changed since it was added. Relink it to use the new version.");
  return { bytes: result.data!, name: basename(path), extension };
}

export async function artifactAvailability(service: WorkspaceService, entry: Entry): Promise<"available" | "changed" | "missing"> {
  try {
    if (entry.location.type === "managed") await managedBytes(service, entry);
    if (entry.location.type === "file") {
      const actual = await fileIdentity(service, entry.location.path);
      if (actual.digest !== entry.digest || actual.bytes !== entry.bytes) return "changed";
    }
    return "available";
  } catch (error) {
    if (error instanceof NexusError && error.code === "NOT_FOUND") return "missing";
    if (error instanceof NexusError && ["VALIDATION", "CONFLICT", "BAD_PATH"].includes(error.code)) return "changed";
    throw error;
  }
}
