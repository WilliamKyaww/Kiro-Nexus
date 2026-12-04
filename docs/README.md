# Source-of-truth map

| Question | Authoritative file |
| --- | --- |
| I am new here: what exists, how do I run it, and what is left? | `PROJECT-HANDOVER.md` (25 November 2026) |
| How should an agent work here? | `AGENTS.md`; `CLAUDE.md` points Claude Code to it |
| What is active, authorised or blocked now? | `STATE.md` |
| What remains at milestone level? | `BACKLOG.md` |
| What has been verified to work? | `FEATURES.md` |
| Why was a consequential choice made? | `DECISIONS.md` |
| What did Will ask for? | `docs/intake/2026-11-24-product-brief.md` |
| What do the hackathon rules require? | `docs/intake/kiroween-rules-summary.md` (live rules prevail) |
| What is the product, its architecture and stack? | `docs/PRD/structure.md`, `architecture.md`, `techstack.md` |
| Which languages, libraries, platform APIs and services does Nexus use, as built? | [Tech stack](tech-stack.md) |
| What exactly does a slice require, and how is it built? | `.kiro/specs/<slice>/requirements.md`, `design.md` |
| Which tasks remain in a slice? | `.kiro/specs/<slice>/tasks.md` (the only task checklist) |
| Standing Kiro guidance | `.kiro/steering/` |
| How can judges try the AI, and what has been tested live? | `docs/judge-ai-route.md` |
| Are we ready to submit? | `docs/submission-checklist.md` |
| What happened that matters later? | `docs/journal/YYYY-MM-DD.md` |
| Who implements the work, and how are reviews arranged? | [Implementation and reviews](../AGENTS.md#implementation-and-reviews) |
| What was the reviewer asked to check? | `docs/reviews/relays/YYYY-MM-DD-topic.md` |
| What did an independent reviewer find? | `docs/reviews/YYYY-MM-DD-topic.md` |
| Which third-party work is incorporated? | `docs/licences.md` (created with the first dependency) |
| Who is the product for, as Impeccable records it? | `PRODUCT.md` |
| Which rules must every screen follow? | [UI rules](ui-rules.md) |
| What does the proposed visual system look like? | `DESIGN.md` and `.impeccable/design.json` (a proposal from the wireframe, DEC-026) |
| What is the wireframe's design brief? | `.impeccable/surfaces/wireframe-index-html.md` |
| Which UI references were used? | `docs/design/references/README.md` (local only, ignored by Git) |
| Which Manuscript behaviours were observed and which does Nexus already have? | [Reference inventory](../.kiro/specs/manuscript-inspired/requirements.md) |
| Which reference features can we implement next? | [Design](../.kiro/specs/manuscript-inspired/design.md) and [implementation checklist](../.kiro/specs/manuscript-inspired/tasks.md) |
| How does the graph differ from Manuscript's, detail by detail, and what changed? | [Graph comparison, 4 December 2026](design/graph-comparison-2026-12-04.md) |
| Where did Kiro stop, and what did the subsequent audit verify? | [28 November audit](journal/2026-11-28.md) |
| Which development hooks run and how can I check them? | [Development tooling](tooling.md) |
| Which React hooks handle dates, board filtering and updates? | [Frontend hooks](frontend-hooks.md) |
| Which Temporal behaviours fit Nexus, and where is the work tracked? | [Temporal feature inventory](design/TEMPORAL_FEATURE_INVENTORY.md) and [implementation checklist](../.kiro/specs/temporal-inspired/tasks.md) |
| Which personal-agent behaviours fit Nexus, and where is the work tracked? | [MausBot feature inventory](design/MAUSBOT_FEATURE_INVENTORY.md) and [implementation checklist](../.kiro/specs/mausbot-inspired/tasks.md) |
| What external skills can Nexus import and how do updates recover? | [External Markdown skills](agent-skills.md) |
| How do I connect, pair or disconnect the Telegram pilot? | [Telegram setup](telegram-pilot.md) |
| How do I connect a private Discord bot and schedule delivery? | [Discord setup](discord-pilot.md) |
| How do I call or back up the agent pilot? | [Pilot API and storage](agent-pilot-api.md) |
| Which desktop assistant behaviours fit Nexus and what can ship on Thursday? | [Assistant app inventory](design/ASSISTANT_APPS_FEATURE_INVENTORY.md), [requirements](../.kiro/specs/assistant-harness/requirements.md), [design and dependency register](../.kiro/specs/assistant-harness/design.md) and [delivery checklist](../.kiro/specs/assistant-harness/tasks.md) |
