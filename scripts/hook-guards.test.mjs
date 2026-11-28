// Tests for the Kiro guard hooks (docs/tooling.md). Run with `npm run test:hooks`.
// They use Node's own test runner, so they need no dependency and no Vitest configuration.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { repoRoot } from "./hook-lib.mjs";
import * as shellGuard from "./hook-shell-guard.mjs";
import * as sourceGuard from "./hook-source-guard.mjs";

const TOOLS = "C:\\Users\\willi\\Documents\\Verdanta Internal Tools";
const MS = `${TOOLS}\\Manuscript`;
const ROOT = repoRoot;
const ev = (tool_name, tool_input, cwd = ROOT) => ({ hook_event_name: "PreToolUse", cwd, tool_name, tool_input });
const pwsh = (command, cwd = null) => ev("execute_pwsh", { command, description: "test", cwd, run_in_background: false, timeout: null });

const src = (event) => sourceGuard.decide(event).block;
const scanOk = () => ({ ok: true, out: "" });
const scanFails = () => ({ ok: false, out: "Secret scan FAILED: key pattern in docs/x.md" });
const sh = (command, cwd = null, scan = scanOk) => shellGuard.decide(pwsh(command, cwd), scan).block;

describe("source boundary guard: file tools", () => {
  it("keeps documents, launchers and media inside the protected roots closed", () => {
    for (const p of ["README.md", "package.json", "docs/guide.md", "start.bat", "shots/screen.png"]) {
      assert.equal(src(ev("read_file", { path: MS + "/" + p })), true, p);
    }
  });

  it("refuses Manuscript's source, tests, configuration and history", () => {
    for (const p of ["apps\\web\\src\\App.tsx", "apps\\web\\src\\notes\\README.md", "vitest.config.ts", "biome.json", ".git\\HEAD", "e2e\\graph.spec.ts", "scripts\\dev.mjs", "tsconfig.base.json", "node_modules\\x\\README.md"]) {
      assert.equal(src(ev("read_file", { path: `${MS}\\${p}` })), true, p);
    }
  });

  it("refuses every other internal tool, and the misspelled folder", () => {
    assert.equal(src(ev("read_file", { path: `${TOOLS}\\Temporal\\README.md` })), true);
    assert.equal(src(ev("read_file", { path: `${TOOLS}\\README.md` })), true);
    assert.equal(src(ev("read_file", { path: "C:\\Users\\willi\\Documents\\Verdanta\\Internal Tools\\Manuscript2\\x.md" })), true);
  });

  it("matches the folder whatever the drive letter case and slashes", () => {
    assert.equal(src(ev("read_file", { path: "c:/users/willi/documents/verdanta internal tools/manuscript/apps/web/src/a.ts" })), true);
    assert.equal(src(ev("read_file", { path: "C:\\\\Users\\\\willi\\\\Documents\\\\Verdanta Internal Tools\\\\Manuscript\\\\src\\\\a.ts" })), true);
  });

  it("leaves Nexus and look-alike folders alone", () => {
    assert.equal(src(ev("read_file", { path: join(ROOT, "STATE.md") })), false);
    assert.equal(src(ev("read_file", { path: "apps/web/src/App.tsx" })), false);
    assert.equal(src(ev("read_file", { path: "C:\\Users\\willi\\Documents\\Verdanta Internal Tools2\\a.ts" })), false);
  });

  it("never lets read_code open anything there", () => {
    assert.equal(src(ev("read_code", { path: `${MS}\\README.md`, explanation: "x" })), true);
  });

  it("refuses folder listings including the protected root", () => {
    assert.equal(src(ev("list_directory", { path: TOOLS })), true);
    assert.equal(src(ev("list_directory", { path: `${MS}\\apps`, depth: 3 })), true);
    assert.equal(src(ev("list_directory", { path: `${TOOLS}\\Temporal` })), true);
    assert.equal(src(ev("list_directory", { path: `${MS}\\.git` })), true);
  });

  it("never writes, moves or deletes there", () => {
    assert.equal(src(ev("fs_write", { path: `${MS}\\notes.md`, text: "x" })), true);
    assert.equal(src(ev("str_replace", { path: `${MS}\\README.md`, oldStr: "a", newStr: "b" })), true);
    assert.equal(src(ev("delete_file", { targetFile: `${MS}\\README.md`, explanation: "x" })), true);
    assert.equal(src(ev("smart_relocate", { sourcePath: "docs/a.md", destinationPath: `${MS}\\a.md` })), true);
    assert.equal(src(ev("fs_write", { path: ".kiro/specs/manuscript-inspired/requirements.md", text: `Mentions ${MS} in text only` })), false);
    assert.equal(src(ev("read_file", { paths: [`${MS}/README.md`] })), true);
  });

  it("never hands a sub-agent a file from there, though a prompt may name the folder to forbid it", () => {
    assert.equal(src(ev("invoke_sub_agent", { name: "general-task-execution", prompt: "x", explanation: "x", contextFiles: [{ path: `${MS}\\README.md` }] })), true);
    assert.equal(src(ev("invoke_sub_agent", { name: "general-task-execution", prompt: `Never open ${TOOLS}.`, explanation: "x" })), false);
  });
});

