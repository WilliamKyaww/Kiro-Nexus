# Kiro development tooling (W4)

This page covers tools that Kiro uses while developing Nexus. They are
separate from Nexus runtime integrations such as AI providers and runtime
MCP (R-S9).

## Inventory (checked on 2026-11-24)

| Location | Found |
| --- | --- |
| Workspace `.kiro/` | `steering/` and `specs/`. There were no skills, hooks or `settings/mcp.json` before this run |
| User `~/.kiro/settings/` | Empty. There was no user `mcp.json` |
| User `~/.kiro/skills/` | Absent |
| User `~/.kiro/powers/` | Only `registries/`, so no installed powers |
| Impeccable at user level | `npx impeccable install` reported an existing **Impeccable 4.5.2** "installed for all projects", stored outside `~/.kiro/skills`. I left it untouched |
| Browsers | Microsoft Edge and Google Chrome (system installs), plus cached Playwright browsers in `%LOCALAPPDATA%\ms-playwright` |

## Integrations

### Impeccable skill: configured and verified

- **Source:**
  - npm package `impeccable@4.10.0`, published from
    <https://github.com/pbakaus/impeccable> (maintainer `paulbakaus`).
  - Apache-2.0. The licence text is copied to
    `.kiro/skills/impeccable/LICENSE`.
- **Install:**
  - Workspace scope, with
    `npx impeccable@4.10.0 install --providers=kiro --scope=project --no-hooks -y`.
  - It wrote `.kiro/skills/impeccable/` (63 files, 2.3 MB). It also put an
    engine binary in `%USERPROFILE%\.impeccable\bin\0.1.27\`, which sits
    outside the repository.
  - I passed `--no-hooks`, so Impeccable did not add a hook of its own.
- **Telemetry:**
  - Telemetry is **on** by default, covering the "roll" request and the
    choice ping.
  - Every Kiro invocation in this run set `IMPECCABLE_NO_TELEMETRY=1` and
    `DO_NOT_TRACK=1`.
  - I didn't change the global setting. A human can turn it off for good
    with `npx impeccable telemetry off`.
- **Purpose:** wireframe critique, the mechanical anti-pattern detector, and
  accessibility and layout checks (R-K2).
- **Verification:**
  1. Kiro listed the skill as `skill::impeccable` and loaded it.
  2. `impeccable context` ran.
  3. `impeccable detect` over `wireframe/` found one real issue: a
     cream-palette warning. I fixed it, and a re-run returned `[]`.
  4. `impeccable shot` rendered the page at 1440×900 and 390×844. The
     390-pixel render exposed a squashed layout and a review bar that showed
     even when hidden. Both are fixed and checked in a new render.
- **No sign-in needed.** `npx impeccable login` is optional, and I did not
  use it.

### Microsoft Playwright MCP: server verified, but Kiro registration needs a human

- **Source:** npm `@playwright/mcp@0.0.86`, from
  <https://github.com/microsoft/playwright-mcp>. Apache-2.0. Its server
  reports Playwright `1.66.0-alpha-2026-11-18`.
- **Purpose:** to drive the web UI in an isolated, headless browser with
  synthetic data (R-K3).
- **Verification, using the Nexus stdio MCP client in
  `scripts/mcp-smoke.mjs`:** all 6 checks passed.
  1. The server initialised.
  2. Tool discovery returned 25 tools.
  3. The wireframe loaded in the no-key state.
  4. The fixed demo changes opened the note with the first change.
  5. Next moved to the issue page.
  6. Reject reversed the date and asked for feedback.

  Rerun it with `node scripts/mcp-smoke.mjs`.
- **Defect found:** I first allowed `--allowed-origins http://127.0.0.1`.
  Edge then blocked `http://127.0.0.1:<port>`, because the allowed origin
  must include the port. The smoke test now uses a fixed port (47101), and
  the configuration below names every origin with its port.
- **Blocked:** Kiro's permission policy refuses agent writes to
  `.kiro/settings/`, so I could not register the server with Kiro. I did
  not try to work around the policy. As a result, **discovery by Kiro
  itself is unverified.**
- **Human action needed:**
  1. In Kiro, open the MCP configuration with the command palette:
     **"Kiro: Open workspace MCP config (JSON)"**. You can also create
     `.kiro/settings/mcp.json` by hand.
  2. Paste the configuration below and save.
  3. Open the **MCP Servers** view in the Kiro panel and confirm that
     `playwright` shows as connected with its tools listed. Approve the
     server if Kiro asks.

```json
{
  "mcpServers": {
    "playwright": {
      "command": "npx",
      "args": ["--yes", "@playwright/mcp@0.0.86", "--isolated", "--headless",
               "--browser", "msedge",
               "--allowed-origins", "http://127.0.0.1:47101;http://127.0.0.1:47100",
               "--output-dir", ".tmp/playwright-mcp"],
      "disabled": false,
      "autoApprove": []
    }
  }
}
```

Port 47101 is the wireframe (`node scripts/serve-static.mjs wireframe
47101`), and 47100 is the fixed port `npm run try` uses for the app. The
configuration holds no credentials.

