---
inclusion: fileMatch
fileMatchPattern: ["apps/**/*", "server/**/*", "packages/**/*", "tests/**/*", "package.json", ".kiro/specs/**/design.md", ".kiro/specs/**/tasks.md"]
---

# Nexus technology stack

`docs/tech-stack.md` lists what Nexus uses, as built. `docs/PRD/techstack.md` is the original
plan, with the alternatives considered. Use the listed choices. Add a dependency only when it
meets a requirement, and pin its exact version.

Keep `docs/tech-stack.md` current for the whole of development, whether planning or
implementing (Will, 3 December 2026, DEC-111). A spec that brings in a technology names it. A
change that adds, removes or replaces a technology updates that page and `docs/licences.md` in
the same commit.

#[[file:docs/tech-stack.md]]
