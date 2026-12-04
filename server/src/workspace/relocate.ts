import { link, lstat, mkdir, readdir, readFile, realpath, rename, unlink } from "node:fs/promises";
import { basename, dirname, join, relative } from "node:path";
import { z } from "zod";
import { linksIn, resolveNoteTarget, type NoteResolution } from "@nexus/markdown";
import { IssuesFile } from "@nexus/schema";
import { ConversationStore } from "../ask/conversations";
import { readStore } from "../calendar/store";
import type { ReviewEngine } from "../review/engine";
import { isNodeError, NexusError } from "../errors";
import { atomicWrite, sha256 } from "./atomic";
import { resolveNotePath, resolveWorkspacePath } from "./paths";
import type { WorkspaceService } from "./service";

const conflict = (message: string) => new NexusError("CONFLICT", message);
const marker = (root: string) => join(root, ".nexus", "state", "relocating-note.json");
const intentSchema = z.strictObject({ from: z.string(), to: z.string(), revision: z.string().regex(/^sha256:[a-f0-9]{64}$/) });
const info = (path: string) => lstat(path, { bigint: true }).catch(error => {
  if (isNodeError(error) && error.code === "ENOENT") return null;
  throw error;
});

export async function checkedNotePath(root: string, path: string) {
  const resolved = resolveNotePath(root, path);
  if (resolved.rel.split("/").some(part => part.toLowerCase() === "node_modules")) throw new NexusError("BAD_PATH", "Choose a visible note folder.");
  const parent = await realpath(dirname(resolved.abs)).catch(() => { throw new NexusError("NOT_FOUND", "The parent folder is missing."); });
  if (relative(dirname(join(await realpath(root), resolved.rel)), parent) !== "") throw new NexusError("BAD_PATH", "Choose a folder without a filesystem link.");
  return resolved;
}

/**
 * A folder of the visible note tree (DEC-140): inside the workspace, no hidden or node_modules
 * part, at most twelve deep, and its parent a real folder reached without a filesystem link. It
 * may not exist yet (where a folder moves to).
 */
export async function checkedFolderPath(root: string, path: string) {
  const resolved = resolveWorkspacePath(root, path);
  const parts = resolved.rel.split("/");
  if (parts.length > 12 || parts.some(part => part.toLowerCase() === "node_modules")) throw new NexusError("BAD_PATH", "Choose a folder in the visible note tree.");
  const parent = await realpath(dirname(resolved.abs)).catch(() => { throw new NexusError("NOT_FOUND", "The folder it goes in is missing."); });
  if (relative(join(await realpath(root), ...parts.slice(0, -1)), parent) !== "") throw new NexusError("BAD_PATH", "Choose a folder without a filesystem link.");
  return resolved;
}

/**
 * Makes the folders a note's path needs, one level at a time, each checked to be a real folder in
 * the workspace before the next is made in it. A note restored from a deleted folder brings the
 * folder back (DEC-140).
 */
export async function ensureNoteFolders(root: string, path: string) {
  const parts = resolveNotePath(root, path).rel.split("/").slice(0, -1);
  const realRoot = await realpath(root);
  for (let depth = 1; depth <= parts.length; depth++) {
    const abs = join(root, ...parts.slice(0, depth));
    await mkdir(abs).catch(error => { if (!(isNodeError(error) && error.code === "EEXIST")) throw error; });
    if (!(await info(abs))?.isDirectory()) throw new NexusError("EXISTS", "A file is where the note's folder was. Move it before restoring.");
    if (relative(join(realRoot, ...parts.slice(0, depth)), await realpath(abs)) !== "") throw new NexusError("BAD_PATH", "Choose a folder without a filesystem link.");
  }
}

// The only two-name intermediate state is a hard-linked pair. Roll it back
// only when both names still identify the very same ordinary file.
export async function recoverRelocation(root: string): Promise<void> {
  const journal = marker(root);
  const raw = await readFile(journal, "utf8").catch(error => {
    if (isNodeError(error) && error.code === "ENOENT") return null;
    throw error;
  });
  if (raw === null) return;
  const intent = intentSchema.parse(JSON.parse(raw));
  const from = await checkedNotePath(root, intent.from);
  const to = await checkedNotePath(root, intent.to);
  if (from.rel === to.rel) throw conflict("The relocation record contains overlapping paths.");
  const [a, b] = await Promise.all([info(from.abs), info(to.abs)]);
  if (a?.isFile() && b?.isFile() && a.ino !== 0n && a.ino === b.ino && a.dev === b.dev) {
    const names = await readdir(dirname(from.abs));
    if (names.includes(basename(from.abs)) && (await readdir(dirname(to.abs))).includes(basename(to.abs))) await unlink(to.abs);
  }
  await unlink(journal);
}

