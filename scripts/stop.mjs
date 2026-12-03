// Ask a running Nexus service to shut down cleanly (releases the workspace lock).
//   npm run stop                       (real profile)
//   npm run stop -- --try              (the try workspace)
//   npm run stop -- --profile <dir>    (any profile)
import { arg, defaultProfile, stopService, tryPaths } from "./launcher-lib.mjs";

const profile = process.argv.includes("--try") ? tryPaths.profile : (arg("profile") ?? defaultProfile());
const result = await stopService(profile);
if (result === "unreachable") {
  console.error("Could not reach the Nexus service.");
  process.exit(1);
}
console.log({ "not-running": "Nexus is not running for this profile.", stopped: "Nexus stopped.", closing: "Shutdown requested; the service is still closing." }[result]);
