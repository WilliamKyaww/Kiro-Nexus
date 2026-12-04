// Linux packages (DEC-142): a .deb for Debian, Ubuntu and their relatives, and an AppImage for other
// distributions, made with electron-builder from the same app as the Windows packages
// (package-app.mjs). Linux packages are built on Linux: the GitHub workflow linux.yml runs this on
// Ubuntu, then package-linux-smoke.mjs.
//   npm run package:linux   build, then out/linux/nexus_<version>_amd64.deb and
//                           out/linux/Nexus-<version>-x86_64.AppImage
//
// The .deb installs to /opt/Nexus with a nexus command and a menu entry. Its install script sets
// up Electron's sandbox, with an AppArmor profile where Ubuntu 24.04 and later need one. Nexus
// keeps its settings and encrypted keys in ~/.config/Nexus, which removing the package leaves.
import { mkdir, readFile, rm, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { assembleApp, writeLicences } from "./package-app.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const require = createRequire(import.meta.url);
const { build, Platform, Arch } = require("electron-builder");
const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
const electronVersion = JSON.parse(await readFile(join(root, "node_modules", "electron", "package.json"), "utf8")).version;
const electronDist = join(root, "node_modules", "electron", "dist");

if (process.platform !== "linux") throw new Error("The Linux packages are built on Linux (the GitHub workflow linux.yml does it on Ubuntu).");
// Electron 45 fetches its runtime when asked (its install.js), not when npm installs it.
if (!existsSync(join(electronDist, "electron"))) {
  execFileSync(process.execPath, [join(root, "node_modules", "electron", "install.js")], { cwd: root, stdio: "inherit" });
}
if (!existsSync(join(electronDist, "electron"))) throw new Error(`No Linux Electron runtime at ${electronDist}`);

const out = join(root, "out", "linux");
const app = join(out, "app");
const extra = join(out, "extra");
const rel = (p) => relative(root, p).replace(/\\/g, "/");

// 1. Nexus's own build, then the app and its notices.
execFileSync(process.execPath, [join(root, "scripts", "build.mjs")], { cwd: root, stdio: "inherit" });
await rm(out, { recursive: true, force: true });
await mkdir(extra, { recursive: true });
await assembleApp(root, app);
const bundled = await writeLicences(root, extra, {
  title: "Third-party software in Nexus for Linux", electronVersion, electronLicence: "LICENSE.electron.txt", eol: "\n",
});

// The publisher, as Nexus's licence names its copyright holders.
const holder = /^Copyright \(c\) \d{4} (.+)$/m.exec(await readFile(join(root, "LICENSE"), "utf8"))?.[1]?.trim();
if (!holder) throw new Error("LICENSE names no copyright holder.");

// 2. The packages.
await build({
  projectDir: root,
  targets: Platform.LINUX.createTarget(["deb", "AppImage"], Arch.x64),
  publish: "never",
  config: {
    appId: "nexus.desktop",
    productName: "Nexus",
    copyright: `Copyright (c) 2026 ${holder}`,
    extraMetadata: { author: { name: holder } },
    directories: { app: rel(app), output: rel(out), buildResources: "apps/desktop/assets" },
    // The installed runtime, as on Windows, so nothing is downloaded for Electron.
    electronDist,
    electronVersion,
    // The repository's layout, as on Windows: the service and the sample are read as files.
    asar: false,
    npmRebuild: false,
    nodeGypRebuild: false,
    files: ["**/*", "!**/node_modules/**"],
    publish: null,
    afterPack: async ({ appOutDir }) => { await rm(join(appOutDir, "resources", "default_app.asar"), { force: true }); },
    extraFiles: [
      { from: rel(join(extra, "LICENSE.txt")), to: "LICENSE.txt" },
      { from: rel(join(extra, "THIRD-PARTY-NOTICES.txt")), to: "THIRD-PARTY-NOTICES.txt" },
    ],
    linux: {
      executableName: "nexus",
      icon: "apps/desktop/assets/icon.png",
      category: "Office",
      synopsis: "Markdown notebook and project board",
      description: pkg.description,
      maintainer: `${holder} <https://github.com/WilliamKyaww/Kiro-Nexus>`,
      vendor: holder,
    },
    deb: { artifactName: "nexus_${version}_amd64.${ext}" },
    appImage: { artifactName: "Nexus-${version}-x86_64.${ext}" },
  },
});

const files = [join(out, `nexus_${pkg.version}_amd64.deb`), join(out, `Nexus-${pkg.version}-x86_64.AppImage`)];
const mb = (n) => `${(n / 1024 / 1024).toFixed(1)} MB`;
console.log(`Linux packages for Nexus ${pkg.version} with Electron ${electronVersion}, ${bundled} bundled packages' licences:`);
for (const f of files) {
  if (!existsSync(f)) throw new Error(`No package at ${f}.`);
  console.log(`  ${rel(f)}  ${mb((await stat(f)).size)}`);
}
console.log("Check them with npm run package:linux-smoke -- deb (after installing it) or appimage.");
