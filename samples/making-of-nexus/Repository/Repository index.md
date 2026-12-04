# Repository index

These are the documents Nexus is built with, copied from its repository with the same words by
`scripts/sample-docs.mjs` (DEC-127). The rest of this workspace tells the story in short; these
are the working documents themselves: the rules every agent follows, the decisions, the
features and their checks, the state of the work, the design system, and Kiro's steering and
specs. Kiro's `.kiro/` folder is `kiro/` here, as Nexus leaves folders that start with a dot
out of a workspace.

## At the top of the repository

- [Agent instructions: Nexus](AGENTS.md)
- [Backlog](BACKLOG.md)
- [Claude Code: Nexus](CLAUDE.md)
- [Decisions](DECISIONS.md)
- [Design System: Nexus](DESIGN.md)
- [Features](FEATURES.md)
- [Nexus](README.md)
- [State](STATE.md)

## `docs/`

- [Personal agent pilot API and storage](docs/agent-pilot-api.md)
- [External Markdown skills](docs/agent-skills.md)
- [Nexus workspace data format (schema version 1)](docs/data-format.md)
- [Discord pilot setup](docs/discord-pilot.md)
- [Frontend hooks](docs/frontend-hooks.md)
- [How judges can try the AI workflow (Q1 and Q5, PRD-091)](docs/judge-ai-route.md)
- [Licences and incorporated work](docs/licences.md)
- [Source-of-truth map](docs/README.md)
- [Submission checklist](docs/submission-checklist.md)
- [Tech stack, as built](docs/tech-stack.md)
- [Telegram pilot setup](docs/telegram-pilot.md)
- [Toolchain: what actually runs (DEC-013)](docs/toolchain.md)
- [Kiro development tooling (W4)](docs/tooling.md)
- [UI rules](docs/ui-rules.md)

## `docs/design/`

- [Nexus personal agent platform research](docs/design/AGENTIC_PLATFORM_INVENTORY.md)
- [Assistant apps and conversation controls](docs/design/ASSISTANT_APPS_FEATURE_INVENTORY.md)
- [Graph comparison with Manuscript, 4 December 2026](docs/design/graph-comparison-2026-12-04.md)
- [MausBot and personal agent feature inventory](docs/design/MAUSBOT_FEATURE_INVENTORY.md)
- [Temporal feature inventory](docs/design/TEMPORAL_FEATURE_INVENTORY.md)

## `docs/intake/`

- [Nexus product intake](docs/intake/2026-11-24-product-brief.md)
- [Kiroween 2026 rules summary](docs/intake/kiroween-rules-summary.md)

## `docs/journal/`

- [24 November 2026](docs/journal/2026-11-24.md)
- [Journal, 25 November 2026](docs/journal/2026-11-25.md)
- [Journal, 26 November 2026](docs/journal/2026-11-26.md)
- [Journal, 27 November 2026](docs/journal/2026-11-27.md)
- [Manuscript study completion audit](docs/journal/2026-11-28.md)
- [1 December 2026 · Temporal adaptation](docs/journal/2026-12-01.md)

## `docs/PRD/`

- [Nexus PRD: architecture](docs/PRD/architecture.md)
- [Nexus PRD: product structure](docs/PRD/structure.md)
- [Nexus PRD: technology stack](docs/PRD/techstack.md)

## `docs/reviews/`

- [Review: defects on `e61a3d4` and the corrective pass (24 November 2026)](docs/reviews/2026-11-24-e61a3d4-corrective.md)
- [Review: Phase 1 defects on `2310608` (24 November 2026)](docs/reviews/2026-11-24-phase1-defects.md)
- [Rules check, 24 November 2026](docs/reviews/2026-11-24-rules-check.md)
- [Review: run 4 (`4093fa1..50a6a8f`), and the run-5 repairs (24 November 2026)](docs/reviews/2026-11-24-run4-review.md)
- [Review: run 5 (`251188e..0c641a1`), and the run-6 repairs (25 November 2026)](docs/reviews/2026-11-25-run5-review.md)
- [Review: run 6 (`5ce82b4..95816ac`) (25 November 2026)](docs/reviews/2026-11-25-run6-review.md)
- [Review R7: the R6 repairs and the wireframe features (`67aeca0..2905f7a`) (27 November 2026)](docs/reviews/2026-11-27-r7-review.md)
- [Design review: the UI port, combined (27 November 2026)](docs/reviews/2026-11-27-ui-port-design-review.md)

## `docs/reviews/relays/`

- [Reviewer relay: run 4 (24 November 2026)](docs/reviews/relays/2026-11-24-run4.md)
- [Reviewer relay: run 5 (24 November 2026)](docs/reviews/relays/2026-11-24-run5.md)
- [Reviewer relay: the R6 repairs (25 November 2026)](docs/reviews/relays/2026-11-25-run6-repairs.md)
- [Reviewer relay: run 6 (25 November 2026)](docs/reviews/relays/2026-11-25-run6.md)
- [Reviewer relay: the R6 repairs and the wireframe features (26 November 2026)](docs/reviews/relays/2026-11-26-r6-repairs-and-wireframe-features.md)
- [Reviewer relay: the wireframe features run (26 November 2026)](docs/reviews/relays/2026-11-26-wireframe-features.md)
- [Reviewer relay: the R7 repairs, the UI port and the second sample (27 November 2026)](docs/reviews/relays/2026-11-27-r7-repairs-and-ui-port.md)
- [Reviewer relay: the UI port (27 November 2026)](docs/reviews/relays/2026-11-27-ui-port.md)
- [Review request for Astra 6.2 in Codex](docs/reviews/relays/2026-11-28-manuscript-study.md)

## `kiro/specs/agentic-platform-expansion/`

