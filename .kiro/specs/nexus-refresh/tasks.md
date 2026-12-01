# Nexus refresh: tasks

The sole checklist for this increment ([requirements](requirements.md), [design](design.md)).
Implementer: Claude Code (Opus 5.5), from 1 December 2026. Tick a task only when its checks
have run.

## A · Keys, routing and chat

- [x] **A1 · Vault and store.** `vault.ts`, `store.ts`, `catalogue.ts`; schema 2 with migration;
  desktop keys move into the vault once. Checks: `vault.test.ts` (4, including Windows
  protection), `providers.test.ts`.
- [x] **A2 · Router.** `router.ts` with cooldowns, rejected keys, unsupported capabilities, scope,
  pinned routes, key checks, model lists and the usage log; the Ask coordinator runs through
  it. Checks: `router.test.ts` (10), the Ask, Edit, correction and live-check suites.
- [x] **A3 · Routes.** `/keys`, `/key-providers`, `/routing`, `/usage`, conversation rename and
  delete; secrets only from reveal and export. Checks: `router.test.ts`, `sanitise.test.ts`,
  `keys-page.spec.ts`.
- [x] **A4 · Keys page.** Providers, Models & routing, Usage; import, export, add, bulk actions.
  Checks: `keys-page.spec.ts` (Keys page), screenshots in `.tmp/refresh/keys1/`.
- [x] **A5 · Chat.** Chat page, Settings sidebar, Chat mode, model picker, route footer, Ctrl+J.
  Checks: `keys-page.spec.ts` (Chat), the c3, c4, c5, j7 and appearance-conversation specs,
  screenshots in `.tmp/refresh/chat1/`.
- [x] **A6 · Will's keys and a live answer.** `scripts/import-keys.mjs` imported 23 keys into
  `%APPDATA%\Nexus` (20 added, 3 switched off until their address is known). Check all: 8
  healthy. Router models are now chosen by `chatModelScore`, and Google's `models/` prefix is
  dropped. Will's chain: Google flash-lite, Groq gpt-oss-120b, Cohere, Cloudflare, Agnes, Zhipu,
  Google flash, Pollinations. `npm run live:check -- --from-profile`: **live pass, exit 0**.

## B · Design system, shell and pages

- [ ] **B1 · Tokens and primitives.**
- [ ] **B2 · Shell.**
- [ ] **B3 · Pages.**
- [ ] **B4 · Autosave.**

## C · Personal timetable

- [ ] **C1 · Schema, store and routes.**
- [ ] **C2 · Page.**
- [ ] **C3 · Samples.**

## D · Further features

Listed in value order in the plan; each becomes a task here when started.
