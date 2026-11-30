import { constants } from "node:fs";
import { lstat, open, readdir, realpath } from "node:fs/promises";
import { extname, join, relative } from "node:path";
import { MEDIA_PREVIEW_BYTES, TEXT_PREVIEW_BYTES, type AttachmentInfo } from "@nexus/schema";
import { NexusError, isNodeError } from "../errors";
import { resolveWorkspacePath } from "./paths";
import type { WorkspaceService } from "./service";

export async function listAttachments(service: WorkspaceService): Promise<{ files: string[]; truncated: boolean }> {
  const files: string[] = [];
  let truncated = false;
  async function visit(dir: string, prefix: string, depth: number) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (entry.name.startsWith(".") || entry.name.toLowerCase() === "node_modules" || entry.isSymbolicLink()) continue;
      const path = prefix ? prefix + "/" + entry.name : entry.name;
      if (files.length === 10000) { truncated = true; return; }
      if (entry.isDirectory() && depth < 12) await visit(join(dir, entry.name), path, depth + 1);
      else if (entry.isFile() && !/\.md$/i.test(entry.name)) files.push(path);
    }
  }
  await visit(service.root, "", 0);
  return { files: files.sort((a, b) => a.localeCompare(b, "en-GB")), truncated };
}

export async function openAttachment(service: WorkspaceService, path: string, workspaceId: string) {
  if (service.manifest.workspaceId !== workspaceId) throw new NexusError("CONFLICT", "The workspace changed. Reopen the file.");
  const { abs, rel } = resolveWorkspacePath(service.root, path);
  if (/\.md$/i.test(rel) || rel.split("/").some(p => p.toLowerCase() === "node_modules")) throw new NexusError("BAD_PATH", "Choose a visible attachment.");
  const root = await realpath(service.root);
  const expected = join(root, rel);
  const forbidden = () => new NexusError("BAD_PATH", "Only ordinary files inside the workspace can be viewed.");
  try {
    if (relative(expected, await realpath(abs)) !== "") throw forbidden();
    const before = await lstat(abs, { bigint: true });
    if (!before.isFile() || before.nlink !== 1n) throw forbidden();
    const handle = await open(abs, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
    try {
      const actual = await handle.stat({ bigint: true });
      if (!actual.isFile() || actual.dev !== before.dev || actual.ino !== before.ino || actual.nlink !== 1n ||
          relative(expected, await realpath(abs)) !== "") throw forbidden();
      const meta: AttachmentInfo = { path: rel, bytes: Number(actual.size), extension: extname(rel).slice(1).toLowerCase() };
      return { handle, meta };
    } catch (error) { await handle.close(); throw error; }
  } catch (error) {
    if (isNodeError(error) && error.code === "ENOENT") throw new NexusError("NOT_FOUND", "This file no longer exists.");
    throw error;
  }
}

export function previewLimit(extension: string) {
  return ["png", "jpg", "jpeg", "webp", "gif", "pdf"].includes(extension) ? MEDIA_PREVIEW_BYTES : TEXT_PREVIEW_BYTES;
}

export async function treeTimes(service: WorkspaceService, includeFiles: boolean) {
  const { notes, folders } = await service.listNoteTree();
  const files = includeFiles ? (await listAttachments(service)).files : [];
  const times: Record<string, { modified: number; created?: number }> = Object.create(null);
  let hasCreation = process.platform === "win32";
  const paths = [...notes, ...folders, ...files];
  for (let i = 0; i < paths.length; i += 32) {
    await Promise.all(paths.slice(i, i + 32).map(async path => {
      const entry = await lstat(join(service.root, path)).catch(() => null);
      if (!entry || entry.isSymbolicLink()) return;
      const created = process.platform === "win32" && entry.birthtimeMs > 0 ? entry.birthtimeMs : undefined;
      if (!created) hasCreation = false;
      times[path] = { modified: entry.mtimeMs, created };
    }));
  }
  return { times, hasCreation };
}
