// Wires search and the external-change watcher into the service lifecycle (B2), and the
// shell's search across notes and issues and its recent notes (wireframe features, stream C).
import type { FastifyInstance } from "fastify";
import type { FSWatcher } from "chokidar";
import { SEARCH_LIMIT_MAX, type RecentNotesView, type SearchAllView } from "@nexus/schema";
import { NexusError } from "../errors";
import { z } from "zod";
import { requireEngine } from "../review";
import { relocateFolder, relocateNote } from "../workspace/relocate";
import { readTrashUnlocked, restoreNote, trashFolder, trashNote, purgeNote, TRASH_DAYS } from "../workspace/trash";
import { listAttachments, openAttachment, previewLimit, treeTimes } from "../workspace/attachments";
import { noteHistory, restoreVersion } from "../workspace/history";
import { previewMerge, confirmMerge } from "../workspace/merge";
import type { AppState } from "../state";
import { backlinksTo } from "./backlinks";
import { IssueIndex } from "./issue-index";
import { recentNotes } from "./recent";
import { SearchIndex } from "./search";
import { startWatcher } from "./watcher";

const indexes = new WeakMap<AppState, SearchIndex>();
const issueIndexes = new WeakMap<AppState, IssueIndex>();
const watchers = new WeakMap<AppState, FSWatcher>();

export function installNotes(state: AppState): void {
  state.onOpen.push(async (service) => {
    indexes.set(state, await SearchIndex.build(service));
    issueIndexes.set(state, IssueIndex.build(service));
    if (process.env.NEXUS_NO_WATCH !== "1") watchers.set(state, await startWatcher(service, state.log));
  });
  state.onClose.push(async () => {
    indexes.get(state)?.dispose();
    indexes.delete(state);
    issueIndexes.get(state)?.dispose();
    issueIndexes.delete(state);
    await watchers.get(state)?.close();
    watchers.delete(state);
  });
}

export function searchIndexFor(state: AppState): SearchIndex {
  const index = indexes.get(state);
  if (!index || !state.service) throw new NexusError("NO_WORKSPACE", "No workspace is open.");
  return index;
}

/** `limit` from a query string: absent means `fallback`; otherwise a whole number from 1 to 20. */
export function parseLimit(raw: unknown, fallback: number): number {
  if (raw === undefined || raw === "") return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > SEARCH_LIMIT_MAX) throw new NexusError("VALIDATION", `limit must be a whole number from 1 to ${SEARCH_LIMIT_MAX}.`);
  return n;
}

