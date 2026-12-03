// Smoke check of the Windows package (slice E, NEX-10, DEC-037). It unzips the package into a fresh
// temporary folder outside the repository, so nothing can be found in the repository's
// node_modules by accident, then starts Nexus.exe with a temporary profile and no workspace, and
// follows a first run (first-run.mjs): Workspace page, Try the sample, the kickoff note, the
// board, then quit.
//   npm run package:win && npm run package:smoke [-- --agent-receipts]
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { firstRun } from "./first-run.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
const zip = join(root, "out", `Nexus-${pkg.version}-win32-x64.zip`);
if (!existsSync(zip)) throw new Error(`No package at ${zip}. Run npm run package:win first.`);
const shots = join(root, ".tmp", "package-smoke");

const base = await mkdtemp(join(tmpdir(), "nexus-package-"));
if (!relative(root, base).startsWith("..")) throw new Error(`The temporary folder ${base} is inside the repository.`);
const tar = process.env.SystemRoot && existsSync(join(process.env.SystemRoot, "System32", "tar.exe")) ? join(process.env.SystemRoot, "System32", "tar.exe") : "tar";
execFileSync(tar, ["-x", "-f", zip, "-C", base]);
const checks = [];
const check = (name, ok, detail = "") => { checks.push({ name, ok }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `: ${detail}` : ""}`); };

// --agent-receipts adds the packaged Electron durable receipt check (agentic pilot T11): the receipt
// fixture in a standalone Node process and in the packaged utility process, then an AI-off
// personal reminder that the test clock fires into Notifications.
const agentReceipts = process.argv.includes("--agent-receipts");
const receiptSteps = {
  env: { NEXUS_TEST_CLOCK: "2026-12-02T08:00:00Z", NEXUS_E2E_NOTIFY_LOG: join(base, "native.jsonl") },
  afterLaunch: async (app) => {
    const { checkAgentReceipts } = await import("./agent-receipt-smoke.mjs");
    await checkAgentReceipts(app, base, check);
  },
  afterBoard: async (win, profile) => {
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
  },
};

try {
  await firstRun({
    exe: join(base, "Nexus-win32-x64", "Nexus.exe"), appDir: join(base, "Nexus-win32-x64", "resources", "app"),
    where: "the unzipped copy", version: pkg.version, base, shots, check, ...(agentReceipts ? receiptSteps : {}),
  });
} finally {
  // Nexus.exe may hold its files for a moment after quitting.
  for (let i = 0; i < 10; i++) {
    try { await rm(base, { recursive: true, force: true }); break; } catch { await new Promise((r) => setTimeout(r, 500)); }
  }
}
const failed = checks.filter((c) => !c.ok).length;
console.log(`${checks.length - failed} of ${checks.length} checks passed${existsSync(base) ? `; ${base} could not be removed` : ""}. Screenshots: ${relative(root, shots)}`);
process.exit(failed ? 1 : 0);
