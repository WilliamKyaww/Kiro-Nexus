// Appearance preference of the local profile (run 6, PRD-081, DEC-028). It lives in the
// profile, so it is the same for the browser and desktop routes and survives a new port.
import { randomBytes } from "node:crypto";
import { link, mkdir, open, readFile, rename, stat, unlink } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { FastifyInstance } from "fastify";
import { Appearance, AppearancePatch, appearanceFromText, DEFAULT_APPEARANCE, serialise, type AppearanceView } from "@nexus/schema";
import type { RouteContext } from "./app";
import { isNodeError, NexusError } from "./errors";
import { faultDelay } from "./faults";
import type { AppState } from "./state";
import { atomicWrite } from "./workspace/atomic";

const fileOf = (profileDir: string) => join(profileDir, "appearance.json");
const lockOf = (profileDir: string) => join(profileDir, "appearance.json.lock");

/**
 * Every Nexus process on a profile (a browser route and a desktop app, say) changes the
 * preference only while it holds `appearance.json.lock`, created with an exclusive open (R7-16).
 * A change takes milliseconds, so a lock older than LOCK_STALE_MS, or whose process has
 * exited, was left by a crash and is taken over. A process that cannot get the lock within
 * LOCK_WAIT_MS gives up and saves nothing. Reads take no lock: the file is replaced atomically.
 */
const LOCK_STALE_MS = 10_000;
const LOCK_WAIT_MS = 5_000;
const LOCK_RETRY_MS = 25;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface LockHolder { token: string | null; pid: number | null; ageMs: number }

/** Who holds the lock at `path`, or null when it is gone (or being removed). */
async function holderOf(path: string): Promise<LockHolder | null> {
  try {
    const [text, info] = await Promise.all([readFile(path, "utf8"), stat(path)]);
    let owner: { token?: unknown; pid?: unknown } = {};
    try { owner = JSON.parse(text) ?? {}; } catch { /* being written, or damaged: judged by its age */ }
    return {
      token: typeof owner.token === "string" ? owner.token : null,
      pid: Number.isInteger(owner.pid) ? (owner.pid as number) : null,
      ageMs: Date.now() - info.mtimeMs,
    };
  } catch {
    return null;
  }
}

function isRunning(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (e) { return isNodeError(e) && e.code === "EPERM"; }
}

const isStale = (h: LockHolder) => h.ageMs > LOCK_STALE_MS || (h.pid !== null && h.pid !== process.pid && !isRunning(h.pid));

/**
 * Removes a stale lock. It is moved aside first and checked, so that a lock another process
 * took in the meantime is put back (with a hard link, which never replaces a newer lock).
 */
async function removeStale(path: string, judged: LockHolder): Promise<void> {
  const aside = `${path}.stale-${randomBytes(6).toString("hex")}`;
  try { await rename(path, aside); } catch { return; } // already removed or taken over
  const moved = await holderOf(aside);
  if (moved && moved.token !== judged.token) {
    await link(aside, path).catch(() => rename(aside, path).catch(() => undefined));
  }
  await unlink(aside).catch(() => undefined);
}

/** Runs `task` while this process holds the profile's appearance lock. */
export async function withProfileLock<T>(profileDir: string, task: () => Promise<T>, opts: {
  waitMs?: number; notesUi?: boolean; preferences?: boolean;
} = {}): Promise<T> {
  await mkdir(profileDir, { recursive: true });
  const path = opts.notesUi ? join(profileDir, "notes-ui.json.lock") : opts.preferences ? join(profileDir, "preferences.json.lock") : lockOf(profileDir);
  const token = randomBytes(12).toString("hex");
  const deadline = Date.now() + (opts.waitMs ?? LOCK_WAIT_MS);
  for (;;) {
    try {
      const handle = await open(path, "wx");
      try { await handle.writeFile(JSON.stringify({ pid: process.pid, token, at: new Date().toISOString() })); } finally { await handle.close(); }
      break;
    } catch (e) {
      // On Windows a lock being deleted refuses a new one for a moment (EPERM): wait, as for EEXIST.
      if (!isNodeError(e) || !["EEXIST", "EPERM", "EACCES", "EBUSY"].includes(e.code ?? "")) throw e;
    }
    const holder = await holderOf(path);
    if (holder && isStale(holder)) { await removeStale(path, holder); continue; }
    if (Date.now() > deadline) throw new NexusError("LOCKED", opts.notesUi
      ? "Another Nexus window is saving Notes preferences. Try again in a moment."
      : opts.preferences ? "Another Nexus window is saving Settings. Try again in a moment."
      : "Another Nexus window is saving the appearance. Try again in a moment.");
    await sleep(LOCK_RETRY_MS);
  }
  try {
    return await task();
  } finally {
    // Only our own lock is removed: if it was judged stale and taken over, it is not ours.
    if ((await holderOf(path))?.token === token) await unlink(path).catch(() => undefined);
  }
}

