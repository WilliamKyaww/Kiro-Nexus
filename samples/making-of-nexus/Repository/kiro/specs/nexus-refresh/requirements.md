# Nexus refresh: requirements

Will's request of 1 December 2026, implemented by Claude Code (Opus 5.5). Nexus feels
lacklustre next to Will's own Manuscript and Temporal and to Obsidian, Notion, Linear and Jira.
Its AI is single-provider and has never answered live. This increment re-implements, from the
user's side only, the FreeLLMAPI behaviours Will relies on, and modernises the interface.

## Decisions taken with Will (1 December)

1. **Keys.** Import the FreeLLMAPI `.env` export of 7 November (23 keys). Keys live in Nexus's
   encrypted vault in the user profile, never in the repository, a workspace, renderer storage,
   logs or builds. The `.env` stays where it is.
2. **Order.** Keys, router and chat; then the design system, shell and pages with autosave;
   then a personal weekly timetable; then everything else, by value.
3. **Look.** Manuscript's layout (a sidebar that collapses to an icon rail, tabs, a right
   details or chat pane, chips and popovers instead of labelled dropdowns), Linear and Temporal
   boards and timetable, Nexus's own iris accent.
4. **Timetable** in the workspace (`.nexus/timetable.json`), with an owner per entry and a
   person switcher. Both samples ship a fictional week.
5. **Autosave** on by default for notes; issue properties save as soon as they change; a
   Settings switch restores manual saving.
6. **Extras:** all catalogued gaps, plus features judged valuable for the hackathon.

## Boundaries

Will allowed Claude Code to run FreeLLMAPI, Manuscript and Temporal and look at them as a user,
and to read FreeLLMAPI's `.env` export to import his keys. Their source, configuration,
prompts and assets stay off limits (`.kiro/steering/source-boundaries.md`). Provider endpoints
come from public provider documentation. Fixtures, samples and tests use fictional data.

## Requirements

### R1 · Keys (DEC-045)

1. A Keys page lists providers, each with any number of keys. Providers and keys each have a
   switch that changes routing everywhere.
2. Per key: reveal (hidden again after 30 seconds), copy the full key, rename, replace, note,
   model scope, flag as not working (a note only), check now, delete with confirmation.
3. Check all checks every switched-on key and skips switched-off ones.
4. Filter by text and by All, Healthy, Issues and Disabled; bulk switch, check and delete.
5. Import a `.env` file or a Nexus JSON export; export JSON or `.env` after a warning.
6. A catalogue of free providers shows which are configured, with sign-up links.
7. Keys persist across restarts in browser and desktop modes. Only reveal and export return a
   key, only on explicit request, with `Cache-Control: no-store`, and never logged.

### R2 · Routing (DEC-046)

1. Auto routes each request down an ordered fallback chain of provider models; one model can be
   pinned instead.
2. Within a provider, keys rotate least recently used first. A 429 cools the key down
   (Retry-After, else 60 s). A 401 or 403 marks the key rejected and tries the next key. A model
   that refuses tools or a response format is marked and skipped for that need. Timeouts,
   network errors and 5xx move to the next route.
3. A pinned or only route keeps the adapter's retries and reports the provider's own error.
4. Every answer records provider, model, total time, tokens and fallbacks. A usage log in the
   profile feeds a Usage tab. It never contains a key.
5. The chain is reordered by drag or Alt+Arrow; models are added, tested and refreshed from
   `/models`.

### R3 · Chat (DEC-046)

1. A Chat page with a collapsible conversation list (search, new, rename, delete), the thread,
   and a collapsible Settings sidebar: the model (Auto or any routable model) and every provider
   and key with switches, flag and check.
2. Modes: Ask (grounded, read-only), Edit (proposes changes for review) and Chat (general,
   without workspace access, Markdown replies).
3. The composer's model chip opens the same model choice on Home and in the chat dock.
   Ctrl+J toggles the dock.

### R4 · Design system, shell and pages

To be detailed in `design.md` before that phase starts.

### R5 · Autosave

Notes save about 1.5 s after typing stops, on blur and on tab switch, through the existing
revision and conflict path. History keeps at most one autosaved version per five minutes, and
Ctrl+S forces a version. Issue properties save on change. A Settings switch restores manual
saving.

### R6 · Personal timetable

A weekly timetable page with modules, class kinds and personal blocks, Classes only or Full
schedule, category and module chips, a person switcher, click-to-add, edit, delete, drag and
resize. A fictional week ships in both samples.

### R7 · Further features

Home dashboard, issue modal, list view and Waiting status, streaming and token usage, calendar
drag and colours, notes extras, archive and undo, graph colouring, palette actions. Each
item gets its own entry in `tasks.md` when it is started.
