// What every desktop package holds, whatever the system (DEC-037, DEC-142): Nexus's app in the
// repository's layout, which Electron loads from resources/app, and the licence notices for the
// packages bundled into it. package-win.mjs and package-linux.mjs add their own runtime around it.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

/** Copies the built app into `app` (a resources/app folder), without source maps. Run build.mjs first. */
export async function assembleApp(root, app) {
  const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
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
}

/**
 * Writes LICENSE.txt (Nexus's) and THIRD-PARTY-NOTICES.txt into `folder`: the licence of every
 * production dependency, whose code is inside the bundles. `electronLicence` names the file that
 * holds Electron's licence in this package. Returns how many packages the notices list.
 */
export async function writeLicences(root, folder, { title, electronVersion, electronLicence, eol }) {
  await writeFile(join(folder, "LICENSE.txt"), (await readFile(join(root, "LICENSE"), "utf8")).replace(/\r?\n/g, eol));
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
    title,
    "",
    `The Electron runtime (${electronVersion}) is under the MIT licence in ${electronLicence}, and the`,
    "Chromium components it contains are listed in LICENSES.chromium.html.",
    "",
    "The packages below are bundled into Nexus's own JavaScript files.",
    ...[...seen].sort(([a], [b]) => a.localeCompare(b)).flatMap(([id, n]) => ["", "=".repeat(72), `${id} (${n.license})`, "=".repeat(72), "", n.text]),
    "",
  ].join(eol);
  await writeFile(join(folder, "THIRD-PARTY-NOTICES.txt"), notices);
  return seen.size;
}
