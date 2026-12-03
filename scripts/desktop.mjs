// Launch the Electron desktop app.
//   npm run desktop              the try workspace (.tmp/try), isolated desktop profile
//   npm run desktop -- --real    your real profile (%APPDATA%\Nexus) and its last workspace
//   npm run desktop -- --profile <dir> [--workspace <dir>]
//                                a profile you choose, such as a sample profile where a bot is
//                                already paired, and optionally the workspace to open
// With --profile, a web Nexus already running on that profile is asked to stop first, so this
// one takes over its workspace and its connections. If the desktop app is already open on it,
// that window is brought to the front instead (Electron allows one instance per profile).
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { arg, isAlive, processImage, readServiceFile, repoRoot, stopService, tryPaths } from "./launcher-lib.mjs";

const require = createRequire(import.meta.url);
const electronPath = require("electron");
const real = process.argv.includes("--real");
const profile = arg("profile");
const workspace = arg("workspace");
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
if (profile) {
  env.NEXUS_PROFILE_DIR = resolve(profile);
  if (workspace) env.NEXUS_WORKSPACE = resolve(workspace); else delete env.NEXUS_WORKSPACE;
  const running = await readServiceFile(env.NEXUS_PROFILE_DIR);
  const desktopOpen = !!running && isAlive(running.pid) && /^(electron|nexus)\.exe$/.test(processImage(running.pid) ?? "");
  if (desktopOpen) {
    console.log("The desktop app is already open on this profile: bringing its window to the front.");
  } else {
    const stopped = await stopService(env.NEXUS_PROFILE_DIR);
    if (stopped === "unreachable" || stopped === "closing") {
      console.error(`The Nexus running on ${env.NEXUS_PROFILE_DIR} did not stop. Close it, then run this again.`);
      process.exit(1);
    }
    if (stopped === "stopped") console.log("Stopped the Nexus that was running on this profile.");
    console.log(`Desktop app on the profile ${env.NEXUS_PROFILE_DIR}${env.NEXUS_WORKSPACE ? `, workspace ${env.NEXUS_WORKSPACE}` : ""}`);
  }
} else if (!real) {
  env.NEXUS_PROFILE_DIR = tryPaths.desktopProfile;
  env.NEXUS_WORKSPACE = tryPaths.workspace;
  env.NEXUS_INIT_SAMPLE = "1";
  console.log(`Desktop app on the try workspace: ${tryPaths.workspace}`);
}
const child = spawn(electronPath, [join(repoRoot, "apps", "desktop", "dist", "main.cjs")], { stdio: "inherit", env });
child.on("exit", (code) => process.exit(code ?? 0));
