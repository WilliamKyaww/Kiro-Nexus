// The key vault (DEC-045): keys are encrypted at rest in the profile folder, survive a reopen,
// and a damaged or foreign entry is kept unread rather than crashing or leaking.
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { KeyVault, dpapi } from "./vault";

const SECRET = "nexus-vault-sentinel-Q4w8Zp2Lk9";
let base: string;
beforeAll(async () => { base = await mkdtemp(join(tmpdir(), "nexus-vault-")); });
afterAll(async () => { await rm(base, { recursive: true, force: true }); });

const filesContaining = async (dir: string, needle: string) => {
  const hits: string[] = [];
  for (const name of await readdir(dir)) if ((await readFile(join(dir, name), "utf8")).includes(needle)) hits.push(name);
  return hits;
};

describe("key vault", () => {
  it("encrypts keys at rest and reads them back after a reopen", async () => {
    const dir = join(base, "file");
    const v = await KeyVault.open(dir, { protection: "file" });
    await v.set("key_A", SECRET);
    await v.set("key_B", "second-key-value-1234");
    expect(await filesContaining(dir, SECRET)).toEqual([]);
    const again = await KeyVault.open(dir, { protection: "file" });
    expect(again.get("key_A")).toBe(SECRET);
    expect(again.known()).toHaveLength(2);
    await again.delete("key_B");
    expect((await KeyVault.open(dir, { protection: "file" })).has("key_B")).toBe(false);
  });

  it("keeps a tampered entry unread instead of failing or showing it", async () => {
    const dir = join(base, "tamper");
    const v = await KeyVault.open(dir, { protection: "file" });
    await v.set("key_A", SECRET);
    await v.set("key_B", "another-secret-9876543");
    const file = join(dir, "keys.vault.json");
    const data = JSON.parse(await readFile(file, "utf8"));
    const [iv, tag, ct] = data.keys.key_A.split(".");
    data.keys.key_A = [iv, tag, Buffer.from("x" + Buffer.from(ct, "base64").toString("binary"), "binary").toString("base64")].join(".");
    await writeFile(file, JSON.stringify(data));
    const reopened = await KeyVault.open(dir, { protection: "file" });
    expect(reopened.get("key_A")).toBeNull();
    expect(reopened.isUnreadable("key_A")).toBe(true);
    expect(reopened.get("key_B")).toBe("another-secret-9876543");
  });

  it("refuses to open with a different master key", async () => {
    const dir = join(base, "wrong");
    const v = await KeyVault.open(dir, { protection: "file" });
    await v.set("key_A", SECRET);
    await writeFile(join(dir, "vault.key"), JSON.stringify({ version: 1, protection: "file", key: Buffer.alloc(32, 7).toString("base64") }));
    const reopened = await KeyVault.open(dir, { protection: "file" });
    expect(reopened.get("key_A")).toBeNull();
    expect(reopened.isUnreadable("key_A")).toBe(true);
  });

  it.runIf(process.platform === "win32")("wraps the master key with Windows data protection", async () => {
    const round = await dpapi("unprotect", await dpapi("protect", Buffer.from("round trip")));
    expect(round.toString()).toBe("round trip");
    const dir = join(base, "windows");
    const v = await KeyVault.open(dir, { protection: "windows" });
    await v.set("key_A", SECRET);
    expect(v.protection()).toBe("windows");
    const master = JSON.parse(await readFile(join(dir, "vault.key"), "utf8"));
    expect(master.protection).toBe("windows");
    expect(Buffer.from(master.key, "base64").length).toBeGreaterThan(32); // wrapped, not raw
    expect((await KeyVault.open(dir, { protection: "windows" })).get("key_A")).toBe(SECRET);
  }, 60_000);
});
