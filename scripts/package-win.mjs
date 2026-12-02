// Windows package (slice E, NEX-10, DEC-037): a portable folder and a zip of the desktop app,
// with no installer, made from the installed Electron runtime and Nexus's own build. Electron
// loads `resources/app` by itself, and the desktop app and the service find everything relative
// to their own files, so the app keeps the repository's layout there.
//   npm run package:win    build, then out/Nexus-win32-x64/ and out/Nexus-<version>-win32-x64.zip
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { cp, mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const require = createRequire(import.meta.url);
const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
const electronVersion = JSON.parse(await readFile(join(root, "node_modules", "electron", "package.json"), "utf8")).version;
const electronDist = join(dirname(require.resolve("electron")), "dist");
const out = join(root, "out");
const name = "Nexus-win32-x64";
const folder = join(out, name);
const zip = join(out, `Nexus-${pkg.version}-win32-x64.zip`);
const app = join(folder, "resources", "app");

if (process.platform !== "win32") console.warn("Note: this packages Electron's Windows runtime only when run on Windows.");
if (!existsSync(join(electronDist, "electron.exe"))) throw new Error(`No Windows Electron runtime at ${electronDist}`);

// 1. Nexus's own build: the web UI, the service and the desktop bundles.
execFileSync(process.execPath, [join(root, "scripts", "build.mjs")], { cwd: root, stdio: "inherit" });

// 2. The Electron runtime, renamed, without its default app.
await rm(folder, { recursive: true, force: true });
await rm(zip, { force: true });
await mkdir(out, { recursive: true });
await cp(electronDist, folder, { recursive: true });
await rename(join(folder, "electron.exe"), join(folder, "Nexus.exe"));
await rm(join(folder, "resources", "default_app.asar"), { force: true });
await rename(join(folder, "LICENSE"), join(folder, "LICENSE.electron.txt"));

// 3. The app, in the repository's layout, without source maps.
const noMaps = (src) => !src.endsWith(".map");
const copyInto = (rel, filter = noMaps) => cp(join(root, rel), join(app, rel), { recursive: true, filter });
await copyInto("apps/desktop/dist");
await copyInto("apps/desktop/assets", () => true);
await copyInto("server/dist");
await copyInto("apps/web/dist");
await copyInto("samples/meeting-workspace", () => true);
await writeFile(join(app, "package.json"), JSON.stringify({
  name: "nexus", productName: "Nexus", version: pkg.version, description: pkg.description,
  license: pkg.license, private: true, main: "apps/desktop/dist/main.cjs",
}, null, 2) + "\n");

// 4. Licences: Nexus's, Electron's and Chromium's (shipped with the runtime), and those of every
// production dependency, whose code is inside the bundles.
await writeFile(join(folder, "LICENSE.txt"), (await readFile(join(root, "LICENSE"), "utf8")).replace(/\r?\n/g, "\r\n"));
// `npm run` sets npm_execpath, so npm's own script runs under this Node without a shell.
const lsArgs = ["ls", "--omit=dev", "--all", "--parseable", "--long"];
const lsOutput = process.env.npm_execpath?.endsWith(".js")
  ? execFileSync(process.execPath, [process.env.npm_execpath, ...lsArgs], { cwd: root, encoding: "utf8" })
  : execFileSync(process.platform === "win32" ? "npm.cmd" : "npm", lsArgs, { cwd: root, encoding: "utf8", shell: process.platform === "win32" });
const seen = new Map();
// Each line is `<folder>:<name>@<version>`, perhaps with `:<status>` after it, and the folder may
// start with a drive letter. The first line is Nexus itself.
for (const line of lsOutput.split(/\r?\n/).filter(Boolean).slice(1)) {
  const match = /^((?:[A-Za-z]:)?[^:]*):([^:]+)/.exec(line);
  if (!match) continue;
  const [, dir, id] = match;
  if (seen.has(id) || !existsSync(join(dir, "package.json"))) continue;
  const meta = JSON.parse(await readFile(join(dir, "package.json"), "utf8"));
  const file = (await readdir(dir)).find((f) => /^(licen[cs]e|copying)(\.|$)/i.test(f));
  const text = file ? (await readFile(join(dir, file), "utf8")).trim() : `No licence file was included in the package. Its package.json gives: ${meta.license ?? "no licence"}.`;
  seen.set(id, { license: typeof meta.license === "string" ? meta.license : JSON.stringify(meta.license ?? null), text });
}
const notices = [
  "Third-party software in Nexus for Windows",
  "",
  `The Electron runtime (${electronVersion}) is under the MIT licence in LICENSE.electron.txt, and the`,
  "Chromium components it contains are listed in LICENSES.chromium.html.",
  "",
  "The packages below are bundled into Nexus's own JavaScript files.",
  ...[...seen].sort(([a], [b]) => a.localeCompare(b)).flatMap(([id, n]) => ["", "=".repeat(72), `${id} (${n.license})`, "=".repeat(72), "", n.text]),
  "",
].join("\r\n");
await writeFile(join(folder, "THIRD-PARTY-NOTICES.txt"), notices);

// 5. How to run it.
await writeFile(join(folder, "README.txt"), [
  `Nexus ${pkg.version} for Windows (64-bit)`,
  "",
  "A local-first Markdown notebook and project board with reviewable agent edits.",
  "",
  "Run it",
  "  1. Unzip this folder anywhere you can write to, for example Documents.",
  "  2. Double-click Nexus.exe. Nothing is installed.",
  "  3. Windows may say it protected your PC, because this build is not signed.",
  "     Choose More info, then Run anyway.",
  "  4. On the Workspace page, under Try the sample, choose Copy and open to get a",
  "     fictional workspace, or type the path of a folder of your own.",
  "",
  "Your notes stay in the folder you choose. Nexus keeps its settings, recent",
  "workspaces and encrypted provider keys in %APPDATA%\\Nexus.",
  "",
  "AI is optional. Notes, the board, the calendar and reminders work without it.",
  "",
  "To remove Nexus, delete this folder, and %APPDATA%\\Nexus if you no longer want",
  "its settings.",
  "",
].join("\r\n"));

// 6. The zip, with Windows's own tar (bsdtar), which writes zip files.
const tar = process.platform === "win32" && process.env.SystemRoot && existsSync(join(process.env.SystemRoot, "System32", "tar.exe"))
  ? join(process.env.SystemRoot, "System32", "tar.exe") : "tar";
execFileSync(tar, ["-a", "-c", "-f", zip, "-C", out, name], { stdio: "inherit" });

const size = async (p) => (await stat(p)).size;
const folderSize = async (dir) => {
  let total = 0;
  for (const e of await readdir(dir, { withFileTypes: true })) total += e.isDirectory() ? await folderSize(join(dir, e.name)) : await size(join(dir, e.name));
  return total;
};
const mb = (n) => `${(n / 1024 / 1024).toFixed(1)} MB`;
console.log(`Packaged Nexus ${pkg.version} with Electron ${electronVersion}, ${seen.size} bundled packages' licences:`);
console.log(`  ${relative(root, folder)}  ${mb(await folderSize(folder))}`);
console.log(`  ${relative(root, zip)}  ${mb(await size(zip))}`);
console.log(`Run ${join(basename(folder), "Nexus.exe")}.`);
