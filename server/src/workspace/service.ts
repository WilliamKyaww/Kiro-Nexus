// WorkspaceService: the only reader and writer of workspace files (DEC-005, R-C6).
import { EventEmitter } from "node:events";
import { cp, link, mkdir, readdir, readFile, realpath, stat, unlink } from "node:fs/promises";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { monotonicFactory } from "ulid";
import type { z } from "zod";
import {
  ACTIVITY_LIMIT, ActivityFile, IssuesFile, ProjectsFile, SCHEMA_VERSION, WorkspaceManifest, compareRanks, freeRankBetween,
  isRank, serialise,
  type Issue, type IssuePatch, type IssueView, type MoveLanding, type NoteLink, type NoteView, type Project,
  type ResolvedNoteLink, type StoredActivityEntry,
} from "@nexus/schema";
import { parseHeadings, resolveHeading } from "@nexus/markdown";
import { NexusError, isNodeError } from "../errors";
import { activityEntry, fieldChanges } from "../issues/activity";
import { placeInColumn, type MoveIssueInput } from "../issues/placement";
import { sameValue } from "../util/json";
import { atomicWrite, createExclusive, sha256 } from "./atomic";
import { acquireLock, releaseLock, type LockInfo } from "./lock";
import { assertInsideRealRoot, resolveNotePath, resolveWorkspacePath } from "./paths";
import { checkedNotePath, recoverRelocation } from "./relocate";
import { keepVersion } from "./history";
import { recoverMerge } from "./merge";

const ulid = monotonicFactory();
export const newId = (prefix: string) => `${prefix}_${ulid()}`;
const now = () => new Date().toISOString();

type CollectionName = "workspace" | "projects" | "issues";
/** `.nexus` data files written through `updateDataFile` (wireframe features). */
export type DataFileName = "calendar.json" | "activity.json" | "timetable.json" | "agents.json" | "agent-context.json" | "agent-schedules.json" | "agent-capabilities.json" | "skill-installs.json" | "conversation-scheduled-prompts.json" | "conversation-artifacts.json" | "sample.json";
const collectionFiles: Record<CollectionName, string> = {
  workspace: "workspace.json",
  projects: "projects.json",
  issues: "issues.json",
};

export interface ChangeEvent {
  type: "file.changed";
  path: string;
  source: "nexus" | "external";
  revision: string | null;
}

export interface OpenOptions {
  lock: LockInfo;
  /** Called once with the previous holder when a stale lock is taken over. */
  onLockTakeover?: (previous: LockInfo) => void;
}

export class WorkspaceService {
  readonly events = new EventEmitter();
  private queue: Promise<unknown> = Promise.resolve();
  private diskHash: Partial<Record<CollectionName, string>> = {};
  /** Last note hash Nexus wrote or reported, so watcher echoes of our own writes are ignored. */
  private readonly knownNoteHash = new Map<string, string>();
  private closed = false;
  /**
   * Lets go of the watch on a folder while Nexus moves or deletes it, as Windows refuses to rename
   * a folder while a handle is open inside it (DEC-140). Answers a function that watches the place
   * again. The watcher sets it; without a watcher there is nothing to let go of.
   */
  releaseWatch: (rel: string) => () => void = () => () => {};

  private constructor(
    readonly root: string,
    private readonly lock: LockInfo,
    public manifest: WorkspaceManifest,
    private projects: ProjectsFile,
    private issues: IssuesFile,
  ) {}

  /** Open (initialising if needed) and take the single-writer lock. */
  static async open(rootInput: string, options: OpenOptions): Promise<WorkspaceService> {
    const root = resolve(rootInput);
    const info = await stat(root).catch(() => null);
    if (!info?.isDirectory()) throw new NexusError("NOT_FOUND", `Workspace folder not found: ${root}`);
    const dataDir = join(root, ".nexus");
    await mkdir(dataDir, { recursive: true });
    const { takenOverFrom } = await acquireLock(root, options.lock);
    if (takenOverFrom) options.onLockTakeover?.(takenOverFrom);
    try {
      const hashes: Partial<Record<CollectionName, string>> = {};
      const load = async <T>(name: CollectionName, schema: z.ZodType<T>, initial: () => T): Promise<T> => {
        const file = join(dataDir, collectionFiles[name]);
        let raw: Buffer;
        try {
          raw = await readFile(file);
        } catch (e) {
          if (!isNodeError(e) || e.code !== "ENOENT") throw e;
          const bytes = serialise(schema, initial());
          await createExclusive(file, bytes);
          hashes[name] = sha256(bytes);
          return schema.parse(JSON.parse(bytes));
        }
        hashes[name] = sha256(raw);
        return parseCollection(name, schema, raw.toString("utf8"));
      };
      const manifest = await load("workspace", WorkspaceManifest, () => ({
        schemaVersion: SCHEMA_VERSION,
        workspaceId: newId("wsp"),
        name: basename(root) || "Workspace",
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
        createdAt: now(),
      }));
      const projects = await load("projects", ProjectsFile, () => ({ schemaVersion: SCHEMA_VERSION, projects: [] }));
      const issues = await load("issues", IssuesFile, () => ({ schemaVersion: SCHEMA_VERSION, issues: [] }));
      const service = new WorkspaceService(root, options.lock, manifest, projects, issues);
      await recoverRelocation(root);
      service.diskHash = hashes;
      await recoverMerge(service);
      return service;
    } catch (e) {
      await releaseLock(root, options.lock.instanceId);
      throw e;
    }
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    await this.queue.catch(() => undefined);
    await releaseLock(this.root, this.lock.instanceId);
  }

