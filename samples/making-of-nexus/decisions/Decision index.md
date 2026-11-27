# Decision index

Every accepted decision so far, from `DECISIONS.md`. The ones with a note of
their own here are linked.

## Workflow

- DEC-001: Lean documentation layout with native Kiro specs
- DEC-002: Minimal steering before the PRD
- DEC-003: Rules reference and verification
- DEC-004: Automatic local commits at verified milestones
  ([[DEC-004 Milestone commits]])
- DEC-021: A reviewer relay after every major update, sent by Will to Astra
  6.2 in Codex ([[DEC-021 Reviewer relays]])
- DEC-032: Nexus is released under the MIT licence, and its history is public

## The workspace and its files

- DEC-005: One local service as the single writer, shared by browser and
  Electron
- DEC-006: Workspace data layout and anchoring ([[Data format]])
- DEC-010: Slice B is split, and the first spec is B1 workspace core
- DEC-011: Browser session through a launch code in the fragment and a bearer
  token
- DEC-013: Keep Node 24.14.0 and record what actually runs
- DEC-015: Issue saves merge field by field
- DEC-030: One wikilink rule, which names ambiguous links rather than
  guessing

## Reviewing changes

- DEC-007: Write-ahead review journal with region-level reversal
  ([[DEC-007 Review journal]])
- DEC-012: The journal stores per-file hashes and stable operation IDs for
  recovery
- DEC-016: Writes left after a failed write are "not attempted", never
  written on restart
- DEC-022: Proposals may not overlap open changes, reserve their keys, and
  journal group decisions
- DEC-027: Identity is proved, not assumed, in review and reminders
- DEC-029: A reason corrects one rejected change, on its own target, once
- DEC-031: Changes are identified within their section, and corrections stay
  bound to them

## Ask and Edit

- DEC-008: Authority comes from an explicit Ask/Edit mode
- DEC-014: The live provider route stays open, and a team route is a release
  requirement
- DEC-017: Ask is read-only by construction, and its answers are validated by
  the server ([[DEC-017 Ask is read-only]])
- DEC-018: Tracking claims are structured and checked against the run's
  evidence
- DEC-020: Edit proposes typed operations through a callback, and Nexus fills
  every base value
- DEC-024: Tracking needs strong evidence, prose cannot override it, and
  headings are aligned document-wide

## Board, calendar and reminders

- DEC-009: Reminders are delivered at most once, using a delivery log
- DEC-019: The first board uses native drag and drop with explicit keyboard
  moves
- DEC-023: A timed due date belongs to its own zone, and the calendar shows it
  in the workspace zone
- DEC-025: Reminders are computed each tick from accepted data, with a test
  clock behind the control secret
- DEC-033: The wireframe's features are built on the existing service, with
  no new dependency ([[DEC-033 Wireframe features]])

## The look

- DEC-026: The wireframe proposes the category-standard look
  ([[DEC-026 The wireframe]])
- DEC-028: Light and dark appearance, kept in the local profile
- DEC-034: The app takes the wireframe's design, built code-first on the
  existing app ([[DEC-034 The UI port]])
