# Implementation plan: move the app to the wireframe's design

- [x] 1. Phase 1: tokens, base styles, icons, shared components, the shell, the review bar
  and overlays
  - Verified: typecheck clean; 476 of 476 unit tests; 105 browser and Electron tests passed
    and 4 skipped, including the new `ui-shell.spec.ts` (6); secret scan (439 files).
    58 screenshots in `.tmp/port-p1/shots/` (worktree), looked at.
  - _Requirements: 1, 2, 3, 5, 6, 7_
- [ ] 2. Stream E: Home, conversations, Ask, Settings, Workspace and Projects
  - _Requirements: 4, 6_
- [ ] 3. Stream F: Notes and Graph
  - _Requirements: 2.1, 4, 5.4, 6_
- [ ] 4. Stream G: the board, the backlog and the issue page
  - _Requirements: 4, 5.4, 6_
- [ ] 5. Stream H: Calendar and Notifications
  - _Requirements: 4, 5.4, 6_
- [ ] 6. Combine and verify (Kiro)
  - The full checks, screenshots of every screen in both themes at 1360 and 390 px,
    `impeccable detect`, a fresh design review and one batch of fixes.
  - `DESIGN.md`, `FEATURES.md`, `STATE.md`, `DECISIONS.md` and the journal.
  - After the R7 review report: fast-forward `main` to the worktree's commits and remove the
    worktree.
  - _Requirements: 8_
