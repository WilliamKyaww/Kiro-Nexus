// Catch common Git and workspace mistakes in Kiro shell commands (docs/tooling.md).
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { allow, block, cdTarget, commandName, isCommandAt, isMain, normPath, normText, pipelines, repoRoot, runHook, words } from "./hook-lib.mjs";

const TRAILER = /co-authored-by\s*:|generated[- ]with\s*[:[]|🤖|(claude|copilot|kiro|codex|chatgpt|gpt-?\d|openai|anthropic)[^\n]{0,40}(noreply|<[^>\n]*@)/i;

/** Git's subcommand and its arguments, skipping global options such as `-C <dir>` or `-c k=v`. */
export function gitArgs(ws, at) {
  let i = at + 1;
  while (i < ws.length && /^-/.test(ws[i])) i += /^(-C|-c|--git-dir|--work-tree|--namespace)$/.test(ws[i]) ? 2 : 1;
  // `$(git push)` splits into "$(git" and "push)": drop the closing brackets.
  const clean = (w) => String(w).replace(/[)}]+$/, "");
  return { sub: clean(ws[i] ?? "").toLowerCase(), args: ws.slice(i + 1).map(clean) };
}

/** npm's subcommand, skipping options such as `--prefix <dir>`. */
function npmSub(ws, at) {
  let i = at + 1;
  while (i < ws.length && /^-/.test(ws[i])) i += /^(--prefix|-C|--workspace|-w|--cache|--userconfig)$/.test(ws[i]) ? 2 : 1;
  return String(ws[i] ?? "").toLowerCase();
}

const has = (args, ...flags) => args.some((a) => flags.includes(a));
/** A short flag letter given alone or bundled (`-am`), never inside a value. */
const hasShort = (args, letter) => args.some((a) => /^-[a-zA-Z]+$/.test(a) && a.slice(1).includes(letter));
const valuesOf = (args, ...flags) => args.flatMap((a, i) => (flags.includes(a) && args[i + 1] !== undefined ? [args[i + 1]] : []));

function secretScan() {
  const run = spawnSync(process.execPath, [join(repoRoot, "scripts", "secret-scan.mjs")], { cwd: repoRoot, encoding: "utf8", timeout: 50_000 });
  return { ok: run.status === 0, out: `${run.stdout ?? ""}${run.stderr ?? ""}`.trim().split("\n").slice(-6).join("\n") };
}

/** Decide one Git statement: words `ws`, with `git` at `at`. */
function decideGit(ws, at, scan) {
  const { sub, args } = gitArgs(ws, at);
  const stageAll = "Git rule (AGENTS.md, DEC-004): stage only the relevant files by name, then review the staged diff.";
  switch (sub) {
    case "add": {
      const hasNamedPath = args.some(arg => !arg.startsWith("-"));
      const stagesChanges = has(args, "--all", "--update", "--no-ignore-removal") || hasShort(args, "A") || hasShort(args, "u");
      if (has(args, ".", "*", ":/") || (!hasNamedPath && stagesChanges)) return block(stageAll);
      break;
    }
    case "commit": {
      if (has(args, "--all") || hasShort(args, "a")) return block(`${stageAll} \`git commit -a\` stages every tracked change.`);
      if (has(args, "--amend")) return block("Git rule (AGENTS.md): never rewrite history. Make a new commit instead of --amend.");
      const messages = [...valuesOf(args, "-m", "--message"), ...args.filter(a => a.startsWith("--message="))];
      if (TRAILER.test(messages.join("\n"))) return block("Git rule (AGENTS.md): never add Co-authored-by or any other AI attribution to a commit message.");
      const result = scan();
      if (!result.ok) return block(`Security rule (PRD-076): the secret scan failed, so the commit was blocked. Fix the finding, then commit again.\n${result.out}`);
      break;
    }
    case "reset":
      return block("Git rule (AGENTS.md): never reset. Unstage named files with git restore --staged.");
    case "clean":
      if (args.some((a) => a === "--force" || /^-[a-zA-Z]*f/.test(a))) return block("Git rule (AGENTS.md): `git clean -f` deletes untracked files, including Will's demos in .tmp/. Remove named files instead.");
      break;
    case "rebase": case "filter-branch": case "filter-repo": case "replace":
      return block(`Git rule (AGENTS.md): never rewrite history (git ${sub}).`);
    case "checkout": case "switch":
      if (sub === "checkout" && (has(args, ".", "*", ":/") || has(args, "-f", "--force"))) return block("Git rule (AGENTS.md): `git checkout .` or `--force` discards work you did not make. Restore named files only.");
      break;
    case "restore":
      if (has(args, ".", "*", ":/")) return block("Git rule (AGENTS.md): `git restore .` discards work you did not make. Restore named files only.");
      break;
    case "stash":
      if (has(args, "drop", "clear")) return block("Git rule (AGENTS.md): dropping a stash discards work.");
      break;
    case "worktree":
      if (args[0] === "remove" && args.some(a => /(?:^|[\\/])\.tmp[\\/]ui-port[\\/]?$/i.test(a))) return block("STATE.md: keep the .tmp/ui-port worktree.");
      break;
    case "push":
      if (has(args, "--force", "-f", "--force-with-lease", "--mirror", "--delete", "-d", "--prune") || args.some((a) => a.startsWith("+") || a.startsWith("--force") || a.startsWith(":"))) {
        return block("Git rule (AGENTS.md): never force-push, mirror or delete a remote branch.");
      }
      break;
    default:
  }
  return allow();
}