export function notesRoutes(state: AppState) {
  return (app: FastifyInstance) => {
    app.post("/api/v1/notes/merge/preview", async request => {
      const b = z.strictObject({ workspaceId: z.string(), from: z.string(), to: z.string() }).safeParse(request.body);
      if (!b.success) throw new NexusError("VALIDATION", "Choose two notes.");
      return previewMerge(state.requireService(), requireEngine(state), b.data.workspaceId, b.data.from, b.data.to);
    });
    app.post("/api/v1/notes/merge/confirm", async request => {
      const b = z.strictObject({ workspaceId: z.string(), id: z.string() }).safeParse(request.body);
      if (!b.success) throw new NexusError("VALIDATION", "Confirm a merge preview.");
      return confirmMerge(state.requireService(), requireEngine(state), b.data.workspaceId, b.data.id);
    });
    app.get("/api/v1/notes/history", async request => {
      const b = z.strictObject({ path: z.string(), version: z.string().optional() }).safeParse(request.query);
      if (!b.success) throw new NexusError("VALIDATION", "Choose a note path.");
      return noteHistory(state.requireService(), b.data.path, b.data.version);
    });
    app.post("/api/v1/notes/history/restore", async request => {
      const b = z.strictObject({ path: z.string(), workspaceId: z.string(), base: z.string(), version: z.string() }).safeParse(request.body);
      if (!b.success) throw new NexusError("VALIDATION", "Select a version and compare the current note.");
      return restoreVersion(state.requireService(), requireEngine(state), b.data.workspaceId, b.data.path, b.data.base, b.data.version);
    });
    app.post("/api/v1/notes/duplicate", async (request, reply) => {
      const b = z.strictObject({ workspaceId: z.string(), path: z.string(), revision: z.string() }).safeParse(request.body);
      if (!b.success) throw new NexusError("VALIDATION", "Choose a saved note to copy.");
      return reply.code(201).send(await state.requireService().duplicateNote(b.data.workspaceId, b.data.path, b.data.revision));
    });
    app.get("/api/v1/files", async () => listAttachments(state.requireService()));
    app.get("/api/v1/notes/tree-times", async request => treeTimes(state.requireService(), (request.query as { files?: string }).files === "1"));
    app.get("/api/v1/files/content", async (request, reply) => {
      const query = z.strictObject({ path: z.string(), workspaceId: z.string(), mode: z.enum(["info", "preview", "download"]) }).safeParse(request.query);
      if (!query.success) throw new NexusError("VALIDATION", "Choose a workspace file.");
      const { path, workspaceId, mode } = query.data;
      const { handle, meta } = await openAttachment(state.requireService(), path, workspaceId);
      if (mode === "info") { await handle.close(); return meta; }
      if (mode === "preview" && meta.bytes > previewLimit(meta.extension)) {
        await handle.close(); throw new NexusError("VALIDATION", "This file is too large to preview.");
      }
      reply.header("content-disposition", "attachment").type("application/octet-stream");
      if (!meta.bytes) { await handle.close(); return reply.send(Buffer.alloc(0)); }
      return reply.send(handle.createReadStream({ start: 0, end: meta.bytes - 1, autoClose: true }));
    });
    app.get("/api/v1/trash", async () => {
      const service = state.requireService();
      return { entries: await service.exclusive(() => readTrashUnlocked(service.root)), keepDays: TRASH_DAYS };
    });
    // Delete for good, before the 30 days are up (Will, 2 December).
    app.post("/api/v1/trash/purge", async request => {
      const b = z.strictObject({ workspaceId: z.string(), id: z.string() }).safeParse(request.body);
      if (!b.success) throw new NexusError("VALIDATION", "Choose an entry from Recently deleted.");
      return purgeNote(state.requireService(), b.data.workspaceId, b.data.id);
    });
    // The archive (Will, 2 December): a note leaves the tree, search and graph, and stays until restored.
    app.get("/api/v1/archive", async () => {
      const service = state.requireService();
      return { entries: await service.exclusive(() => readTrashUnlocked(service.root, "archive")) };
    });
    app.post("/api/v1/archive", async request => {
      const b = z.strictObject({ workspaceId: z.string(), path: z.string(), revision: z.string() }).safeParse(request.body);
      if (!b.success) throw new NexusError("VALIDATION", "Choose a saved note.");
      return trashNote(state.requireService(), requireEngine(state), b.data.workspaceId, b.data.path, b.data.revision, "archive");
    });
    app.post("/api/v1/archive/restore", async request => {
      const b = z.strictObject({ workspaceId: z.string(), id: z.string() }).safeParse(request.body);
      if (!b.success) throw new NexusError("VALIDATION", "Choose an entry from the archive.");
      return restoreNote(state.requireService(), b.data.workspaceId, b.data.id, "archive");
    });
    app.post("/api/v1/trash", async request => {
      const b = z.strictObject({ workspaceId: z.string(), path: z.string(), revision: z.string() }).safeParse(request.body);
      if (!b.success) throw new NexusError("VALIDATION", "Choose a saved note.");
      return trashNote(state.requireService(), requireEngine(state), b.data.workspaceId, b.data.path, b.data.revision);
    });
    app.post("/api/v1/trash/restore", async request => {
      const b = z.strictObject({ workspaceId: z.string(), id: z.string() }).safeParse(request.body);
      if (!b.success) throw new NexusError("VALIDATION", "Choose an entry from the trash.");
      return restoreNote(state.requireService(), b.data.workspaceId, b.data.id);
    });
    app.post("/api/v1/notes/rename", async request => {
      const body = z.strictObject({ workspaceId: z.string(), path: z.string(), name: z.string().min(1).max(255).regex(/^[^/\\]+$/), revision: z.string() }).safeParse(request.body);
      if (!body.success) throw new NexusError("VALIDATION", "Enter a filename without folder separators.");
      const { workspaceId, path, name, revision } = body.data;
      const service = state.requireService();
      const parts = service.notePath(path).rel.split("/");
      parts[parts.length - 1] = /\.md$/i.test(name) ? name : name + ".md";
      return relocateNote(service, requireEngine(state), workspaceId, path, parts.join("/"), revision);
    });
    // A folder's Rename, Move folder to and Delete, from the notes tree's folder menu (DEC-140).
    // `parent` is the folder it goes in ("" for the workspace's top) and `name` its name there.
    app.post("/api/v1/folders/move", async request => {
      const body = z.strictObject({ workspaceId: z.string(), path: z.string().min(1).max(512), parent: z.string().max(512), name: z.string().trim().min(1).max(255).regex(/^[^/\\]+$/) }).safeParse(request.body);
      if (!body.success) throw new NexusError("VALIDATION", "Enter one folder name, without / or \\.");
      const { workspaceId, path, parent, name } = body.data;
      return relocateFolder(state.requireService(), requireEngine(state), workspaceId, path, parent ? parent + "/" + name : name);
    });
    app.post("/api/v1/folders/trash", async request => {
      const body = z.strictObject({ workspaceId: z.string(), path: z.string().min(1).max(512) }).safeParse(request.body);
      if (!body.success) throw new NexusError("VALIDATION", "Choose a folder.");
      return trashFolder(state.requireService(), requireEngine(state), body.data.workspaceId, body.data.path);
    });
    app.post("/api/v1/notes/move", async request => {
      const body = z.strictObject({ workspaceId: z.string(), path: z.string(), folder: z.string().max(512), revision: z.string() }).safeParse(request.body);
      if (!body.success) throw new NexusError("VALIDATION", "Choose a destination folder.");
      const { workspaceId, path, folder, revision } = body.data;
      const service = state.requireService();
      const filename = service.notePath(path).rel.split("/").pop()!;
      return relocateNote(service, requireEngine(state), workspaceId, path, folder ? folder + "/" + filename : filename, revision);
    });
    // GET /notes/{path}/backlinks in architecture 4.1, in the query form the notes API uses.
    app.get("/api/v1/notes/backlinks", async (request) => {
      const path = String((request.query as { path?: string }).path ?? "");
      if (!path) throw new NexusError("VALIDATION", "path is required");
      return { backlinks: await backlinksTo(state.requireService(), path) };
    });
    app.get("/api/v1/notes/recent", async (request): Promise<RecentNotesView> => {
      const limit = parseLimit((request.query as { limit?: string }).limit, 5);
      return { notes: await recentNotes(state.requireService(), limit) };
    });
    app.get("/api/v1/search", async (request) => {
      const q = String((request.query as { q?: string }).q ?? "").slice(0, 200);
      const index = indexes.get(state);
      if (!index || !state.service) throw new NexusError("NO_WORKSPACE", "No workspace is open.");
      return { results: index.search(q) };
    });
    // Note sections and issues in one request, each group ranked on its own (Requirement 3.2).
    // The note group is exactly what GET /search returns, cut to the limit.
    app.get("/api/v1/search/all", async (request): Promise<SearchAllView> => {
      const query = request.query as { q?: string; limit?: string };
      const q = String(query.q ?? "").slice(0, 200);
      const limit = parseLimit(query.limit, 8);
      const notes = indexes.get(state);
      const issues = issueIndexes.get(state);
      if (!notes || !issues || !state.service) throw new NexusError("NO_WORKSPACE", "No workspace is open.");
      return { notes: notes.search(q, limit), issues: issues.search(q, limit) };
    });
  };
}
