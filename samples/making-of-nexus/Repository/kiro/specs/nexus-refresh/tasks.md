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

- [x] **B1 · Tokens and primitives.** Data hues (light and dark), `Toggle`, `Popover`, `Modal`,
  page headers, tabs, filter pills (`components.css`, `shell/refresh.css`, DEC-047).
- [x] **B2 · Shell.** No desktop top bar; a full-height side bar with grouped sections, search,
  New, the chat dock and the theme switch; Ctrl+\ icon rail; flush panel. The chat dock is one
  instance whose trigger is portalled, so it survives a resize. Checks: `refresh.spec.ts`
  (shell), the rewritten `ui-shell.spec.ts` desktop test, `appearance.spec.ts`, `wf-shell.spec.ts`.
- [x] **B3 · Pages.** Board filter pills, quiet cards with a red edge when overdue, calendar
  pills, issue properties as a side card, Settings → Editing. Home becomes a dashboard (D1).
- [x] **B4 · Autosave.** Notes after 1.5 s, issue status and priority at once, history at most
  every five minutes, Settings switch, harness default off (DEC-048). Checks: `refresh.spec.ts`
  (autosave), the draft and conflict specs unchanged.

## C · Personal timetable

- [x] **C1 · Schema, store and routes.** `packages/schema/src/timetable.ts`,
  `server/src/timetable/` with revision checks and a sample route (DEC-049).
- [x] **C2 · Page.** Week grid, Timetable only or Full schedule, chips, person switcher,
  add from a slot, details, edit, delete, drag to move or resize. Checks: `layout.test.ts` (4),
  `refresh.spec.ts` (timetable), screenshots in `.tmp/refresh/tt1/`.
- [x] **C3 · Samples.** Both samples ship a fictional week (22 entries, 5 modules).

## D · Further features

Listed in value order in the plan; each becomes a task here when started.

- [x] **D1 · Home dashboard.** Greeting and clock, Today's schedule with Done and Now, Due soon,
  Progress, conversations, and a free-key card when AI is off.
- [x] **D3 (part) · Streaming and usage.** Chat mode streams replies (`ask.delta`, Stop); a
  conversation shows "N answers · X tokens in · Y out". Checks: `router.test.ts` (streaming).
- [x] **D8 · Palette actions.** New note, issue, event and chat, Add a class, switch theme,
  Check all keys. Checks: `palette.test.ts`.
- [x] **D2 (part) · Issue peek.** A board card's peek opens the issue page in a modal with "Open
  full page"; saving, review and conflict rules are the issue page's own. Checks:
  `refresh.spec.ts` (extras), `wf-board.spec.ts`, screenshots in `.tmp/refresh/final1/`.
- [x] **D3 (part) · Ask about the selection.** The note format bar sends the selected passage to
  a new chat beside the page. Checks: `refresh.spec.ts` (extras).
- [x] **D5 (part) · Today's note and shortcuts.** Ctrl+K "Open today's note" (`journal/<date>.md`,
  created once from a plan template); `?` opens the shortcuts sheet. Checks: `refresh.spec.ts`
  (extras), `palette.test.ts`.
- [x] **D7 (part) · Graph folder colours.** Notes take a data hue from their top-level folder.
  Checks: `refresh.spec.ts` (extras), `wf-graph.spec.ts`, screenshots in `.tmp/refresh/final1/`.
- [x] **D5 (part) · Templates.** Notes in `templates/` start new notes from the New note form,
  with `{{title}}`, `{{date}}`, `{{time}}` and `{{weekday}}` filled in the workspace zone;
  `templates/daily.md` shapes today's note. Checks: `templates.test.ts` (3), `refresh.spec.ts`
  (templates), the b2-notes, note-files and ui-port-review specs, screenshots in `.tmp/refresh/tpl1/`.