const DEMOS = [".tmp/try", ".tmp/ask-demo"];
const DELETE_VERBS = new Set(["remove-item", "rm", "ri", "del", "rd", "rmdir", "erase"]);

/** Decide one shell command, run in `cwd`. `scan` runs the secret scan (replaced in tests). */
export function decideShell(command, cwd, scan = secretScan) {
  const text = String(command ?? "");
  let where = normPath(cwd || repoRoot);
  const root = normText(repoRoot);
  const worktree = `${root}/.tmp/ui-port`;
  const inside = (abs, dir) => abs === dir || abs.startsWith(`${dir}/`);
  for (const segs of pipelines(text)) {
    for (const seg of segs) {
      const ws = words(seg);
      for (let i = 0; i < ws.length; i++) {
        if (!isCommandAt(ws, i)) continue;
        const to = cdTarget(ws, i);
        if (to !== null) { where = normPath(to, where); continue; }
        const inWorktree = inside(where, worktree) || ws.some((w) => /\.tmp[\\/]+ui-port/i.test(w));
        const name = commandName(ws[i]);
        if (name === "git") {
          const verdict = decideGit(ws, i, scan);
          if (verdict.block) return verdict;
        }
        if (name === "npm" && /^(install|i|ci|add|update|up|uninstall|un|remove|rm|prune|dedupe)$/.test(npmSub(ws, i)) && inWorktree) {
          return block("STATE.md: never run npm install or npm ci in .tmp/ui-port. Its node_modules is a junction to the main folder's, which the install would empty.");
        }
        if (DELETE_VERBS.has(name)) {
          const rest = ws.slice(i + 1);
          const recursive = rest.some((w) => /^-(r|recurse|rf|fr)$/i.test(w) || /^\/s$/i.test(w));
          for (const t of rest.filter((w) => !/^[-/]/.test(w) && !/\$/.test(w))) {
            const abs = normPath(t, where);
            if (recursive && inside(abs, root + "/node_modules")) return block("The main dependency folder is shared with .tmp/ui-port. Keep its installed packages.");
            const demo = DEMOS.find((d) => inside(abs, `${root}/${d}`) || (recursive && inside(`${root}/${d}`, abs)));
            if (demo) return block(`STATE.md: leave Will's demo folder ${demo} alone.`);
            if (abs === worktree || (recursive && inside(abs, worktree))) return block("STATE.md: the worktree .tmp/ui-port is kept at Will's request. Do not delete it or its contents.");
          }
        }
      }
      if (/start nexus/i.test(seg) && (inside(where, worktree) || /\.tmp[\\/]+ui-port/i.test(seg))) return block("STATE.md: never run Start Nexus.bat in .tmp/ui-port. Its install check would run npm ci through the node_modules junction.");
    }
  }
  return allow();
}

export function decide(event, scan = secretScan) {
  const tool = String(event.tool_name ?? "");
  if (tool !== "execute_pwsh" && tool !== "execute_bash" && tool !== "control_pwsh_process") return allow();
  const input = event.tool_input && typeof event.tool_input === "object" ? event.tool_input : {};
  if (typeof input.command !== "string") return allow();
  const cwd = typeof input.cwd === "string" && input.cwd ? normPath(input.cwd, event.cwd) : event.cwd;
  return decideShell(input.command, cwd, scan);
}

if (isMain(import.meta.url)) await runHook("Shell guard", (event) => decide(event));
