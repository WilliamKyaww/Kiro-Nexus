// The recent workspace list (DEC-122): removing one changes the list only.
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { addRecent, readRecent, removeRecent, restoreRecent } from "./profile";

const made: string[] = [];
afterEach(async () => { for (const dir of made.splice(0)) await rm(dir, { recursive: true, force: true }); });
const profile = async () => { const dir = await mkdtemp(join(tmpdir(), "nexus-profile-")); made.push(dir); return dir; };

describe("recent workspaces", () => {
  it("removes one entry and keeps the others in order", async () => {
    const dir = await profile();
    const [a, b, c] = ["a", "b", "c"].map((name) => join(dir, "fictional", name));
    for (const path of [a!, b!, c!]) await addRecent(dir, path);
    expect((await removeRecent(dir, b!)).map((r) => r.path)).toEqual([c, a]);
    expect((await readRecent(dir)).map((r) => r.path)).toEqual([c, a]);
    expect(JSON.parse(await readFile(join(dir, "recent.json"), "utf8")).recent).toHaveLength(2);
  });

  it("matches the path however it is written, and leaves an unknown path alone", async () => {
    const dir = await profile();
    const a = join(dir, "fictional", "a");
    await addRecent(dir, a);
    expect(await removeRecent(dir, join(dir, "elsewhere"))).toHaveLength(1);
    expect(await removeRecent(dir, join(dir, "fictional", ".", "a"))).toEqual([]);
  });

  it("puts a removed entry back in its place by when it was opened (Undo, DEC-131)", async () => {
    const dir = await profile();
    const [a, b, c] = ["a", "b", "c"].map((name) => join(dir, "fictional", name));
    const recent = [{ path: c!, openedAt: "2026-12-03T10:00:00.000Z" }, { path: b!, openedAt: "2026-12-02T10:00:00.000Z" }, { path: a!, openedAt: "2026-12-01T10:00:00.000Z" }];
    await writeFile(join(dir, "recent.json"), JSON.stringify({ recent }));
    const removed = recent[1]!;
    await removeRecent(dir, b!);
    expect((await restoreRecent(dir, removed)).map((r) => r.path)).toEqual([c, b, a]);
    // Restoring twice keeps one entry.
    expect((await restoreRecent(dir, removed)).map((r) => r.path)).toEqual([c, b, a]);
  });

  it("reads an empty list when there is no file yet", async () => {
    expect(await removeRecent(await profile(), "C:\\fictional")).toEqual([]);
  });
});
