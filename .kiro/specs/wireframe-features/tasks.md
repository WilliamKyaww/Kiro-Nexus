# Implementation plan: the features the wireframe shows

- [x] 1. Shared seams (Kiro, before the streams)
  - Verified: typecheck clean and 356 of 356 unit tests with the seams in place.
  - The schema fields and module stubs, the service's note times and data-file writers, the
    suggested sample path, the three route plugins, the Graph route and the new query-key
    invalidation (design, "Shared seams").
  - _Requirements: 2.1, 1.4, 14.5_
- [x] 2. Stream A: calendar events, agenda and reminders (`3edd094`)
  - Verified: `store.test.ts` (8), `calendar-http.test.ts` (2), `calendar-watch.test.ts` (1),
    `upcoming.test.ts` (4), `events.test.ts` (6) and `wf-calendar.spec.ts` (5, Edge). The
    click-through and narrow-view tests failed first (`.tmp/agent-a/before.log`).
  - [x] 2.1 The event store and routes, with refusal when `calendar.json` has invalid rows.
  - [x] 2.2 Events on the month grid, and the event form (create, edit, delete).
  - [x] 2.3 The agenda view, and Agenda by default at 390 px.
  - [x] 2.4 Event reminders open the event (`?event=`), and a missing event says so.
  - [x] 2.5 `GET /reminders/upcoming`, and the Scheduled list on Notifications.
  - _Requirements: 4, 5, 6, 7, 13.1 (New event)_
- [x] 3. Stream B: board, assignee and activity (`e2019d7`)
  - Verified: `rank.test.ts` (10, fast-check), `activity.test.ts` (5), `issues-http.test.ts`
    (2), `issue-extras.test.ts` (16), three UI unit files (11) and `wf-board.spec.ts` (8, plus a
    screenshot run). The ordering tests failed first (`.tmp/agent-b/before.log`).
  - [x] 3.1 `rankBetween`, with property tests, and `POST /issues/:key/move`.
  - [x] 3.2 Ordering within a column on the board: drag and Alt+Up or Alt+Down.
  - [x] 3.3 "Add an issue to <column>", and `?new=issue`.
  - [x] 3.4 Assignee: the field, `GET /people`, cards and the backlog.
  - [x] 3.5 The activity log, the journal-derived agent entries and the issue's Activity.
  - _Requirements: 8, 9, 10, 11, 13.1 (New issue)_
- [x] 4. Stream C: shell, search and recent notes (`0ddc5b8`)
  - Verified: `issue-index.test.ts` (7), `recent.test.ts` (5), `search-http.test.ts` (8),
    `time.test.ts` (7), `palette.test.ts` (8) and `wf-shell.spec.ts` (11, plus a screenshot run).
    The no-workspace and sample tests failed first (`.tmp/agent-c/before.log`).
  - [x] 4.1 Unavailable section links and Settings without a workspace; the suggested
    sample path on the Workspace page.
  - [x] 4.2 The issue index and `GET /search/all`.
  - [x] 4.3 The command palette, from the Search button, Ctrl+K and Cmd+K.
  - [x] 4.4 `GET /notes/recent`, the Recent notes list and "Saved · edited <time>".
  - [x] 4.5 The New menu, the workspace switcher and the Projects list.
  - _Requirements: 1, 2, 3, 13_
- [x] 5. Stream D: the graph (`e18d3f1`)
  - Verified: `graph.test.ts` (10), `layout.test.ts` (6; 500 nodes in about 120 ms),
    `model.test.ts` (4) and `wf-graph.spec.ts` (5, including 500 notes).
  - [x] 5.1 `GET /graph`, with unit tests for each edge kind, code and ambiguity.
  - [x] 5.2 The layout, with a determinism and a 500-node timing test.
  - [x] 5.3 The Graph page: drawing, side panel, filters, keyboard and the list view.
  - _Requirements: 12_
- [x] 6. Combine and verify (Kiro)
  - Verified: typecheck clean; 476 of 476 unit tests (70 files); 99 browser and Electron
    tests passed and 4 screenshot runs skipped; secret scan (431 files); `mcp:smoke` 6 of 6.
    Screenshots in `.tmp/agent-a` to `.tmp/agent-d` `/shots/`; one fix from them (an event's
    time wrapping on the month grid).
  - Typecheck, the full unit suite, the full Edge and Electron suite, the secret scan,
    `mcp:smoke`, and screenshots at 1360 and 390 px in both themes.
  - Update `docs/data-format.md` (issues, events, activity), `docs/PRD/architecture.md`
    section 4.1, `FEATURES.md`, `BACKLOG.md`, `STATE.md`, `DECISIONS.md` and the journal.
    Close `.kiro/specs/board-calendar/` tasks 4.1 to 4.3 and `.kiro/specs/reminders/`
    task 6.
  - Commit each verified stream, then the records, and write the DEC-021 relay.
  - _Requirements: 14_