/**
 * What must hold before notes change paths: nothing in review history, an issue, the calendar or a
 * conversation points at an old or a new path, and no link in any note would lead elsewhere. One
 * note moves (Rename, Move note), or every note in a folder at once (DEC-140), whose refusals name
 * the note concerned.
 */
export async function checkReferences(service: WorkspaceService, engine: ReviewEngine, moves: ReadonlyMap<string, string>) {
  const names = new Set([...moves].flat().map(p => p.toLowerCase()));
  const affected = (path?: string | null) => !!path && names.has(path.toLowerCase());
  const one = moves.size === 1;
  const which = (path: string) => one ? "this path" : `“${path}”`;
  const change = engine.allChanges().find(({ change }) => affected(change.file));
  if (change) throw conflict(one ? "This path is recorded in change review history." : `“${change.change.file}” is recorded in change review history.`);
  const issues = IssuesFile.parse(JSON.parse((await service.readCollectionBytes("issues")).toString("utf8")));
  for (const issue of issues.issues) {
    const link = issue.noteLinks.find(l => affected(l.notePath));
    if (link) throw conflict(one ? `Remove the link from ${issue.key} before changing this path.` : `Remove the link from ${issue.key} to ${which(link.notePath)} before moving this folder.`);
  }
  const calendar = readStore(await service.readDataFile("calendar.json", true));
  if (calendar.problems.length) throw conflict("Resolve the calendar file problems before changing a note path.");
  const event = calendar.events.find(e => affected(e.notePath));
  if (event) throw conflict(`Calendar event “${event.title}” links to ${which(event.notePath!)}.`);
  const store = new ConversationStore(service);
  for (const id of await service.listConversationIds(true)) {
    const c = await store.get(id);
    for (const m of c.messages) {
      if (m.status === "running") throw conflict("Wait for the active conversation to finish.");
      const cited = Object.values(m.answer?.citations ?? {}).find(citation => citation.target.kind === "note" && affected(citation.target.path));
      if (cited && cited.target.kind === "note") throw conflict(one ? `Conversation “${c.title}” cites this note path.` : `Conversation “${c.title}” cites ${which(cited.target.path)}.`);
    }
  }
  const { notes } = await service.listNoteTree(true);
  for (const from of moves.keys()) if (!notes.includes(from)) throw new NexusError("NOT_FOUND", "The source note is missing.");
  const moved = (path: string) => moves.get(path) ?? path;
  const after = notes.map(moved);
  // Which note a link leads to, named by where that note will be: a link that still leads to the
  // same note, now moved, is fine (DEC-140); one that would lead elsewhere, or nowhere, is not.
  const leadsTo = (r: NoteResolution) => r.status === "ok" ? "ok:" + moved(r.path)
    : r.status === "ambiguous" ? "ambiguous:" + r.candidates.map(moved).sort().join("|") : "missing";
  const now = (r: NoteResolution) => r.status === "ok" ? "ok:" + r.path
    : r.status === "ambiguous" ? "ambiguous:" + [...r.candidates].sort().join("|") : "missing";
  for (const path of notes) {
    const raw = await service.readNoteRaw(path);
    if (!raw) throw conflict("The workspace changed while checking links. Try again.");
    for (const item of linksIn(raw.content)) {
      const before = resolveNoteTarget(item.target, notes, path);
      const next = resolveNoteTarget(item.target, after, moved(path));
      if (leadsTo(before) !== now(next)) throw conflict(`The link ${item.raw} in ${path} would change. Update it first.`);
    }
  }
}

