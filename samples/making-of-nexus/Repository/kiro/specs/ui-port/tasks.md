# Implementation plan: move the app to the wireframe's design

- [x] 1. Phase 1: tokens, base styles, icons, shared components, the shell, the review bar
  and overlays
  - Verified: typecheck clean; 476 of 476 unit tests; 105 browser and Electron tests passed
    and 4 skipped, including the new `ui-shell.spec.ts` (6); secret scan (439 files).
    58 screenshots in `.tmp/port-p1/shots/` (worktree), looked at.
  - _Requirements: 1, 2, 3, 5, 6, 7_
- [x] 2. Stream E: Home, conversations, Ask, Settings, Workspace and Projects
  - Verified with tasks 3 to 5 in task 6 (commit `b625478`). Home gains the wireframe's date
    line and Due soon list, from real issues and pending changes.
  - _Requirements: 4, 6_
- [x] 3. Stream F: Notes and Graph
  - Verified in task 6 (`b625478`).
  - _Requirements: 2.1, 4, 5.4, 6_
- [x] 4. Stream G: the board, the backlog and the issue page
  - Verified in task 6 (`b625478`). Two tests changed on purpose, with comments: the narrow
    board's columns are snapping panes, and the issue page needs a lower window to scroll.
  - _Requirements: 4, 5.4, 6_
- [x] 5. Stream H: Calendar and Notifications
  - Verified in task 6 (`b625478`).
  - _Requirements: 4, 5.4, 6_
- [x] 6. Combine and verify (Kiro)
  - The full checks, screenshots of every screen in both themes at 1360 and 390 px,
    `impeccable detect`, a fresh design review and one batch of fixes.
  - `DESIGN.md`, `FEATURES.md`, `STATE.md`, `DECISIONS.md` and the journal.
  - After the R7 review report: fast-forward `main` to the worktree's commits. (The plan
    was to remove the worktree too; Will chose to keep it.)
  - **Done so far (Kiro, 27 November, in the worktree):**
    - Combined the streams and moved their shared pieces into `styles.css` (commit
      `b625478`).
    - Checks: typecheck clean; 476 of 476 unit tests; 109 browser and Electron tests passed
      and 4 skipped, including the new `ui-port-review.spec.ts` (4); secret scan (447
      files); `mcp:smoke` 6 of 6.
    - Screenshots of every screen in light and dark at 1360 and 390 px, from the final
      build, in `.tmp/port-final2/` (worktree), looked at; the wireframe's views in
      `.tmp/port-final/wireframe/`.
    - `impeccable detect`: 21 advisories, all sizes and radii taken from the wireframe, now
      named in `DESIGN.md`.
    - Fresh design review: `docs/reviews/2026-11-27-ui-port-design-review.md`. Both
      material findings and nine minor ones are fixed; two minor ones are kept, with
      reasons.
    - Records: `DESIGN.md`, `FEATURES.md`, `STATE.md`, DEC-034 and
      `docs/journal/2026-11-27.md`.
  - **Integrated:** `main` was fast-forwarded to `c9c7119` on 27 November, after the R7
    report. The worktree `.tmp/ui-port` is kept for later use, at Will's request.
  - _Requirements: 8_
