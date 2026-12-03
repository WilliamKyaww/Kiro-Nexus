// Windows installer (DEC-061): a setup program for Nexus, made with electron-builder's NSIS
// target from the same app that package-win.mjs puts in the portable zip (DEC-037), so the two
// hold the same files. electron-builder adds what the zip lacks: Nexus's icon and version details
// on Nexus.exe, Start menu and desktop shortcuts, an entry in Installed apps, and an uninstaller.
//   npm run package:installer   build, the zip, then out/installer/Nexus-Setup-<version>-x64.exe
//
// The uninstaller never deletes %APPDATA%\Nexus, where Nexus keeps its settings and the user's
// encrypted provider keys: Electron would call that folder the app's data, so
// deleteAppDataOnUninstall must stay false.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile, rm, stat } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const require = createRequire(import.meta.url);
const { build, Platform, Arch } = require("electron-builder");
const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
const electronVersion = JSON.parse(await readFile(join(root, "node_modules", "electron", "package.json"), "utf8")).version;

/** Also in apps/desktop/src/main.ts, which gives Windows the same id for notifications and the taskbar. */
const APP_ID = "nexus.desktop";

if (process.platform !== "win32") throw new Error("The Windows installer is built on Windows.");

// 1. The portable package, whose resources/app is the installer's app too.
execFileSync(process.execPath, [join(root, "scripts", "package-win.mjs")], { cwd: root, stdio: "inherit" });
const portable = join(root, "out", "Nexus-win32-x64");
const output = join(root, "out", "installer");
await rm(output, { recursive: true, force: true });

// The publisher, as Nexus's licence names its copyright holders.
const holder = /^Copyright \(c\) \d{4} (.+)$/m.exec(await readFile(join(root, "LICENSE"), "utf8"))?.[1]?.trim();
if (!holder) throw new Error("LICENSE names no copyright holder.");
const icon = "apps/desktop/assets/icon.ico";
const rel = (p) => relative(root, p).replace(/\\/g, "/");

// 2. The installer.
await build({
  projectDir: root,
  targets: Platform.WINDOWS.createTarget("nsis", Arch.x64),
  publish: "never",
  config: {
    appId: APP_ID,
    productName: "Nexus",
    copyright: `Copyright (c) 2026 ${holder}`,
    extraMetadata: { author: { name: holder } },
    directories: { app: rel(join(portable, "resources", "app")), output: rel(output), buildResources: "apps/desktop/assets" },
    // The installed runtime, as the zip uses, so nothing is downloaded for Electron.
    electronDist: join(root, "node_modules", "electron", "dist"),
    electronVersion,
    // The repository's layout, as in the zip: the service and the sample are read as files.
    asar: false,
    npmRebuild: false,
    nodeGypRebuild: false,
    // Nexus's code is bundled. With no dependencies in the app's package.json, electron-builder
    // would otherwise copy the repository's production node_modules in beside it.
    files: ["**/*", "!**/node_modules/**"],
    // No auto-update: nothing is published, so no app-update.yml or latest.yml.
    publish: null,
    // As in the zip, without Electron's default app.
    afterPack: async ({ appOutDir }) => { await rm(join(appOutDir, "resources", "default_app.asar"), { force: true }); },
    extraFiles: [
      { from: rel(join(portable, "LICENSE.txt")), to: "LICENSE.txt" },
      { from: rel(join(portable, "THIRD-PARTY-NOTICES.txt")), to: "THIRD-PARTY-NOTICES.txt" },
    ],
    win: { target: "nsis", icon, executableName: "Nexus" },
    nsis: {
      // A wizard: for this user (no administrator) or for everyone, and a folder of one's choice.
      oneClick: false,
      perMachine: false,
      allowToChangeInstallationDirectory: true,
      createDesktopShortcut: true,
      createStartMenuShortcut: true,
      shortcutName: "Nexus",
      installerIcon: icon,
      uninstallerIcon: icon,
      uninstallDisplayName: "Nexus",
      artifactName: "Nexus-Setup-${version}-x64.${ext}",
      deleteAppDataOnUninstall: false,
      runAfterFinish: true,
      // No update block map: nothing is published.
      differentialPackage: false,
      // electron-builder's elevate.exe serves its auto-updater, which Nexus does not use.
      packElevateHelper: false,
    },
  },
});

const setup = join(output, `Nexus-Setup-${pkg.version}-x64.exe`);
if (!existsSync(setup)) throw new Error(`No installer at ${setup}.`);
const mb = (n) => `${(n / 1024 / 1024).toFixed(1)} MB`;
console.log(`Installer for Nexus ${pkg.version} with Electron ${electronVersion}:`);
console.log(`  ${relative(root, setup)}  ${mb((await stat(setup)).size)}`);
console.log("Check it with npm run package:installer-smoke.");