/** The stored preference, or the default when there is none or it cannot be read. */
export async function readAppearance(profileDir: string): Promise<Appearance> {
  try {
    return appearanceFromText(await readFile(fileOf(profileDir), "utf8"));
  } catch {
    return { ...DEFAULT_APPEARANCE };
  }
}

export async function writeAppearance(profileDir: string, value: Appearance): Promise<void> {
  await atomicWrite(fileOf(profileDir), serialise(Appearance, value));
}

/**
 * Reads and changes of one profile's preference run one at a time, in arrival order, so two
 * overlapping saves never both read the old file (R6-12). `revision` counts the saved changes
 * since this process started; it orders the values that sessions receive and is not stored.
 */
interface ProfileQueue { tail: Promise<void>; revision: number }
const queues = new Map<string, ProfileQueue>();

function queueOf(profileDir: string): ProfileQueue {
  const key = resolve(profileDir);
  let queue = queues.get(key);
  if (!queue) queues.set(key, (queue = { tail: Promise.resolve(), revision: 0 }));
  return queue;
}

function inTurn<T>(queue: ProfileQueue, task: () => Promise<T>): Promise<T> {
  const run = queue.tail.then(task);
  queue.tail = run.then(() => undefined, () => undefined);
  return run;
}

/** The stored preference with the revision it belongs to. */
export function currentAppearance(profileDir: string): Promise<AppearanceView> {
  const queue = queueOf(profileDir);
  return inTurn(queue, async () => ({ ...(await readAppearance(profileDir)), revision: queue.revision }));
}

/**
 * Merges the fields a user changed into the stored preference and saves the result.
 * `saved` runs before the next change starts, so values are published in revision order.
 * The file is read again under the profile's lock, so a choice another process saved in the
 * meantime is kept (R7-16).
 */
export function updateAppearance(profileDir: string, patch: AppearancePatch, saved?: (value: AppearanceView) => void): Promise<AppearanceView> {
  const queue = queueOf(profileDir);
  return inTurn(queue, async () => {
    const next = await withProfileLock(profileDir, async () => {
      const current = await readAppearance(profileDir);
      await faultDelay("appearance:before-save"); // tests widen the read-to-write window here
      const merged: Appearance = {
        schemaVersion: 1,
        mode: patch.mode ?? current.mode,
        light: patch.light ?? current.light,
        dark: patch.dark ?? current.dark,
      };
      await writeAppearance(profileDir, merged);
      return merged;
    });
    queue.revision += 1;
    const value: AppearanceView = { ...next, revision: queue.revision };
    saved?.(value);
    return value;
  });
}

/**
 * The app shell's `<html>` tag with the stored preference as attributes, read by
 * `/theme-boot.js` before the first paint. It holds a UI preference only, never workspace data.
 */
export function injectAppearance(html: string, a: Appearance): string {
  return html.replace(/<html\b([^>]*)>/i, (_m, attrs: string) => {
    const clean = attrs.replace(/\s+data-(mode|light|dark)="[^"]*"/g, "");
    return `<html${clean} data-mode="${a.mode}" data-light="${a.light}" data-dark="${a.dark}">`;
  });
}

export function appearanceRoutes(state: AppState) {
  return (app: FastifyInstance, { parse }: RouteContext) => {
    app.get("/api/v1/appearance", async () => ({ appearance: await currentAppearance(state.profileDir) }));
    // Field patches only (R6-12): a session sends what the user changed, never a whole copy.
    app.patch("/api/v1/appearance", async (request) => {
      const patch = parse(AppearancePatch, request.body);
      const appearance = await updateAppearance(state.profileDir, patch, (value) => state.publish({ type: "appearance.changed", appearance: value }));
      return { appearance };
    });
  };
}
