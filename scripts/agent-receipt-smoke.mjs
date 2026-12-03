import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chmod, copyFile, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const fixture = fileURLToPath(new URL("../tests/fixtures/agent-receipts.ts", import.meta.url));
const note = "# Fictional pilot\n\nSend a paper lantern.\n";

function alive(pid) {
  try { process.kill(pid, 0); return true; } catch (error) {
    if (error.code === "ESRCH") return false;
    throw error;
  }
}

async function waitFor(description, check) {
  const deadline = Date.now() + 15_000;
  do {
    const result = await check();
    if (result) return result;
    await delay(40);
  } while (Date.now() < deadline);
  throw new Error(`Timed out waiting for ${description}.`);
}

async function launchNode(entry, args) {
  const child = spawn(process.execPath, [entry, ...args], { windowsHide: true, stdio: ["ignore", "ignore", "inherit"] });
  return new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("spawn", () => resolve(child.pid));
  });
}

function launchUtility(app, entry, args) {
  return app.evaluate(({ utilityProcess }, { entry, args }) => new Promise((resolve, reject) => {
    const child = utilityProcess.fork(entry, args, { stdio: "pipe", serviceName: "Nexus receipt fixture" });
    child.once("spawn", () => resolve(child.pid));
    child.once("exit", code => reject(new Error(`Utility fixture exited before spawning (${code}).`)));
  }), { entry, args });
}

async function verify(label, base, launch, utility) {
  await mkdir(base);
  const active = new Set();
  let sequence = 0;
  const run = async (operation, profile, workspace = "") => {
    const resultFile = join(base, `result-${++sequence}.json`);
    const pid = await launch([operation, profile, resultFile, workspace]);
    active.add(pid);
    const result = await waitFor(`${label} ${operation} result`, async () => {
      try { return JSON.parse(await readFile(resultFile, "utf8")); } catch (error) {
        if (error.code !== "ENOENT") throw error;
        if (!alive(pid)) throw new Error(`${label} ${operation} exited without a result.`);
        return null;
      }
    });
    if (!result.barrier) {
      await waitFor(`${label} ${operation} exit`, () => !alive(pid));
      active.delete(pid);
    }
    assert.equal(result.runtime.utility, utility);
    assert.equal(Boolean(result.runtime.electron), utility);
    return { pid, result };
  };
  const profile = join(base, "profile");
  const database = join(profile, "agent-runtime.sqlite");
  const workspace = join(base, "workspace");
  await mkdir(profile);
  await mkdir(workspace);
  await writeFile(join(workspace, "Pilot.md"), note);
  try {
    const prepared = (await run("prepare-workspace", profile, workspace)).result;
    assert.equal(prepared.note, note);
    const manifest = join(workspace, ".nexus", "workspace.json");
    const manifestBytes = await readFile(manifest);

    const missing = await run("resume", profile);
    assert.equal(missing.result.failure?.code, "ENOENT", JSON.stringify(missing.result));
    await assert.rejects(stat(database), { code: "ENOENT" });

    const owner = await run("initialise", profile);
    assert.equal(owner.result.barrier, "after-commit", JSON.stringify(owner.result));
    assert.deepEqual(owner.result.attempts, [[1, 1], [0, 0]]);
    const contender = await run("resume", profile);
    assert.equal(contender.result.failure?.sqliteCode, 5, JSON.stringify(contender.result));

    assert.ok(alive(owner.pid), "The owner must still be waiting before the hard kill.");
    process.kill(owner.pid, "SIGKILL");
    await waitFor(`${label} crashed owner exit`, () => !alive(owner.pid));
    active.delete(owner.pid);

    const reopened = (await run("resume", profile)).result;
    assert.equal(reopened.version, 1, JSON.stringify(reopened));
    assert.deepEqual(reopened.attempts, [[0, 0], [0, 0]]);
    assert.deepEqual(reopened.rows, {
      inbox: [{ connection: "fictional-connection", event: "update-42", receipt: "receipt-1" }],
      slots: [{ job: "fictional-job", instant: "2026-12-03T08:00:00Z", claim: "claim-1", receipt: "receipt-1" }],
    });

    const readOnlyProfile = join(base, "read-only");
    const readOnlyDatabase = join(readOnlyProfile, "agent-runtime.sqlite");
    await mkdir(readOnlyProfile);
    await copyFile(database, readOnlyDatabase);
    const original = await readFile(readOnlyDatabase);
    await chmod(readOnlyDatabase, 0o444);
    try {
      const readOnly = (await run("resume", readOnlyProfile)).result;
      assert.ok(["EACCES", "EPERM", "EROFS"].includes(readOnly.failure?.code), JSON.stringify(readOnly));
      assert.deepEqual(await readFile(readOnlyDatabase), original);
    } finally {
      await chmod(readOnlyDatabase, 0o600);
    }

    const corruptProfile = join(base, "corrupt");
    const corruptDatabase = join(corruptProfile, "agent-runtime.sqlite");
    const corruptBytes = Buffer.from("Fictional damaged database. Preserve these bytes.");
    await mkdir(corruptProfile);
    await writeFile(corruptDatabase, corruptBytes);
    const degraded = (await run("workspace", corruptProfile, workspace)).result;
    assert.equal(degraded.failure?.sqliteCode, 26, JSON.stringify(degraded));
    assert.equal(degraded.note, note);
    assert.deepEqual(await readFile(corruptDatabase), corruptBytes);
    assert.deepEqual(await readFile(manifest), manifestBytes);
    await assert.rejects(stat(join(workspace, ".nexus", "lock")), { code: "ENOENT" });

    return `${label}: Node ${reopened.runtime.node}, SQLite ${reopened.sqlite}`
      + `${utility ? `, Electron ${reopened.runtime.electron}` : ""}, schema ${reopened.version}. `
      + `Rows ${JSON.stringify(reopened.rows)}. Duplicate, hard kill/reopen, second owner, missing, read-only, corrupt and workspace open passed.`;
  } finally {
    for (const pid of active) {
      if (alive(pid)) process.kill(pid, "SIGKILL");
      await waitFor(`${label} fixture cleanup`, () => !alive(pid));
    }
  }
}

export async function checkAgentReceipts(app, scratch, check) {
  const entry = join(scratch, "agent-receipts.mjs");
  await build({
    entryPoints: [fixture], outfile: entry, platform: "node", target: "node24", bundle: true, format: "esm",
    banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  });
  for (const [label, launch, utility] of [
    ["Standalone Node receipts", args => launchNode(entry, args), false],
    ["Packaged utility process receipts", args => launchUtility(app, entry, args), true],
  ]) {
    try {
      const evidence = await verify(label, join(scratch, utility ? "utility-receipts" : "node-receipts"), launch, utility);
      check(label, true, evidence);
    } catch (error) {
      check(label, false, error.message);
    }
  }
}