  /** Serialise mutations so read-modify-write sequences never interleave. */
  exclusive<T>(fn: () => Promise<T>): Promise<T> {
    if (this.closed) return Promise.reject(new NexusError("NO_WORKSPACE", "The workspace is closed."));
    const run = this.queue.then(fn, fn);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private emit(event: ChangeEvent): void {
    this.events.emit("change", event);
  }

  // ---------------- Notes ----------------

  notePath(rel: string) {
    return resolveNotePath(this.root, rel);
  }

  async listNoteTree(requireComplete = false) {
    const out: string[] = [];
    const folders: string[] = [];
    const walk = async (dir: string, depth: number) => {
      if (out.length > 10_000) {
        if (requireComplete) throw new NexusError("CONFLICT", "The workspace exceeds the note listing limit.");
        return;
      }
      const entries = await readdir(dir, { withFileTypes: true }).catch(error => { if (requireComplete) throw error; return []; });
      for (const entry of entries) {
        if (entry.name.startsWith(".") || entry.name.toLowerCase() === "node_modules") continue;
        const abs = join(dir, entry.name);
        if (requireComplete && entry.isDirectory() && depth >= 12) throw new NexusError("CONFLICT", "The workspace exceeds the note folder depth limit.");
        if (entry.isDirectory() && depth < 12) {
          folders.push(relative(this.root, abs).split(sep).join("/"));
          await walk(abs, depth + 1);
        }
        else if (entry.isFile() && entry.name.toLowerCase().endsWith(".md")) out.push(relative(this.root, abs).split(sep).join("/"));
      }
    };
    await walk(this.root, 0);
    const byName = (a: string, b: string) => a.localeCompare(b, "en-GB");
    return { notes: out.sort(byName), folders: folders.sort(byName) };
  }

  async listNotes(): Promise<string[]> {
    return (await this.listNoteTree()).notes;
  }

  async createFolder(workspaceId: string, parent: string, name: string) {
    return this.exclusive(async () => {
      if (this.manifest.workspaceId !== workspaceId) throw new NexusError("CONFLICT", "The workspace changed. Open the folder form again.");
      if (/[/\\]/.test(name)) throw new NexusError("BAD_PATH", "Enter one folder name.");
      const { abs, rel } = resolveWorkspacePath(this.root, parent ? parent + "/" + name : name);
      const parts = rel.split("/");
      if (parts.length > 12 || parts.some(p => p.toLowerCase() === "node_modules")) throw new NexusError("BAD_PATH", "Choose a folder inside the visible note tree.");
      try {
        const realRoot = await realpath(this.root);
        const actual = await realpath(dirname(abs));
        if (relative(join(realRoot, ...parts.slice(0, -1)), actual) !== "") throw new NexusError("BAD_PATH", "Choose a folder inside the workspace without a filesystem link.");
        await mkdir(abs);
      } catch (error) {
        if (error instanceof NexusError) throw error;
        if (isNodeError(error) && error.code === "EEXIST") throw new NexusError("EXISTS", "An item already has that name in this folder.");
        if (isNodeError(error) && ["ENOENT", "ENOTDIR"].includes(error.code ?? "")) throw new NexusError("NOT_FOUND", "The parent folder no longer exists.");
        throw new NexusError("WRITE_FAILED", "Could not create the folder. Check that the workspace is writable.");
      }
      this.events.emit("folders.changed");
      return { path: rel };
    });
  }

  /** Raw bytes as text plus revision, or null if the note does not exist. */
  async readNoteRaw(rel: string): Promise<{ rel: string; content: string; revision: string } | null> {
    const { rel: norm, abs } = this.notePath(rel);
    try {
      if (relative(join(await realpath(this.root), norm), await realpath(abs)) !== "") {
        throw new NexusError("BAD_PATH", "Only notes inside the workspace can be read.");
      }
      const bytes = await readFile(abs);
      return { rel: norm, content: bytes.toString("utf8"), revision: sha256(bytes) };
    } catch (e) {
      if (isNodeError(e) && (e.code === "ENOENT" || e.code === "EISDIR")) return null;
      throw e;
    }
  }

  /**
   * Every note's path and last modification time (wireframe features, Requirement 2). A note
   * that disappears between the listing and its stat is left out.
   */
  async listNoteTimes(): Promise<Array<{ path: string; modifiedAt: string }>> {
    const out: Array<{ path: string; modifiedAt: string }> = [];
    for (const path of await this.listNotes()) {
      const info = await stat(this.notePath(path).abs).catch(() => null);
      if (info?.isFile()) out.push({ path, modifiedAt: info.mtime.toISOString() });
    }
    return out;
  }

  /**
   * Every note's path and creation time: its file's birth time, or its modification time where
   * the file system keeps none (the graph's Animate, after Obsidian's time-lapse).
   */
  async listNoteCreated(): Promise<Array<{ path: string; createdAt: string }>> {
    const out: Array<{ path: string; createdAt: string }> = [];
    for (const path of await this.listNotes()) {
      const info = await stat(this.notePath(path).abs).catch(() => null);
      if (info?.isFile()) out.push({ path, createdAt: (info.birthtimeMs > 0 ? info.birthtime : info.mtime).toISOString() });
    }
    return out;
  }

  async readNote(rel: string): Promise<NoteView> {
    const raw = await this.readNoteRaw(rel);
    if (!raw) throw new NexusError("NOT_FOUND", `Note not found: ${rel}`);
    const headings = parseHeadings(raw.content);
    const info = await stat(this.notePath(raw.rel).abs).catch(() => null);
    return {
      path: raw.rel,
      content: raw.content,
      revision: raw.revision,
      modifiedAt: (info?.mtime ?? new Date()).toISOString(),
      headings,
      linkedIssues: this.issues.issues
        .filter((i) => i.noteLinks.some((l) => l.notePath === raw.rel))
        .flatMap((i) => i.noteLinks.filter((l) => l.notePath === raw.rel).map((l) => {
          const resolved = resolveHeading(headings, l.headingSlug, l.headingText);
          return { key: i.key, title: i.title, status: i.status, headingSlug: resolved.slug ?? l.headingSlug, headingText: l.headingText, linkStatus: resolved.status };
        })),
    };
  }

  async createNote(rel: string, content: string, guard?: () => Promise<void>): Promise<NoteView> {
    return this.exclusive(() => this.createNoteUnlocked(rel, content, guard));
  }

  /** Create a new note while the caller holds the workspace lock. */
  async createNoteUnlocked(rel: string, content: string, guard?: () => Promise<void>): Promise<NoteView> {
    const { rel: norm, abs } = this.notePath(rel);
    await assertInsideRealRoot(this.root, abs);
    await guard?.();
    try {
      await createExclusive(abs, content);
    } catch (e) {
      if (isNodeError(e) && e.code === "EEXIST") throw new NexusError("EXISTS", `A note already exists at ${norm}`);
      throw e;
    }
    const revision = sha256(content);
    this.knownNoteHash.set(norm, revision);
    this.emit({ type: "file.changed", path: norm, source: "nexus", revision });
    return this.readNote(norm);
  }

  async duplicateNote(workspaceId: string, path: string, revision: string) {
    return this.exclusive(async () => {
      if (workspaceId !== this.manifest.workspaceId) throw new NexusError("CONFLICT", "The workspace changed.");
      const source = await checkedNotePath(this.root, path);
      if (relative(source.abs, await realpath(source.abs)) !== "") throw new NexusError("BAD_PATH", "Choose an ordinary workspace note.");
      const bytes = await readFile(source.abs);
      if (sha256(bytes) !== revision) throw new NexusError("REVISION_MISMATCH", "The saved note changed. Reopen it before copying.");
      const temp = join(dirname(source.abs), "." + newId("copy") + ".tmp");
      try {
        await createExclusive(temp, bytes);
        for (let n = 1; n <= 10000; n++) {
          const target = this.notePath(source.rel.slice(0, -3) + " " + n + ".md");
          try { await link(temp, target.abs); } catch (error) {
            if (isNodeError(error) && error.code === "EEXIST") continue;
            throw error;
          }
          this.knownNoteHash.set(target.rel, revision);
          this.emit({ type: "file.changed", path: target.rel, source: "nexus", revision });
          return { path: target.rel };
        }
        throw new NexusError("EXISTS", "No numbered copy name is available.");
      } finally { await unlink(temp).catch(e => { if (!isNodeError(e) || e.code !== "ENOENT") throw e; }); }
    });
  }

  /**
   * Save a note if, and only if, the file on disk still has `baseRevision`.
   * A stale save writes nothing and returns the current content (PRD-023).
   */
  async saveNote(rel: string, content: string, baseRevision: string, opts: { autosave?: boolean } = {}): Promise<NoteView> {
    return this.exclusive(async () => {
      const current = await this.readNoteRaw(rel);
      if (!current) throw new NexusError("NOT_FOUND", `Note not found: ${rel}`);
      if (current.revision !== baseRevision) {
        throw new NexusError("REVISION_MISMATCH", "This note changed since you opened it.", {
          current: { content: current.content, revision: current.revision },
        });
      }
      const bytes = preserveLineEndings(current.content, content);
      if (sha256(bytes) !== current.revision) {
        const before = await readFile(this.notePath(current.rel).abs);
        if (sha256(before) !== current.revision) throw new NexusError("CONFLICT", "The note changed during saving. Compare and try again.");
        await keepVersion(this, current.rel, before, "save", opts.autosave ? { minGapMs: 5 * 60_000 } : {});
      }
      await this.writeNoteUnlocked(current.rel, bytes);
      return this.readNote(current.rel);
    });
  }

  /** Write note bytes. Callers must hold `exclusive` and have validated the base revision. */
  async writeNoteUnlocked(rel: string, content: string | Uint8Array): Promise<string> {
    const { rel: norm, abs } = this.notePath(rel);
    await assertInsideRealRoot(this.root, abs);
    try {
      await atomicWrite(abs, content);
    } catch (e) {
      throw new NexusError("WRITE_FAILED", `Could not save ${norm}: ${(e as Error).message}`);
    }
    const revision = sha256(content);
    this.knownNoteHash.set(norm, revision);
    this.emit({ type: "file.changed", path: norm, source: "nexus", revision });
    return revision;
  }

  /**
   * Called by the watcher. Publishes the change only when the bytes differ from
   * what Nexus last wrote or reported (PRD-023). A missing file reports revision null.
   */
  async externalNoteChanged(rel: string): Promise<boolean> {
    let norm: string;
    try { norm = this.notePath(rel).rel; } catch { return false; }
    const raw = await this.readNoteRaw(norm).catch(() => null);
    if (!raw) {
      this.knownNoteHash.delete(norm);
      this.emit({ type: "file.changed", path: norm, source: "external", revision: null });
      return true;
    }
    if (this.knownNoteHash.get(norm) === raw.revision) return false;
    this.knownNoteHash.set(norm, raw.revision);
    this.emit({ type: "file.changed", path: norm, source: "external", revision: raw.revision });
    return true;
  }

  /** Reload a JSON collection edited outside Nexus, if it is valid. Invalid files are left alone and never overwritten. */
  async externalCollectionChanged(name: CollectionName): Promise<boolean> {
    return this.exclusive(async () => {
      const bytes = await readFile(this.collectionPath(name)).catch(() => null);
      if (!bytes || sha256(bytes) === this.diskHash[name]) return false;
      try {
        this.reloadCollection(name, bytes);
      } catch {
        this.events.emit("warning", `${collectionFiles[name]} changed on disk but is not valid; Nexus kept its last good copy and will not overwrite the file.`);
        return false;
      }
      this.emit({ type: "file.changed", path: `.nexus/${collectionFiles[name]}`, source: "external", revision: this.diskHash[name] ?? null });
      return true;
    });
  }

  // ---------------- Collections ----------------

  collectionPath(name: CollectionName): string {
    return join(this.root, ".nexus", collectionFiles[name]);
  }

  /**
   * Write a JSON collection atomically after checking that nobody changed it
   * on disk since we last read or wrote it. A changed file is reloaded and the
   * write is refused, protecting the newer data.
   */
  async writeCollectionUnlocked<T>(name: CollectionName, schema: z.ZodType<T>, value: unknown): Promise<T> {
    const file = this.collectionPath(name);
    const onDisk = await readFile(file).catch(() => null);
    if (onDisk && this.diskHash[name] && sha256(onDisk) !== this.diskHash[name]) {
      this.reloadCollection(name, onDisk);
      throw new NexusError("REVISION_MISMATCH", `${collectionFiles[name]} changed on disk outside Nexus. Nexus reloaded it; please retry.`);
    }
    const bytes = serialise(schema, value);
    try {
      if (onDisk) await atomicWrite(file + ".bak", onDisk);
      await atomicWrite(file, bytes);
    } catch (e) {
      throw new NexusError("WRITE_FAILED", `Could not write ${collectionFiles[name]}: ${(e as Error).message}`);
    }
    this.diskHash[name] = sha256(bytes);
    const parsed = schema.parse(JSON.parse(bytes));
    if (name === "projects") this.projects = parsed as ProjectsFile;
    if (name === "issues") this.issues = parsed as IssuesFile;
    if (name === "workspace") this.manifest = parsed as WorkspaceManifest;
    this.emit({ type: "file.changed", path: `.nexus/${collectionFiles[name]}`, source: "nexus", revision: this.diskHash[name] ?? null });
    return parsed;
  }

  private reloadCollection(name: CollectionName, bytes: Buffer): void {
    const text = bytes.toString("utf8");
    if (name === "projects") this.projects = parseCollection(name, ProjectsFile, text);
    if (name === "issues") this.issues = parseCollection(name, IssuesFile, text);
    if (name === "workspace") this.manifest = parseCollection(name, WorkspaceManifest, text);
    this.diskHash[name] = sha256(bytes);
  }

  /** Merge recovery has already compared the exact bytes under the writer. */
  async replaceIssuesUnlocked(text: string): Promise<void> {
    const bytes = Buffer.from(text);
    IssuesFile.parse(JSON.parse(text));
    await atomicWrite(this.collectionPath("issues"), bytes);
    this.reloadCollection("issues", bytes);
    this.emit({ type: "file.changed", path: ".nexus/issues.json", source: "nexus", revision: sha256(bytes) });
  }

  issuesSnapshot(): IssuesFile {
    return structuredClone(this.issues);
  }

  collectionHash(name: CollectionName): string | undefined {
    return this.diskHash[name];
  }

  /** Current bytes of a collection file, read from disk (not the cache). */
  async readCollectionBytes(name: CollectionName): Promise<Buffer> {
    return readFile(this.collectionPath(name));
  }

  // ---------------- Conversations (Ask history; the only thing an Ask run writes) ----------------

  conversationsDir(): string {
    return join(this.root, ".nexus", "conversations");
  }

  async writeConversation(id: string, bytes: string): Promise<void> {
    if (!/^cnv_[0-9A-HJKMNP-TV-Z]{26}$/.test(id)) throw new NexusError("VALIDATION", "Invalid conversation ID.");
    await this.exclusive(async () => {
      try {
        await atomicWrite(join(this.conversationsDir(), `${id}.json`), bytes);
      } catch (e) {
        throw new NexusError("WRITE_FAILED", `Could not save the conversation: ${(e as Error).message}`);
      }
    });
  }

  async deleteConversation(id: string): Promise<void> {
    if (!/^cnv_[0-9A-HJKMNP-TV-Z]{26}$/.test(id)) throw new NexusError("VALIDATION", "Invalid conversation ID.");
    await this.exclusive(async () => {
      await unlink(join(this.conversationsDir(), `${id}.json`)).catch((e) => {
        if (!(isNodeError(e) && e.code === "ENOENT")) throw new NexusError("WRITE_FAILED", `Could not delete the conversation: ${(e as Error).message}`);
      });
    });
  }

  async readConversation(id: string): Promise<string | null> {
    if (!/^cnv_[0-9A-HJKMNP-TV-Z]{26}$/.test(id)) return null;
    return readFile(join(this.conversationsDir(), `${id}.json`), "utf8").catch(() => null);
  }

  async listConversationIds(requireReadable = false): Promise<string[]> {
    const names = await readdir(this.conversationsDir()).catch(error => {
      if (requireReadable && !(isNodeError(error) && error.code === "ENOENT")) throw error;
      return [] as string[];
    });
    return names.filter((n) => /^cnv_[0-9A-HJKMNP-TV-Z]{26}\.json$/.test(n)).map((n) => n.slice(0, -5));
  }

  // ---------------- Reminder data (B4) ----------------

  /**
   * `.nexus/reminders.json` (settings, user data), `.nexus/calendar.json` (events) or
   * `.nexus/activity.json` (the issue activity log, which is not a source of truth).
   */
  async readDataFile(name: "reminders.json" | DataFileName, requireReadable = false): Promise<string | null> {
    return readFile(join(this.root, ".nexus", name), "utf8").catch(error => {
      if (requireReadable && !(isNodeError(error) && error.code === "ENOENT")) throw error;
      return null;
    });
  }

  /**
   * Write `calendar.json` or `activity.json` atomically and report the change. The caller holds
   * `exclusive` (wireframe features, design "Shared seams").
   */
  async writeDataFileUnlocked(name: DataFileName, bytes: string): Promise<void> {
    try {
      await atomicWrite(join(this.root, ".nexus", name), bytes);
    } catch (e) {
      throw new NexusError("WRITE_FAILED", `Could not write ${name}: ${(e as Error).message}`);
    }
    this.emit({ type: "file.changed", path: `.nexus/${name}`, source: "nexus", revision: sha256(bytes) });
  }

  /**
   * Read, transform and write `calendar.json` or `activity.json` as one step under `exclusive`.
   * `update` receives the current text (null when the file does not exist) and returns the new
   * text, or null to write nothing. It may throw to refuse the write. Returns what it wrote.
   */
  async updateDataFile(name: DataFileName, update: (current: string | null) => string | null | Promise<string | null>): Promise<string | null> {
    return this.exclusive(async () => {
      const current = await readFile(join(this.root, ".nexus", name), "utf8").catch((e) => {
        if (isNodeError(e) && e.code === "ENOENT") return null;
        throw new NexusError("INVALID_DATA", `Nexus could not read .nexus/${name} (${isNodeError(e) && e.code ? e.code : "read error"}).`, { file: `.nexus/${name}` });
      });
      const next = await update(current);
      if (next !== null) await this.writeDataFileUnlocked(name, next);
      return next;
    });
  }

  /** Remove a data file the caller no longer needs (the sample's list, DEC-145). Holds `exclusive`. */
  async deleteDataFileUnlocked(name: "sample.json"): Promise<void> {
    await unlink(join(this.root, ".nexus", name)).catch((e) => {
      if (!(isNodeError(e) && e.code === "ENOENT")) throw new NexusError("WRITE_FAILED", `Could not remove ${name}: ${(e as Error).message}`);
    });
    this.emit({ type: "file.changed", path: `.nexus/${name}`, source: "nexus", revision: null });
  }

  async writeDataFile(name: "reminders.json", bytes: string): Promise<void> {
    await this.exclusive(async () => {
      try {
        await atomicWrite(join(this.root, ".nexus", name), bytes);
      } catch (e) {
        throw new NexusError("WRITE_FAILED", `Could not write ${name}: ${(e as Error).message}`);
      }
      this.emit({ type: "file.changed", path: `.nexus/${name}`, source: "nexus", revision: sha256(bytes) });
    });
  }

  /**
   * `.nexus/state/<name>`: the delivery log and the scheduler's last tick (not user data).
   * Null only when the file does not exist. Any other read error is reported, never taken for a
   * first use, because a fresh delivery log could repeat reminders (R5-5).
   */
  async readStateFile(name: "deliveries.json" | "scheduler.json"): Promise<string | null> {
    try {
      return await readFile(join(this.root, ".nexus", "state", name), "utf8");
    } catch (e) {
      if (isNodeError(e) && e.code === "ENOENT") return null;
      throw new NexusError("INVALID_DATA", `Nexus could not read .nexus/state/${name} (${isNodeError(e) && e.code ? e.code : "read error"}).`, { file: `.nexus/state/${name}` });
    }
  }

  /**
   * Keeps a copy of a damaged state file beside it, as `<name>.damaged-<instant>.json`, before
   * it is replaced (R5-5). Creates the copy exclusively, so an earlier copy is never overwritten.
   * Returns the copy's workspace-relative path.
   */
  async keepDamagedStateFile(name: "deliveries.json", at: Date): Promise<string> {
    return this.exclusive(async () => {
      const dir = join(this.root, ".nexus", "state");
      const bytes = await readFile(join(dir, name)).catch((e) => {
        throw new NexusError("WRITE_FAILED", `Nexus could not copy .nexus/state/${name} (${isNodeError(e) && e.code ? e.code : "read error"}), so it left it as it is.`);
      });
      const stamp = at.toISOString().replace(/\.\d{3}Z$/, "Z").replace(/:/g, "-");
      for (let n = 1; n <= 20; n++) {
        const copy = `${name.replace(/\.json$/, "")}.damaged-${stamp}${n > 1 ? `-${n}` : ""}.json`;
        try {
          await createExclusive(join(dir, copy), bytes);
          return `.nexus/state/${copy}`;
        } catch (e) {
          if (!isNodeError(e) || e.code !== "EEXIST") throw new NexusError("WRITE_FAILED", `Nexus could not keep a copy of .nexus/state/${name}, so it left it as it is.`);
        }
      }
      throw new NexusError("WRITE_FAILED", `Nexus could not keep a copy of .nexus/state/${name}, so it left it as it is.`);
    });
  }

  async writeStateFile(name: "deliveries.json" | "scheduler.json", bytes: string): Promise<void> {
    await this.exclusive(async () => {
      try {
        await atomicWrite(join(this.root, ".nexus", "state", name), bytes);
      } catch (e) {
        throw new NexusError("WRITE_FAILED", `Could not write the reminder state: ${(e as Error).message}`);
      }
    });
  }

  // ---------------- Review journal ----------------

  journalDir(): string {
    return join(this.root, ".nexus", "reviews");
  }

  /** Persist a review journal record. Callers must hold `exclusive`. */
  async writeJournalUnlocked(runId: string, bytes: string): Promise<void> {
    if (!/^run_[0-9A-HJKMNP-TV-Z]{26}$/.test(runId)) throw new NexusError("VALIDATION", "Invalid run ID.");
    try {
      await atomicWrite(join(this.journalDir(), `${runId}.json`), bytes);
    } catch (e) {
      throw new NexusError("WRITE_FAILED", `Could not write the review journal: ${(e as Error).message}`);
    }
  }

  // ---------------- Projects and issues ----------------

  listProjects(): Project[] {
    return structuredClone(this.projects.projects);
  }

  async createProject(key: string, name: string): Promise<Project> {
    return this.exclusive(async () => {
      if (this.projects.projects.some((p) => p.key === key)) throw new NexusError("EXISTS", `Project key ${key} is already used.`);
      const t = now();
      const project: Project = { id: newId("prj"), key, name, nextIssueNumber: 1, createdAt: t, updatedAt: t, revision: 1 };
      await this.writeCollectionUnlocked("projects", ProjectsFile, { ...this.projects, projects: [...this.projects.projects, project] });
      return project;
    });
  }

  async renameProject(id: string, name: string, baseName: string): Promise<Project> {
    return this.exclusive(async () => {
      const current = this.projects.projects.find((project) => project.id === id);
      if (!current) throw new NexusError("NOT_FOUND", "Project not found.");
      if (current.name === name) return current;
      if (current.name !== baseName) throw new NexusError("REVISION_MISMATCH", "The project was renamed elsewhere. Reopen the form to use the latest name.");
      const updated = { ...current, name, updatedAt: now(), revision: current.revision + 1 };
      const projects = this.projects.projects.map((project) => project.id === id ? updated : project);
      await this.writeCollectionUnlocked("projects", ProjectsFile, { ...this.projects, projects });
      return updated;
    });
  }

  /**
   * Archive or restore a board (DEC-052). An archived board keeps its issues; it is only out of
   * the way. The revision is the one the user saw, so a change made elsewhere is not overwritten.
   */
  async setProjectArchived(id: string, archived: boolean, baseRevision: number): Promise<Project> {
    return this.exclusive(async () => {
      const current = this.projects.projects.find((project) => project.id === id);
      if (!current) throw new NexusError("NOT_FOUND", "Project not found.");
      if (!!current.archivedAt === archived) return current;
      if (current.revision !== baseRevision) throw new NexusError("REVISION_MISMATCH", "The board changed elsewhere. Reopen it to see the latest version.");
      const t = now();
      const { archivedAt: _was, ...rest } = current;
      const updated: Project = { ...rest, ...(archived ? { archivedAt: t } : {}), updatedAt: t, revision: current.revision + 1 };
      const projects = this.projects.projects.map((project) => project.id === id ? updated : project);
      await this.writeCollectionUnlocked("projects", ProjectsFile, { ...this.projects, projects });
      return updated;
    });
  }

  /**
   * Delete a board and its issues (DEC-052). The caller has checked that no change on its issues
   * awaits review. The issues go first: a crash between the two writes leaves an empty board,
   * never issues whose board is gone.
   */
  async deleteProject(id: string, baseRevision: number, confirmKey: string): Promise<{ key: string; issues: number }> {
    return this.exclusive(async () => {
      const current = this.projects.projects.find((project) => project.id === id);
      if (!current) throw new NexusError("NOT_FOUND", "Project not found.");
      if (confirmKey !== current.key) throw new NexusError("VALIDATION", `Type ${current.key} to delete this board.`);
      if (current.revision !== baseRevision) throw new NexusError("REVISION_MISMATCH", "The board changed elsewhere. Reopen it to see the latest version.");
      const removed = this.issues.issues.filter((issue) => issue.projectId === id).length;
      if (removed) await this.writeCollectionUnlocked("issues", IssuesFile, { ...this.issues, issues: this.issues.issues.filter((issue) => issue.projectId !== id) });
      await this.writeCollectionUnlocked("projects", ProjectsFile, { ...this.projects, projects: this.projects.projects.filter((project) => project.id !== id) });
      return { key: current.key, issues: removed };
    });
  }

  /**
   * Advance each project's counter past the given issues' numbers (a proposal's new issues),
   * so that no later issue can be given one of their keys. Callers must hold `exclusive`.
   */
  async reserveIssueNumbersUnlocked(issues: Issue[]): Promise<void> {
    const t = now();
    let changed = false;
    const projects = this.projects.projects.map((p) => {
      const numbers = issues.filter((i) => i.projectId === p.id).map((i) => Number(i.key.split("-")[1]));
      const next = Math.max(p.nextIssueNumber, ...numbers.map((n) => n + 1));
      if (next === p.nextIssueNumber) return p;
      changed = true;
      return { ...p, nextIssueNumber: next, updatedAt: t, revision: p.revision + 1 };
    });
    if (changed) await this.writeCollectionUnlocked("projects", ProjectsFile, { ...this.projects, projects });
  }

  listIssues(projectId?: string): Issue[] {
    return structuredClone(this.issues.issues.filter((i) => !projectId || i.projectId === projectId));
  }

  async getIssue(key: string): Promise<IssueView> {
    const issue = this.issues.issues.find((i) => i.key === key || i.id === key);
    if (!issue) throw new NexusError("NOT_FOUND", `Issue not found: ${key}`);
    return this.viewIssue(issue);
  }

  private async viewIssue(issue: Issue): Promise<IssueView> {
    const project = this.projects.projects.find((p) => p.id === issue.projectId);
    const links: ResolvedNoteLink[] = [];
    for (const link of issue.noteLinks) links.push(await this.resolveLink(link));
    return { ...structuredClone(issue), projectKey: project?.key ?? "?", links };
  }

  async resolveLink(link: NoteLink): Promise<ResolvedNoteLink> {
    let raw: Awaited<ReturnType<WorkspaceService["readNoteRaw"]>> = null;
    try {
      raw = await this.readNoteRaw(link.notePath);
    } catch {
      raw = null;
    }
    if (!raw) return { ...link, status: "note-missing", resolvedSlug: null };
    const resolved = resolveHeading(parseHeadings(raw.content), link.headingSlug, link.headingText);
    return { ...link, status: resolved.status, resolvedSlug: resolved.slug };
  }

  /**
   * Create an issue at the end of its column (wireframe features, Requirement 9). It keeps the
   * numbered rank of older versions ("00000002") whenever that already sorts last, and otherwise
   * gets a rank after the column's last card. The manual route records it in the activity log.
   */
  async createIssue(input: {
    projectId: string; title: string; description?: string; status?: Issue["status"]; priority?: Issue["priority"];
    assignee?: string | null; due?: Issue["due"]; labels?: string[]; checklist?: Issue["checklist"]; noteLinks?: NoteLink[];
  }): Promise<IssueView> {
    return this.exclusive(async () => {
      const project = this.projects.projects.find((p) => p.id === input.projectId);
      if (!project) throw new NexusError("NOT_FOUND", "Project not found.");
      for (const link of input.noteLinks ?? []) this.notePath(link.notePath);
      // Derive the next number from both the counter and existing keys, so a
      // crash between the two file writes can never reuse a key.
      const used = this.issues.issues.filter((i) => i.projectId === project.id).map((i) => Number(i.key.split("-")[1]));
      const n = Math.max(project.nextIssueNumber, ...used.map((u) => u + 1), 1);
      const status = input.status ?? "todo";
      const t = now();
      const issue: Issue = {
        id: newId("iss"), key: `${project.key}-${n}`, projectId: project.id, title: input.title,
        description: input.description ?? "", status, priority: input.priority ?? "medium",
        ...(input.assignee ? { assignee: input.assignee } : {}),
        due: input.due ?? null, rank: this.endOfColumnRank(project.id, status, String(n).padStart(8, "0")), noteLinks: input.noteLinks ?? [],
        ...(input.labels?.length ? { labels: input.labels } : {}), ...(input.checklist?.length ? { checklist: input.checklist } : {}),
        createdAt: t, updatedAt: t, revision: 1,
      };
      await this.writeCollectionUnlocked("issues", IssuesFile, { ...this.issues, issues: [...this.issues.issues, issue] });
      const projects = this.projects.projects.map((p) => (p.id === project.id ? { ...p, nextIssueNumber: n + 1, updatedAt: t, revision: p.revision + 1 } : p));
      await this.writeCollectionUnlocked("projects", ProjectsFile, { ...this.projects, projects });
      await this.recordActivityUnlocked([activityEntry(issue, t, { action: "created" }, newId("act"))]);
      return this.viewIssue(issue);
    });
  }

  /**
   * Delete an issue (Will, 2 December) against the revision the user saw. Its key is never given
   * to another issue: the project's counter has already moved past it. The activity log keeps its
   * history, and links to it read as missing. The route refuses while a change to it awaits review.
   */
  async deleteIssue(key: string, baseRevision: number): Promise<{ key: string }> {
    return this.exclusive(async () => {
      const issue = this.issues.issues.find((i) => i.key === key);
      if (!issue) throw new NexusError("NOT_FOUND", `${key} is not in this workspace.`);
      if (issue.revision !== baseRevision) throw new NexusError("REVISION_MISMATCH", `${key} changed since you opened it. Look again before deleting it.`);
      await this.writeCollectionUnlocked("issues", IssuesFile, { ...this.issues, issues: this.issues.issues.filter((i) => i.id !== issue.id) });
      return { key };
    });
  }

  /** A rank after the last card of a column: `numbered` when it already sorts last and is free. */
  private endOfColumnRank(projectId: string, status: Issue["status"], numbered: string): string {
    const inProject = this.issues.issues.filter((i) => i.projectId === projectId);
    const ranks = inProject.map((i) => i.rank);
    const last = inProject.filter((i) => i.status === status).map((i) => i.rank).sort(compareRanks).at(-1);
    // Free in the whole project, also when the column is empty (R7-10).
    if (!ranks.includes(numbered) && (last === undefined || compareRanks(numbered, last) > 0)) return numbered;
    const lastValid = inProject.filter((i) => i.status === status && isRank(i.rank)).map((i) => i.rank).sort(compareRanks).at(-1);
    return freeRankBetween(lastValid, undefined, ranks);
  }

  /**
   * Move an issue within its column or to another one (wireframe features, Requirement 8).
   * `above` and `below` are the cards it lands between in the target column, as the board saw
   * them. Only the issue's `rank` and `status` change. A stale `baseRevision` is refused, with
   * the current issue. When the neighbours have moved meanwhile, the card goes directly after
   * `above` if that is still in the column, otherwise directly before `below`, otherwise at the
   * column's end; `landed` says where it went.
   */
  async moveIssue(key: string, move: MoveIssueInput): Promise<IssueView & { landed: MoveLanding }> {
    return this.exclusive(async () => {
      const current = this.issues.issues.find((i) => i.key === key || i.id === key);
      if (!current) throw new NexusError("NOT_FOUND", `Issue not found: ${key}`);
      if (current.revision !== move.baseRevision) {
        throw new NexusError("REVISION_MISMATCH", "This issue changed since the board loaded.", { current: await this.viewIssue(current) });
      }
      const others = this.issues.issues.filter((i) => i.projectId === current.projectId && i.id !== current.id);
      const place = placeInColumn(others.filter((i) => i.status === move.status), current, move.above, move.below, others.map((i) => i.rank));
      if (place.rank === current.rank && move.status === current.status) return { ...(await this.viewIssue(current)), landed: place.landed };
      const t = now();
      const next: Issue = { ...current, status: move.status, rank: place.rank, updatedAt: t, revision: current.revision + 1 };
      await this.writeCollectionUnlocked("issues", IssuesFile, {
        ...this.issues,
        issues: this.issues.issues.map((i) => (i.id === current.id ? next : i)),
      });
      await this.recordActivityUnlocked([activityEntry(next, t, { action: "moved", field: "status", from: current.status, to: move.status }, newId("act"))]);
      return { ...(await this.viewIssue(next)), landed: place.landed };
    });
  }

  /**
   * Append manual changes to `.nexus/activity.json`, keeping the newest ACTIVITY_LIMIT. Callers
   * hold `exclusive` and have already written the change. The log is not a source of truth: a
   * failure here is reported as a warning and never fails or undoes the change, and a log that
   * cannot be read or is not valid is left as it is (Requirement 11.3).
   */
  private async recordActivityUnlocked(entries: StoredActivityEntry[]): Promise<void> {
    if (entries.length === 0) return;
    const warn = (why: string) => this.events.emit("warning", `${why} The change itself was saved.`);
    try {
      let text: string | null = null;
      try {
        text = await readFile(join(this.root, ".nexus", "activity.json"), "utf8");
      } catch (e) {
        if (!isNodeError(e) || e.code !== "ENOENT") {
          warn(`Nexus could not read .nexus/activity.json (${isNodeError(e) && e.code ? e.code : "read error"}), so this change is not in the issue's activity.`);
          return;
        }
      }
      let entriesBefore: StoredActivityEntry[] = [];
      if (text !== null) {
        let parsed: ReturnType<typeof ActivityFile.safeParse> | null = null;
        try { parsed = ActivityFile.safeParse(JSON.parse(text)); } catch { parsed = null; }
        if (!parsed?.success) {
          warn(".nexus/activity.json is not valid, so Nexus left it as it is and did not add this change to the issue's activity.");
          return;
        }
        entriesBefore = parsed.data.entries;
      }
      const bytes = serialise(ActivityFile, { schemaVersion: 1, entries: [...entriesBefore, ...entries].slice(-ACTIVITY_LIMIT) });
      await this.writeDataFileUnlocked("activity.json", bytes);
    } catch (e) {
      warn(`Nexus could not record this change in .nexus/activity.json (${(e as Error).message.slice(0, 160)}).`);
    }
  }

  /**
   * Update an issue. A stale `baseRevision` is refused unless `baseValues` show
   * that every patched field still has the value the editor started from (or
   * already has the new value): then the patch is applied on top of the newer
   * record, preserving other people's edits to other fields.
   */
  async updateIssue(key: string, baseRevision: number, patch: IssuePatch, baseValues?: IssuePatch): Promise<IssueView> {
    return this.exclusive(async () => {
      const current = this.issues.issues.find((i) => i.key === key || i.id === key);
      if (!current) throw new NexusError("NOT_FOUND", `Issue not found: ${key}`);
      // An issue saved before the assignee existed has no field: that is the same as null (Requirement 10.4).
      const comparable: Issue = { ...current, assignee: current.assignee ?? null, labels: current.labels ?? [], checklist: current.checklist ?? [] };
      const fields = (Object.keys(patch) as Array<keyof IssuePatch>).filter((f) =>
        patch[f] !== undefined && (current.revision !== baseRevision || ((f === "labels" || f === "checklist") && baseValues?.[f] !== undefined)));
      if (fields.length) {
        const conflictingFields = baseValues
          ? fields.filter((f) => !(f in baseValues) || !(sameValue(comparable[f], baseValues[f]) || sameValue(comparable[f], patch[f])))
          : fields;
        if (conflictingFields.length > 0) {
          throw new NexusError("REVISION_MISMATCH", "This issue changed since you started editing.", { current: await this.viewIssue(current), conflictingFields });
        }
      }
      for (const link of patch.noteLinks ?? []) this.notePath(link.notePath);
      const defined = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
      const t = now();
      const next: Issue = { ...current, ...defined, updatedAt: t, revision: current.revision + 1 };
      await this.writeCollectionUnlocked("issues", IssuesFile, {
        ...this.issues,
        issues: this.issues.issues.map((i) => (i.id === current.id ? next : i)),
      });
      await this.recordActivityUnlocked(fieldChanges(comparable, next, Object.keys(defined) as Array<keyof IssuePatch>)
        .map((change) => activityEntry(next, t, change, newId("act"))));
      return this.viewIssue(next);
    });
  }
}

function parseCollection<T>(name: CollectionName, schema: z.ZodType<T>, text: string): T {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new NexusError("INVALID_DATA", `.nexus/${collectionFiles[name]} is not valid JSON. Nexus did not change it.`, { file: collectionFiles[name] });
  }
  const version = (json as { schemaVersion?: unknown })?.schemaVersion;
  if (typeof version === "number" && version > SCHEMA_VERSION) {
    throw new NexusError("INVALID_DATA", `.nexus/${collectionFiles[name]} was created by a newer Nexus (schema ${version}).`, { file: collectionFiles[name] });
  }
  const result = schema.safeParse(json);
  if (!result.success) {
    throw new NexusError("INVALID_DATA", `.nexus/${collectionFiles[name]} failed validation. Nexus did not change it.`, {
      file: collectionFiles[name],
      issues: result.error.issues.slice(0, 5).map((i) => `${i.path.join(".")}: ${i.message}`),
    });
  }
  return result.data;
}

/** Textareas normalise CRLF to LF; keep a CRLF file CRLF so only real edits change bytes. */
export function preserveLineEndings(previous: string, next: string): string {
  if (previous.includes("\r\n") && !next.includes("\r")) return next.replace(/\n/g, "\r\n");
  return next;
}

/** Copy the synthetic sample into an empty or new folder and give it a fresh identity. */
export async function copySampleWorkspace(sampleDir: string, targetInput: string): Promise<string> {
  const target = resolve(targetInput);
  const existing = await readdir(target).catch((e) => {
    if (isNodeError(e) && e.code === "ENOENT") return null;
    throw e;
  });
  if (existing && existing.length > 0) throw new NexusError("EXISTS", `The folder is not empty: ${target}`);
  await cp(sampleDir, target, { recursive: true, errorOnExist: true, force: false });
  const manifestPath = join(target, ".nexus", "workspace.json");
  const manifest = WorkspaceManifest.parse(JSON.parse(await readFile(manifestPath, "utf8")));
  await atomicWrite(manifestPath, serialise(WorkspaceManifest, { ...manifest, workspaceId: newId("wsp"), createdAt: now() }));
  return target;
}
