# Nexus refresh: design

## Keys and routing (DEC-045, DEC-046)

| Piece | File | Role |
| --- | --- | --- |
| Key vault | `server/src/providers/vault.ts` | AES-256-GCM per key in `<profile>/keys.vault.json`; a 32-byte master key in `<profile>/vault.key`, wrapped with Windows DPAPI (CurrentUser) through PowerShell, or a local key file elsewhere. The service is the only owner, in browser and desktop modes |
| Store | `server/src/providers/store.ts` | `providers.json` schema 2: providers (catalogue or custom, models with capabilities), keys (label, hint, switches, flag, note, scope, health, cooldown) and routing (auto or pinned, the chain). Migrates schema 1 profiles |
| Catalogue | `server/src/providers/catalogue.ts` | Nexus's own list of free OpenAI-compatible providers, from public docs: address, `.env` names, sign-up link, default models with capability hints, chain priority |
| Router | `server/src/providers/router.ts` | `routeChat` along candidates and keys; `checkKey`; `listModels`; the usage log |
| Import and export | `server/src/providers/importKeys.ts` | `.env` and JSON parsing, provider mapping, duplicates, unknown providers kept switched off |
| Routes | `server/src/providers/index.ts`, `keysRoutes.ts` | `/providers` keeps the Settings form's single-key view; `/keys`, `/key-providers`, `/routing` and `/usage` serve the Keys page |
| Ask | `server/src/ask/routes.ts`, `coordinator.ts`, `chatRun.ts` | `routerLlm` gives the coordinator an `Llm`; availability comes from the chain; Chat mode runs `routeChat` directly |
| Desktop | `apps/desktop/src/main.ts` | Forwards keys from the old `secrets.bin` once, then renames it; no key IPC remains |
| Web | `apps/web/src/keys/`, `apps/web/src/chat/` | Keys page, Chat page, model picker, route footer |

Hand-added models must be tested before Ask uses them for tools or structured output, as
before. Catalogue and fetched models with unknown capabilities are tried, and marked when a
provider refuses. A model's `fixture` flag follows the test double's header.

The Settings form's routes stay: a profile is a provider's first model and first key. "Use this
provider" pins it; removing a pinned provider returns routing to Auto.

## Checks

- Unit: `vault.test.ts`, `router.test.ts`, the updated `providers.test.ts`, `ask-http.test.ts`
  and the existing sanitiser and live-check suites.
- Browser and Electron: `keys-page.spec.ts` (Keys page and chat playground) and the updated
  `c1-providers.spec.ts`. Every Ask and Edit spec runs through the router.