export async function relocateNote(service: WorkspaceService, engine: ReviewEngine, workspaceId: string, source: string, destination: string, revision: string) {
  return service.exclusive(async () => {
    if (service.manifest.workspaceId !== workspaceId) throw conflict("The workspace changed. Reopen the note.");
    await recoverRelocation(service.root);
    const from = await checkedNotePath(service.root, source);
    const to = await checkedNotePath(service.root, destination);
    const original = await info(from.abs);
    if (!original?.isFile()) throw new NexusError("NOT_FOUND", "Choose an existing ordinary note.");
    const checkRevision = async () => {
      if (sha256(await readFile(from.abs)) !== revision) throw new NexusError("REVISION_MISMATCH", "The note changed. Reopen it and try again.");
    };
    await checkRevision();
    if (from.rel === to.rel) return { path: from.rel };
    const caseOnly = from.rel.toLowerCase() === to.rel.toLowerCase();
    const occupied = await info(to.abs);
    if (occupied && !(caseOnly && occupied.isFile() && occupied.ino === original.ino && occupied.dev === original.dev &&
      !(await readdir(dirname(to.abs))).includes(basename(to.abs)))) throw new NexusError("EXISTS", "A file already has that name.");
    await checkReferences(service, engine, new Map([[from.rel, to.rel]]));
    await checkRevision();
    if (caseOnly && occupied) {
      await rename(from.abs, to.abs);
    } else {
      const journal = marker(service.root);
      await atomicWrite(journal, JSON.stringify({ from: from.rel, to: to.rel, revision }));
      try {
        await link(from.abs, to.abs);
        await checkRevision();
        await unlink(from.abs);
      } catch (error) {
        await recoverRelocation(service.root);
        if (isNodeError(error) && error.code === "EEXIST") throw new NexusError("EXISTS", "A file already has that name.");
        throw error;
      }
      await unlink(journal);
    }
    for (const [path, hash] of [[from.rel, null], [to.rel, revision]] as const) {
      service.events.emit("change", { type: "file.changed", path, revision: hash, source: "nexus" });
    }
    return { path: to.rel };
  });
}

/**
 * Renames a folder or moves it into another, from the notes tree's folder menu, as Manuscript's
 * (Will, 4 December 2026, DEC-140). Every note in it is checked as a note's own move is, all at
 * once, and nothing moves when one of them may not; then the folder moves in one rename.
 */
export async function relocateFolder(service: WorkspaceService, engine: ReviewEngine, workspaceId: string, source: string, destination: string) {
  return service.exclusive(async () => {
    if (service.manifest.workspaceId !== workspaceId) throw conflict("The workspace changed. Open the folder's menu again.");
    await recoverRelocation(service.root);
    const from = await checkedFolderPath(service.root, source);
    const to = await checkedFolderPath(service.root, destination);
    if (!(await info(from.abs))?.isDirectory()) throw new NexusError("NOT_FOUND", "The folder is missing.");
    if (from.rel === to.rel) return { path: from.rel };
    const caseOnly = from.rel.toLowerCase() === to.rel.toLowerCase();
    if (!caseOnly && to.rel.toLowerCase().startsWith(from.rel.toLowerCase() + "/")) throw new NexusError("BAD_PATH", "A folder cannot move into itself.");
    if (!caseOnly && await info(to.abs)) throw new NexusError("EXISTS", "An item already has that name in this folder.");
    const { notes } = await service.listNoteTree(true);
    const inside = from.rel.toLowerCase() + "/";
    const moves = new Map(notes.filter(note => note.toLowerCase().startsWith(inside)).map(note => [note, to.rel + note.slice(from.rel.length)] as const));
    if (moves.size) await checkReferences(service, engine, moves);
    const watchAgain = service.releaseWatch(from.rel);
    try {
      await rename(from.abs, to.abs);
    } catch (error) {
      if (isNodeError(error) && ["EEXIST", "ENOTEMPTY"].includes(error.code ?? "")) throw new NexusError("EXISTS", "An item already has that name in this folder.");
      if (isNodeError(error) && ["EPERM", "EBUSY", "EACCES"].includes(error.code ?? "")) {
        throw new NexusError("WRITE_FAILED", "Another program has the folder or a file in it open. Close it, then try again.");
      }
      throw error;
    } finally {
      watchAgain();
    }
    for (const [before, after] of moves) {
      const revision = sha256(await readFile(resolveNotePath(service.root, after).abs));
      service.events.emit("change", { type: "file.changed", path: before, revision: null, source: "nexus" });
      service.events.emit("change", { type: "file.changed", path: after, revision, source: "nexus" });
    }
    service.events.emit("folders.changed");
    return { path: to.rel };
  });
}
