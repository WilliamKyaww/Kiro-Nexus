// T00 only. This fixture is bundled into a scratch directory, outside the release package.
import { randomUUID } from "node:crypto";
import { closeSync, openSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { AppState } from "../../server/src/state";

const [operation, profile, resultFile, workspace] = process.argv.slice(2);
if (!operation || !profile || !resultFile) throw new Error("Missing receipt fixture arguments.");

const database = join(profile, "agent-runtime.sqlite");
const runtime = { node: process.versions.node, electron: process.versions.electron, utility: "parentPort" in process };

function report(result: object) {
  const temporary = `${resultFile}.tmp`;
  writeFileSync(temporary, JSON.stringify({ ...result, runtime }), { flag: "wx" });
  renameSync(temporary, resultFile!);
}

async function readWorkspace() {
  if (!workspace || !profile) throw new Error("Missing workspace fixture arguments.");
  const state = new AppState(profile, randomUUID(), null, () => undefined);
  try {
    const service = await state.open(workspace);
    return (await service.readNoteRaw("Pilot.md"))?.content;
  } finally {
    await state.closeWorkspace();
  }
}

async function exercise() {
  const { DatabaseSync } = await import("node:sqlite");
  const initialise = operation === "initialise";
  // Resume requires an existing, writable file. SQLite's default open can create a missing file.
  closeSync(openSync(database, initialise ? "wx" : "r+"));
  const db = new DatabaseSync(database);
  let paused = false;
  try {
    db.exec("PRAGMA locking_mode = EXCLUSIVE; PRAGMA synchronous = FULL; BEGIN EXCLUSIVE");
    if (initialise) {
      db.exec(`
        CREATE TABLE inbox (connection TEXT, event TEXT, receipt TEXT NOT NULL UNIQUE,
          PRIMARY KEY (connection, event)) STRICT, WITHOUT ROWID;
        CREATE TABLE job_slots (job TEXT, instant TEXT, claim TEXT NOT NULL UNIQUE,
          receipt TEXT NOT NULL REFERENCES inbox(receipt), PRIMARY KEY (job, instant)) STRICT, WITHOUT ROWID;
        PRAGMA user_version = 1;
      `);
    }
    const version = db.prepare("PRAGMA user_version").get()?.user_version;
    if (version !== 1) throw new Error("Unsupported receipt schema.");
    if (db.prepare("PRAGMA quick_check").get()?.quick_check !== "ok") throw new Error("Invalid receipt database.");
    db.exec("COMMIT");

    const receipt = db.prepare("INSERT INTO inbox VALUES (?, ?, ?) ON CONFLICT (connection, event) DO NOTHING");
    const claim = db.prepare("INSERT INTO job_slots VALUES (?, ?, ?, ?) ON CONFLICT (job, instant) DO NOTHING");
    const attempts = [1, 2].map(attempt => {
      db.exec("BEGIN IMMEDIATE");
      const inserted = receipt.run("fictional-connection", "update-42", `receipt-${attempt}`).changes;
      const saved = db.prepare("SELECT receipt FROM inbox WHERE connection = ? AND event = ?")
        .get("fictional-connection", "update-42")?.receipt;
      if (typeof saved !== "string") throw new Error("Missing receipt.");
      const claimed = claim.run("fictional-job", "2026-12-03T08:00:00Z", `claim-${attempt}`, saved).changes;
      db.exec("COMMIT");
      return [inserted, claimed];
    });

    if (initialise) {
      // This barrier is for the parent test only. No request response or connection close follows it.
      report({ barrier: "after-commit", attempts });
      paused = true;
      setInterval(() => undefined, 60_000);
      return true;
    }

    const rows = {
      inbox: db.prepare("SELECT * FROM inbox").all(),
      slots: db.prepare("SELECT * FROM job_slots").all(),
    };
    const sqlite = db.prepare("SELECT sqlite_version() AS version").get()?.version;
    report({ version, sqlite, attempts, rows });
    return false;
  } finally {
    if (!paused) db.close();
  }
}

let waitingForCrash = false;
try {
  if (operation === "prepare-workspace") report({ note: await readWorkspace() });
  else waitingForCrash = await exercise();
} catch (error) {
  const err = error as Error & { code?: string; errcode?: number };
  const failure = { code: err.code, sqliteCode: err.errcode, message: err.message };
  if (operation === "workspace" && workspace && err.errcode === 26) {
    report({ failure, note: await readWorkspace() });
  } else {
    report({ failure });
  }
}
if (!waitingForCrash) process.exit(0);
