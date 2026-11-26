# Implementation plan: the features the wireframe shows

- [x] 1. Shared seams (Kiro, before the streams)
  - Verified: typecheck clean and 356 of 356 unit tests with the seams in place.
  - The schema fields and module stubs, the service's note times and data-file writers, the
    suggested sample path, the three route plugins, the Graph route and the new query-key
    invalidation (design, "Shared seams").
  - _Requirements: 2.1, 1.4, 14.5_
- [ ] 2. Stream A: calendar events, agenda and reminders
  - [ ] 2.1 The event store and routes, with refusal when `calendar.json` has invalid rows.
  - [ ] 2.2 Events on the month grid, and the event form (create, edit, delete).
  - [ ] 2.3 The agenda view, and Agenda by default at 390 px.
  - [ ] 2.4 Event reminders open the event (`?event=`), and a missing event says so.
  - [ ] 2.5 `GET /reminders/upcoming`, and the Scheduled list on Notifications.
  - _Requirements: 4, 5, 6, 7, 13.1 (New event)_
- [ ] 3. Stream B: board, assignee and activity
  - [ ] 3.1 `rankBetween`, with property tests, and `POST /issues/:key/move`.
  - [ ] 3.2 Ordering within a column on the board: drag and Alt+Up or Alt+Down.
  - [ ] 3.3 "Add an issue to <column>", and `?new=issue`.
  - [ ] 3.4 Assignee: the field, `GET /people`, cards and the backlog.
  - [ ] 3.5 The activity log, the journal-derived agent entries and the issue's Activity.
  - _Requirements: 8, 9, 10, 11, 13.1 (New issue)_
- [ ] 4. Stream C: shell, search and recent notes
  - [ ] 4.1 Unavailable section links and Settings without a workspace; the suggested
    sample path on the Workspace page.
  - [ ] 4.2 The issue index and `GET /search/all`.
  - [ ] 4.3 The command palette, from the Search button, Ctrl+K and Cmd+K.
  - [ ] 4.4 `GET /notes/recent`, the Recent notes list and "Saved · edited <time>".
  - [ ] 4.5 The New menu, the workspace switcher and the Projects list.
  - _Requirements: 1, 2, 3, 13_
- [ ] 5. Stream D: the graph
  - [ ] 5.1 `GET /graph`, with unit tests for each edge kind, code and ambiguity.
  - [ ] 5.2 The layout, with a determinism and a 500-node timing test.
  - [ ] 5.3 The Graph page: drawing, side panel, filters, keyboard and the list view.
  - _Requirements: 12_
- [ ] 6. Combine and verify (Kiro)
  - Typecheck, the full unit suite, the full Edge and Electron suite, the secret scan,
    `mcp:smoke`, and screenshots at 1360 and 390 px in both themes.
  - Update `docs/data-format.md` (issues, events, activity), `docs/PRD/architecture.md`
    section 4.1, `FEATURES.md`, `BACKLOG.md`, `STATE.md`, `DECISIONS.md` and the journal.
    Close `.kiro/specs/board-calendar/` tasks 4.1 to 4.3 and `.kiro/specs/reminders/`
    task 6.
  - Commit each verified stream, then the records, and write the DEC-021 relay.
  - _Requirements: 14_