- [Personal agent platform design](kiro/specs/agentic-platform-expansion/design.md)
- [Personal agent platform requirements](kiro/specs/agentic-platform-expansion/requirements.md)
- [Personal agent platform implementation plan for GPT-6.2 Sol](kiro/specs/agentic-platform-expansion/tasks.md)

## `kiro/specs/appearance/`

- [Design: light and dark appearance](kiro/specs/appearance/design.md)
- [Requirements: light and dark appearance](kiro/specs/appearance/requirements.md)
- [Implementation plan: light and dark appearance](kiro/specs/appearance/tasks.md)

## `kiro/specs/ask-readonly/`

- [Design: C, read-only Ask](kiro/specs/ask-readonly/design.md)
- [Requirements: C, grounded read-only Ask across notes and issues](kiro/specs/ask-readonly/requirements.md)
- [Implementation plan: C, read-only Ask](kiro/specs/ask-readonly/tasks.md)

## `kiro/specs/assistant-harness/`

- [Assistant harness design](kiro/specs/assistant-harness/design.md)
- [Assistant harness requirements](kiro/specs/assistant-harness/requirements.md)
- [Assistant harness tasks](kiro/specs/assistant-harness/tasks.md)

## `kiro/specs/backlinks-completion/`

- [Design: backlinks and wikilink completion](kiro/specs/backlinks-completion/design.md)
- [Requirements: backlinks and wikilink completion (B2)](kiro/specs/backlinks-completion/requirements.md)
- [Implementation plan: backlinks and wikilink completion](kiro/specs/backlinks-completion/tasks.md)

## `kiro/specs/board-calendar/`

- [Design: B3 board and calendar, first slice](kiro/specs/board-calendar/design.md)
- [Requirements: B3 board and calendar, first slice](kiro/specs/board-calendar/requirements.md)
- [Implementation plan: B3 board and calendar](kiro/specs/board-calendar/tasks.md)

## `kiro/specs/change-journal/`

- [Design: B5 change journal](kiro/specs/change-journal/design.md)
- [Requirements: B5 change journal (fixed operations)](kiro/specs/change-journal/requirements.md)
- [Implementation plan: B5 change journal](kiro/specs/change-journal/tasks.md)

## `kiro/specs/edit-first-journey/`

- [Design: the first Ask → Edit → Review journey](kiro/specs/edit-first-journey/design.md)
- [Requirements: the first Ask → Edit → Review journey (one J7 slice)](kiro/specs/edit-first-journey/requirements.md)
- [Implementation plan: the first Ask → Edit → Review journey](kiro/specs/edit-first-journey/tasks.md)

## `kiro/specs/manuscript-inspired/`

- [Design for the Manuscript-inspired increments](kiro/specs/manuscript-inspired/design.md)
- [Manuscript study and Nexus feature inventory](kiro/specs/manuscript-inspired/requirements.md)
- [Implementation checklist](kiro/specs/manuscript-inspired/tasks.md)

## `kiro/specs/mausbot-inspired/`

- [Personal agents design](kiro/specs/mausbot-inspired/design.md)
- [Personal agents requirements](kiro/specs/mausbot-inspired/requirements.md)
- [Personal agents tasks](kiro/specs/mausbot-inspired/tasks.md)

## `kiro/specs/nexus-refresh/`

- [Nexus refresh: design](kiro/specs/nexus-refresh/design.md)
- [Nexus refresh: requirements](kiro/specs/nexus-refresh/requirements.md)
- [Nexus refresh: tasks](kiro/specs/nexus-refresh/tasks.md)

## `kiro/specs/notes-search-watch/`

- [Design: B2 search and external changes](kiro/specs/notes-search-watch/design.md)
- [Requirements: B2 notes slice (heading-level search and external changes)](kiro/specs/notes-search-watch/requirements.md)
- [Implementation plan: B2 search and external changes](kiro/specs/notes-search-watch/tasks.md)

## `kiro/specs/reminders/`

- [Design: B4 ordinary reminders](kiro/specs/reminders/design.md)
- [Requirements: B4 ordinary reminders](kiro/specs/reminders/requirements.md)
- [Implementation plan: B4 ordinary reminders](kiro/specs/reminders/tasks.md)

## `kiro/specs/temporal-inspired/`

- [Temporal-inspired implementation](kiro/specs/temporal-inspired/tasks.md)

## `kiro/specs/ui-port/`

- [Design: move the app to the wireframe's design](kiro/specs/ui-port/design.md)
- [Requirements: move the app to the wireframe's design](kiro/specs/ui-port/requirements.md)
- [Implementation plan: move the app to the wireframe's design](kiro/specs/ui-port/tasks.md)

## `kiro/specs/wireframe-features/`

- [Design: the features the wireframe shows](kiro/specs/wireframe-features/design.md)
- [Requirements: the features the wireframe shows](kiro/specs/wireframe-features/requirements.md)
- [Implementation plan: the features the wireframe shows](kiro/specs/wireframe-features/tasks.md)

## `kiro/specs/workspace-core/`

- [Design: B1 workspace core](kiro/specs/workspace-core/design.md)
- [Requirements: B1 workspace core](kiro/specs/workspace-core/requirements.md)
- [Implementation plan: B1 workspace core](kiro/specs/workspace-core/tasks.md)

## `kiro/steering/`

- [Nexus product](kiro/steering/product.md)
- [Source boundaries](kiro/steering/source-boundaries.md)
- [Nexus architecture and repository structure](kiro/steering/structure.md)
- [Nexus technology stack](kiro/steering/tech.md)
- [Nexus UI rules](kiro/steering/ui.md)
- [Nexus workflow](kiro/steering/workflow.md)
