# Backlog

**From 25 November 2026, Hein is unavailable; Will and Kiro continue.** The
owners below are the original slice owners. The wireframe features run
(`.kiro/specs/wireframe-features/`, 26 November) built the features the
wireframe showed with nothing behind them, including Hein's board and
calendar tasks 4.1 to 4.3.

This file lists incomplete work at milestone level only. Each milestone's
tasks live in its spec's `tasks.md`; do not copy them here. Move behaviour
to `FEATURES.md` once it has been verified. Requirement IDs refer to
`docs/PRD/structure.md` (`PRD-xxx`) and to the intake (`R-*`).

Done on 24 November 2026 (see `FEATURES.md`), including the corrective
pass on `e61a3d4` and run 4:

- the PRD and its amendments;
- the B1 workspace core;
- B5 with fixed operations;
- the B2 search and outside-edits slice;
- the review hooks;
- the Impeccable and Playwright MCP checks;
- the four Phase 1 repairs;
- slice C read-only Ask, tested against the test double only;
- run 4: the Ask repairs, a first B3 slice and the first Edit journey,
  all tested against the test double only;
- run 5: the eleven repairs from the run-4 review, and B4 ordinary
  reminders.

## P0: needed for submission (in order)

- [~] **W4 Kiro development tooling.** Done: Impeccable is configured and
  verified, and the Playwright MCP server is verified over stdio.
  Remaining: a human must register Playwright MCP in Kiro
  (`docs/tooling.md`), then confirm that Kiro discovers it and run one tool
  call. Owner: Will.
- [ ] **A Wireframe, final design: the UI port.** `wireframe/` holds Kiro's
  design proposal (DEC-026). Will decided on 25 November that the app moves
  to it without waiting for Hein. Next: port the shell, then each screen,
  keeping the accessible names the tests use. Not authorised yet.
- [x] **B2 Notes.** The original search, outside-edit protection, backlinks
  and link completion are joined by folder management, rename, move, trash
  and optional live CodeMirror editing (PRD-020, PRD-021). Individual checks
  and follow-on increments are recorded in the [implementation checklist](.kiro/specs/manuscript-inspired/tasks.md)
  and `FEATURES.md`.
- [~] **B3 Board and calendar** (PRD-030 to PRD-033). Owner: Hein. Spec:
  `.kiro/specs/board-calendar/`. Done (by Kiro in run 4): tasks 1 to 3,
  the board, the backlog view, status moves and the month view of dated
  issues. Done (by Kiro, 26 November): tasks 4.1 to 4.3, calendar events,
  the agenda and ordering within a column, plus adding an issue in a
  column, the assignee and activity (DEC-033). Remaining: task 4.4, the
  final design, which is the UI port.
  The 1 December Temporal adaptation extends this foundation. See its
  [implementation checklist](.kiro/specs/temporal-inspired/tasks.md) for
  remaining calendar and workflow follow-ons.
- [~] **B4 Reminders** (PRD-040 to PRD-044). Owner: Will. Spec:
  `.kiro/specs/reminders/`. Done (by Kiro in run 5): tasks 1 to 5, ordinary
  reminders in the browser and Electron, and (26 November) task 6, event
  reminders that open the event, plus the Scheduled list. Remaining:
  - a look at a real Windows notification (STATE human action 9);
  - personalised wording (PRD-042, slice D).
- [~] **B5 Change journal.** Done: tasks 1 to 8 and 10 of
  `.kiro/specs/change-journal/`, and part of task 9 (`record.create`,
  `record.addLink` and the `dependsOn` cascade, in run 4). Remaining (the
  rest of task 9, with slice D): `note.create` and "Restore original" for
  an ambiguous conflict. Correction runs were built in run 6 (DEC-029).
- [~] **C Provider settings and read-only AI** (PRD-050 to PRD-055, PRD-074
  to PRD-076). Owner: Will. Spec: `.kiro/specs/ask-readonly/`. Done:
  tasks 1 to 4 and 7 to 9, and the corrective task 6, verified against the
  test double only. Remaining: task 5, the live check with a real free
  key, which closes Q1 only on exit 0. The team route (Q5, PRD-091) is
  proposed in `docs/judge-ai-route.md` but not decided or built.
- [~] **D Agent edits, correction and personalised reminders** (PRD-042,
  PRD-051, PRD-060 to PRD-066). Owner: Will. Started: the first Ask → Edit
  → Review journey (`.kiro/specs/edit-first-journey/`, tasks 1 to 4), and
  in run 6 the correction loop (task 5a, DEC-029), verified against the
  test double only. Remaining: task 5 (new notes, "Restore original" and a
  live Edit check), and personalised reminders. Not authorised yet.
- [ ] **E Package, rehearse and submit** (PRD-073, PRD-090 to PRD-092, R-V1
  to R-V6). Owners: Will and Hein. Gate: `docs/submission-checklist.md`.
  The licence is chosen: MIT (DEC-032). The Windows zip is built and
  smoke-checked (`npm run package:win`, DEC-037); its clean-machine run is
  still open.

## P1: if time allows before 2 December

- [ ] Runtime MCP tool backed by the workspace service (R-S9).
- [ ] Bonus-prize entries (a decision for Will and Hein).
- [ ] A dev server with hot reload. There is currently only build-and-serve.

## P2: after the first release (R-J6, R-T4)

- [ ] Sprints, advanced reports, multi-user sync and integrations.
- [ ] Custom board columns, child issues, attachments and comments.
- [ ] More providers beyond the verified routes.
- [x] A visual graph view of notes and issues. Built early, on 26 November
  (`.kiro/specs/wireframe-features/`, DEC-033).
- [ ] Embeddings, only if representative questions show a retrieval gap
  (R-A5).
- [ ] Reminders that fire while the app is closed.
- [ ] Agent drafts that delete events or timetable slots, change repeating events, or edit
  existing slots. DEC-113 left these out.
- [ ] An agent's avatar beside its answers in a conversation. DEC-069 shows it on the tiles,
  in the editor, beside Chat's agent picker and on Messaging only.
- [ ] Nexus's icon on the portable zip's `Nexus.exe`. Only the installer sets it (DEC-115).
- [ ] Backlinks for Markdown links to notes, and rewriting those links when a note is renamed or
  moved. The graph counts them (DEC-117); backlinks, rename and move follow `[[links]]` only.
- [ ] Signed installers and macOS or Linux packages.

Assistant conversation controls, research and artifact candidates are prioritised in the [assistant harness checklist](.kiro/specs/assistant-harness/tasks.md).
