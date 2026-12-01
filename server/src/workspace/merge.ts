import { lstat, readFile, realpath } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { z } from "zod";
import { IssuesFile } from "@nexus/schema";
import { readStore } from "../calendar/store";
import { faultPoint } from "../faults";
import { isNodeError, NexusError } from "../errors";
import type { ReviewEngine } from "../review/engine";
import { atomicWrite, sha256 } from "./atomic";
import { keepVersion } from "./history";
import { mergePlan, refuse, type MergeWrite } from "./merge-plan";
import { checkedNotePath } from "./relocate";
import { newId, type WorkspaceService } from "./service";
import { archiveMergeSource, mergeArchived } from "./trash";

const identity = { schemaVersion: z.literal(1), workspaceId: z.string(), id: z.string().regex(/^merge_[0-9A-Z]{26}$/), to: z.string() };
const Receipt = z.strictObject({ ...identity, status: z.enum(["done", "conflict"]) });
const Prepared = z.strictObject({ ...identity, status: z.enum(["prepared", "rolling-back"]), attempted: z.number().int().nonnegative(), from: z.string(), at: z.iso.datetime(),
  sourceRevision: z.string().regex(/^sha256:[0-9a-f]{64}$/), trashId: z.string().regex(/^trash_[0-9A-Z]{26}$/),
  writes: z.array(z.strictObject({ path: z.string(), before: z.string(), after: z.string() })).min(1).max(10001) });
type Pending = z.infer<typeof Prepared>;
const journal = (service: WorkspaceService) => join(service.root, ".nexus", "state", "merge-note.json");
const tickets = new WeakMap<WorkspaceService, Map<string, { at: string; from: string; to: string; fingerprint: string }>>();

async function privateRecord(service: WorkspaceService, abs: string) {
  const root = await realpath(service.root);
  const expected = join(root, relative(service.root, abs));
  for (const target of [dirname(dirname(abs)), dirname(abs), abs]) {
    try {
      if (relative(join(root, relative(service.root, target)), await realpath(target)) !== "") throw refuse("The merge metadata path is linked.");
    } catch (error) { if (!isNodeError(error) || error.code !== "ENOENT") throw error; }
  }
  const info = await lstat(expected).catch(error => { if (isNodeError(error) && error.code === "ENOENT") return null; throw error; });
  if (info && (!info.isFile() || info.nlink !== 1 || info.size > 20 * 1024 * 1024)) throw refuse("Invalid merge metadata file.");
  return info;
}
async function bytesOf(service: WorkspaceService, path: string) {
  if (path === ".nexus/issues.json" || path === ".nexus/calendar.json") {
    const abs = join(service.root, path);
    if (!await privateRecord(service, abs)) return null;
    return readFile(abs, "utf8");
  }
  try { await checkedNotePath(service.root, path); }
  catch (error) { if (error instanceof NexusError && error.code === "NOT_FOUND") return null; throw error; }
  const raw = await service.readNoteRaw(path);
  if (raw && sha256(raw.content) !== raw.revision) throw refuse("An affected note no longer contains valid UTF-8.");
  return raw?.content ?? null;
}
async function writeFileVersion(service: WorkspaceService, path: string, text: string) {
  if (path === ".nexus/issues.json") return service.replaceIssuesUnlocked(text);
  if (path === ".nexus/calendar.json") {
    if (!readStore(text).rows) throw refuse("Invalid calendar in merge record.");
    return service.writeDataFileUnlocked("calendar.json", text);
  }
  return service.writeNoteUnlocked(path, text);
}
async function finish(service: WorkspaceService, op: Pending, status: "done" | "conflict") {
  const receipt = Receipt.parse({ schemaVersion: 1, workspaceId: op.workspaceId, id: op.id, to: op.to, status });
  await atomicWrite(journal(service), JSON.stringify(receipt));
  return receipt;
}
async function apply(service: WorkspaceService, op: Pending) {
  if (op.attempted > op.writes.length || op.writes[0]?.path !== op.to || op.from === op.to || new Set(op.writes.map(w => w.path)).size !== op.writes.length ||
      op.writes.some(w => w.path === op.from)) throw refuse("The merge journal contains inconsistent paths.");
  service.notePath(op.from); service.notePath(op.to);
  for (const w of op.writes) {
    if (w.path === ".nexus/issues.json") { IssuesFile.parse(JSON.parse(w.before)); IssuesFile.parse(JSON.parse(w.after)); }
    else if (w.path === ".nexus/calendar.json") { if (!readStore(w.before).rows || !readStore(w.after).rows) throw refuse("Invalid calendar merge record."); }
    else service.notePath(w.path);
  }
  if (await mergeArchived(service.root, op.trashId, op.sourceRevision)) return finish(service, op, "done");
  const rollback = async () => {
    if (op.status !== "rolling-back") {
      op.status = "rolling-back";
      await atomicWrite(journal(service), JSON.stringify(op));
    }
    for (const w of op.writes.slice(0, op.attempted).reverse()) {
      if (await bytesOf(service, w.path) === w.after) await writeFileVersion(service, w.path, w.before);
    }
    return finish(service, op, "conflict");
  };
  if (op.status === "rolling-back") return rollback();
  if ((await service.readNoteRaw(op.from))?.revision !== op.sourceRevision) return rollback();
  for (const w of op.writes) {
    const current = await bytesOf(service, w.path);
    if (current !== w.before && current !== w.after) return rollback();
  }
  for (const [i, w] of op.writes.entries()) {
    const current = await bytesOf(service, w.path);
    if (current === w.after && i < op.attempted) continue;
    if (current !== w.before) return rollback();
    if (!w.path.startsWith(".nexus/")) await keepVersion(service, w.path, Buffer.from(w.before), "merge");
    if (await bytesOf(service, w.path) !== w.before) return rollback();
    if (op.attempted <= i) {
      op.attempted = i + 1;
      await atomicWrite(journal(service), JSON.stringify(op));
    }
    await writeFileVersion(service, w.path, w.after);
    faultPoint("merge:after-file");
  }
  // Recheck the whole set before archiving. Another editor can change an
  // earlier file while this process is writing a later backlink or record.
  for (const w of op.writes) if (await bytesOf(service, w.path) !== w.after) return rollback();
  if ((await service.readNoteRaw(op.from))?.revision !== op.sourceRevision) return rollback();
  await archiveMergeSource(service, op.trashId, op.from, op.sourceRevision, op.at);
  faultPoint("merge:after-trash");
  return finish(service, op, "done");
}

