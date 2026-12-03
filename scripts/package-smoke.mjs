// Smoke check of the Windows package (slice E, NEX-10, DEC-037). It unzips the package into a fresh
// temporary folder outside the repository, so nothing can be found in the repository's
// node_modules by accident, then starts Nexus.exe with a temporary profile and no workspace, and
// follows a first run: Workspace page, Try the sample, the kickoff note, the board, then quit.
//   npm run package:win && npm run package:smoke
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";

const root = fileURLToPath(new URL("..", import.meta.url));
const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
const zip = join(root, "out", `Nexus-${pkg.version}-win32-x64.zip`);
if (!existsSync(zip)) throw new Error(`No package at ${zip}. Run npm run package:win first.`);
const shots = join(root, ".tmp", "package-smoke");

const base = await mkdtemp(join(tmpdir(), "nexus-package-"));
if (!relative(root, base).startsWith("..")) throw new Error(`The temporary folder ${base} is inside the repository.`);
const tar = process.env.SystemRoot && existsSync(join(process.env.SystemRoot, "System32", "tar.exe")) ? join(process.env.SystemRoot, "System32", "tar.exe") : "tar";
execFileSync(tar, ["-x", "-f", zip, "-C", base]);
const exe = join(base, "Nexus-win32-x64", "Nexus.exe");
const profile = join(base, "profile");
const sample = join(base, "Nexus sample");
const checks = [];
const check = (name, ok, detail = "") => { checks.push({ name, ok }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `: ${detail}` : ""}`); };

const env = { ...process.env, NEXUS_PROFILE_DIR: profile };
for (const k of ["ELECTRON_RUN_AS_NODE", "NEXUS_WORKSPACE", "NEXUS_SERVICE_ENTRY", "NEXUS_WEB_DIST", "NEXUS_SAMPLE_DIR", "NODE_PATH"]) delete env[k];
const agentReceipts = process.argv.includes("--agent-receipts");
if (agentReceipts) {
  env.NEXUS_TEST_CLOCK = "2026-12-02T08:00:00Z";
  env.NEXUS_E2E_NOTIFY_LOG = join(base, "native.jsonl");
}
let app;
try {
  app = await electron.launch({ executablePath: exe, args: [], env, cwd: base, timeout: 60_000 });
  const info = await app.evaluate(({ app: a }) => ({ name: a.getName(), version: a.getVersion(), appPath: a.getAppPath(), exe: process.execPath, electron: process.versions.electron }));
  check("runs from the unzipped copy", info.exe === exe && info.appPath === join(base, "Nexus-win32-x64", "resources", "app"), `${info.exe}, app ${info.appPath}`);
  check("name and version", info.name === "Nexus" && info.version === pkg.version, `${info.name} ${info.version}, Electron ${info.electron}`);

  if (agentReceipts) {
    const { checkAgentReceipts } = await import("./agent-receipt-smoke.mjs");
    await checkAgentReceipts(app, base, check);
  }

  const win = await app.firstWindow();
  await win.getByRole("heading", { name: "Workspace", level: 1 }).waitFor({ timeout: 30_000 });
  check("service started and the Workspace page loaded", true, new URL(win.url()).origin);
  check("window title", (await win.title()).includes("Nexus"), await win.title());

  await win.getByRole("textbox", { name: /New folder for a copy of the fictional sample/ }).fill(sample);
  await win.getByRole("button", { name: "Copy and open" }).click();
  const kickoff = win.getByRole("complementary", { name: "Notes" }).getByRole("link", { name: "2026-11-24 kickoff" });
  await kickoff.waitFor({ timeout: 30_000 });
  await kickoff.click();
  await win.getByText("Hein builds the calendar view").first().waitFor({ timeout: 15_000 });
  check("sample copied and the kickoff note opens", existsSync(join(sample, "meetings", "2026-11-24 kickoff.md")));
  await win.screenshot({ path: join(shots, "note.png") });

  await win.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Projects" }).click();
  await win.getByRole("main").getByRole("link", { name: /Nexus hackathon/ }).click();
  await win.getByText("Build calendar view").first().waitFor({ timeout: 15_000 });
  check("board shows NEX-1", true);
  await win.screenshot({ path: join(shots, "board.png") });

  if (agentReceipts) {
    const sections = win.getByRole("navigation", { name: "Sections" });
    await sections.getByRole("link", { name: "Scheduled jobs" }).click();
    await win.getByRole("button", { name: "Personal reminder", exact: true }).click();
    const editor = win.getByRole("region", { name: "Personal reminder editor" });
    await editor.getByLabel("Reminder text").fill("Count the fictional lanterns.");
    await editor.getByLabel("Date", { exact: true }).fill("2026-12-02");
    await editor.getByLabel("Local time").fill("08:01");
    await editor.getByRole("button", { name: "Preview schedule" }).click();
    await editor.getByRole("button", { name: "Save and enable" }).click();
    await editor.waitFor({ state: "hidden" });
    const info = JSON.parse(await readFile(join(profile, "service.json"), "utf8"));
    const tick = await fetch(`http://127.0.0.1:${info.port}/api/v1/control/clock`, { method: "POST", body: JSON.stringify({ now: "2026-12-02T08:01:00Z" }),
      headers: { authorization: `Bearer ${info.controlSecret}`, "content-type": "application/json" } });
    if (!tick.ok) throw new Error("Could not advance the packaged test clock.");
    await sections.getByRole("link", { name: /^Notifications/ }).click();
    await win.getByTestId("agent-notification").getByText(/Count the fictional lanterns/).waitFor();
    check("packaged service records an AI-off job notification", existsSync(join(profile, "agent-runtime.sqlite")));
    await win.screenshot({ path: join(shots, "agent-notification.png") });
  }

  check("workspace lock held while running", (await readdir(join(sample, ".nexus"))).includes("lock"));
  await app.close();
  app = null;
  check("lock released on quit", !(await readdir(join(sample, ".nexus"))).includes("lock"));
  const log = await readFile(join(profile, "logs", "service.log"), "utf8").catch(() => "");
  check("service log written to the temporary profile", log.length > 0);
} catch (e) {
  check("first run", false, e instanceof Error ? e.message.split("\n")[0] : String(e));
} finally {
  await app?.close().catch(() => {});
  // Nexus.exe may hold its files for a moment after quitting.
  for (let i = 0; i < 10; i++) {
    try { await rm(base, { recursive: true, force: true }); break; } catch { await new Promise((r) => setTimeout(r, 500)); }
  }
}
const failed = checks.filter((c) => !c.ok).length;
console.log(`${checks.length - failed} of ${checks.length} checks passed${existsSync(base) ? `; ${base} could not be removed` : ""}. Screenshots: ${relative(root, shots)}`);
process.exit(failed ? 1 : 0);
