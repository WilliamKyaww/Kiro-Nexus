// Smoke check of the Windows installer (DEC-061). It installs Nexus silently, for this user only,
// into a fresh temporary folder outside the repository. It checks the files, Nexus.exe's details,
// the Start menu and desktop shortcuts and the Installed apps entry, then follows the same first
// run as package:smoke (first-run.mjs) with a temporary profile. Last, it uninstalls silently and
// checks that everything the installer added is gone and that %APPDATA%\Nexus, where Nexus keeps
// settings and keys, is as it was.
//   npm run package:installer && npm run package:installer-smoke
// It refuses to run while Nexus is installed or running, or a Nexus shortcut exists, so it never
// replaces or removes a real installation.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { firstRun } from "./first-run.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
const setup = join(root, "out", "installer", `Nexus-Setup-${pkg.version}-x64.exe`);
if (process.platform !== "win32") throw new Error("The Windows installer is checked on Windows.");
if (!existsSync(setup)) throw new Error(`No installer at ${setup}. Run npm run package:installer first.`);
const holder = /^Copyright \(c\) \d{4} (.+)$/m.exec(await readFile(join(root, "LICENSE"), "utf8"))?.[1]?.trim();
const shots = join(root, ".tmp", "installer-smoke");

const ps = (script) => execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script], { encoding: "utf8" }).trim();
const quote = (s) => `'${s.replace(/'/g, "''")}'`;
/** Installed apps entries named Nexus, for this user and for everyone. */
const entries = () => JSON.parse(ps(`ConvertTo-Json -Compress -InputObject @(foreach ($k in 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall','HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall','HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall') { Get-ChildItem $k -ErrorAction SilentlyContinue | Get-ItemProperty | Where-Object { $_.DisplayName -eq 'Nexus' } | ForEach-Object { [pscustomobject]@{ hive = $k; version = $_.DisplayVersion; publisher = $_.Publisher; location = $_.InstallLocation } } })`) || "[]");
const folders = JSON.parse(ps("ConvertTo-Json -Compress @{ programs = [Environment]::GetFolderPath('Programs'); desktop = [Environment]::GetFolderPath('Desktop') }"));
const shortcuts = { "Start menu": join(folders.programs, "Nexus.lnk"), desktop: join(folders.desktop, "Nexus.lnk") };
const target = (lnk) => ps(`(New-Object -ComObject WScript.Shell).CreateShortcut(${quote(lnk)}).TargetPath`);
const running = () => Number(ps("@(Get-Process -Name Nexus -ErrorAction SilentlyContinue).Count"));
const appData = join(process.env.APPDATA ?? "", "Nexus");
const listing = async (dir) => (existsSync(dir) ? (await readdir(dir)).sort().join("|") : null);

// Never touch a real installation.
if (entries().length) throw new Error("Nexus is installed on this computer. Uninstall it before this check, which installs and removes a copy.");
if (running()) throw new Error("A Nexus.exe is running. Quit it before this check.");
for (const [where, lnk] of Object.entries(shortcuts)) if (existsSync(lnk)) throw new Error(`A ${where} shortcut ${lnk} exists; this check would replace and remove it.`);

const base = await mkdtemp(join(tmpdir(), "nexus-installer-"));
if (!relative(root, base).startsWith("..")) throw new Error(`The temporary folder ${base} is inside the repository.`);
// NSIS reads the folder after /D= to the end of the line, unquoted.
const dir = join(base, "Nexus");
if (/\s/.test(dir)) throw new Error(`The temporary folder ${dir} has a space, which a silent install cannot take.`);
const exe = join(dir, "Nexus.exe");
const appDataBefore = await listing(appData);

const checks = [];
const check = (name, ok, detail = "") => { checks.push({ name, ok }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `: ${detail}` : ""}`); };
const waitFor = async (ok, ms) => { for (let t = 0; t < ms; t += 500) { if (await ok()) return true; await new Promise((r) => setTimeout(r, 500)); } return ok(); };

let installed = false;
try {
  execFileSync(setup, ["/S", "/currentuser", `/D=${dir}`], { stdio: "inherit", timeout: 300_000 });
  installed = true;
  const files = ["Nexus.exe", "Uninstall Nexus.exe", "LICENSE.txt", "THIRD-PARTY-NOTICES.txt", "LICENSE.electron.txt", "resources/app/apps/desktop/dist/main.cjs", "resources/app/server/dist/main.mjs", "resources/app/apps/web/dist/index.html", "resources/app/samples/meeting-workspace/meetings/2026-11-24 kickoff.md"];
  const missing = files.filter((f) => !existsSync(join(dir, f)));
  check("installed silently for this user", missing.length === 0, missing.length ? `missing ${missing.join(", ")}` : dir);
  check("no node_modules or default app", !existsSync(join(dir, "resources", "app", "node_modules")) && !existsSync(join(dir, "resources", "default_app.asar")));

  const details = JSON.parse(ps(`$v = (Get-Item ${quote(exe)}).VersionInfo; ConvertTo-Json -Compress @{ product = $v.ProductName; version = $v.FileVersion; company = $v.CompanyName }`));
  check("Nexus.exe's details", details.product === "Nexus" && details.version === pkg.version && details.company === holder, `${details.product} ${details.version}, ${details.company}`);

  for (const [where, lnk] of Object.entries(shortcuts)) {
    const to = existsSync(lnk) ? target(lnk) : "";
    check(`${where} shortcut opens Nexus.exe`, to.toLowerCase() === exe.toLowerCase(), to || `no ${lnk}`);
  }
  const [entry] = entries();
  check("Installed apps entry", entry?.hive.startsWith("HKCU") && entry.version === pkg.version && entry.publisher === holder,
    entry ? `Nexus ${entry.version}, ${entry.publisher}` : "none");

  await firstRun({ exe, appDir: join(dir, "resources", "app"), where: "the installed copy", version: pkg.version, base, shots, check });
} catch (e) {
  check("install", false, e instanceof Error ? e.message.split("\n")[0] : String(e));
} finally {
  if (installed || existsSync(join(dir, "Uninstall Nexus.exe"))) {
    try {
      await waitFor(() => running() === 0, 15_000);
      // The uninstaller copies itself to the temporary folder and goes on from there.
      execFileSync(join(dir, "Uninstall Nexus.exe"), ["/S"], { stdio: "inherit", timeout: 120_000 });
      const gone = await waitFor(() => !existsSync(exe) && entries().length === 0 && Object.values(shortcuts).every((l) => !existsSync(l)), 60_000);
      check("uninstalled silently", gone);
      check("app files removed", !existsSync(exe) && !existsSync(join(dir, "resources")));
      check("shortcuts removed", Object.values(shortcuts).every((l) => !existsSync(l)));
      check("Installed apps entry removed", entries().length === 0);
    } catch (e) {
      check("uninstall", false, e instanceof Error ? e.message.split("\n")[0] : String(e));
    }
  }
  const appDataAfter = await listing(appData);
  check("%APPDATA%\\Nexus as it was", appDataAfter === appDataBefore, appDataBefore === null ? "absent before and after" : "kept");
  for (let i = 0; i < 10; i++) {
    try { await rm(base, { recursive: true, force: true }); break; } catch { await new Promise((r) => setTimeout(r, 500)); }
  }
}
const failed = checks.filter((c) => !c.ok).length;
console.log(`${checks.length - failed} of ${checks.length} checks passed${existsSync(base) ? `; ${base} could not be removed` : ""}. Screenshots: ${relative(root, shots)}`);
process.exit(failed ? 1 : 0);
