import { link, lstat, readdir, readFile, realpath, rename, unlink } from "node:fs/promises";
import { basename, dirname, join, relative } from "node:path";
import { z } from "zod";
import { linksIn, resolveNoteTarget } from "@nexus/markdown";
import { IssuesFile } from "@nexus/schema";
import { ConversationStore } from "../ask/conversations";
import { readStore } from "../calendar/store";
import type { ReviewEngine } from "../review/engine";
import { isNodeError, NexusError } from "../errors";
import { atomicWrite, sha256 } from "./atomic";
import { resolveNotePath } from "./paths";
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

async function checkReferences(service: WorkspaceService, engine: ReviewEngine, from: string, to: string) {
  const affected = (path?: string | null) => !!path && [from, to].some(p => p.toLowerCase() === path.toLowerCase());
  if (engine.allChanges().some(({ change }) => affected(change.file))) throw conflict("This path is recorded in change review history.");
  const issues = IssuesFile.parse(JSON.parse((await service.readCollectionBytes("issues")).toString("utf8")));
  const issue = issues.issues.find(i => i.noteLinks.some(l => affected(l.notePath)));
  if (issue) throw conflict(`Remove the link from ${issue.key} before changing this path.`);
  const calendar = readStore(await service.readDataFile("calendar.json", true));
  if (calendar.problems.length) throw conflict("Resolve the calendar file problems before changing a note path.");
  const event = calendar.events.find(e => affected(e.notePath));
  if (event) throw conflict(`Calendar event “${event.title}” links to this path.`);
  const store = new ConversationStore(service);
  for (const id of await service.listConversationIds(true)) {
    const c = await store.get(id);
    for (const m of c.messages) {
      if (m.status === "running") throw conflict("Wait for the active conversation to finish.");
      if (Object.values(m.answer?.citations ?? {}).some(citation => citation.target.kind === "note" && affected(citation.target.path))) {
        throw conflict(`Conversation “${c.title}” cites this note path.`);
      }
    }
  }
  const { notes } = await service.listNoteTree(true);
  if (!notes.includes(from)) throw new NexusError("NOT_FOUND", "The source note is missing.");
  const after = notes.map(path => path === from ? to : path);
  for (const path of notes) {
    const raw = await service.readNoteRaw(path);
    if (!raw) throw conflict("The workspace changed while checking links. Try again.");
    for (const item of linksIn(raw.content)) {
      const before = resolveNoteTarget(item.target, notes, path);
      const next = resolveNoteTarget(item.target, after, from === path ? to : path);
      if (JSON.stringify(before) !== JSON.stringify(next)) throw conflict(`The link ${item.raw} in ${path} would change. Update it first.`);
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
    await checkReferences(service, engine, from.rel, to.rel);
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
