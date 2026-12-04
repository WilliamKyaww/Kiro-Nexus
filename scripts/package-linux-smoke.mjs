// Smoke check of the Linux packages (DEC-142): the first run that the Windows package and installer
// follow (first-run.mjs), with a temporary profile and no workspace.
//   npm run package:linux-smoke -- deb        the installed .deb (sudo apt install ./out/linux/nexus_<version>_amd64.deb)
//   npm run package:linux-smoke -- appimage   out/linux/Nexus-<version>-x86_64.AppImage, as downloaded
// It needs a display: on a server, run it under xvfb-run.
import { chmod, mkdtemp, readFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { firstRun } from "./first-run.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
const kind = process.argv[2];
const targets = {
  deb: {
    exe: "/opt/Nexus/nexus", appDir: "/opt/Nexus/resources/app", where: "the installed .deb",
  },
  appimage: {
    // The AppImage mounts itself under /tmp/.mount_* and runs from there.
    exe: join(root, "out", "linux", `Nexus-${pkg.version}-x86_64.AppImage`), where: "the AppImage",
    ranFrom: (info) => /^\/tmp\/\.mount_[^/]+\/nexus$/.test(info.exe) && /^\/tmp\/\.mount_[^/]+\/resources\/app$/.test(info.appPath),
  },
};
const target = targets[kind];
if (!target) throw new Error("Say which package to check: deb or appimage.");
if (!existsSync(target.exe)) throw new Error(`No ${kind} at ${target.exe}.`);
if (kind === "appimage") await chmod(target.exe, 0o755);

const shots = join(root, "out", "linux-smoke", kind);
const base = await mkdtemp(join(tmpdir(), "nexus-linux-"));
const checks = [];
const check = (name, ok, detail = "") => { checks.push({ name, ok }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `: ${detail}` : ""}`); };
try {
  await firstRun({ ...target, appDir: target.appDir ?? "", version: pkg.version, base, shots, check });
} finally {
  await rm(base, { recursive: true, force: true });
}
const failed = checks.filter((c) => !c.ok).length;
console.log(`${checks.length - failed} of ${checks.length} checks passed for ${target.where}. Screenshots: ${relative(root, shots)}`);
process.exit(failed ? 1 : 0);
