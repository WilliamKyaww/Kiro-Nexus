// R7-16 (Astra 6.2's review R7): two local Nexus processes on one profile both read
// appearance.json before either replaced it, so one of two independent choices was lost: one
// saved light Linen, the other dark Plum, and the file ended as Porcelain and Plum. The R6-12
// queue orders the saves of one process only. Reproduced with two real service processes on one
// fictional temporary profile, with every save slowed between its read and its write.
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, rm, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { client, openSession, startService, type RunningService } from "../test/harness";
import { readAppearance, updateAppearance, withProfileLock } from "./appearance";

let dir: string;
const running: RunningService[] = [];
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), "nexus-appearance-r7-")); });
afterEach(async () => {
  await Promise.all(running.splice(0).map((s) => s.stop()));
  await rm(dir, { recursive: true, force: true });
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** The pid of a process that has already exited, for a lock left behind by a crash. */
async function deadPid(): Promise<number> {
  const child = spawn(process.execPath, ["-e", ""], { stdio: "ignore" });
  await new Promise((r) => child.once("exit", r));
  return child.pid!;
}

describe("R7-16: appearance choices from two processes on one profile", () => {
  it("keeps both of two overlapping choices saved by two service processes (the reviewer's case)", async () => {
    const profile = join(dir, "profile");
    // Every save waits between reading the stored preference and writing it, to widen the race.
    const env = { NEXUS_FAULT_DELAY: "appearance:before-save:800" };
    const one = await startService({ profile, env });
    running.push(one);
    const two = await startService({ profile, env });
    running.push(two);
    const a = client(one, await openSession(one));
    const b = client(two, await openSession(two));
    const first = a.patch("/appearance", { light: "linen" }); // process one: Linen for light, slow to save
    await sleep(300); // process one has read the old preference and is still saving
    const second = b.patch("/appearance", { dark: "plum" }); // process two: Plum for dark, meanwhile
    const [ra, rb] = await Promise.all([first, second]);
    expect([ra.status, rb.status]).toEqual([200, 200]);
    const both = { schemaVersion: 1, mode: "system", light: "linen", dark: "plum" };
    expect(JSON.parse(await readFile(join(profile, "appearance.json"), "utf8"))).toEqual(both);
    // Each process answers with the preference as it saved it; revisions count per process.
    expect(ra.body.appearance).toEqual({ ...both, dark: "graphite", revision: 1 });
    expect(rb.body.appearance).toEqual({ ...both, revision: 1 });
    expect((await a.get("/appearance")).body.appearance).toMatchObject({ light: "linen", dark: "plum" });
    // The lock is gone once both saves are done.
    expect((await readdir(profile)).filter((f) => f.startsWith("appearance.json.lock"))).toEqual([]);
  }, 60_000);

  it("takes over a lock left by a process that has exited, and leaves no lock behind", async () => {
    const lock = join(dir, "appearance.json.lock");
    await writeFile(lock, JSON.stringify({ pid: await deadPid(), token: "crashed", at: new Date().toISOString() }));
    const started = Date.now();
    await updateAppearance(dir, { mode: "dark" });
    expect(Date.now() - started).toBeLessThan(2_000);
    expect(await readAppearance(dir)).toMatchObject({ mode: "dark" });
    expect((await readdir(dir)).filter((f) => f.startsWith("appearance.json.lock"))).toEqual([]);
  });

  it("takes over a lock that has been held far longer than any save, whoever holds it", async () => {
    const lock = join(dir, "appearance.json.lock");
    await writeFile(lock, JSON.stringify({ pid: process.pid, token: "forgotten", at: "2026-11-27T09:00:00.000Z" }));
    const old = new Date(Date.now() - 60_000);
    await utimes(lock, old, old);
    await updateAppearance(dir, { light: "mist" });
    expect(await readAppearance(dir)).toMatchObject({ light: "mist" });
    expect((await readdir(dir)).filter((f) => f.startsWith("appearance.json.lock"))).toEqual([]);
  });

  it("waits while a live process holds the lock, then merges onto what that process saved", async () => {
    await mkdir(dir, { recursive: true });
    const lock = join(dir, "appearance.json.lock");
    await writeFile(lock, JSON.stringify({ pid: process.pid, token: "other", at: new Date().toISOString() }));
    let done = false;
    const saving = updateAppearance(dir, { dark: "plum" }).then((v) => { done = true; return v; });
    await sleep(400);
    expect(done).toBe(false);
    // The other process saves its choice, then lets go.
    await writeFile(join(dir, "appearance.json"), JSON.stringify({ schemaVersion: 1, mode: "light", light: "linen", dark: "graphite" }, null, 2) + "\n");
    await rm(lock);
    expect(await saving).toEqual({ schemaVersion: 1, mode: "light", light: "linen", dark: "plum", revision: expect.any(Number) });
    expect(await readAppearance(dir)).toEqual({ schemaVersion: 1, mode: "light", light: "linen", dark: "plum" });
  });

  it("gives up after a bounded wait with a clear error, and writes nothing", async () => {
    const lock = join(dir, "appearance.json.lock");
    await writeFile(lock, JSON.stringify({ pid: process.pid, token: "busy", at: new Date().toISOString() }));
    await expect(withProfileLock(dir, async () => "ran", { waitMs: 300 })).rejects.toMatchObject({ code: "LOCKED", message: expect.stringMatching(/^Another Nexus window/) });
    expect((await stat(lock)).isFile()).toBe(true); // the holder's lock is left alone
    await expect(readFile(join(dir, "appearance.json"), "utf8")).rejects.toMatchObject({ code: "ENOENT" });
  });
});
