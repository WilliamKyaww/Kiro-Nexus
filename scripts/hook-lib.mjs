// Shared helpers for Nexus's Kiro guard hooks (docs/tooling.md).
//
// Kiro starts a hook's command in the workspace root and sends the event on stdin, for example
// { "hook_event_name": "PreToolUse", "cwd": "c:\\…", "tool_name": "read_file",
//   "tool_input": { "path": "…" }, "session_id": "…" } (captured on 27 November 2026).
// A PreToolUse hook that exits 2 blocks the tool, and Kiro shows its stderr to the agent.
// Exit 0 lets the tool run. A guard that cannot read the event lets the tool run: the guards are
// a safety net for mistakes, and must never stop Kiro working because of a payload they do not
// understand.
import { realpathSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const repoRoot = realpathSync.native(join(dirname(fileURLToPath(import.meta.url)), "..")).replace(/^[a-z]:/, (d) => d.toUpperCase());

/** The whole of stdin, or what arrived before the timeout. */
export function readStdin(timeoutMs = 3000) {
  return new Promise((done) => {
    let data = "";
    let finished = false;
    const finish = () => { if (!finished) { finished = true; done(data); } };
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (d) => { data += d; });
    process.stdin.on("end", finish);
    process.stdin.on("error", finish);
    setTimeout(finish, timeoutMs).unref();
  });
}

export function parseEvent(raw) {
  try {
    const event = JSON.parse(raw);
    return event && typeof event === "object" && !Array.isArray(event) ? event : null;
  } catch {
    return null;
  }
}

/** Lower case, forward slashes and no doubled slashes, for comparing Windows paths in any text. */
export function normText(text) {
  return String(text ?? "").replace(/\\+/g, "/").replace(/\/{2,}/g, "/").toLowerCase();
}

/** An absolute, normalised path (see normText). Relative paths resolve against `cwd`. */
export function normPath(path, cwd) {
  if (typeof path !== "string" || !path.trim()) return "";
  let p = path.trim().replace(/^["']|["']$/g, "");
  if (p.startsWith("~")) p = (process.env.USERPROFILE ?? process.env.HOME ?? "") + p.slice(1);
  const abs = resolve(typeof cwd === "string" && cwd ? cwd : process.cwd(), p);
  return normText(abs);
}

/** Pipelines (split at ; && || and new lines outside quotes), each a list of `|` segments. */
export function pipelines(command) {
  const out = [];
  let segs = [];
  let cur = "";
  let quote = null;
  const text = String(command ?? "");
  const endSeg = () => { if (cur.trim()) segs.push(cur.trim()); cur = ""; };
  const endPipe = () => { endSeg(); if (segs.length) out.push(segs); segs = []; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) { cur += c; if (c === quote) quote = null; continue; }
    if (c === '"' || c === "'") { quote = c; cur += c; continue; }
    const two = text.slice(i, i + 2);
    if (two === "&&" || two === "||") { endPipe(); i++; continue; }
    if (c === ";" || c === "\n" || c === "\r") { endPipe(); continue; }
    if (c === "|") { endSeg(); continue; }
    cur += c;
  }
  endPipe();
  return out;
}

const CD_VERBS = new Set(["cd", "set-location", "sl", "chdir", "pushd", "push-location"]);
/** The folder a `cd`-like statement moves to, or null. */
export function cdTarget(ws, i) {
  if (!CD_VERBS.has(commandName(ws[i]))) return null;
  const rest = ws.slice(i + 1).filter((w) => !/^-/.test(w));
  return rest[0] ?? null;
}

/** Words of one statement. A quoted string is one word, without its quotes. */
export function words(statement) {
  const out = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m;
  while ((m = re.exec(statement))) out.push(m[1] ?? m[2] ?? m[3]);
  return out;
}

/** A command word without a path, `.exe` or `.cmd`, in lower case: `C:\Git\git.exe` → `git`. */
export function commandName(word) {
  return String(word ?? "").replace(/^(\$\(|@\(|[&.({])+/, "").split(/[\\/]/).pop().replace(/\.(exe|cmd|bat|ps1)$/i, "").toLowerCase();
}

/**
 * Whether word `i` of a statement is where a command starts: the first word, or one after `&`,
 * `{`, `(`, `$(` or `cmd /c`, or a word that opens a script block or subexpression itself.
 */
export function isCommandAt(ws, i) {
  if (i === 0) return true;
  if (/^(\$\(|@\(|[({])/.test(ws[i])) return true;
  return ["&", "{", "(", "$(", "@(", "/c", "/k"].includes(String(ws[i - 1]).toLowerCase());
}

export const allow = () => ({ block: false });
export const block = (reason) => ({ block: true, reason });

/** Run `decide` on the event from stdin and exit as Kiro expects. */
export async function runHook(name, decide) {
  const event = parseEvent(await readStdin());
  if (!event) process.exit(0);
  let verdict;
  try {
    verdict = await decide(event);
  } catch (e) {
    process.stderr.write(`${name}: the guard failed (${e instanceof Error ? e.message : String(e)}), so the tool was allowed.\n`);
    process.exit(0);
  }
  if (verdict?.block) {
    process.stderr.write(`${String(verdict.reason).trim()}\n`);
    process.exit(2);
  }
  process.exit(0);
}

/** True when the module at `url` is the script Node was started with. */
export function isMain(url) {
  if (!process.argv[1]) return false;
  return pathToFileURL(resolve(process.argv[1])).href.toLowerCase() === String(url).toLowerCase();
}
