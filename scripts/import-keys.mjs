// Import provider keys from a .env file into a running Nexus's key vault (DEC-045).
//
//   node scripts/import-keys.mjs <path-to-.env> [--profile <dir>] [--check]
//
// The running service is found through its profile folder (default %APPDATA%\Nexus). The file is
// sent once to the local service, which encrypts each key in the profile's vault. Nothing here
// prints, logs or writes a key value: the report names variables, providers and health only.
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { arg, defaultProfile, readServiceFile } from "./launcher-lib.mjs";

const file = process.argv[2] && !process.argv[2].startsWith("--") ? resolve(process.argv[2]) : null;
if (!file) {
  console.error("Usage: node scripts/import-keys.mjs <path-to-.env> [--profile <dir>] [--check]");
  process.exit(2);
}
const profile = arg("profile") ? resolve(arg("profile")) : defaultProfile();
const info = await readServiceFile(profile);
if (!info) {
  console.error(`No running Nexus service was found for the profile ${profile}. Start Nexus first.`);
  process.exit(3);
}
const base = `http://127.0.0.1:${info.port}/api/v1`;
const control = { authorization: `Bearer ${info.controlSecret}` };
const launch = await fetch(`${base}/launch-codes`, { method: "POST", headers: control }).then((r) => r.json());
const session = await fetch(`${base}/session`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ launchCode: launch.launchCode }) }).then((r) => r.json());
const auth = { authorization: `Bearer ${session.token}` };
const call = async (method, path, body) => {
  const res = await fetch(`${base}${path}`, { method, headers: { ...auth, ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error?.message ?? `HTTP ${res.status}`);
  return data;
};

const text = await readFile(file, "utf8");
const summary = await call("POST", "/keys/import", { text });
console.log(`Imported into ${join(profile, "keys.vault.json")} (encrypted):`);
for (const a of summary.added) console.log(`  added      ${a.name.padEnd(20)} -> ${a.provider}`);
for (const a of summary.duplicates) console.log(`  present    ${a.name.padEnd(20)} -> ${a.provider}`);
for (const a of summary.needsAddress) console.log(`  needs URL  ${a.name.padEnd(20)} -> ${a.provider} (switched off until its base URL is added)`);
for (const s of summary.skipped) console.log(`  skipped    ${s.name.padEnd(20)} (${s.reason})`);

if (process.argv.includes("--check")) {
  console.log("\nChecking every switched-on key (a tiny request to each provider)…");
  await call("POST", "/keys/check-all", {});
  const view = await call("GET", "/keys");
  for (const p of view.providers) {
    for (const k of p.keys) {
      const h = k.health;
      console.log(`  ${(p.enabled && k.enabled ? h.status : "off").padEnd(13)} ${p.name.padEnd(24)} ${k.label.padEnd(20)} ${h.latencyMs ? `${h.latencyMs} ms` : ""}${h.detail ? `  ${h.detail.slice(0, 110)}` : ""}`);
    }
  }
}
