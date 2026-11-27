# Kiro write-up

A draft for SUB-5: how Kiro was used to build Nexus.

## Specs

Every slice started as a native Kiro spec, with requirements, a design and
tasks, and its `tasks.md` was the only checklist (DEC-001, in the
[[Decision index]]).

## Steering

`AGENTS.md` and the steering files carried the standing rules: British
English, the source boundaries, fictional test data and milestone commits
([[DEC-004 Milestone commits]]).

## Hooks

Review hooks run the tests after an agent edit and record PASS or FAIL.

## Skills and MCP

- The Impeccable skill shaped the wireframe and the [[Design system]], and
  checked the port.
- Playwright MCP drives the wireframe in a smoke test.

## Sub-agents

Parallel streams, each in its own files ([[Wireframe features run]],
[[UI port]]), and fresh reviewers with no history
([[UI port design review]]).

## Independent review

Astra 6.2 in Codex, through relays ([[DEC-021 Reviewer relays]]).

## Evidence

The daily journal, from [[2026-11-24]] to [[2026-11-27]]. The best stories are
in [[Lessons learned]]. What happens after 4 December goes in the
[[Retrospective]].