describe("source boundary guard: shell commands", () => {
  const shSrc = (command, cwd = null) => src(pwsh(command, cwd));

  it("blocks reads, listings and launch scripts inside the protected roots", () => {
    for (const command of ["Get-Content README.md", "Get-ChildItem .", "npm run web"]) {
      assert.equal(shSrc(command, MS), true, command);
    }
    assert.equal(shSrc('Get-ChildItem "' + TOOLS + '"'), true);
    assert.equal(shSrc('Get-Content README.md', ROOT), false);
  });

  it("refuses reading source by path, from the tool's folder, or after cd", () => {
    assert.equal(shSrc(`Get-Content "${MS}\\apps\\web\\src\\main.tsx"`), true);
    assert.equal(shSrc("type apps\\web\\src\\main.tsx", MS), true);
    assert.equal(shSrc(`cd "${MS}"; Get-Content apps\\web\\src\\a.ts`), true);
    assert.equal(shSrc(`Set-Location "${MS}" && cat vitest.config.ts`), true);
    assert.equal(shSrc(`rg useState "${MS}"`), true);
  });

  it("refuses reading files the guard cannot name", () => {
    assert.equal(shSrc(`Get-ChildItem "${MS}" -Recurse | Select-String "useEffect"`), true);
    assert.equal(shSrc(`Get-ChildItem "${MS}\\apps" -Recurse -Filter *.ts | ForEach-Object { Get-Content $_ }`), true);
    assert.equal(shSrc(`[IO.File]::ReadAllText("${MS}\\apps\\a.ts")`), true);
    assert.equal(shSrc(`node -e "require('fs').readFileSync('${MS.replace(/\\/g, "/")}/a.ts')"`), true);
  });

  it("refuses copying assets out of the internal repositories", () => {
    assert.equal(shSrc(`Copy-Item "${MS}\\docs\\screenshots\\graph.png" docs/design/references/manuscript/graph.png`), true);
    assert.equal(shSrc(`Copy-Item "${MS}\\apps" .tmp/x -Recurse`), true);
    assert.equal(shSrc(`Copy-Item "${MS}\\README.md" .tmp/readme.md`), true);
  });

  it("refuses writes, Git and package changes there", () => {
    assert.equal(shSrc(`Set-Content "${MS}\\x.md" hi`), true);
    assert.equal(shSrc(`Write-Output hi > "${MS}\\x.txt"`), true);
    assert.equal(shSrc(`Remove-Item "${MS}\\.dev-vault" -Recurse`), true);
    assert.equal(shSrc(`git -C "${MS}" log --oneline`), true);
    assert.equal(shSrc("git status", MS), true);
    assert.equal(shSrc("npm install", MS), true);
  });

  it("ignores commands that do not touch the internal tools", () => {
    assert.equal(shSrc("Get-Content README.md; git log --oneline -3"), false);
    assert.equal(shSrc("Get-ChildItem apps -Recurse | Select-String useState"), false);
  });
});

describe("shell guard: Git", () => {
  it("stages files by name only", () => {
    for (const c of ["git add -A", "git add .", "git add --all", "git add -u", "git commit -am 'x'", "git commit -a -m x"]) assert.equal(sh(c), true, c);
    assert.equal(sh("git add STATE.md docs/tooling.md"), false);
  });

  it("checks inline commit messages and the scan without opening message files", () => {
    assert.equal(sh('git commit -m "docs: update" -m "Co-authored-by: Kiro"'), true);
    assert.equal(sh("git commit -F msg.txt", null, scanFails), true);
    assert.equal(sh('git commit -m "fix: x"'), false);
    assert.equal(sh("git log -1 --format=%B | Select-String 'Co-authored-by'"), false);
  });

  it("blocks amends, resets and history rewriting", () => {
    for (const c of ["git commit --amend --no-edit", "git rebase -i HEAD~3", "git reset --hard HEAD~1", "git clean -fd", "git filter-branch --all", "git stash drop", "git checkout .", "git restore .", "git checkout -f main"]) {
      assert.equal(sh(c), true, c);
    }
    assert.equal(sh("git reset HEAD docs/x.md"), true);
    assert.equal(sh("git restore --staged docs/x.md"), false);
  });

  it("allows unstaging a named file and protects the retained worktree", () => {
    assert.equal(sh("git restore --staged vitest.config.ts"), false);
    assert.equal(sh("git worktree remove .tmp/ui-port"), true);
    assert.equal(sh("git add -u -- docs/tooling.md"), false);
    assert.equal(sh("Remove-Item -Recurse .tmp"), true);
  });

  it("blocks force pushes while the agent checks session authority for ordinary Git", () => {
    for (const c of ["git push --force origin main", "git push --force-with-lease", "git push origin +main"]) assert.equal(sh(c), true, c);
    for (const c of ["git fetch", "git branch", "git status", "git push origin main"]) assert.equal(sh(c), false, c);
  });

  it("finds Git behind a full path, & or cmd /c, but not inside text", () => {
    assert.equal(sh('& "C:\\Program Files\\Git\\cmd\\git.exe" add -A'), true);
    assert.equal(sh("cmd /c git reset"), true);
    assert.equal(sh("$(git reset)"), true);
    assert.equal(sh('Write-Output "git add -A"'), false);
    assert.equal(sh("echo git push"), false);
  });

  it("allows ordinary Git", () => {
    for (const c of ["git --no-pager status --short", "git --no-pager diff --staged", "git log --oneline -8", "git -C .tmp/ui-port checkout --detach main", "git show HEAD:vitest.config.ts"]) assert.equal(sh(c), false, c);
  });
});