export async function recoverMerge(service: WorkspaceService) {
  const file = journal(service);
  if (!await privateRecord(service, file)) return null;
  const record = z.union([Receipt, Prepared]).parse(JSON.parse(await readFile(file, "utf8")));
  if (record.workspaceId !== service.manifest.workspaceId) throw refuse("The merge journal belongs to a different workspace.");
  return "writes" in record ? apply(service, record) : record;
}
const signature = (writes: MergeWrite[], revision: string) => sha256(JSON.stringify([revision, writes]));
export function previewMerge(service: WorkspaceService, engine: ReviewEngine, workspaceId: string, from: string, to: string) {
  return service.exclusive(async () => {
    if (workspaceId !== service.manifest.workspaceId) throw refuse("The workspace changed.");
    await recoverMerge(service);
    const id = newId("merge"), at = new Date().toISOString();
    const plan = await mergePlan(service, engine, from, to, at);
    let pending = tickets.get(service); if (!pending) { pending = new Map(); tickets.set(service, pending); }
    if (pending.size >= 32) pending.delete(pending.keys().next().value!);
    pending.set(id, { at, from, to, fingerprint: signature(plan.writes, plan.sourceRevision) });
    return { id, from, to, appended: plan.appended, merged: plan.merged, backlinks: plan.backlinks, records: plan.records,
      files: plan.writes.map(w => w.path), sourceRevision: plan.sourceRevision };
  });
}
export function confirmMerge(service: WorkspaceService, engine: ReviewEngine, workspaceId: string, id: string) {
  return service.exclusive(async () => {
    if (workspaceId !== service.manifest.workspaceId) throw refuse("The workspace changed.");
    const previous = await recoverMerge(service);
    if (previous?.id === id) {
      if (previous.status === "done") return { path: previous.to };
      throw refuse("An outside edit interrupted the merge. Preview again.");
    }
    const ticket = tickets.get(service)?.get(id);
    if (!ticket) throw refuse("Reopen the merge preview.");
    const plan = await mergePlan(service, engine, ticket.from, ticket.to, ticket.at);
    if (signature(plan.writes, plan.sourceRevision) !== ticket.fingerprint) throw refuse("The files or references changed. Preview the merge again.");
    const op = Prepared.parse({ schemaVersion: 1, workspaceId, id, status: "prepared", attempted: 0, from: plan.from, to: plan.to, at: ticket.at,
      sourceRevision: plan.sourceRevision, trashId: newId("trash"), writes: plan.writes });
    await atomicWrite(journal(service), JSON.stringify(op));
    const receipt = await apply(service, op);
    tickets.get(service)?.delete(id);
    if (receipt.status !== "done") throw refuse("An outside edit interrupted the merge. Preview again.");
    return { path: plan.to };
  });
}
