// The recent workspace list (DEC-122): removing one changes the list only.
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { addRecent, readRecent, removeRecent } from "./profile";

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

  it("reads an empty list when there is no file yet", async () => {
    expect(await removeRecent(await profile(), "C:\\fictional")).toEqual([]);
  });
});
