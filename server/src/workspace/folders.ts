// Browse for a workspace folder (Will, 2 December; DEC-054). In a browser tab the page cannot
// learn a folder's path from the system's folder picker, so the service lists folders for the
// "Open folder as workspace" dialog: the usual places to start, then one folder's subfolders.
// Names only: no file is listed or read, hidden and system folders are left out, and the answer
// says which folders are already a Nexus workspace or an Obsidian vault. Like every API route it
// needs the session, and the request log never records the path asked for.
import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, parse as parsePath, resolve } from "node:path";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { NexusError } from "../errors";

const SKIP = new Set(["$recycle.bin", "system volume information", "node_modules", "appdata", "windows", "program files", "program files (x86)", "programdata", "recovery", "msocache", "perflogs"]);
const LIMIT = 500;

export interface FolderEntry { name: string; path: string; kind: "nexus" | "obsidian" | null }
export interface FolderListing { path: string | null; parent: string | null; folders: FolderEntry[]; places: Array<{ label: string; path: string }>; truncated: boolean }

/** Home, Documents and Desktop when they exist, then each drive on Windows (or / elsewhere). */
export function places(): Array<{ label: string; path: string }> {
  const home = homedir();
  const out = [{ label: "Home", path: home }];
  for (const name of ["Documents", "Desktop"]) if (existsSync(join(home, name))) out.push({ label: name, path: join(home, name) });
  if (process.platform === "win32") {
    for (const letter of "CDEFGHIJKLMNOPQRSTUVWXYZ") {
      const drive = letter + ":\\";
      if (existsSync(drive)) out.push({ label: `${letter}:`, path: drive });
    }
  } else out.push({ label: "/", path: "/" });
  return out;
}

export async function listFolders(path: string): Promise<FolderListing> {
  if (!isAbsolute(path)) throw new NexusError("BAD_PATH", "Choose a folder by its full path.");
  const at = resolve(path);
  let entries;
  try { entries = await readdir(at, { withFileTypes: true }); }
  catch { throw new NexusError("NOT_FOUND", "That folder cannot be opened. It may not exist, or Nexus may not be allowed to read it."); }
  const folders: FolderEntry[] = [];
  for (const e of entries) {
    if (!e.isDirectory() || e.name.startsWith(".") || e.name.startsWith("$") || SKIP.has(e.name.toLowerCase())) continue;
    const full = join(at, e.name);
    const kind = existsSync(join(full, ".nexus")) ? "nexus" : existsSync(join(full, ".obsidian")) ? "obsidian" : null;
    folders.push({ name: e.name, path: full, kind });
  }
  folders.sort((a, b) => a.name.localeCompare(b.name, "en-GB", { sensitivity: "base", numeric: true }));
  const parent = parsePath(at).root === at ? null : dirname(at);
  return { path: at, parent, folders: folders.slice(0, LIMIT), places: places(), truncated: folders.length > LIMIT };
}

export function folderRoutes() {
  return (app: FastifyInstance) => {
    app.get("/api/v1/folders", async (request) => {
      const q = z.strictObject({ path: z.string().max(1024).optional() }).safeParse(request.query);
      if (!q.success) throw new NexusError("VALIDATION", "Choose a folder by its full path.");
      if (!q.data.path) return { path: null, parent: null, folders: [], places: places(), truncated: false } satisfies FolderListing;
      return listFolders(q.data.path);
    });
  };
}