describe("shell guard: the worktree and Will's folders", () => {
  const worktree = join(ROOT, ".tmp", "ui-port");

  it("never installs packages in the worktree", () => {
    assert.equal(sh("npm ci", worktree), true);
    assert.equal(sh("npm install", join(worktree, "apps")), true);
    assert.equal(sh("cd .tmp/ui-port; npm install"), true);
    assert.equal(sh("npm --prefix .tmp/ui-port install"), true);
    assert.equal(sh("npm ci"), false);
    assert.equal(sh("npm run build", worktree), false);
  });

  it("never starts the worktree's launcher", () => {
    assert.equal(sh('& ".\\Start Nexus.bat"', worktree), true);
    assert.equal(sh('& ".tmp\\ui-port\\Start Nexus.bat"'), true);
  });

  it("never deletes node_modules, the worktree or Will's demos", () => {
    assert.equal(sh("Remove-Item -Recurse -Force .tmp/ui-port/node_modules"), true);
    assert.equal(sh("Remove-Item -Recurse -Force node_modules"), true);
    assert.equal(sh("Remove-Item .tmp/ui-port"), true);
    assert.equal(sh("Remove-Item .tmp/try/notes/a.md"), true);
    assert.equal(sh("rm -r .tmp/ask-demo"), true);
    assert.equal(sh("Remove-Item .tmp/r7/before.log"), false);
    assert.equal(sh("Remove-Item -Recurse .tmp/manuscript-study/frames"), false);
  });

  it("ignores other tools", () => {
    assert.equal(shellGuard.decide(ev("read_file", { path: "x" }), scanOk).block, false);
  });
});

describe("the hook scripts as Kiro runs them", () => {
  const run = (script, input) => spawnSync(process.execPath, [join(ROOT, "scripts", script)], { input, encoding: "utf8", cwd: ROOT, timeout: 20_000 });

  it("exit 2 with the rule on stderr when blocking", () => {
    const r = run("hook-shell-guard.mjs", JSON.stringify(pwsh("git add -A")));
    assert.equal(r.status, 2);
    assert.match(r.stderr, /stage only the relevant files by name/);
    const s = run("hook-source-guard.mjs", JSON.stringify(ev("read_file", { path: `${MS}\\apps\\web\\src\\App.tsx` })));
    assert.equal(s.status, 2);
    assert.match(s.stderr, /Source boundary/);
  });

  it("exit 0 when allowing, and for input they cannot read", () => {
    assert.equal(run("hook-shell-guard.mjs", JSON.stringify(pwsh("git status"))).status, 0);
    assert.equal(run("hook-source-guard.mjs", JSON.stringify(ev("read_file", { path: "STATE.md" }))).status, 0);
    assert.equal(run("hook-shell-guard.mjs", "not json").status, 0);
    assert.equal(run("hook-source-guard.mjs", "").status, 0);
  });
});

describe("workspace hook registration", () => {
  for (const [name, trigger, tool, script] of [
    ["shell-guard", "PreToolUse", "execute_pwsh", "hook-shell-guard"],
    ["source-boundary-guard", "PreToolUse", "read_file", "hook-source-guard"],
    ["review-tests-on-save", "PostFileSave", "server/src/workspace/service.ts", "hook-review-tests"],
    ["review-tests-on-agent-edit", "PostToolUse", "str_replace", "hook-review-tests"],
  ]) {
    it(name, () => {
      const config = JSON.parse(readFileSync(join(ROOT, ".kiro", "hooks", name + ".json"), "utf8"));
      assert.equal(config.version, "v1");
      const [hook] = config.hooks;
      assert.equal(hook.trigger, trigger);
      assert.match(tool, new RegExp(hook.matcher));
      assert.equal(hook.action.type, "command");
      assert.equal(hook.action.command, "node scripts/" + script + ".mjs");
    });
  }
});