- D7's node size by degree was already in place (`nodeRadius` grows with links); nothing to do.
- [x] **D4 (part) · Calendar drag.** In week and day views a single timed event within one day,
  in the workspace zone, drags to another day or time and its bottom edge drags to change the
  end, both snapped to 15 minutes, with a ghost showing where it lands. The drop goes through
  the Edit dialog's rules (`editFromForm`, base revision and values); a click still opens it;
  series and events over several days keep the dialog. Checks: `timeBlocks.test.ts` (3),
  `refresh.spec.ts` (calendar), every calendar and board spec (106 passed), the screenshot
  `.tmp/refresh/cal2/calendar-drag.png`.
- [x] **D6 (part) · Undo a board move.** After a drag or Alt+arrow move, a toast offers Undo
  for ten seconds, and Ctrl+Z outside text fields does the same. Undoing is another move to the
  place the card left (base revision checked), so the activity log records both. Checks:
  `refresh.spec.ts` (board undo), every board spec (66 passed), the screenshot
  `.tmp/refresh/cal2/board-undo.png`.
- [x] **D5 (part) · Properties.** Front matter shows as properties above a note's preview;
  values edit in place, properties are added (also from the note's details) and removed, and a
  change becomes the draft. YAML that Nexus does not edit stays read-only as written. The
  shared heading parser now skips front matter, so a YAML comment is no longer a note's title.
  Checks: `frontMatter.test.ts` (6), `packages/markdown` `index.test.ts` (front matter case),
  `refresh.spec.ts` (properties), the notes, links, search, graph and Ask/Edit specs (66
  passed), the screenshot `.tmp/refresh/cal2/note-properties.png`.
- [x] **Demo readiness (Will, 2 December).**
  - First-run screenshots of Home, Keys, Chat, Timetable and Notes with no keys, in
    `.tmp/refresh/first1/`.
  - The packaged app's side bar fix (`67b74ba`, with a new Electron test).
  - The README walkthrough rewritten for the redesign.
  - Full Edge suite on `67b74ba`: 175 passed, 4 skipped.
  - The package rebuilt from it; `package:smoke` 9 of 9.
- [x] **Will's UI round (2 December, early morning).** Each group was committed with its checks:
  - colours, hover tips, a gear for Settings, menus that are never cut off, sticky page
    headers (`1aa1e4b`);
  - Manuscript-style notes: live preview by default with bullets and checkboxes, no editing
    box, the empty "No note is open" page, a new-note dialog, Ctrl+O (`a874a1d`, DEC-051);
  - a Temporal-style calendar that fits the window (`028b282`);
  - Fit week on the timetable, with its header kept in place (`22703a3`);
  - Home as Temporal's dashboard, with greetings for every hour (`ccd880e`);
  - the board switcher and board menu (`aa17687`), and a sticky board header (`1dda57f`).
  The Ask composer's "request was not valid" bug went to Codex's `codex/assistant` round,
  which owns the chat code.
- [x] **Will's second round (2 December, late morning).**
  - **Shell and pages:** the side bar holds pages only; the chat button sits in note and
    project page headers; every header stays in place, Agenda included; hover tips stay in
    the window; modal popups sit on a blurred page.
  - **Notes:** quiet tabs, a high-contrast tree, a wider editor with no box, no Save button
    with autosave, and Archive and Delete… with Recently deleted for 30 days (DEC-056).
  - **Boards and issues:** New issue in a popup that keeps the board; Edit and Delete on cards;
    a ⋯ menu per board on Projects.
  - **Settings, timetable and workspaces:** one Settings category at a time; a shorter
    timetable top; Open folder as workspace with a folder browser (DEC-054).
  - **Chat:** the picker lists only usable models; Chat drafts notes for the user to create and
    reads the workspace only after Allow, with a sandboxed page preview (DEC-055).
  - **Tooling:** `npm test` uses `config/vitest.config.ts` (DEC-053); Start Nexus.bat stops a
    running Nexus first.

  Checks are in FEATURES.md and STATE.md.
- [x] **Will's third round (2 December, afternoon).**
  - No borders (DEC-057).
  - The Nexus logo is the favicon, side-bar mark and window icon.
  - The notes file list keeps its size beside the chat.
  - The side bar has no scroll bar of its own.
  - Chat reads projects and the schedule once allowed, and Ask offers Try in Chat (DEC-055).
  - Stop Nexus.bat.

  Checks are in FEATURES.md and STATE.md.
- [x] **Obsidian's graph view (2 December, evening).** Everything Obsidian's graph view has that
  Nexus lacked (DEC-059):
  - a settings panel with a search filter;
  - tag, attachment and unwritten-note nodes;
  - colour groups, arrows, text fade, node size and link thickness;
  - forces, Animate, and a live layout with node dragging;
  - the local graph's depth, directions and neighbour links.

  Checks: `graph-settings.spec.ts` (3), the updated `wf-graph.spec.ts`, and the unit tests named
  in FEATURES.md. Screenshots are in `.tmp/graph-obsidian/after/`.
- [x] **Obsidian's graph view, second round (2 December, night).** What the first round left
  out (DEC-060):
  - the search and colour groups read the notes' and issues' text;
  - `#tags` in the text are tags, shown as pills in notes;
  - Animate plays in creation order;
  - the side panel's excerpt, and the local graph's colours and Tags switch.

  Checks: `graph-settings.spec.ts` (5), and the unit tests named in FEATURES.md.
- [x] **Graph opening and palettes (3 December).** The graph opens nearly settled (DEC-063).
  The palettes differ clearly, and choosing one switches to it (DEC-062). Checks:
  `appearance.spec.ts`, `layout.test.ts` and the graph journeys.
- [x] **Windows installer (3 December).** electron-builder's NSIS target wraps the zip's app in
  `Nexus-Setup-<version>-x64.exe` (DEC-061). Checks: `npm run package:installer-smoke` (20 of
  20) and `npm run package:smoke` (9 of 9).
- [x] **Agent screens on fills (3 December).** After the merge of
  `feature/agentic-platform-expansion` (`3d6ffbc`), the following follow DEC-057 (DEC-064):
  Messaging, Scheduled jobs, Capabilities, Artefacts, Notifications and Chat's agent controls.
  Clear actions are icon buttons. Checks: before and after screenshots in both themes and at
  390 px, and 59 Edge journeys.
- [x] **Maximised window and HD logo (3 December).** The desktop app opens maximised. Will's
  HD logo is the brand source and every icon's. `npm run desktop -- --profile` opens one
  desktop app on a chosen profile (DEC-065). Checks: the window state and icon read back from
  Electron and Windows, and the Electron journeys.
- [x] **Agent tiles, one-click checks and the add rule (3 December).** Agents are tiles with
  icon buttons; Check runs at once and reports in a corner card; text boxes are big and cannot
  be resized; the job editor is wide; every add or create button has the accent fill and a
  plus (DEC-066 to DEC-068). Checks: screenshots in both themes and at 390 px, 19 agent
  journeys, and the full suite (see FEATURES.md).
- [x] **Skills hub (3 December).** Browse recommended skills and popular GitHub repositories,
  paste a link from any hub, and preview and install with the licence checked. In the desktop
  app, the web pane offers the skills on the page it shows. Agents get skills whole (DEC-110).
  Checks: 33 unit tests, six journeys (one in Electron) and live GitHub (see FEATURES.md).
- [x] **Tech stack inventory (3 December).** `docs/tech-stack.md` lists every technology as
  built, and the PRD's stack has "As built" notes (DEC-111). Checks: each direct dependency's
  imports counted; typecheck, build, the shared package tests and the link journeys after
  removing the unused one.
- [x] **Live agent tests and the Gemini signature fix (3 December).** With copies of Will's
  keys and the fictional sample, agent reads, drafts, confirmations, a hub skill, the check,
  a scheduled brief and Chat's Edit mode all passed on `gemini-flash-lite-latest`, after
  fixing dropped thought signatures (DEC-112). Checks: a signed provider double, which fails
  on the old worker, the 18 runtime journeys and the live harness (see FEATURES.md).
- [x] **Agent drafts for the timetable and existing events (3 December).** Agents draft a weekly
  timetable slot, and a change to a one-off event they read in the run; the user confirms each.
  A repeated draft stays one draft (DEC-113). Checks: seven unit tests, four new journeys, 79
  related journeys, the full suite (244 passed, 4 skipped), 766 unit tests and a live run on
  Will's keys (see FEATURES.md).
- [x] **Will's evening round (3 December).**
  - Will's twelve avatars, chosen in the agent editor (DEC-069).
  - A short Check tip (DEC-067).
  - Telegram's and Discord's own marks, and a centred Messaging page (DEC-114).
  - Browse opens under the clicked repository, with installable skills first (DEC-110).
  - Runs from the repository keep their own Windows app ID, so the taskbar shows the N
    (DEC-115).
  - Hover tips inside dialogs.
  - The tech stack rule for planning agents (DEC-111).

  Checks: 771 unit tests, the agents and skills journeys, screenshots in both themes, a live
  Browse on GitHub and the full suite (244 passed, 4 skipped). See FEATURES.md.
- [x] **Will's night round (3 and 4 December).** Will compared Nexus with Manuscript and
  Temporal, which may be run and used but never read (`7bc8747`, DEC-116). Each change was
  committed with its checks:
  - the graph counts Markdown links to notes (`6d997c4`, DEC-117);
  - one word, Add, for everything that makes something; a quieter file tree that renames in
    place; and a fixed side bar top and Home hero (`0c45094`, DEC-118 to DEC-120);
  - one Add schedule, in a popup with an optional category (`ea4ff18`, DEC-121);
  - a timetable block opens a popup, as Temporal's (`f2585d5`, DEC-124);
  - remove a workspace from the list (`0092ffa`, DEC-122);
  - the editor's right-click menu, as Manuscript's (`020c9f4`, DEC-125);
  - GitHub links and tables in a note (`69d0130`, DEC-123);
  - the graph's clusters, key and insights (`a534a59`, `05e5da9`, DEC-126);
  - the making-of sample holds the repository's own documents (DEC-127).

  Checks are in FEATURES.md and STATE.md.
- [x] **Will's morning round (4 December).** Sixteen screenshots, with Manuscript and Temporal
  run and used, never read (DEC-116):
  - the side bar mark and the window, taskbar and installer icons from Will's logo on a
    transparent background, on trial (`59c9416`, DEC-128);
  - no menu bar in the desktop window (`af644d9`, DEC-129);
  - switch workspaces from a popover, Settings' Workspace as the only Workspace page, and the
    shortcuts button in the side bar's head (`c459297`, DEC-130);
  - corner cards for every add, delete, change, undo and redo, with Undo and Redo where an
    action can be undone (`c459297`, then every page, DEC-131);
  - notes open in Edit with live preview, in the tab in view, with folders folded on a first
    visit; the editor's Format, Paragraph and Insert open beside the menu on hover; no "…" in
    buttons or menu items (DEC-132);
  - pages that fill the width, and `docs/ui-rules.md` (DEC-133);
  - Chat's examples, Add examples on Agents, Scheduled jobs and Capabilities, and the
    timetable's half-hour mark (DEC-134);
  - the graph laid out and drawn after a side-by-side look at Manuscript's, with every
    difference listed in `docs/design/graph-comparison-2026-12-04.md` (`3bc530a` to
    `f91f3a0`, DEC-135).

  Checks are in FEATURES.md and STATE.md.
- [x] **Will's twelve screenshots (4 December).** After the graph round, with Manuscript run and
  used, never read (DEC-116):
  - the graph as one round ball, on a darker ground in the dark themes (`c52a273`, DEC-136);
  - a composer whose mode switch changes words, never places, and chat examples of one size
    (`29bff6a`, DEC-137);
  - delete and remove red with the bin, always, and every delete asking in a popup (`fe9b5ab`,
    DEC-138);
  - every Add asking in a popup, opened from the top right, with one Add on Artefacts
    (`0d6c353`, DEC-139);
  - a folder's menu as Manuscript's: Move folder to, Copy path, Rename (F2) and Delete (Del)
    (`b94c0fa`, DEC-140).

  Checks are in FEATURES.md and STATE.md.
- [ ] Not started (Will chose demo readiness instead, 2 December): the Waiting status and a
  list view (D2); event colours and single-occurrence edits (D4). Archiving and deleting a
  board are done (DEC-052), and undo for deletes and other edits (D6) came with the corner
  cards (DEC-131).