### Review and reversal hooks, as first verified on 24 November

- **Files:**
  - `.kiro/hooks/review-tests-on-agent-edit.json` uses the `PostToolUse`
    trigger and matches `fs_write`, `str_replace`, `fs_append`,
    `smart_relocate` and `semantic_rename`.
  - `.kiro/hooks/review-tests-on-save.json` uses the `PostFileSave`
    trigger, matching on the path regex.
  - Both run `node scripts/hook-review-tests.mjs`.
- **Behaviour:**
  1. The script reads the hook event from stdin.
  2. It ignores edits outside `server/src/review/`, `server/src/workspace/`
     and `packages/schema/src/review.ts`.
  3. It runs `vitest run server/src/review server/src/workspace`, which is
     47 tests.
  4. It appends one line to `.tmp/hooks/review-tests.log`:
     `<time> PASS|FAIL trigger=… file=… tests="…" duration=…`.
- **Verification (Kiro, 2026-11-24, in the session that created the
  hooks):**
  - Kiro's message said the hooks would be active "on the next session
    start", but both fired in the same session.
  - The first firings logged `FAIL … tests="no tests"`. Kiro starts hooks
    with a lower-case drive letter (`c:\…`), and Vitest on Windows then
    loads two copies of itself ("failed to find the runner"). The script
    now normalises the path.
  - After the fix, both triggers logged
    `PASS … tests="47 passed (47)"`.
  - A deliberate regression in `server/src/review/spans.ts` was logged as
    `FAIL … tests="3 failed | 44 passed (47)"` by both triggers. After the
    revert, the log showed `PASS`.
- **Second fix:** the script first matched watched paths anywhere in the
  event. A `STATE.md` write whose *text* named `review.ts` therefore started
  a run, and logged `file=(unknown)`. The script now reads only path fields
  (`path`, `file_path` and similar). It was checked with three simulated
  events: a Windows-path tool edit (runs), a save event (runs) and a
  content-only mention (ignored).
- **Known cost:** an agent edit fires both hooks, because the IDE also saves
  the file, so the tests run twice (about 3 s each). Both are kept: the save
  hook covers human edits, and the tool hook covers agent edits in contexts
  without an IDE save.

### Current custom hooks, 28 November 2026

| Registration in `.kiro/hooks/` | Trigger | Action and scope |
| --- | --- | --- |
| `source-boundary-guard.json` | PreToolUse on the named file, search, shell and delegated-context tools | `scripts/hook-source-guard.mjs` checks explicit paths, working directories and literal shell text for both internal-tools folder spellings. It permits Nexus documentation to discuss the boundary. It never opens the target to classify it. |
| `shell-guard.json` | PreToolUse on `execute_pwsh`, `execute_bash` and `control_pwsh_process` when a command is present | `scripts/hook-shell-guard.mjs` checks common bulk-staging and history-rewriting commands, inline AI attribution, force pushes, protected demo/worktree deletions and installs through the shared worktree. A detected commit runs the existing secret scan. |
| `review-tests-on-agent-edit.json` | PostToolUse on the matched editing tools | `scripts/hook-review-tests.mjs` runs the workspace and review tests when a watched path is present. |
| `review-tests-on-save.json` | PostFileSave on the registered paths | Same action for IDE saves. An agent edit may fire both registrations. |

The two pre-tool hooks share `scripts/hook-lib.mjs`. A matched refusal returns 2 with the reason on stderr. Ordinary allowed events return 0. Treat these as reminders for recognisable mistakes. Unknown or malformed events fail open. Shell aliases, computed paths, filesystem indirection, other tools and work outside Kiro remain subject to the project instructions. Approval for branches, publishing or pushes comes from Will’s request. A passing hook has no bearing on that authority. Review commit messages from files and inspect the staged diff manually. [Kiro hook actions](https://kiro.dev/docs/hooks/actions/)

**Run the checks from the Nexus root**

1. `npm run test:hooks` (or `node --test scripts/hook-guards.test.mjs`). The 32 tests exercise synthetic allow/refuse cases, script exit codes and the four registrations. The suite passes command strings as event data.
2. `node scripts/hook-review-tests.mjs --force` runs the focused tests and prints the outcome. It prefers `vitest.config.ts`, then the existing `.tmp/vitest.config.ts`. Manual mode exits 0 for PASS, 1 for FAIL and 2 for SKIP when both configs are absent. In post-tool/save mode results are advisory and recorded in `.tmp/hooks/review-tests.log`.
3. For an IDE smoke check in a fresh Kiro session, use an ordinary allowed read of `STATE.md` and a harmless refused command such as `git add -A --dry-run`. Check that the refusal is displayed and that the index is untouched. Use a synthetic stdin event to exercise protected path handling. The audit ran the action commands directly. A fresh Kiro dispatch of the two final guard registrations is still unverified.

The interrupted run left an earlier focused-hook log entry with 156 passing tests on 27 November. During this audit a sandboxed run failed in the test build on directory access. The same suite passed against the temporary config outside that restriction. See the [audit record](journal/2026-11-28.md).
