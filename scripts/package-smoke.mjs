// Smoke check of the Windows package (slice E, NEX-10, DEC-037). It unzips the package into a fresh
// temporary folder outside the repository, so nothing can be found in the repository's
// node_modules by accident, then starts Nexus.exe with a temporary profile and no workspace, and
// follows a first run (first-run.mjs): Workspace page, Try the sample, the kickoff note, the
// board, then quit.
//   npm run package:win && npm run package:smoke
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

try {
  await firstRun({
    exe: join(base, "Nexus-win32-x64", "Nexus.exe"), appDir: join(base, "Nexus-win32-x64", "resources", "app"),
    where: "the unzipped copy", version: pkg.version, base, shots, check,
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
