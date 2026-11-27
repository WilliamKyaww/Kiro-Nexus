# State

- **Date updated:** 2026-11-27 (Astra 6.2's R7 review is recorded; the UI
  port and the second sample wait in the worktree `.tmp/ui-port`)
- **R7 review: both parts not ready for sign-off.** Astra 6.2 reviewed the
  R6 repairs and the wireframe features through `2905f7a` and found R7-1 to
  R7-17: seven high, eight medium and two low
  (`docs/reviews/2026-11-27-r7-review.md`). Six R6 findings are only partly
  resolved, and nine of the 14 wireframe requirements are only partly met.
  The reviewer advises fixing R7-1 to R7-7, which change what is in a user's
  files or what Nexus says they establish, before treating that code as the
  baseline for the visual port. Kiro has reproduced and repaired none of
  them yet.
- **Active phase:** waiting for Will. Two decisions are open:
  1. **The R7 repairs:** which findings, and when. They are not authorised
     yet.
  2. **Integration:** the UI port (`.kiro/specs/ui-port/`, tasks 1 to 6
     done except the integration) is still off `main`. Kiro's
     recommendation: fast-forward `main` now and repair on top. The port
     changes four of the files the findings cite (R7-6, R7-7, R7-11, R7-12,
     R7-14), so repairing first and porting second would mean redoing those
     screens.
  Slice C's live check (task 5) is still waiting for Will's free key.
- **Also done on 27 November, at Will's request:** a second sample
  workspace, `samples/making-of-nexus/`, built from the project's own
  history (DEC-035). It is committed in the worktree, after the UI port.
- **Hein is unavailable** (Will, 2026-11-25): Will and Kiro continue on their
  own. `PROJECT-HANDOVER.md` was written for Hein and is kept as an overview;
  its "What is left" sections 6.2 and 6.3 are now largely built.
- **Last spec:** `.kiro/specs/backlinks-completion/` tasks 1 to 5 are done.
  Also in run 6: `.kiro/specs/appearance/` (tasks 1 to 7) and
  `.kiro/specs/edit-first-journey/` task 5a.
  `.kiro/specs/reminders/` task 6 (event writing and click-through on a real
  event) is still Hein's.
- **Also touched in run 5:**
  - `.kiro/specs/ask-readonly/` (task 10);
  - `.kiro/specs/board-calendar/` (task 5);
  - `.kiro/specs/edit-first-journey/` (task 6).
- **Baselines:**
  - `2310608` for Phase 1: Will ran the app and reported the defects,
    Codex independently reproduced them, and Kiro implemented and tested
    the fixes (`docs/reviews/2026-11-24-phase1-defects.md`).
  - `e61a3d4` for the corrective pass: independently reviewed, with six
    defects reported by Will
    (`docs/reviews/2026-11-24-e61a3d4-corrective.md`).
- **PRD:** approved by Will at `7b775cd`, with amendments 1 to 4 (DEC-011
  to DEC-014).

## Authorisation

- **UI port (granted by Will on 2026-11-26: "Start the UI port."): built
  and verified in the worktree. The R7 report is back and recorded;
  integration waits for Will's decision on its order with the R7 repairs**
  (the milestone log below). Spec: `.kiro/specs/ui-port/`. Move the working app to the
  wireframe's design (DEC-026), which Will chose on 25 November to adopt
  without waiting for Hein. Kiro's reading, as for the earlier runs: native
  spec self-review, routine reversible decisions and verified local commits
  are allowed; pushing needs a separate request. Boundaries as before:
  fictional data, Will's demos and keys left alone, the `vitest.config.ts`
  deletion kept, no new dependency, behaviour unchanged. Astra 6.2 is
  reviewing `67aeca0..2905f7a` meanwhile, on its own copy in
  `.tmp/review-r7/`; leave that folder alone.
  - **Isolation from the review (Will: "Make sure nothing interferes"):**
    - The port is built in a detached Git worktree, `.tmp/ui-port` (no
      branch), at `e82acd4`. Its commits stay off `main` until the review
      report is back; then `main` is fast-forwarded to them.
    - The main folder is left exactly as Astra found it: `HEAD` at
      `e82acd4`, no edits, no builds and no test runs there.
    - The worktree shares only `node_modules` (a directory junction), read
      only. Its builds, test results and services are its own.
    - Before every build or test run, Kiro waits until no process of
      `.tmp/review-r7` is running, so neither side's timing-sensitive tests
      compete for the CPU (`.tmp/kiro-port-hold/wait-for-reviewer.ps1`).
      `mcp:smoke`, which uses the fixed port 47101, runs only then too.

- **Wireframe features run (granted by Will on 2026-11-25: "You know what
  to do. Implement what's left from what we found, before we update the
  UI. Continue."): used up.** All six tasks are done and committed (the
  milestone log below). Spec: `.kiro/specs/wireframe-features/`.
  - **Scope:** the features `PROJECT-HANDOVER.md` sections 6.2 and 6.3
    found missing: section links unavailable without a workspace; note
    times and recent notes; Ctrl+K search over notes and issues; calendar
    events, the agenda, event click-through and scheduled reminders; card
    ordering and adding an issue in a column; assignee; activity; the
    graph; the New menu, workspace switcher and projects list.
  - **Hein is unavailable** (Will, 2026-11-25), so his board and calendar
    tasks (`.kiro/specs/board-calendar/` 4.1 to 4.3) are in this run. The
    final visual design is the next slice, the UI port.
  - **Kiro's reading:** "You know what to do" allows native spec
    self-review, routine reversible decisions and verified local commits,
    as in earlier runs. Pushing needs a separate request.
  - **Boundaries:** fictional data; Will's demos and keys left alone; the
    `vitest.config.ts` deletion kept; no new dependency; no change to the
    agent's authority; the sample workspace unchanged.

- **Push to GitHub (granted by Will on 2026-11-25: "please push to main,
  update the repo"): used up.** One fast-forward push of `main` to
  `origin/main` (<https://github.com/WilliamKyaww/Kiro-Nexus>), with the
  full history and the MIT licence added first (DEC-032). A second push
  published `PROJECT-HANDOVER.md`, as step 1 of Will's handover plan ("We
  push to main"). Each later push still needs Will's request.

- **R6 repairs (granted by Will on 2026-11-25: "Fix all 17 please"): used
  up.** All seventeen are repaired and committed, and the relay is written.
  Its scope, kept for the record: reproduce each of R6-1 to R6-17 with a
  test that fails first, repair it, and commit each verified group locally
  under DEC-004. Record the resolution in the review record, and write a
  DEC-021 relay when done. The boundaries of run 6 still applied: fictional
  data, Will's demos and keys left alone, `vitest.config.ts` kept as it is,
  no push. The Electron close with an unsaved draft is not one of the
  seventeen.

- **Standing:**
  - Local milestone commits under DEC-004. Stage only the relevant files
    by name, review the staged diff, add no AI trailers, report the short
    hash, and never push.
  - After every major implementation or update, write a reviewer relay
    for Will to send to Astra 6.2 in the Codex extension (DEC-021,
    `AGENTS.md` "Reviews"). Minor changes and tweaks need none.
- **Overnight run 6 (granted by Will on 2026-11-25, by sending
  `.tmp/2026-11-25-kiro-overnight.md`): used up.** All four stages are
  delivered and committed (the run-6 milestone log below), and the relay is
  `docs/reviews/relays/2026-11-25-run6.md`.
  1. **R5 repairs.** Reproduce, test and fix R5-1 to R5-13 from Astra 6.2's
     independent run-5 review (`.tmp/review-run5/2026-11-25-independent-review.md`),
     record it under DEC-021, and make the E2E suite portable to the Kiro
     IDE environment.
  2. **Appearance.** Light, dark and Match system, a quick toggle in the
     shell, and three palettes for each mode in Settings. This applies to
     both `wireframe/` and the real app in `apps/`. Will approved the light
     direction at `5ce82b4`. Hein keeps the final overall identity, the
     calendar, the agenda and card ordering.
  3. **J7 correction loop.** Reject, then Skip or Send a reason, then a
     revised proposal on the disputed target (PRD-064, architecture 7.4,
     `edit-first-journey` task 5), proved with the labelled local double.
  4. **B2 backlinks and keyboard wikilink completion** (PRD-020 and
     PRD-021).
  - **Allowed:** native spec self-review, routine reversible decisions,
    verified local milestone commits, and the public visual-reference
    lookup.
  - **Boundaries:** fictional local workspaces only; leave Will's demos,
    private data and provider keys alone; keep the `vitest.config.ts`
    deletion; no push or publication. Q1, live Edit, Q5, the licence and
    Hein's sign-off stay separate decisions.
- **Run 5: run-4 repairs, then B4 ordinary reminders (granted by Will on
  2026-11-24, by sending
  `.tmp/review-run4/2026-11-24-consolidated-relay.md`): used up.** Both
  stages are delivered (the run-5 milestone log below). Its scope, kept for
  the record:
  - **Stage 1.** Reproduce and repair the review findings R4-1 to R4-11
    (reviewer: the Codex extension, designated Astra 6.2, run by Will).
    - For each one: state its acceptance condition, verify it, and record
      the evidence and resolution under DEC-021.
    - R4-6 came from reading the source, so verify it the same way.
    - Priority: R4-2, R4-5, R4-7 and R4-10, because reminders depend on
      accepted dates, concurrent edits, durable targets and time zones.
    - If a finding needs Will, record exactly what is blocked and finish
      the independent work.
  - **Stage 2.** B4 ordinary reminders (journey J4, with AI off):
    - the sources: PRD-040, PRD-041, PRD-043, PRD-044 and PRD-066,
      architecture sections 6, 7.7 and 8, and DEC-009;
    - the native spec at `.kiro/specs/reminders/`, self-reviewed;
    - delivery: in-app and Electron native, a click that opens the item,
      "Send test reminder", and timing in Settings;
    - durable identity and workspace association;
    - at-most-once delivery through the delivery log;
    - "While you were away";
    - event reminders through the shared event contract, using a
      synthetic event if Hein's event service is not there yet.

    Hein keeps event creation, editing and deletion, the agenda, card
    ordering and the final design. Personalised wording stays with
    slice D.
  - **Allowed:** self-review of the B4 spec and routine implementation
    decisions; a local commit after each verified milestone (DEC-004).
  - **Boundaries:**
    - fictional workspaces and installed local tools only;
    - leave Will's demos (`.tmp/try`, `.tmp/ask-demo`) alone, and the
      reviewer's scratch folders in `.tmp/review-run4/`;
    - leave Will's pending decision on `vitest.config.ts` alone;
    - no credentials, no paid services and no remote publication.
  - **Finish:**
    - typecheck, the full unit discovery (with `.tmp/vitest.config.ts`),
      the Edge and Electron E2E suite, and the secret scan;
    - update the specs, `STATE.md`, `BACKLOG.md` and `FEATURES.md`;
    - report the commit hashes and any open dependency;
    - write one DEC-021 relay that covers both stages.

    Q1, live Edit and the judge route (Q5) keep their own evidence
    requirements.
- **Run 4: Ask repairs, B3 board and calendar, first Edit journey
  (granted by Will on 2026-11-24): used up.** All five milestones are
  delivered (the run-4 milestone log below). Its scope, kept for the
  record:
  - **Scope:**
    1. Ask reliably matches meeting actions to issues. It recovers from an
       empty narrow search by checking the project's records and comparing
       the actual actions. A shared heading is not evidence of which action
       an issue tracks. A claim about an action's tracking is a recorded
       fact only if the run's evidence supports it, which does not depend
       on a list of English phrases.
    2. The live CLI proves the two-turn journey (missing action, then NEX-2
       created through the issue API and recognised in the same
       conversation), checks that Ask leaves notes and issues unchanged,
       and fixes two evaluator bugs. Fixture exit 6 stays. Q1 closes only
       after a real free-provider pass, and Q5 stays open.
    3. Search, section reads and citation navigation agree during a pending
       heading rename, and after its acceptance or rejection.
    4. A first working B3 slice: a three-column board with the backlog kept,
       creating and opening issues, drag and keyboard status changes,
       priority and due dates, and a month view of dated issues. A due-date
       edit from either view updates the same issue and survives a restart.
       It must work with AI off, by keyboard and at narrow width. Calendar
       events, the agenda view and the final visual design stay with Hein,
       and B3 stays partially complete.
    5. The first Ask → Edit → Review journey (one J7 slice). It uses typed
       operations and the existing journal, per-change decisions,
       dependencies, preserved manual edits and restart recovery. Ask stays
       read-only.
  - **Allowed:** self-review of native specs and routine decisions without
    waiting; a local commit after each verified repair or increment.
  - **Boundaries:**
    - isolated fictional workspaces;
    - leave Will's demos (`.tmp/try`, `.tmp/ask-demo`) alone;
    - no credential search and no paid services;
    - no remote publication.
  - **Found at the start:** `vitest.config.ts` was deleted in the working
    tree, with no replacement. Kiro did not restore it or commit the
    deletion. Tests in this run use a temporary copy,
    `.tmp/vitest.config.ts`.
- **Corrective pass on `e61a3d4` (granted by Will on 2026-11-24): used
  up.** Items 1 to 6 are delivered (the milestone log below). Its
  boundaries matched the repair and Ask run below. Agent edits, reminders,
  deployment and pushing still need separate authorisation.
- **Repair and Ask run (granted by Will on 2026-11-24): used up.** Both
  phases are delivered. Its scope, kept for the record:
  - **Phase 1.** Reproduce, add regression coverage for, fix, verify and
    commit each of the following:
    1. partial review runs, with Retry and Discard (architecture section
       7.3);
    2. note drafts lost on navigation or during an in-flight save, and
       Compare showing both texts;
    3. issue edits overwriting each other, including during link add and
       remove;
    4. the review bar covering a 390 px screen, a working action on Home
       when AI is off, and internal wording on product screens.
  - **Phase 2.** Slice C, read-only Ask:
    1. Write the native spec, self-review it and commit it.
    2. Build provider settings (one OpenAI-compatible adapter and one
       candidate free route), the read-only coordinator, and the Home and
       conversation UI.
    3. Prove the workflow end to end with a deterministic provider double
       and two fictional workspaces.
    4. Run a live check only if an explicitly configured free profile
       exists.
  - **Allowed:**
    - self-review of native specs and routine decisions without waiting;
    - incremental local commits after each verified repair or increment.
  - **Boundaries:**
    - Hein owns B3 and the final visual identity. Keep his slice buildable
      on its own.
    - Leave Will's `.tmp/try` workspace alone, and use isolated profiles
      and synthetic data.
    - Do not search for credentials, and use no paid services.
    - Agent writes, reminder delivery and remote publication are outside
      this run.
- **Previous overnight authorisation:** used up.
- **Not authorised now:** any new slice or increment beyond the wireframe
  features run above, until Will names one. This includes:
  - the rest of D (the correction loop, new notes, "Restore original",
    personalised reminders);
  - fixes for findings from the run-5 review, until Will sends its report;
  - Hein's B3 and B4 handoffs, which are his to start.
- **Never authorised without an explicit request:**
  - remote Git actions, publication, deployments, account changes and paid
    services;
  - system-wide installs;
  - provider credentials.

## Milestone log (overnight)

| Milestone | Status | Commit | Evidence |
| --- | --- | --- | --- |
| A. PRD amendments, B1 spec, W4 tools, wireframe | Done | `9b5b23a` | Kiro self-reviewed the B1 spec. Impeccable detect returned `[]` after one fix, and its renders were checked. The Playwright MCP stdio smoke test passed 6 of 6 |
| B. B1 workspace core | Done | `beb2b68` | Tests passed (38 unit and integration, 4 E2E). Manual runs of `try`, `open`, `stop` and `desktop` behaved as documented |
| C. B5 change journal and review UI | Done | `556b1ca` | Tests passed (64 unit and integration, 6 E2E). Real crash recovery, property tests and a mutation check passed. The Kiro hooks fire and record PASS or FAIL |
| D. B2 search and outside edits | Done | `2310608` | 71 unit and integration tests, stable across 3 runs. 8 E2E tests, 24 of 24 across 3 repeats |

Will ran the overnight build up to `2310608` and reported the Phase 1
defects. Codex independently reproduced them, and Kiro implemented and
tested the fixes.

## Milestone log (repair and Ask run)

| Increment | Commit | Evidence |
| --- | --- | --- |
| 1. Partial review runs: honest outcomes, Retry and Discard | `63cdc5b` | Reproduced first. `partial.test.ts`, a real-process failed write then Retry, and the E2E test in `b5-review.spec.ts` |
| 2. Note drafts across navigation and in-flight saves | `0b6c98e` | Reproduced first. `drafts.test.ts` and `b2-drafts.spec.ts` (4 tests, one with a deliberately delayed save) |
| 3. Issue edits merged field by field (DEC-015) | `138f326` | Reproduced first. `workspace.test.ts` and `b1-issue-edits.spec.ts` (3 tests) |
| 4. Narrow review bar, Home action with AI off, product wording | `943465b` | Measured first. `usability.spec.ts` (5 tests) and Impeccable detect `[]` |
| Phase 1 documentation | `0a3e674` | n/a |
| Slice C spec, self-reviewed | `b8c3819` | n/a |
| C1. Provider settings and protected keys | `00084bc` | `providers.test.ts` and `c1-providers.spec.ts` (browser and Electron safeStorage) |
| C2. Read-only coordinator (DEC-017) | `f065fa2` | `ask.test.ts` (11 tests) |
| C3. Home, conversations and citations | `e6b3aa6` | `ask-http.test.ts` and `c3-conversations.spec.ts` |
| C4. End-to-end proof in two fictional workspaces | `a5195b5` | `c4-ask-proof.spec.ts` (2 tests) |
| Plain status words in the test double's answers | `77f2d4b` | Found on a 390 px screenshot. `ask.test.ts` |
| One-command Ask demo and README walkthrough | `65f951a` | `npm run demo:ask` started twice: the first run copied the sample, the second reused it |

**Final checks (Kiro, at `65f951a`):**

- `npm run typecheck` reported no errors.
- `npm test` passed 100 of 100.
- `npm run test:e2e` passed 26 of 26.
- `npm run scan:secrets` passed (242 files).

Earlier in the run, an E2E sweep with `--repeat-each=2` passed 52 of 52.
One previous sweep had a single failure of the b5 test "a failed issue
write is reported honestly…" with no saved error context. The test then
passed 8 of 8 on its own and in the next full sweep. The cause is unknown,
so treat it as a possible flake.

Every check in this run was done by Kiro, and every answer came from the
test double. `e61a3d4` was then independently reviewed, which led to the
corrective pass below.

## Milestone log (corrective pass on `e61a3d4`)

Each defect was reproduced by Kiro before it was fixed. The details are in
`docs/reviews/2026-11-24-e61a3d4-corrective.md` and slice C task 6.

| Item | Commit | Evidence |
| --- | --- | --- |
| 1. The live check reaches the provider and fails honestly | `9c77f9c` | `live-check-cli.test.ts`: the real CLI against the double gives exit 6 (fixture) with 7 of 7 checks passing; each failure class has its own status; the service process has gone afterwards |
| 2. Provider diagnostics sanitised; masked key prompt | `0652062` | `sanitise.test.ts`: a sentinel key and a 16-character fragment are absent from the API, `providers.json`, `service.log`, the conversation, stderr and the CLI report and output |
| 3. Absence claims need full issue coverage; accepted-text snippets | `93310e4` | `coverage.test.ts` (both modes, 51 issues) and the "Not confirmed" browser test |
| 4. One question at a time per conversation, until saved | `9aa6eba` | `ask-http.test.ts`: two simultaneous sends, a burst of six, a delayed final save, and the files checked after a restart |
| 5. Issue fields typed during a save stay unsaved and visible | `07d38ec` | `acknowledge.test.ts` and `b1-issue-edits.spec.ts` (delayed save); the field-merge and link tests still pass |
| 6. Follow-ups use the same conversation | `1c4cd75` | `ask-http.test.ts` (both modes), `context.test.ts` and the follow-up browser test |

**Checks (Kiro, at `1c4cd75`; the documentation commit after it changes no
code):**

- `npm run typecheck` reported no errors.
- `npm test` passed 139 of 139.
- `npm run test:e2e` passed 29 of 29, and 58 of 58 with `--repeat-each=2`.
- `npm run scan:secrets` passed.
- `ask-http.test.ts` ran 33 times: 32 passed, and one run failed after
  51 s with no output captured. The failure has not recurred, and the
  cause is unknown.

**No human has reviewed the corrective pass yet.**

## Milestone log (overnight run 6)

| Stage | Commit | Evidence |
| --- | --- | --- |
| 1. R5-1 to R5-13 repaired; E2E portable to the Kiro IDE (DEC-027) | `e2dd950` | `docs/reviews/2026-11-25-run5-review.md`. Every new test failed on the unrepaired code first. 267 of 267 unit tests (37 files), 45 of 45 E2E, and the Electron specs pass 7 of 7 with `ELECTRON_RUN_AS_NODE=1` |
| 2. Light and dark appearance in the app and the wireframe (DEC-028, PRD-081) | `c12dd03` | `.kiro/specs/appearance/tasks.md`. `appearance.test.ts` (6), `appearance.spec.ts` (8, Edge and Electron, plus a screenshot run), `appearance-conversation.spec.ts` (provider double), `wireframe-appearance.spec.ts` (3). Typecheck clean; 273 of 273 unit tests (38 files); 57 of 57 E2E with 1 skipped (the screenshot run); secret scan (332 files); `mcp:smoke` 6 of 6. Screenshots in `.tmp/appearance-shots/` (`before/` at `e2dd950`, `after/`, `wireframe/`) |
| 3. The J7 correction loop: Skip or a reason, a correction on the same target, supersede, Retry (DEC-029) | `37a0c55` | `.kiro/specs/edit-first-journey/tasks.md` task 5a. `correction.test.ts` (5), `correction-http.test.ts` (7, real service), `j7-correction.spec.ts` (2, Edge), all with the test double. Typecheck clean; 285 of 285 unit tests (40 files), twice; 59 of 59 E2E with 1 skipped; secret scan (336 files). Screenshots in `.tmp/j7-shots/` |
| 4. B2 backlinks and `[[` completion (DEC-030, PRD-021) | `95816ac` | `.kiro/specs/backlinks-completion/tasks.md`. `links.test.ts` (5), `backlinks.test.ts` (3), `wikilinks.test.ts` (7), `b2-backlinks.spec.ts` (3, Edge, two fictional workspaces, an outside edit and a restart). Typecheck clean; 300 of 300 unit tests (43 files); 62 of 62 E2E with 2 screenshot runs skipped; secret scan (347 files). Screenshots in `.tmp/b2-shots/` |

**Independent review (Astra 6.2, Codex, run by Will):** not ready for sign-off.
Six high, nine medium and two low findings (R6-1 to R6-17). Of the R5 findings,
R5-4, R5-5, R5-7 and R5-11 to R5-13 are resolved for the reported case, and R5-1 to
R5-3, R5-6 and R5-8 to R5-10 are partly resolved. The record is
`docs/reviews/2026-11-25-run6-review.md`. All seventeen are now repaired (below).

## Milestone log (UI port, DEC-034)

Built in the detached worktree `.tmp/ui-port`, from `e82acd4`. Every build and test run
waited until Astra 6.2's processes in `.tmp/review-r7/` had stopped. Kiro sub-agents built
phase 1 and the four screen streams; Kiro combined, reviewed and committed them. Every check
was Kiro's, in Edge and Electron, with fictional data.

| Task | Commit | Evidence |
| --- | --- | --- |
| Spec and this run's authorisation, self-reviewed | `c1595c7` | n/a |
| 1. Phase 1: tokens, icons, shared components, the shell, the review bar | `1d0432f` | `ui-shell.spec.ts` (6); 105 browser tests passed, 4 skipped |
| Stylesheet split by area | `d9de83a` | Screenshots identical apart from times |
| 2 to 5. Streams E, F, G and H, combined, with the design review's fixes | `b625478` | `ui-port-review.spec.ts` (4); `docs/reviews/2026-11-27-ui-port-design-review.md` |
| 6. Records | records commit | DEC-034, `DESIGN.md`, `docs/journal/2026-11-27.md` |

**Final checks (Kiro, at `b625478`, in the worktree):** typecheck clean; 476 of 476 unit and
integration tests (70 files); 109 browser and Electron tests passed and 4 screenshot runs
skipped; secret scan (447 files); `mcp:smoke` 6 of 6. One earlier full unit run failed the
graph's 500-note timing test (1,144 ms against 1,000 ms); it passed 10 of 10 alone and in
every later full run. Screenshots of every screen in both themes at 1360 and 390 px are in
`.tmp/ui-port/.tmp/port-final2/`.

**Left:** the R7 report is recorded (`docs/reviews/2026-11-27-r7-review.md`). Once Will
decides the order with the R7 repairs, fast-forward `main` to the worktree's `HEAD` (the
port, its records, the second sample and the R7 record), and remove the worktree. Will may
still be running Nexus from the worktree's build (`.tmp/making-of/`), so ask before removing
it. The worktree's `node_modules` is a junction to the main folder's: remove the junction
itself first (`cmd /c rmdir`), never recursively, then run `git worktree remove .tmp/ui-port`.
Never run the worktree's `Start Nexus.bat`: its install check would run `npm ci` through the
junction.

## Milestone log (wireframe features, DEC-033)

Kiro wrote and self-reviewed the spec and made the shared seams. Four Kiro sub-agents then
built the streams in parallel, each limited to its own files and sharing one lock for builds
and test runs. Kiro checked, combined and committed them. Every check was Kiro's, in Edge,
with fictional data.

| Task | Commit | Evidence |
| --- | --- | --- |
| Spec (requirements, design, tasks), self-reviewed | `3bab6f6` | n/a |
| 1. Shared seams | `3cd3510` | Typecheck clean; 356 of 356 unit tests |
| 2. Stream A: calendar events, agenda, event click-through, scheduled reminders | `3edd094` | 21 unit tests, `wf-calendar.spec.ts` (5); failing first in `.tmp/agent-a/before.log` |
| 3. Stream B: card order, add in a column, assignee, activity | `e2019d7` | 44 unit tests (fast-check ranks), `wf-board.spec.ts` (8); failing first in `.tmp/agent-b/before.log` |
| 4. Stream C: no-workspace state, Ctrl+K search, recent notes, New and workspace menus | `0ddc5b8` | 35 unit tests, `wf-shell.spec.ts` (11); failing first in `.tmp/agent-c/before.log` |
| 5. Stream D: the graph | `e18d3f1` | 20 unit tests, `wf-graph.spec.ts` (5, with 500 notes) |
| 6. Combined checks and records | records commit | See below |

**Final checks (Kiro, at `e18d3f1`):** typecheck clean; 476 of 476 unit and integration
tests (70 files); 99 browser and Electron tests passed with 4 screenshot runs skipped (4.2
minutes); secret scan passed (431 files); `mcp:smoke` 6 of 6. The screenshots in
`.tmp/agent-a` to `.tmp/agent-d` (`shots/`, both themes, 1360 and 390 px) were looked at;
they found one defect, an event's time wrapping on the month grid, fixed in `3edd094`.

**Existing tests changed on purpose:** `b3-board-calendar.spec.ts` asks for the month view
at 390 px, where the calendar now opens in Agenda; `b1-electron.spec.ts` looks for its note
in the Notes list, because Recent notes links to it too.

**Independent review (R7, Astra 6.2, Codex, run by Will, 27 November):** not ready for
sign-off. Requirements 1, 2, 6, 9 and 13 are met within stated limits; the other nine are
partly met. Part 2 findings: R7-1, R7-6, R7-7 (high), R7-9 to R7-13, R7-15 (medium), R7-17
(low), and R7-14 shared with part 1. The record is `docs/reviews/2026-11-27-r7-review.md`.

## Milestone log (R6 repairs, DEC-031)

Each finding was reproduced with a failing test first. Streams A to E were Kiro
sub-agents working in parallel on separate files; Kiro did the corrections group and
R6-17, then combined, checked and committed everything. Per-finding tests and the saved
failing output are in the review record's "Resolutions".

| Group | Commit | Evidence |
| --- | --- | --- |
| R6-1, R6-2, R6-9: section identity, group decisions check content, exact read lines | `3828752` | `repairs-r6.test.ts` (10), `read-scope-r6.test.ts` (4) |
| R6-6, R6-10: clause-by-clause evidence, repeated excerpts | `e2770a7` | `evidence-r6.test.ts` (6), `citation-r6.test.ts` (2), `headings.test.ts` (4 new) |
| R6-11, R6-12: one appearance validator; `PATCH` with `revision` | `692c072` | `appearance.test.ts` (2 new, 1 changed from `PUT`), `appearance.spec.ts` (Electron `null`, two Edge sessions) |
| R6-13 to R6-16: backlink passages in drafts, repeated headings, suggestions in view, indented code | `4987458` | `links.test.ts`, `wikilinks.test.ts`, `backlinks.test.ts`, `b2-backlinks.spec.ts` (4 new) |
| R6-8: `passedUpTo` keeps the delivery boundary | `4a4e39a` | `scheduler-r6.test.ts` (6) |
| R6-3, R6-4, R6-5, R6-7: corrections queued, bound in the engine, superseding only when written | `92ee37c` | `correction-r6.test.ts` (6), `correction-r6-http.test.ts` (2), `j7-correction.spec.ts` (conversation Retry) |
| R6-17: scrollbar thumb at 3:1 | `26951fc` | `appearance.spec.ts`, `wireframe-appearance.spec.ts` (1 each); screenshots in `.tmp/r617-shots/` |
| Test helper: poll `appearance.json` before it exists | `fac0151` | The R6-12 test had failed with ENOENT once under load |

**Final checks (Kiro, at `fac0151`):** typecheck clean; 356 of 356 unit and integration
tests (50 files); 70 browser and Electron tests passed with 2 screenshot runs skipped
(2.8 minutes); secret scan passed (356 files); `mcp:smoke` 6 of 6. One full unit run had
a single failure in `notes.test.ts` ("section search…"): the search ran before the new
note was indexed, because the index updates asynchronously after a change event. It
passed 5 of 5 alone and in the next full run. Treat it as a test race, not yet fixed.

**Independent review (R7, Astra 6.2, Codex, run by Will, 27 November):** not ready for
sign-off. Seven R6 findings are resolved, four resolved for the reported case, and six
partly resolved: R6-1, R6-2, R6-6, R6-8, R6-12 and R6-16, which continue as R7-2, R7-3,
R7-5, R7-8, R7-16 and R7-14. R7-4, a line deletion that cannot be rejected, is older than
the repairs. The reviewer did not see the section-search flake in six runs. The record is
`docs/reviews/2026-11-27-r7-review.md`.

## Wireframe overhaul (Will's request, 2026-11-25)

Only `wireframe/` changed, plus the Impeccable records (`PRODUCT.md`,
`DESIGN.md`, `.impeccable/design.json`, the surface brief) and
`.gitignore`. The details and evidence are in `docs/journal/2026-11-25.md`
and DEC-026.

- **Result:** every view is rebuilt with fictional data, including a new
  graph, month calendar, board, cited Ask answer and Ctrl K search.
- **Checks:** `npm run mcp:smoke` passed 6 of 6, and Impeccable's
  first-viewport check passed at 1440 and 390 px. The finish review ran in
  fresh sub-agents: one review and two verdict passes. Its last two small
  items were fixed but not re-scored.
- **Since then:** Will approved the light direction, and run 6 applied its
  palettes and the light and dark rules to `apps/` (DEC-028). The app's
  layout and components are still placeholders, and Hein has not seen
  either.

## Milestone log (run 5)

| Milestone | Commit | Evidence |
| --- | --- | --- |
| Stage 1. Repairs R4-1 to R4-11 from the run-4 review (DEC-022 to DEC-024) | `1a9c27e` | `docs/reviews/2026-11-24-run4-review.md`. Each new test fails on an export of `251188e`. At that commit, 200 unit and integration tests and 38 browser tests passed |
| Stage 2. B4 ordinary reminders (DEC-025) | `0c641a1` | `.kiro/specs/reminders/tasks.md`: `reminders.test.ts` (4 tests), `scheduler.test.ts` (6), `scheduler-http.test.ts` (3, real process with a crash) and `b4-reminders.spec.ts` (3, browser and Electron; 9 of 9 with `--repeat-each=3`). Screenshots at 1360 and 390 px |

**Checks (Kiro, at `0c641a1`; the documentation commit after it changes no
code):**

- `npm run typecheck` reported no errors.
- The unit and integration suite passed 213 of 213 (31 files), run with
  `npx vitest run --config .tmp/vitest.config.ts`.
- `npm run test:e2e` passed 41 of 41 in Edge and Electron.
- `npm run scan:secrets` passed (300 files).
- **Found by the full suite:** three Ask browser tests compared the hashes
  of every workspace file. They then counted the scheduler's own
  `.nexus/state/` files as a change made by Ask. The tests now exclude
  `state/`, as the live check already did. Ask writes nothing there.

**Run 5 has not been reviewed yet.** The relay is
`docs/reviews/relays/2026-11-24-run5.md`.

## Milestone log (run 4)

For the repairs (milestones 1 to 3), each defect was reproduced, or each
new test was shown to fail, before the fix. Milestones 4 and 5 are new
features. Every Ask and Edit answer came from the test double. Details are
in the journal (`docs/journal/2026-11-24.md`, "Run 4").

| Milestone | Commit | Evidence |
| --- | --- | --- |
| 1. Ask matches actions to issues by evidence (DEC-018) | `ab7d19b` | `matching.test.ts` (7 tests), with double variants that imitate the live failures |
| 2. The live check proves the two-turn journey | `1f48735` | `live-check-cli.test.ts` (14 tests): 17 checks pass against the double, and the check still exits 6. `c4-ask-proof.spec.ts` uses the same evaluator |
| 3. Search, reads and citations agree through a pending heading rename | `cb92534` | `rename.test.ts` (5 tests) and `headings.test.ts` (3 tests), both shown failing on the old code |
| 4. First B3 slice: board, backlog, status moves, due dates, month view (DEC-019) | `58bcc94` | `b3-board-calendar.spec.ts` (3 tests), `month.test.ts` (3 tests), screenshots at 1360 and 390 px |
| 5. First Ask → Edit → Review journey (DEC-020) | `1bde4e7` | `create.test.ts` (6 tests), `edit.test.ts` (6 tests), `c5-edit-journey.spec.ts` (2 tests), screenshots at 1360 and 390 px |

**Checks (Kiro, at `1bde4e7`; the documentation commit after it changes
no code):**

- `npm run typecheck` reported no errors.
- The unit and integration suite passed 173 of 173, run with
  `npx vitest run --config .tmp/vitest.config.ts`, because
  `vitest.config.ts` is deleted in the working tree.
- `npm run test:e2e` passed 34 of 34, and 68 of 68 with `--repeat-each=2`.
- `npm run scan:secrets` passed (278 files).

**Run 4 was reviewed** by the Codex extension, designated Astra 6.2, which
Will ran. Its eleven findings were repaired in run 5
(`docs/reviews/2026-11-24-run4-review.md`).

## Unverified

- **Live AI (Q1).** No free provider was configured, and Kiro did not look
  for credentials. Nothing shows how a real model handles the tools,
  paging, citations, follow-up context or the kickoff question. The Groq
  template is a candidate only.
- **Masked key prompt in a real console.** It was tested with a simulated
  terminal; Will's PowerShell window has not been tried.
- **Tracking claims from a real model.** The wording heuristic was
  replaced by structured tracking entries checked against evidence
  (DEC-018). Whether a free model fills `tracking` reliably is untested.
  A model that answers only in free text gets nothing confirmed, which
  is honest but unhelpful.
- **Edit with a real model.** Edit has run only against the test double.
  Nothing shows whether a free model proposes valid operations, quotes
  the note's lines exactly, or recovers from a refused proposal. The
  correction loop (run 6 stage 3) is the same: the double reads its
  `CORRECTION_REQUEST_JSON` block, and no real model has read the
  correction prompt or stayed within its target.
- **Team route (Q5, PRD-091).** Proposed in `docs/judge-ai-route.md`, but
  neither decided nor built.
- **Packaged build.** There is no Windows zip yet (slice E). The Electron
  tests run against the local build.
- **Playwright MCP inside Kiro.** It has been tested over stdio only; a
  human still has to register it.
- **Review hooks for one Phase 2 edit.** The hooks did not run for the
  `server/src/workspace/service.ts` change in `e6b3aa6`, possibly because
  it was made with a shell command (not confirmed). They fired and passed
  when retested at 11:47 (see the journal), and the full suite covers that
  change.
- **Review hooks in runs 4 and 5.** They fired on every review-code edit
  but logged FAIL ("no summary"), because Vitest finds no tests without
  `vitest.config.ts`. The same tests passed with the temporary config.
- **Native notifications.** In the Electron tests, main records the native
  notification and the test emits its click. The Windows toast and a real
  click have not been observed. Will can check them with
  `npm run desktop` and **Send test reminder**.
- **Event reminders.** These are tested only against a synthetic event in
  `.nexus/calendar.json`. Clicking through to a real event waits for Hein's
  event service. An event reminder opens its month.
- **Coverage while records change.** Whether Ask's issue coverage stays
  consistent when records change during a run is not established. The
  reviewer raised this; it is not addressed.
- **R6 repairs, re-reviewed in R7: not ready.** Six are only partly
  resolved, and the open defects are R7-1 to R7-17
  (`docs/reviews/2026-11-27-r7-review.md`). Known limits from Kiro's own
  repair notes (the run-6 record's "Resolutions"):
  - a single **Accept** does not check a note change's content; only group
    decisions do;
  - heading moves are followed only when a later rejection recorded them;
  - two processes on one profile are not locked against each other for
    `appearance.json`, and the UI does not fetch the preference again after
    an event-stream reconnect;
  - link detection does not handle HTML blocks, `|` in a table cell's link,
    link reference definitions, `[[…]]` inside a Markdown link or autolink,
    or entities. No parser dependency was added (Kiro's policy blocked
    `npm install`); the rule agrees with remark-parse on all but 4 of
    20,026 generated notes;
  - screen readers were not tried, and the R6-13 to R6-15 changes ran in
    Edge only.
- **Wireframe features, not yet reviewed.** Kiro's own tests only, in Edge.
  Known limits:
  - Electron ran only in the existing desktop specs; screen readers and touch
    screens were not tried (native drag and drop does not work on touch);
  - a timed event longer than 24 hours can only be written by hand, and a
    timed event past midnight shows on its start day only;
  - Agent Edit's new issues still get numbered ranks, so in a column with
    hand-written ranks they can sort above those cards;
  - activity does not record edits made to `issues.json` outside Nexus;
  - the issue search finds agent changes still awaiting review, because it
    reads the file on disk (Ask is unaffected);
  - the graph has no zoom or pan, and every node is a Tab stop;
  - the comments in `packages/schema/src/reminders.ts` and
    `server/src/scheduler/scheduler.ts` still say Hein's slice writes events.
- **Electron close with an unsaved draft.** The reviewer's Electron test
  timed out when closing with a draft unsaved. It is not one of the R6
  findings, and Kiro has not investigated it beyond reading the source
  (`docs/reviews/2026-11-25-run6-review.md`, "Other observations").

## Human actions pending

1. **Will: run the live check** with a free Groq key (steps and exit
   statuses in `docs/judge-ai-route.md`). In a PowerShell window in the
   repository, run `npm run build`, then `npm run live:check`, and paste
   the key at the masked prompt. Check the exit status with
   `$LASTEXITCODE`. The result is written to `.tmp/live-check/`,
   sanitised. Close Q1 only on exit 0 (a live pass).
2. **Will: add the reviewer's name** to
   `docs/reviews/2026-11-24-e61a3d4-corrective.md`. The review of
   `e61a3d4` is recorded without attribution.
3. **Will: decide Q5**, the judge route (PRD-091). The deadline in the PRD
   is 1 December.
4. **Register Playwright MCP in Kiro.** Kiro's policy blocks agent writes to
   `.kiro/settings/`. The exact steps and JSON are in `docs/tooling.md`.
   Then confirm that Kiro discovers the server, and run one tool call.
5. **Final rules recheck before submission** (`docs/submission-checklist.md`).
6. **Done: the licence is MIT** (`LICENSE`, DEC-032). Will: check that
   the copyright line ("William Kyaww and Hein") is how you both want to
   be named, and that GitHub shows MIT in the repository's About section.
7. **Will: decide about `vitest.config.ts`.** It is deleted in the working
   tree and was never committed as deleted. To restore it, run
   `git restore vitest.config.ts`. Until it is restored or replaced:
   - `npm test` runs only 13 tests;
   - `npm run test:review` and the review hooks find no tests;
   - the full suite needs `npx vitest run --config .tmp/vitest.config.ts`.
8. **Will: decide the R7 repairs and the integration order.** The R7 report
   came back on 27 November and is recorded
   (`docs/reviews/2026-11-27-r7-review.md`): both parts not ready, R7-1 to
   R7-17. Decide which findings Kiro repairs (Astra advises R7-1 to R7-7
   first), and whether `main` takes the UI port before the repairs (Kiro's
   recommendation) or after. Send the UI port's relay
   (`docs/reviews/relays/2026-11-27-ui-port.md`) once `main` has the port;
   Kiro suggests after the high R7 repairs, so the R8 review starts from a
   sounder baseline. Also decide:
   - whether to add `unified` and `remark-parse` for link detection (R6-16);
   - whether a single **Accept** should check a note change's content, as
     group decisions now do;
   - whether Kiro should investigate the Electron close with an unsaved
     draft.
9. **Will: look at a real desktop reminder.** Run `npm run desktop`, open
   Notifications and select **Send test reminder**. Check that a Windows
   notification appears, and that clicking it opens NEX-1.
10. **Will: try the ported app** once `main` has it: `Start Nexus.bat` or
    `npm run try`, in light and dark and in a narrow window. Will adopted
    the wireframe on 25 November and authorised the port on 26 November
    (DEC-034).
11. **Done in run 6:** `.kiro/steering/source-boundaries.md` now names both
    spellings of the internal-tools folder, and the visual-reference
    convention. Will: check the wording.
12. **Hein: look at run 6's appearance and the wireframe's dark theme.** He
    keeps the final identity, the calendar and agenda, and card ordering
    (DEC-028).

## Assumptions to check

| # | Assumption (Kiro's) | For |
| --- | --- | --- |
| 1 | A single root package with path aliases replaces npm workspaces (techstack section 1) | Will |
| 2 | B1 and B2 use a `<textarea>` editor, with CodeMirror still in the B2 backlog | Will, Hein |
| 3 | The web UI takes a typed folder path, because browsers have no native picker. Electron has **Browse…** | Hein |
| 4 | The app follows the wireframe's design (DEC-034), adopted by Will without Hein's review. Hein may still revise the identity | Hein |
| 5 | Impeccable telemetry is left on globally and disabled per call. Decide whether to run `npx impeccable telemetry off` | Will |
| 6 | The E2E tests use the system Microsoft Edge (`channel: msedge`), with no Playwright browser download | Hein |
| 7 | TypeScript 7.0.2 is used only for type checking. esbuild and Vite transpile | Will |
| 8 | The browser and desktop routes share the `npm run try` workspace, so running both shows the lock message, which is intended | Will |
| 9 | For a field with an unsettled change, reminders use its `before` value only while the field still holds the proposed value. A newer manual edit stands (B5 design) | Will |
| 10 | Agent edits fire both review hooks (tool and save), so the 3-second test run happens twice | Will |
| 11 | "Overwrite with mine" after an outside edit replaces the outside text without merging. The user chooses it after comparing | Will, Hein |
| 12 | Drafts live in the tab's session storage, so they survive navigation and a reload but not closing the tab | Will, Hein |
| 13 | When a search for every word finds nothing, search falls back to any word, because questions rarely match every word | Will |
| 14 | The composer's submit button is called **Send**, so it does not clash with the Ask/Edit switch. Edit is enabled for models that have shown tool calling (run 4) | Hein |
| 15 | In the browser, provider keys are held in service memory for the session only, so a browser user re-enters the key after a restart | Will |
| 16 | Follow-up context is the last 3 answered turns, capped at 4,000 characters, sent as plain text with citation labels and no handles | Will |
| 17 | Retrieval-first mode reads at most 200 issues. Tool mode pages 50 at a time within its 8-step limit, so about 250 at most unless the model makes a targeted lookup. Beyond that, absence claims show as "Not confirmed" | Will |
| 18 | A send to a busy conversation is refused (409) rather than queued; the composer keeps the typed question for a later send | Will, Hein |
| 19 | "Not confirmed by the evidence" is a separate answer section. Its styling is a placeholder for Hein | Hein |
| 20 | Edit applies to one message. After sending, the composer returns to Ask, so a follow-up question cannot write by accident (DEC-020) | Will, Hein |
| 21 | A proposal reserves its new issues' key numbers, so a rejected agent issue leaves a gap (NEX-2 rejected, then the next issue is NEX-3). This replaces the run-4 behaviour after R4-7 (DEC-022) | Will |
| 22 | An Edit run does not ask the user to save open drafts first. The outside-change banner keeps them (DEC-020) | Will, Hein |
| 23 | Board drag and drop is native HTML, with Alt+Arrow keys and a status control for the keyboard. Touch users use the status control (DEC-019) | Hein |
| 24 | When the Edit answer arrives, the tab that sent it opens the first change by itself. Other tabs and later visits do not navigate | Will, Hein |
| 25 | Reminders default to 09:00 on an all-day date (workspace zone) and 60 minutes before a timed one. Both are set per workspace in Settings (DEC-025) | Will |
| 26 | Reminders that came due while Nexus was closed are listed once as "While you were away" and never delivered late (DEC-025) | Will |
| 27 | On a narrow screen only the newest in-app reminder shows, at the bottom. The Notifications list has them all | Hein |
| 28 | A timed due date is edited as a day in its own zone. The calendar shows it on its day in the workspace zone, and a time in a clock gap moves forward with a notice (DEC-023) | Will, Hein |
| 29 | The six palette names and values, the review bar as a raised strip in dark, and the switch in the side bar (app) or top bar (wireframe) are Kiro's choices within Will's brief (DEC-028) | Will, Hein |
| 30 | Four approved light values moved slightly so every text pair passes 4.5:1, hover included: Zinc #62626d, Review Amber #8a4f00, Brick #b8301e and the Well #f6f6f8 | Will, Hein |
| 31 | Since the UI port the Dark mode switch is in the top bar, as in the wireframe. Above 900 px the side bar is sticky; below, it is a drawer. The workspace name truncates with its full name on hover | Hein |
| 32 | Information notices are neutral and the test double's mark is a hollow Zinc square, where the wireframe used iris and Brick (the fresh design review, DEC-034) | Will, Hein |
| 33 | Home shows a date line and Due soon built from real issues, where the old Home had neither; its heading stays "What do you need?" rather than the wireframe's greeting | Will |

## Blockers and risks

- **Blocker:** none for the existing work.
- **Blocked:** the live check (slice C, task 5) needs Will's free key.
- **Blocked:** the R7 repairs need Will's go-ahead (human action 8).
- **Risk (data loss):** until R7-1 to R7-7 are repaired, ordinary actions
  can lose or misstate a user's work:
  - rejecting a proposed issue loses a hand-set assignee (R7-1);
  - Reject can rewrite another task in the section (R7-2);
  - Accept can record content that is gone (R7-3);
  - a line deletion cannot be rejected (R7-4);
  - Ask can certify a false due date (R7-5);
  - renaming an event can shorten it, and a stale event form can undo an
    outside edit (R7-6, R7-7).
- **Risk:** the free model route is unverified (Q1). A real model may call
  the tools, fill tracking entries, cite sources or propose edits less
  reliably than the test double does.
- **Risk:** the missing `vitest.config.ts` hides most unit tests from
  `npm test` and the review hooks until Will decides (human action 7).
- **Risk:** the team evaluation route is still open (Q5, PRD-091).
- **Risk (accessibility):** on a phone, month-view dots are 8 px with a
  16 px tap area, under WCAG 2.2's 24 px target where two sit together.
  The calendar opens in Agenda on a phone, which has full-size entries.
- **Dates:** Kiro credit requests close on 1 December at 20:00 GMT. The
  feature freeze is on 2 December. Submission closes on 4 December at
  22:00 GMT.

## Next action

- **Kiro:** the R7 report is recorded. Wait for Will's decision (human
  action 8). When repairs are authorised: reproduce each finding with a test
  that fails first, repair it, and add the "Resolutions" table to the
  record. Make repairs to the four files the UI port changed on the ported
  versions.
- **Will:**
  - Decide the R7 repairs and whether `main` takes the UI port first (human
    action 8).
  - Then try the ported app, and send the UI port's relay
    (`docs/reviews/relays/2026-11-27-ui-port.md`).
  - Push the new commits when you want them public (nothing since `4506eec`
    is pushed).
  - Try the run-6 walkthrough: the Dark mode switch and Settings →
    Appearance; the J7 correction with the provider double; backlinks and
    `[[` in a note (`docs/reviews/relays/2026-11-25-run6.md`, "Trying it by
    hand").
  - Try reminders (README, "Reminders"), including one in the desktop
    app.
  - Decide about `vitest.config.ts`.
  - Run `npm run live:check` with a free Groq key, and record the exit
    status and report in `docs/judge-ai-route.md` and here. Close Q1 only
    on exit 0.
- **Hein:** unavailable. His board and calendar tasks 4.1 to 4.3 are built;
  4.4, the final design, is the UI port.

### Continuation instruction for a fresh Kiro session

> Read `AGENTS.md`, this file, `BACKLOG.md` and `FEATURES.md`. Run 6's
> authorisation, the R6 repairs and the wireframe features run are spent. The UI port's
> authorisation covers only its last step (the milestone log above), so do not start a
> new slice until Will names one. To check that everything still works, run:
>
> - `npm run typecheck`;
> - the unit suite: `npm test` if `vitest.config.ts` has been restored,
>   otherwise `npx vitest run --config .tmp/vitest.config.ts`;
> - `npm run test:e2e`;
> - `npm run scan:secrets`.
>
> The expected totals are 476 unit and integration tests (70 files) and
> 109 browser tests passing, with 4 screenshot runs skipped (99 before the
> UI port reaches `main`).
>
> If Will supplies a live-check result, record it in slice C task 5 and
> in `docs/judge-ai-route.md`. Close Q1 only on exit 0 from a real free
> provider. If Will pastes a reviewer's report, follow "Reviews" in
> `AGENTS.md`. When a slice is authorised:
>
> 1. Write its native spec under `.kiro/specs/<slice>/`.
> 2. Follow the working loop in `AGENTS.md`.
> 3. Commit each verified milestone locally under DEC-004, and never push.
