# Features

This file lists only behaviour that someone has verified. Each entry names
the check, who ran it and when. Plans, wireframes, fixtures and replays are
not features.

## Product behaviour

### Planning settings after Temporal's, and sample data for a new user (verified by Kiro, 4 December 2026)

Will sent six screenshots of Temporal's Settings and asked for what Nexus lacked, in a Project
management area, without Google Calendar, and for sample data that a new user, such as a judge,
can add from Home and Settings.
- **Date and time (DEC-143).** The first day of the week (Monday, Sunday or Saturday) and the
  clock (24-hour or 12-hour), for the calendar, the timetable and Home. Saved in the profile as
  they change, and sent to every open window.
- **Project management: Projects, Calendar and Timetable (DEC-143).** Settings' list has a
  Project management group. Projects: Add issue's default priority, and whether a project opens
  as its board or its Backlog. Calendar: the view it opens on, the hours of its Week and Day
  views, the drag step and the default event length. Timetable: the hours shown, the drag and
  click step, the default block length, Show weekends and Colour blocks by module or type.
- **Term dates and teaching weeks (DEC-144).** Settings' Timetable adds terms (week 1, a last day
  and a break), shows which week it is now, and the timetable's header says "Week 10" or
  "Break". A class can run in some weeks only ("1-6, 8-11"), and then shows only in them, on the
  timetable, on Home and in the agents' reads.
- **Block types (DEC-144).** The built-in types can be renamed and recoloured, and a workspace can
  add its own (Exam, Revision) in a category, with Add type in a popup and Delete type asking
  first. The timetable, its popup and Home use the workspace's names and colours.
- **Sample data (DEC-145).** With no workspace open, Home welcomes a new user: Add sample data
  makes a folder (Documents\Nexus sample unless changed), fills it and opens it; Open a folder
  leads to Settings' Workspace. An empty workspace shows the same offer on Home. Settings' Sample
  data adds the sample to the open workspace, or removes it, asking first. The sample is one
  fictional term: 14 linked notes, 3 boards marked "(sample)" with 19 issues, 10 events and 21
  timetable blocks with a term, a type of its own and an odd-weeks class, every date counted from
  today. Nothing of the user's is changed; a second Add adds nothing; Remove takes away exactly
  what was added, sends the notes to Recently deleted, and keeps a sample board or folder the user
  has added to. Add's corner card has Undo.

Checks:
- Typecheck and build passed.
- Unit tests (`npx vitest run`): 832 of 833 in 136 files passed, including 26 new. The one
  failure was the search's page list, which expected Home to be locked without a workspace; it was
  updated for Home's welcome and passes.
  - `packages/schema/src/planning.test.ts`: teaching weeks with Will's term from Temporal
    (4 December is Week 10, the break, the week after it), weeks typed and shown, block names and
    colours, and the preferences' merge and damaged-file reading.
  - `server/src/timetable/planning.test.ts`: types, kinds and terms in the timetable file, which
    stays as before until they are used, and the profile's preferences.
  - `server/src/sample/sample.test.ts`: the sample beside a copy of the meeting sample (every
    record of the user's kept, every link of the sample resolving, week 10 and the odd-weeks
    seminar), no second import, free keys and folder, the refusal when a user's link would move,
    and Remove keeping what the user added, with the notes in Recently deleted.
- Edge journeys: `planning-settings.spec.ts` (2 new: Home's offer in an empty workspace, then
  Settings' Remove; every planning setting reaching the timetable, calendar and board, and kept
  in the profile) and `wf-shell.spec.ts` (Home's welcome with no workspace, its sample folder, and
  the Settings list) passed.
- Not run: the package smoke checks, which need a new package; `scripts/first-run.mjs` follows the
  new first run.

### Will's twelve screenshots: a round graph, a steady composer, one way to delete, one way to add and Manuscript's folder menu (verified by Claude Code, 4 December 2026)

Will looked at the graph round and sent twelve screenshots. Manuscript was run and used, never
read (DEC-116).
- **A round graph (DEC-136).** The graph settles as one ball, each cluster a region of it and a
  separate part against its rim, fitted to the canvas's height. In the dark themes it sits on a
  ground darker than the page round it.
- **A steady composer (DEC-137).** Switching between Ask, Edit, Chat and Agent changes only the
  words: the box, the chips and the notes under it keep their places, on Home, in the dock, in
  Chat and in a conversation. Chat's placeholder no longer explains Enter and Shift+Enter. The
  six example tiles in a new chat are one size, in three rows.
- **Delete (DEC-138).** Every control that deletes or removes something is red with the bin all
  the time, and every delete asks in one popup (`ConfirmDelete`), with Cancel focused first:
  never a row of Delete and Keep in the page, never the browser's confirm box. Removing an
  artefact's reference, uninstalling a skill and Settings' Remove provider ask now too.
- **Add (DEC-139).** Every Add opens a popup titled Add, from the top right of its page,
  section, column or card: Projects' Add project, Settings' Add provider, an agent's Add skill,
  a board column's plus and Home's Add a task for today, which opens Add issue due today.
  Artefacts has one Add, with Workspace file and HTTPS link.
- **A folder's menu (DEC-140)**, as Manuscript's: Add note, Add folder, Move folder to; Bookmark,
  Copy path (Relative path or Full path), Show in system explorer in the desktop app; then
  Rename (F2) and Delete (Del). A folder is renamed, moved or sent to Recently deleted with every
  note in it, each with Undo. A note that another note links to by name can now be moved, which
  the link check used to refuse.
- `docs/ui-rules.md`, `AGENTS.md`, `DESIGN.md` and the Kiro steering hold the delete, add and
  menu rules.

Checks:
- Typecheck and build after each change, with screenshots of the graph, the composer in each
  mode, the Add popups and the folder menu, in light and dark.
- Unit tests: the round layout (1 new), the delete guard (3 new: it reads the web app's source and
  fails a delete or remove control without the bin or the red, and any `window.confirm`) and the
  folder actions (8 new, one with the watcher running, seen failing on Windows without the fix).
  All 811 unit tests and the 32 hook tests passed, and the secret scan.
- New journeys: `chat-steady`, `add-standard` and `folder-menu`. The journeys each change touched
  were updated and passed, among them `note-files`, `refresh`, `wf-board`, `wf-calendar`,
  `keys-page` and the provider journeys.
- The full suite once all the changes were in: 253 passed, 4 skipped and 1 failed, in 24
  minutes. The failure was the new `folder-menu` journey reading the folder before Undo had
  brought back its second note; it now waits for both, and passed three runs in a row.

### The graph, compared with Manuscript's detail by detail (verified by Claude Code, 4 December 2026)

Will asked why Nexus's graph looked worse than Manuscript's on the same vault with unlinked
notes hidden. Both apps drew the making-of sample at 1360 × 816. Manuscript was run and used,
never read (DEC-116). [The comparison](docs/design/graph-comparison-2026-12-04.md) lists 50
differences and what became of each (DEC-135).
- **The layout** is an open plane, as d3-force's and Obsidian's are: each cluster has a place of
  its own and a hub's notes gather round it, with no cluster on top of another. It covers only
  what the switches show, so hiding issues or unlinked notes leaves no holes.
- **Sizes.** A node's radius grows with the square root of its links, from about 3.5 px to about
  14 px for a hub of 60.
- **A canvas and deeper colours.** The drawing sits on a soft fill with rounded corners. In the
  light themes each cluster's hue has a sixth of the ink mixed in, in the drawing, its key, the
  settings and the local graph.
- **Hover.** The node keeps its colour inside its ring, its neighbours keep theirs, its lines
  turn dark and the rest turns grey. No hover tip covers the labels, and the highlight ends
  150 ms after the pointer leaves the node.
- **Room.** The zoom controls and the key to the kinds of line float in the canvas's corners,
  so the drawing is 544 px high at 1360 × 816, where it was 480.
- **Labels** are regular weight, and a long title is cut at a word, within 28 characters.

Checks:
- Typecheck and build after each change, with screenshots beside Manuscript's after each and of
  the dark theme at the end.
- Unit tests: the layout (3 new: a second cluster beside a hub, clusters drawn together, a held
  node through a warm start) and the labels (3 new). All 799 unit tests and the 32 hook tests
  passed.
- Journeys: `wf-graph`, `graph-settings`, `appearance`, `wireframe-appearance`, `b2-backlinks`
  and `r7-links` after the label change (40 passed, 2 skipped), then `wf-graph` after each hover
  change, with `agents` (11 passed) and with `graph-settings` (16 passed). `wf-graph` gains two
  checks, each seen failing on the old build first: no hover tip over a node, and the highlight
  ending when the pointer leaves for empty canvas.
- The full suite once all the changes were in: 251 passed and 4 skipped, in 13.5 minutes.

### Will's morning round: corner cards, notes in Edit, hover groups, full-width pages and examples (verified by Claude Code, 4 December 2026)

Will's batch of 4 December, 4 am, with 16 screenshots. Manuscript and Temporal were run and used,
never read (DEC-116).
- **Will's logo (DEC-128).** The side bar mark and the window, taskbar and installer icons are
  the N on a transparent background. On trial: `git revert 59c9416` brings the navy tiles back.
- **No menu bar (DEC-129)** in the desktop window on Windows; zoom and full screen keep their keys.
- **Workspaces (DEC-130).** A popover from the side bar or the notes tree's foot switches
  workspace, shows its folder and lists recent ones. Settings' Workspace is the only Workspace
  page. The shortcuts button sits in the side bar's fixed head.
- **Corner cards (DEC-131)** on every page say what was added, deleted, changed, undone or
  redone, with Undo and Redo where the action can be undone (moving or changing an issue,
  binning, restoring, moving or renaming a note, bookmarks, events and timetable blocks, a
  job's pause, a tool or skill switch, a chat's name), and Ctrl+Z or Ctrl+Shift+Z outside text
  fields.
- **Notes (DEC-132)** open in Edit with live preview. A click in the tree shows a note in the
  tab in view; Ctrl, the middle button or Open in new tab give it a tab of its own. A
  workspace's first visit shows its folders folded, and the tree then opens as it was left.
- **The editor's menu (DEC-132).** Format, Paragraph and Insert open beside the menu when the
  pointer rests on them, to the left or higher where the window ends, with icons and
  shortcuts. No button or menu item ends in "…".
- **The timetable's mark** shows the hour a click adds, from the half hour under the pointer
  (14:30 – 15:30 in the lower half of 14:00).
- **Full-width pages and the UI rules (DEC-133).** The Agenda, Agents, Scheduled jobs,
  Capabilities, Artefacts, Keys, Notifications and Projects fill the page. `docs/ui-rules.md`
  holds every UI rule.
- **Examples (DEC-134).** A new chat offers an HTML poster, a bar chart and a note to make, and
  three questions about the workspace. Agents, Scheduled jobs and Capabilities offer Add
  examples when empty. The composer's placeholder no longer names the kickoff sample.
- **The University vault's link count, explained.** Nexus's 1,162 is every distinct link from
  one note to another. Manuscript's 1,190 also counts 25 links from notes to attachments and 3
  from a note to its own headings (counted with a script that prints numbers only).

Checks:
- Typecheck and build after each change.
- Unit tests: the editor menu's search label (2 new). All 793 unit tests and the 32 hook tests
  passed.
- New journeys:
  - `notes-defaults`: Edit with live preview, the same tab, Ctrl for a new tab, folders folded
    on a first visit and remembered, and Preview at a heading.
  - `examples` (3): each page's Add examples, and the agent a page adds when it needs one.
- Updated journeys:
  - `refresh`: the board's corner card with Undo, Redo and the keys; a calendar drag and
    resize undone and redone; the timetable's half-hour mark.
  - `live-editor`: the hover groups inside the window, and their keys.
  - Labels without "…" in `note-files`, `b1-issue-edits` and `wf-shell`.
- The full suite on the corner cards and notes changes: 245 passed, 4 skipped and 3 failed, in
  14.6 minutes. All three failures were fixed:
  - `b1-browser`: the new shortcuts button also answered to "Key"; the field is now found
    exactly.
  - `ui-port-review` M1: on a phone the hidden workspace button's empty wrapper took a gap;
    it is hidden too.
  - `web-pane`: the desktop app now opens notes in Edit, so the journey opens its note in
    Preview, where links are links.
  The fixed journeys and the later changes' journeys then passed: 29 passed, then 96 passed and
  2 skipped (Chat, Ask, Capabilities, agents, calendar, reminders, board, shell and appearance).
- Screenshots in light and dark at 1,440 px (`.tmp/visual/probe11/`): Chat's examples, the empty
  Agents, Scheduled jobs and Capabilities pages, the full-width Agenda, Notifications, Keys and
  Projects, the timetable's mark and an editor group opened at the window's bottom right.
- The secret scan passed (4,956 files).

### Will's night round: Add everywhere, schedules and timetable popups, a Manuscript-like graph (verified by Claude Code, 4 December 2026)

Will's batch of 3 December, with 26 screenshots, comparing Nexus with Manuscript and Temporal.
Both were run and used, never read (DEC-116).
- **The graph shows a vault linked by Markdown links (DEC-117).** Will's University vault went
  from no links to 1,162 links between 185 notes. Manuscript shows 1,190 for the same vault.
- **One word, Add (DEC-118).** Every button, menu item, command, tip and dialog that makes
  something says Add. The rule is in `AGENTS.md`.
- **A quieter file tree, renamed in place (DEC-119).** No file icons, softer names and faint
  guides. The note header's Rename button is gone; the tree's right-click Rename… edits the row.
- **Fixed headers (DEC-120).** The side bar's brand and workspace switcher and Home's hero stay
  put while the rest scrolls. The collapsed side bar's expand button is in full view. A
  select's list is readable in dark themes.
- **One Add schedule, in a popup (DEC-121),** with the type, an optional Timetable category, the
  timing and the next runs.
- **Remove a workspace from the list (DEC-122).** The folder stays on disk.
- **GitHub links and tables (DEC-123).** A GitHub address shows as GitHub's mark and a short
  name. A table in Live Markdown draws as a table away from the cursor.
- **A timetable block opens a popup (DEC-124)** with chips, times, the module, notes edited in
  place, Delete, Duplicate and Edit, after Temporal's.
- **The editor's right-click menu (DEC-125)** has an icon on every item, Search for the
  selection and Extract selection to a new note, after Manuscript's.
- **The graph, as Manuscript's (DEC-126).** Nodes take their cluster's colour (or their
  folder's or type's, under Colour nodes). Above the drawing are the clusters' key, which
  lights a cluster up, and the kinds of line. An Insights panel suggests bridges, missed
  connections and loose clusters; Show in graph lights up their nodes. The filters are
  checkboxes under the title.
- **The making-of sample holds the repository's documents (DEC-127),** copied by
  `scripts/sample-docs.mjs`.

Checks:
- Typecheck and build after each change.
- Unit tests, new or changed:
  - the profile's recent list (3);
  - Extract's suggested name (3);
  - GitHub's short names (2);
  - table cells and alignment (2);
  - the graph's Markdown links, in the link and graph tests;
  - the graph's settings, with the old folder switch read (5);
  - clusters and insights (6), against a fictional graph. The insights' ranking was tuned
    against the making-of sample's real graph.
- Journeys:
  - Scheduled jobs: 14 passed.
  - Refresh and agent runtime: 37 passed.
  - Workspace and shell: 11 passed, 1 skipped.
  - The live editor, note files and notes: 24, then 23, passed.
  - The graph (`wf-graph`, `graph-settings`, `refresh`, `r7-links`, `b2-backlinks`): 41
    passed, 1 skipped, with a new journey for clusters, the key and an insight. One journey's
    Tab order changed with the new filter row and was updated.
- Screenshots on the making-of sample, in light and dark (`.tmp/visual/probe7/`): the graph,
  an insight lit, a cluster lit and a hover.
- The full suite on `25cdb5e`: 246 passed, 4 skipped and 1 failed, in 22.5 minutes. The
  failure, in `appearance.spec.ts`, looked for the workspace switcher inside Sections, which
  DEC-120 moved it out of. It now finds the switcher in the side bar, and the appearance
  journeys pass (11 passed, 1 skipped).
- All 790 unit tests, the typecheck, the secret scan and the 32 hook tests passed.

### Home's week overview with room to read (verified by Claude Code, 3 December 2026)

At Will's request ("too squashed"), the week overview on Home is twice as tall: 32 px an hour from
07:00 to 22:00, as Temporal's dashboard. Every hour is labelled with a faint line behind the blocks,
and each block shows its times under its title. On a narrow screen it is 360 px tall.

Checks: typecheck, build, a screenshot at 1440 px (`.tmp/refresh/batch5/`), and the Home and
usability journeys in `refresh.spec.ts` and `usability.spec.ts` (4 passed).

### Avatars, Telegram and Discord marks, Messaging, Browse and the taskbar (verified by Claude Code, 3 December 2026)

Will's evening round of 3 December, after he installed the overnight build.
- **Agent avatars (DEC-069).** Will's twelve avatars show on the agent tiles, in the editor,
  beside Chat's agent picker and on a Messaging connection. The editor offers all twelve, and
  a new agent gets the first colour that no agent shows yet. An agent saved before avatars
  shows the one its ID picks. Each colour's name shows on hover.
- **Check's tip says "Check now" (DEC-067).** What a check sends is still in the button's
  accessible description, the corner card and the result.
- **Telegram and Discord marks (DEC-114).** The companies' own marks show on the Messaging
  tabs, at the head of each platform's panel and on the Connectors cards.
- **Messaging fills the centre.** The page is one centred column, up to 60 rem wide. The agent
  and token fields sit side by side, 40 px tall.
- **Browse opens where it was clicked (DEC-110, amended).** A popular repository's skills open
  under its row, in view, and the button becomes **Hide**. A recommended skill's progress or
  problem shows on its own card.
- **Installable skills come first.** One collection used to open on 67 `.gemini/skills` copies
  that Nexus cannot install. It now opens on skills Nexus can install.
- **The taskbar shows the N (DEC-115).** Runs from the repository use their own Windows app
  ID, so they no longer give the installed Nexus Electron's atom.
- **Hover tips show inside dialogs.** A dialog's icon buttons and the avatar names have tips
  there too.

Checks:
- Unit tests:
  - avatar files, the ID fallback and the suggestion;
  - the listing order;
  - an HTTP test that keeps, changes and refuses avatars, and reads an agent saved without one;
  - 771 unit tests in all.
- Journeys:
  - The agents journey chooses, saves and edits avatars, and reads a colour's name from its
    tip inside the dialog. It first timed out, because the hover lift drew the picture over its
    radio button. The radio button now stays on top.
  - The skills journey opens a collection under its row, in view, and hides it.
  - 32 agent, runtime and job journeys passed, then 14 for skills, checks, Telegram, Discord
    and agents.
- Screenshots on the fictional sample, with no keys, in light and dark
  (`.tmp/visual/shots/`): the agents, the picker with a tip, both Messaging tabs, the
  Connectors cards, Browse and Chat's agent picker. They showed the marks first drawn on an
  accent square, from a clash with an unused class. That clash is fixed.
- Live against GitHub: Browse opened `alirezarezvani/claude-skills`, the fifth collection,
  under its row and in view. Before the order fix, its first 67 cards could not be installed.
  Afterwards, it opened on installable skills.
- The full Edge and Electron suite on this build: 244 passed and 4 skipped, in 10.6 minutes.
- Typecheck clean, and the secret scan passed.
- Not verified:
  - the N on Will's own taskbar, which needs a restart of Nexus;
  - installing the rebuilt installer over the existing copy.

### Agents draft timetable slots and changes to existing events (verified by Claude Code, 3 December 2026)

Will asked for agents to add to and edit the calendar and the timetable (DEC-113).
- **Change an event.** Asked to move "Lantern battery review" to 16:00, the agent read the
  calendar and drafted the change. Its card shows the start and end as before → after.
  **Confirm change** moved the event and kept its 30 minutes. An agent can change only an event
  it read in the same run, and only a one-off, timed one.
- **Add a timetable slot.** Asked for a weekly gym session on Tuesdays from 07:00 to 08:00, the
  agent drafted a wellbeing slot. **Add to timetable** put it in the week, as mine.
- **Safe to confirm.** Nothing changes before the user confirms. An edit made to the event in
  the meantime wins, and the draft shows Conflict. Repeating a confirmation, or a crash during
  one, never writes twice.
- **A repeated draft stays one draft.** Each draft result tells the model what it drafted. A
  repeat of the same change returns the existing draft. Before this, Gemini repeated a correct
  draft until the run hit its step limit and failed.

Checks:
- Seven unit tests for the two writes; 766 unit tests in all.
- Four new journeys: confirm both drafts and repeat each, an edit made after the draft, and a
  crash after each write.
- 79 journeys across agents, messaging, skills, the calendar and the timetable, then the full
  suite on `76fc86b`: 244 passed and 4 skipped.
- Live: with copies of Will's keys and the fictional sample, `gemini-flash-lite-latest` (Auto)
  made both drafts and answered after one draft each. Both were confirmed in the UI and
  written (`.tmp/live-agents/live-changes.spec.ts`, with screenshots in
  `.tmp/live-agents/out-changes/`). The throwaway profile was deleted afterwards.

### Agents work end to end on Will's own keys (verified by Claude Code, 3 December 2026)

Will asked for the agent to be tested with his configured keys: skills, scheduling, tool
calls, artefacts, editing the workspace, the calendar, the board and the timetable. The test
used a throwaway profile holding copies of his `providers.json`, `keys.vault.json` and
`vault.key`, and the fictional sample workspace. Auto routing answered with Google AI Studio
`gemini-flash-lite-latest`. Nothing was sent to Telegram or Discord.
- **A fault found and fixed (DEC-112).** At first every agent run that called a tool failed
  with a 400 from Gemini, because Nexus dropped Gemini's thought signatures. A scheduled
  brief failed the same way. After the fix every step below passed.
- **Reads.** The agent answered from the calendar, the timetable (17 entries) and the board,
  citing them, in about 5 seconds.
- **Drafts the user confirms.**
  - An issue (Open for review, then accepted onto the board).
  - A 30-minute event for the next day at 15:00 (on the calendar).
  - A new note (in the workspace).
  - NEX-1 moved to done (through review).
- **A skill from the hub.** `status-report` previewed from GitHub, installed, switched on for
  the agent and followed in its report.
- **One-click check.** Six findings, each linked to a note, an issue or the new event.
- **Scheduling.** A daily morning brief was saved, run at once (8 seconds) and published as
  the "Morning brief" artefact. A one-off personal reminder was saved.
- **Chat's Edit mode** proposed a line for the kickoff note, which was accepted.
- **Not possible yet, by design.**
  - Agents could read the timetable but not change it, and could add one-off events but not
    edit existing ones. They now draft both for the user to confirm (DEC-113, above).
  - Chat mode asks before it reads the workspace.

Checks: the scratch harness in `.tmp/live-agents/`, its log (`out/log.json`) and its
screenshots. The throwaway profile was deleted afterwards. The fix has its own journey and
unit test (DEC-112).

### Skills hub: browse, paste any hub link, and agents get whole skills (verified by Claude Code, 3 December 2026)

Will asked for a better way to import skills than a GitHub form, and whether Chromium could
help (DEC-110). [Guide](docs/agent-skills.md)
- **Browse skills** in Capabilities has four parts:
  - **Recommended for Nexus agents**: nine openly licensed skills in three categories.
  - A box that searches or opens a pasted link.
  - **Popular on GitHub**: repositories with the `agent-skills` topic, by stars, each with
    **Browse**.
  - **Find more on the web**.
- **Paste a link from wherever skills are shared.** Nexus accepts:
  - GitHub repository, folder, file and raw links;
  - skills.sh and Agent Skills Hub pages;
  - `npx skills add`, `/plugin marketplace add` and `git clone` commands;
  - `owner/repo@skill`.

  A repository opens as a list of its skills at one commit, with the reason any cannot be
  installed. A link to one skill opens its preview.
- **Hub skills install.** Fields and tools Nexus does not use are listed and ignored instead of
  refused. A compatibility note shows before install. A skill with no licence field takes its
  licence from the repository's LICENSE file.
- **The preview and the installed skill** show the Markdown, the facts (licence, repository,
  author, version and pinned commit) and what to know first. An installed skill has **Check
  for an update** and an Uninstall icon. An agent with no skills is offered **Add a skill** and
  **Write one in Agents**.
- **The desktop web pane.** Hub links open beside Nexus. When the pane shows a skill or a
  repository, Browse skills offers **Show its skills**.
- **Agents get skills whole.** Selected skills share 9,000 characters per run instead of 1,200
  each.

Checks:
- 33 unit tests for links, licences, front matter and the shared budget
  (`server/src/skills/skills.test.ts`). The agent check test now checks the 9,000-character
  budget. All 758 unit tests passed.
- Six journeys against a fictional GitHub double (`skill-installs.spec.ts`), five in Edge and
  one in the Electron app:
  - install, enable, update and uninstall;
  - a pasted skills.sh link and a popular repository;
  - hub front matter, a LICENSE file and the refusals;
  - an edited copy kept on uninstall;
  - crash recovery;
  - in the desktop app, a hub page in the web pane offers its skills, and the offer opens the
    pinned preview and installs (passed four times running).
- Live GitHub, on the fictional sample:
  - all nine recommended skills previewed with verified bytes and licences, and one installed;
  - a folder link listed Anthropic's productivity skills;
  - a search returned popular repositories.

  Screenshots in Porcelain, Midnight and at 390 px are in `.tmp/ui-overnight/hub/`. No page
  scrolls sideways.
- Typecheck clean. The agent check and context journeys pass with the new budget.

### Agent tiles, one-click checks and the add rule (verified by Claude Code, 3 December 2026)

Will's overnight round of 3 December (DEC-066 to DEC-068).
- **Agents are tiles (DEC-067).** Each agent is a filled tile with its own coloured initial,
  so neighbouring agents stand apart. Its actions are icon buttons named by their hover tips:
  Check, Check-ins, Memory and skills, Schedule a morning brief, Edit and Delete. Since that
  evening, avatars replace the initials (DEC-069), and Check's tip says only "Check now".
- **One click checks.** Check runs at once; there is no second Run button. Its hover tip
  says what is sent and to which model. While it runs, a card at the bottom right says the
  same, and the result opens in the tile. A check keeps running on another page, and its
  card then offers **Show**.
- **Check-ins have their own button and panel.** They used to sit under the check.
- **Text boxes (DEC-068).** No text box can be resized by hand. Persona, memory, skills,
  teaching, job instructions, event and class notes, and review feedback start big and grow
  with their text.
- **The job editor is wide.** It fills the page, with its fields in a grid.
- **Every add or create button looks the same (DEC-066).** The accent fill and a plus, across
  Artefacts, Chat, Issues, Keys, Notes, Projects, Settings, Timetable, Calendar, the graph and
  the board. The rule is in `AGENTS.md` and `DESIGN.md`.

Checks:
- Screenshots in Porcelain and Midnight and at 390 px, on the fictional sample with the
  provider double (`.tmp/ui-overnight/after/`, `after2/`). No page scrolls sideways.
- The agent journeys: 19 of 19 (`agent-check`, `agent-context`, `agent-schedule`,
  `agent-teach`, `agent-review` and the agent runtime). `agent-check` clicks once, reads the
  disclosure from the button's description and sees the corner card go.
- The full Edge and Electron suite on this build: 231 passed and 4 skipped. Six failed, and
  all six pass when run again:
  - the four skill journeys, because a unit-test run rebuilt the service mid-suite with the
    next change;
  - board undo and the 500-note graph timing, which were slowed by the same run.
- Typecheck clean.

### A maximised window with the HD logo (verified by Claude Code, 3 December 2026)

- **Opens maximised (DEC-065).** The desktop window opens maximised, not full screen, so the
  title bar and the taskbar stay. Restoring it gives 1280 × 860.
- **The HD logo everywhere.** Will's 1254 px logo is `assets/brand/nexus-logo-source.png`.
  Cut from it:
  - the window and installer icon (`icon.ico`, 16 to 256 px, and `icon.png`);
  - the favicons;
  - the side bar mark;
  - the Apple touch icon.

  On Windows the window takes the `.ico`. A packaged Nexus also sets the window's app
  details, so its taskbar button carries the logo.
- **One desktop app on a chosen profile.** `npm run desktop -- --profile <dir> --workspace
  <dir>` stops a web Nexus already running on that profile, then opens the desktop app on it.
  If the desktop app is already open there, its window comes to the front instead.
  - Checked on Will's agentic try profile: the web service from the feature worktree stopped
    cleanly. The desktop app opened there with Discord **Ready for private messages** and
    its paired chat kept.
  - Run again, the command left that app and its service running.

Checks:
- From the repository, on a temporary copy of the fictional sample:
  - Electron reported the window maximised and not full screen, filling the 1707 × 912
    work area.
  - Windows reported it zoomed.
  - The window's big icon, read back through `WM_GETICON`, is the new Nexus tile.
- The Electron journeys passed: 23 passed and 1 opt-in capture skipped (`appearance`,
  `b1-electron`, `b4-reminders`, `c1-providers` and `web-pane`).
- The icons at 256 px and 64 px were looked at.

### The agent and messaging screens on fills (verified by Claude Code, 3 December 2026)

The screens merged from `feature/agentic-platform-expansion` follow DEC-057 (DEC-064).
- **Messaging.** Each platform is a filled panel. The delivery preferences and each delivery
  are a step further. A chat waiting for confirmation sits on the accent's soft fill, with
  **Confirm private chat** in words. A Copy button sits beside the Discord pairing command.
- **Scheduled jobs.** Each job is a tile. Edit, History and Delete are icon buttons named
  after the job. The editor is a filled panel, with its schedule preview a step further.
- **Capabilities and Artefacts.** The list is a filled column beside the detail, and the
  chosen row takes the accent's soft fill, with no outline.
  - Tool operations, connectors and the GitHub form are tiles.
  - A report's Markdown sits on a tile.
  - Download, Check source and Remove reference are icon buttons.
  - On a narrow screen, Back is an icon button.
- **Notifications.** The open agent notification settings are a filled panel.
- **Chat's agent controls.** The approval cards and the agent composer were already on fills,
  and are unchanged.

Checks:
- Screenshots of every screen above, before and after, in Porcelain and Midnight and at 390 px.
  They used the fictional sample with the provider, Telegram and Discord doubles
  (`.tmp/ui-agentic/before/` and `after/`). No page scrolls sideways at 390 px.
- 59 Edge journeys passed:
  - agents, agent runs, reviews, teaching, checks and schedules;
  - jobs, reminders and notifications;
  - Telegram pairing and runtime, and Discord runtime;
  - Chat (keys page, conversations);
  - the graph.
- Typecheck clean.

### A quieter graph opening and distinct palettes (verified by Claude Code, 3 December 2026)

- **The graph opens nearly settled (DEC-063).** A new drawing is laid out before it is shown.
  Its nodes then glide a few pixels into place over 450 ms while it fades in. Animate,
  dragging and the forces still move it on screen.
  - Measured in Edge on the fictional making-of sample, from the first painted frame: the
    median node moves 3.7 px, the most 12.6 px, in a straight line. Before, it was about
    300 px, 669 px at most, along a 1,820 px zigzag, for 1.25 seconds.
- **Six distinct palettes (DEC-062).** Linen is sand and cream with teal, and Mist blue-grey
  with ocean blue. Midnight is deep navy with azure, and Plum aubergine with orchid.
  Porcelain and Graphite are unchanged.
- **Choosing a palette switches to it (DEC-062).** On Porcelain, choosing Midnight switches
  Nexus to the dark theme with Midnight. The other theme's choice is kept for the side bar's
  Dark mode switch, and its card says so.

Checks:
- `appearance.spec.ts`:
  - choosing a palette of the other theme switches to it, and the kept one switches back;
  - two sessions choosing at once both keep their choice;
  - every palette passes the contrast check;
  - the desktop window opens on the new Midnight canvas.
- `layout.test.ts` covers the layout cooled part of the way.
- `wf-graph.spec.ts`'s zoom journey waits for the drawing to measure its canvas before
  recording the view. That was the intermittent failure; it then passed 8 of 8.
- The full Edge suite: 200 passed, 4 skipped, 1 failed. The failure was `assistant-first-send.spec.ts`'s
  lost-response journey, which counted a conversation file while its save's temporary file
  still existed. It passed 9 of 9 on rerun. 722 unit tests passed.
- Screenshots of the six palettes and of Settings, on the fictional kickoff sample, looked at
  (`.tmp/graph-obsidian/palettes-after/`).

### Obsidian's graph view, second round (verified by Claude Code, 2 December 2026)

Will asked for what the first round left out, where Nexus matches Obsidian, and for other fitting
features (DEC-060).
- **Searching the text.** The graph's search and its colour groups read the notes' and issues'
  text, as Obsidian's search does.
  - Plain words and `content:` match the text as well as names.
  - `line:`, `block:` and `section:` find their words together in one line, one paragraph or
    list item, or one heading's section.
  - `task:`, `task-todo:` and `task-done:` look in tasks.
  - `match-case:`, `ignore-case:`, `/regular expressions/`, `[property:value]` and `(brackets)`
    work as in Obsidian.
  - An issue's status, priority, assignee, due date and labels are properties.
  - The page asks for the text only while a search or group needs it, and says so while it reads.
- **#tags in the text.**
  - `#tags` written in a note count, as tags in its properties do: on the graph and in `tag:`
    searches.
  - They show as pills in the note's preview and live editor. A pill opens the graph searching
    for that tag.
  - Tags in code, links and URLs, and numbers such as `#2026`, are not tags. An issue's labels
    are its tags.
- **Animate in creation order.** Animate plays the notes and issues in the order they were made.
  Tags and unwritten notes appear with their first note.
- **More.**
  - The side panel shows a note's opening words, as Obsidian's page preview does.
  - A tag's side panel says how many notes and issues have it.
  - The local graph takes the graph's colour groups and folder colours. A Tags switch adds the
    note's tags, whichever links it follows.

Checks:
- `npm test` 721 passed:
  - `excerpt.test.ts` and `reveal.test.ts` are new;
  - `query.test.ts` covers the text searches;
  - `traversal.test.ts` covers tags in the local graph;
  - `index.test.ts` and `preview-r7.test.ts` cover `#tags` and their pills;
  - `graph.test.ts` covers tags in the text, issue labels, issue text and creation times.
- Edge: `graph-settings.spec.ts` gained two journeys:
  - text searches, `#tags`, groups by text and the side panel's excerpt;
  - tag pills in the preview and live editor, opening the graph.
  Its Animate and local graph journeys check the creation-order request and the Tags switch.
  The full Edge suite: 201 passed, 4 skipped, none failed.
- Screenshots in `.tmp/graph-obsidian/shots2/`, on a temporary copy of the fictional sample, with
  no console errors.

### Obsidian's graph view (verified by Claude Code, 2 December 2026)

Will asked for every graph-view feature of Obsidian that Nexus lacked, from a YouTube walkthrough
that Claude Code watched by downloading it and reading its frames (DEC-059).
- **Settings panel.** A gear in the canvas corner opens Graph settings, with four sections that
  fold away: Filters, Groups, Display and Forces.
  - Restore default settings resets every setting. Escape or the close button shuts the panel.
  - Settings are kept per workspace across reloads.
  - The Issues and Unlinked notes filters moved here from the page header.
- **Search filter.**
  - `path:`, `file:`, `tag:`, `kind:` and `status:` narrow a search.
  - A leading `-` leaves out, `OR` gives alternatives, and quotes keep a phrase.
  - Plain words matched a title, path, key or tag. The second round (above) searches the text too.
- **Tags, attachments and notes not yet written.**
  - Tags in a note's `tags` property become nodes joined to their notes, and since the second
    round `#tags` in the text too. Enter on a tag searches for its notes.
  - Files that notes link to or embed become diamond nodes. The page asks the service for them
    only while they are shown.
  - With Existing files only off, links to missing notes show as dotted nodes. Each opens the New
    note dialog with that title.
- **Groups.** Up to 12 searches each colour what they find, in one of eight hues, and the first
  matching group wins. Colour by folder colours the rest.
- **Display.** Arrows, the text fade threshold, node size and link thickness. Animate builds the
  drawing again, node by node.
- **Forces.** Centre, repel, link force and link distance re-form the drawing as they change.
- **A live layout.**
  - Up to 300 nodes the drawing settles on screen. Since 3 December a new drawing opens nearly
    settled instead, and glides the last few pixels (DEC-063).
  - Drag a node to move it: it stays where it is dropped, and the nodes it pulls settle round it.
  - With reduced motion, or more than 300 nodes, it settles at once, as before.
  - A hovered node glows, and the rest dim further.
- **Local graph.** Depth from 1 to 5 steps, with Incoming links, Outgoing links and Neighbour
  links switches. The drawing uses the same forces and has labels, and clicking a node opens it.
- **Lists and labels.** The list view groups tags, attachments and notes not yet written too.
  Every slider is named by its label.

Checks:
- `npm test` 704 passed:
  - `query.test.ts`, `settings.test.ts` and `traversal.test.ts` are new;
  - `layout.test.ts` and `model.test.ts` gained tests;
  - `links.test.ts` and `index.test.ts` cover file links and `tags` properties;
  - `graph.test.ts` covers missing notes and attachments.
- Edge: `graph-settings.spec.ts` (3 new journeys), and `wf-graph.spec.ts` updated for the panel.
  The full suite is in STATE.md.
- Screenshots in `.tmp/graph-obsidian/after/`, dark and light, on a temporary copy of the
  fictional making-of-Nexus sample, with no console errors.

### Will's third 2 December round (verified by Claude Code, 2 December 2026)

- **No borders (DEC-057).** Containers, fields, buttons, chips and popups are told apart by fill,
  not outlines. Only grids (calendar, timetable, tables, indent guides) keep faint lines.
- **Logo.** Will's Nexus logo, cropped from `assets/brand/nexus-logo-source.png`, is the favicon,
  the side bar's mark and the desktop window's icon.
- **Notes beside the chat.** The notes file list keeps its place and size while the chat beside
  the page is open; the note narrows instead. The file toolbar's seven tools fit its width.
- **Side bar.** It has no scroll bar of its own, so the arrow buttons beside Recent notes are gone.
- **Chat reads projects and the schedule (DEC-055).** Once allowed, `list_projects` and
  `query_schedule` (events with repeats, the timetable on those days, issues due) answer "what
  are my projects" and "what does my schedule look like this week". Chat is told today's date
  and time in the workspace's zone. Ask's "Not enough evidence" offers Try in Chat.
- **Stop Nexus.bat** stops the Nexus that Start Nexus.bat started. The "open in another Nexus"
  message names it.
- **No band below the page.** Hidden labels inside a scrolling area no longer stretch the page
  below the app (the dark band under a long conversation). Every page was measured: the page
  height equals the app's.
- **Recent notes** keeps its heading in place while its list scrolls.
- **One stop record per profile (DEC-058).** A second Nexus on the same profile, such as the
  desktop app beside a browser one, leaves the first one's `service.json` alone. Stop Nexus.bat
  can always stop the first.

Checks:
- `npm test` 682 passed, with `scheduleTools.test.ts` (2) and `service-record.test.ts` new.
- The `keys-page.spec.ts` chat journey now asks for the schedule and the projects.
- Screenshots in `.tmp/refresh/batch3/` and `.tmp/refresh/batch4/`.
- The full Edge suite (STATE.md).

### Read-only runs with a named agent (verified by Codex, 2 December 2026)

- **Agent** in the Home, Chat and dock composer selects a workspace agent. Runs use that profile's model and selected sources. The transcript shows the agent name and links to its durable status through **Run details**.
- Repeated submission returns the original run. **Stop** cancels active or queued work. On restart, a saved answer retains its run ID and unfinished work shows an interruption.
- Seven Edge checks with an isolated profile and provider double verified the 390 px dock, duplicate admission, Stop, storage failure and three crash boundaries. Six existing first-send, replay and correction Edge checks also passed. [T01 evidence](.kiro/specs/agentic-platform-expansion/tasks.md#phase-1--one-agent-and-one-execution-path)

### Scoped tool receipts and sources (verified by Codex, 2 December 2026)

- An agent run gets tools for its selected sources. The timetable is opt-in and returns the workspace owner's entries. The reply links to verified sources and **Run details** shows the tool outcomes and record counts.
- The Edge provider double verified an accepted issue deadline and the linked class, timetable revocation, unsettled notes, private agent-context paths, cancellation on workspace switch and a version-one database migration. [T02 evidence](.kiro/specs/agentic-platform-expansion/tasks.md#phase-1--one-agent-and-one-execution-path)

### Local drafts and approvals (verified by Codex, 2 December 2026)

- A named agent can draft an issue, propose a status, preview a zoned calendar event or draft a Markdown note. The user can review the fields and see the original approval receipt in Chat.
- An isolated provider-double journey verified the existing journal's Reject path and one calendar event across concurrent confirmation and process restart. Changed and expired previews were refused. [T03 evidence](.kiro/specs/agentic-platform-expansion/tasks.md#phase-1--one-agent-and-one-execution-path)

### Installed capabilities (verified by Codex, 2 December 2026)

- Capabilities lists a workspace agent's installed skills and tools. Select a skill to read its Markdown or change its selection. Select a tool group to inspect individual operations, their effects and the required scope.
- The Edge provider double verified that disabling Draft issue refused the next dispatch while Read issues remained available. Keyboard access, the 390 px detail view, both themes and AI-off settings were checked. [T04 evidence](.kiro/specs/agentic-platform-expansion/tasks.md#phase-2--capabilities-and-external-skills)

### External Markdown skills (verified by Codex, 2 December 2026)

- Capabilities previews a GitHub skill at its verified commit and installs the reviewed Markdown disabled. A user can enable it per agent, preview a revision update and uninstall it. Locally edited files remain available in Notes.
- The synthetic repository and provider doubles verified exact installed bytes, selected excerpts, update recovery and installed-library access during a failed discovery request. [External Markdown skills](docs/agent-skills.md)

### Scheduled agent jobs (verified by Codex, 2 December 2026)

- **Scheduled jobs** previews one-off, daily and weekly work in its selected zone. Personal reminders run with AI off. Morning briefs use the selected agent's scoped read tools and open their saved conversation.
- The frozen-clock journeys verified recurrence across clock changes, missed slots, edits and independent manual runs. A copied workspace with the same manifest starts paused. Existing Agent check-ins display their current state on the page and keep their existing controls. [T06 evidence](.kiro/specs/agentic-platform-expansion/tasks.md#phase-3--jobs-and-a-unified-notification-feed)

### Agent notifications (verified by Codex, 2 December 2026)

- Notifications shows job results and local decisions alongside ordinary reminders. A receipt opens its job or conversation and shows desktop delivery separately.
- An isolated Electron notification double verified quiet hours, one receipt across surfaces and restart, click-through, denial and unacknowledged delivery. Browser tests checked the offline status and a different workspace. [T07 evidence](.kiro/specs/agentic-platform-expansion/tasks.md#phase-3--jobs-and-a-unified-notification-feed)

### Artefact library and morning brief reports (verified by Codex, 2 December 2026)

- A morning brief publishes its Markdown and sources to **Artefacts**. The report links back to the run and scheduled job. The downloaded bytes match the recorded digest.
- The library previews PDF and CSV references in place, opens HTTPS links on request and shows when an original file has changed or disappeared. Edge journeys verified two interrupted publications, source bytes and removal of a reference. [T08 evidence](.kiro/specs/agentic-platform-expansion/tasks.md#phase-4--artefacts-and-reusable-outputs)

### Private Telegram connection and pairing (verified with the Bot API double, 2 December 2026)

- **Messaging** verifies the bot identity, reports gateway conflicts and pairs one private Telegram chat after local confirmation. Capabilities links to the same connection. Pause and Disconnect stop polling.
- Synthetic tests verified Windows credential protection, session-only fallback, restart, expired links and rejection of a copied workspace. [T09 evidence](.kiro/specs/agentic-platform-expansion/tasks.md#phase-5--telegram-as-the-first-remote-interface)

### Telegram reminders and brief delivery (verified with the Bot API double, 2 December 2026)

- A paired message previews a one-off reminder in the workspace zone. A repeated confirmation keeps one job. A scheduled brief can send its readiness summary while retaining the report in Nexus.
- The isolated double verified inbound restart, one private destination, 429 recovery and explicit retry after unknown delivery without another model call. [T10 evidence](.kiro/specs/agentic-platform-expansion/tasks.md#phase-5--telegram-as-the-first-remote-interface)

### Private Discord messaging (verified with the Discord double, 3 December 2026)

- **Messaging → Discord** connects a dedicated bot and pairs one private chat after local confirmation. The paired chat can receive agent replies, personal reminders and morning brief summaries while the workspace is open.
- Edge verified delivery after reconnect, one reminder through replay and restart, refusal of a second sender and a Discord disconnect alongside an active Telegram connection. The live Discord smoke is pending. [X2 evidence](.kiro/specs/agentic-platform-expansion/tasks.md#expansion-after-the-pilot)

### Will's second 2 December round (verified by Claude Code, 2 December 2026)

**Shell and pages.**
- The side bar holds only pages. Its Projects list is gone (boards are on Projects and in each
  board's switcher), and the chat button moved off it.
- "Chat beside page" is an icon in the header of note and project pages only: Notes, Graph,
  Projects, a board and an issue. Home and Chat have their own composer, and Settings and the
  other pages have none.
- Every page header stays in place while the page scrolls, including the Agenda with its
  filters and an issue's title.
- Hover tips stay inside the window.
- Modal dialogs sit on a dimmed, blurred page with a clear edge.

**Notes.**
- The tabs are quieter, with close buttons that show on hover.
- The file tree has full-strength names, bolder folders, visible indent guides and a clear
  highlight on the open note.
- The search box keeps clear of the bookmarks and the tree.
- The editor has no box and a wider page (100 characters).
- With autosave on there is no Save button; Ctrl+S still keeps a version.
- A note's right-click menu has Archive and Delete…. Delete asks first, and Recently deleted
  keeps a note for 30 days, with Delete now. The Archive list restores (DEC-056).

**Boards and issues.**
- New issue is a popup over the board, as Temporal's New task: title, description, checklist,
  board, status, priority, due date and time, assignee and labels, then Ctrl+Enter. The board
  stays where it is.
- A card's Edit and Delete show on hover; Delete asks first (DEC-056).
- Each board on Projects has a ⋯ menu: open, open as a list, show on the calendar, archive and
  delete.

**Settings, timetable and workspaces.**
- Settings shows one category at a time (Appearance, Workspace, Editing, AI, Reminders) with a
  large title, chosen from a list beside it. `/settings#reminders` opens that category.
- The timetable's top is one tight row, so the week gets the height.
- "Open folder as workspace" is a popup with Choose a folder… or a typed path. In a browser
  tab, Choose a folder… browses the computer's folders through the service, marking Nexus
  workspaces and Obsidian vaults (DEC-054).

**Chat.**
- The model picker lists only models that can answer: a working key, a chat model, and not
  failing its last test. A pinned model that stops working goes back to Auto.
- Chat drafts notes that only the user's click creates, and reads the workspace only after the
  user allows it for the conversation. `html` and `svg` blocks have a sandboxed preview
  (DEC-055).

**Start Nexus.bat** stops a Nexus already running for the same profile before starting.

Checks:
- `npm test` (config moved to `config/vitest.config.ts`, DEC-053), with new tests in
  `lifecycle.test.ts` (issue create fields and delete), `trash.test.ts` (archive, 30 days,
  purge) and `chat-tools.test.ts` (2).
- New Edge journeys: `refresh.spec.ts` "2 December" (the popup, card delete, note archive and
  delete) and `keys-page.spec.ts` "Chat: drafts a note…".
- The full Edge suite (counts in STATE.md).
- Screenshots in `.tmp/refresh/batch1/` and `.tmp/refresh/batch2/`.

### Archive, restore and delete a board (verified by Claude Code, 2 December 2026)

In a board's **Board actions** menu:
- **Archive board…** takes it out of the side bar, the switcher and Home, keeping its issues.
  **Projects → Archived** restores it, as does the notice on the board itself.
- **Delete board…** asks for the board's key, then deletes it and its issues. It is refused
  while a change on those issues awaits review (DEC-052).

Checks: `server/src/projects/lifecycle.test.ts` (2: revisions, the typed key, the review
guard, the files on disk) and the `refresh.spec.ts` journey "boards: archive" (run twice).

### The 2 December UI round (verified by Claude Code, 2 December 2026)

**Look.** Brighter, more saturated palettes and data hues (every accent keeps white text at
4.5:1). Hover tips on icon-only buttons and on the collapsed side bar. A gear for Settings.
Menus opened from the side bar are no longer covered by the page. Page headers stay in place
while a page scrolls.

**Notes.** They open on live preview (DEC-051): Markdown marks hide away from the cursor, dashes
are bullets and task boxes are checkboxes that edit the Markdown. There's no box around the
text. With no note open, the page offers Create a note (a dialog) and Go to a note (Ctrl+O).

**Pages.**
- The calendar's month, week and day fit the window.
- The timetable's Fit week shows the whole week without scrolling.
- Home is a Temporal-style dashboard: a greeting for each hour, a summary of the day, Next
  class, Today's tasks (tick off or add), Upcoming tabs, This week and a week overview.
- A board has Switch board and Board actions.

Checks: the `refresh.spec.ts` journeys "notes", "timetable: Fit week", "home" and "board:
Switch", plus the appearance contrast check, `HomeDashboard.test.ts`, and the notes, calendar,
board, shell and Electron specs named in each commit.

### Suggested follow-ups (verified by Codex (GPT 6.2 Sol), 2 December 2026)

A finished Ask or Chat reply can offer up to two relevant follow-ups. Selecting one fills an editable draft in the reply's mode. The chips disappear while a draft exists. Expanding the dock carries the selected draft into full Chat without sending it.

Three unit tests and eight Edge journeys covered cited and unconfirmed points, code, incomplete replies, a typed draft, keyboard focus and dock expansion. The provider double received no extra request when a suggestion was selected.

### Historical retry and edited resend (verified by Codex (GPT 6.2 Sol), 2 December 2026)

In **Conversation actions**, select a settled Ask or Chat message, then choose **Regenerate** or **Edit and resend**. Select a model for that answer. The new exchange appends to the thread and uses the history before the selected question. Ask reads current workspace evidence. A stale transcript offers a reload and keeps the edited draft. Edit and corrections retain their existing retry controls.

Twenty-one focused HTTP and router tests and three Edge journeys with the provider double verified the context boundary, original turns, fresh citations, one-run model choice, Auto fallback, usage, Stop, the Markdown download and the correction flow.

### Conversation copy and Markdown export (verified by Codex (GPT 6.2 Sol), 2 December 2026)

Copy a completed reply or an individual fenced code block from the reply. Open **Conversation actions** to choose a message or download the transcript. The Markdown includes recorded citations, evidence qualifiers, fixture labels and the saved state of Edit outcomes. Copy offers selectable text when clipboard access is denied.

Two formatter tests and two Edge journeys verified keyboard use, two code blocks with blank lines and Unicode, a downloaded cited answer and clipboard fallback in the 390 px dock with AI off.

### First-send admission (verified by Codex (GPT 6.2 Sol), 2 December 2026)

Home, Chat and the dock validate a first question before saving its conversation. Ask and Edit explain the three-character minimum and retain the draft. Chat accepts a one-character message. A first send writes the prompt and pending reply together. Retrying after a lost response opens the already accepted turn. A provider refusal after acceptance appears in that turn.

Ten Ask and Edit HTTP tests and four Edge journeys passed with the local provider double. They covered the original blank-file regression, concurrent and repeated submission, an admission write fault, a workspace switch, an unavailable route and a provider refusal.

### Workspace agent roster (verified by Codex (GPT 6.2 Sol), 2 December 2026)

Open **Agents** to create, edit and delete named profiles in the current workspace.
Each profile has a persona, Auto or a model from Keys, and a source scope over
notes, issues and calendar. The roster works with AI off. If a saved model
becomes unavailable, the editor shows it and offers Auto or another model.
Profiles survive restart in `.nexus/agents.json`. Revision conflicts and an
invalid roster file leave saved data intact.

The five API cases in `agents-http.test.ts` and the Edge `agents.spec.ts`
journey verified these behaviours. Edge captures at desktop width and 390 px
were inspected. See the [implementation checklist](.kiro/specs/mausbot-inspired/tasks.md).

### Scoped agent checks (verified by Codex (GPT 6.2 Sol), 2 December 2026)

Open **Check** on an agent and choose **Run check** to send bounded excerpts
from its selected workspace sources to the chosen model. Results link to the
actual notes, issues or calendar events. Nexus validates citation IDs against
the supplied sources. It skips notes awaiting review and uses accepted issue
values. A check does not change the workspace records. No matching evidence,
no available model and a rejected response have distinct outcomes.

The four `check.test.ts` cases exercised the provider double, including scoped
input, invalid citations and a workspace switch in flight. The Edge
`agent-check.spec.ts` journey opened the cited issue at 390 px.

### Workspace agent memory and skills (verified by Codex (GPT 6.2 Sol), 2 December 2026)

Open **Context** on an agent to save its memory as Markdown, create a skill
and choose skills for that agent. Each document opens in Notes. Skill
selection survives restart. If a selected file is removed, the library shows
the missing path and the next check skips it.

The next check receives bounded excerpts from the agent's memory and selected
skills. The provider-double test verified that it received no unselected
skills or memory from another agent. The Edge `agent-context.spec.ts`
journey verified the Markdown on disk, restart and a second memory save.

### Scheduled agent check-ins (verified by Codex (GPT 6.2 Sol), 2 December 2026)

Open **Check → Scheduled check-ins** to choose a frequency and a read-and-report
or draft rule. Enable or pause the schedule, or run a check-in immediately.
Check-ins run while the workspace is open. The most recent result remains
visible after a restart. A missed interval advances to the next future slot.
Findings and draft suggestions link to their sources. Draft mode can hold an
issue status suggestion for review without changing the issue or review queue.

Clock-driven tests verified a single run per slot, pause, restart, workspace
switching and stale results after a rule change. Edge verified a draft run,
an unchanged issue file and the settings at 390 px.

### Teach a task (verified by Codex (GPT 6.2 Sol), 2 December 2026)

Open **Context → Teach a task** and paste a completed exchange or written
steps. The agent's model returns editable Markdown. Name and save a reviewed
draft to put it in the skill library. Generated drafts and discarded drafts
stay out of the workspace files. A new skill starts unselected.

The provider-double tests verified the submitted excerpt, successful drafting
and a failed response. Edge verified discard, editing the draft, the exact
saved Markdown and reopening the skill in Notes.

### Review an agent check-in suggestion (verified by Codex (GPT 6.2 Sol), 2 December 2026)

A draft check-in can suggest an issue status change. **Open for review**
stages that one change in the journal and opens the issue with the pending
marker. **Accept** keeps the status. **Reject** restores the previous value.
A repeated request cannot stage another copy. A changed issue, an outdated
draft or a suggestion outside the agent's current scope is refused.

The provider-double integration cases verified the journal and unchanged issue
file before the user action. The Edge `agent-review.spec.ts` journey verified
Reject and Accept on two successive drafts.

### Redesigned shell, dashboard, timetable and autosave (verified by Claude Code, 1 December 2026)

On desktop the side bar runs the full height: brand, workspace, search (Ctrl+K), New, the chat
beside the page (Ctrl+J), sections grouped as Knowledge, Plan and System, Projects and Recent
notes, Settings, the theme switch and live status. Ctrl+\ collapses it to an icon rail. The work
panel is flush. Board and calendar filters are pills; overdue cards have a red edge.

Home is a dashboard: a greeting and clock, the composer, Today's schedule (timetable and timed
events, with Done and Now), Due soon, Progress and recent conversations. When AI is off it shows
how to add a free key.

The Timetable page shows a Monday-to-Sunday week of classes and personal blocks from
`.nexus/timetable.json`: module hues, hatched personal blocks, category and module chips,
Timetable only or Full schedule, a person switcher, add from a slot, details with edit and delete,
and drag to move or resize. Both samples include a fictional week.

Notes save about 1.5 seconds after typing stops, and an issue's status and priority save at
once; Settings → Editing turns this off. Chat mode streams its reply with a Stop button, and a
conversation shows its answers and tokens. Typing in Ctrl+K also offers actions.

`?` outside a text field lists the keyboard shortcuts. Ctrl+K → "Open today's note" opens
`journal/<date>.md` in the workspace zone, creating it from a short plan template the first time.
A board card's peek button opens the issue in a panel, with "Open full page". "Ask about the
selection" in a note's format bar opens the chat beside the page with the passage quoted. The
graph colours notes by their top-level folder. Notes in `templates/` start new notes from the
New note form, with `{{title}}`, `{{date}}`, `{{time}}` and `{{weekday}}` filled in the workspace
zone, and `templates/daily.md` shapes today's note. In the calendar's week and day views, a
single timed event drags to another day or time and its bottom edge drags to change the end
(15-minute steps, saved with the Edit dialog's rules); series keep the dialog. After a board
move, a toast offers Undo for ten seconds, and Ctrl+Z does the same outside text fields. A
note's front matter shows as properties above its preview, edited in place (YAML Nexus does not
edit stays read-only), and a YAML comment is no longer taken for a note's title.

Checks: `refresh.spec.ts` (autosave, timetable, shell, extras, templates, calendar, board undo,
properties), `templates.test.ts`, `timeBlocks.test.ts`, `frontMatter.test.ts`,
`keys-page.spec.ts`, the rewritten
`ui-shell.spec.ts`, `appearance.spec.ts`, `wf-shell.spec.ts`, `c4-ask-proof.spec.ts`;
`layout.test.ts`, `palette.test.ts`, `router.test.ts`. Screenshots in `.tmp/refresh/shell2/`,
`tt1/` and `home1/` were looked at in both themes and at 390 px.

### Keys, fallback routing and the chat playground (verified by Claude Code, 1 December 2026, against the test double)

The Keys page lists providers, each with any number of keys. Switches on providers and keys
change routing everywhere. Each key can be shown (hidden again after 30 seconds), copied,
renamed or replaced, given a note and a model scope, flagged as not working (a note that does
not change routing), checked and deleted. Check all skips switched-off keys. Filters cover
text, Healthy, Issues and Disabled, and selected keys can be switched, checked or deleted
together. A `.env` file or a Nexus export imports in one step; export and Download .env
warn first. A catalogue of 25 free providers shows which are configured, with sign-up links.

Keys are encrypted in the profile's key vault, protected by Windows, and survive a restart in
the browser as well as the desktop app (DEC-045). The fallback router (DEC-046) tries the
chain in order. It cools down a rate-limited key, marks a rejected key and moves to the
provider's next key, and skips a model that refuses tools. The Models & routing tab reorders
the chain by drag or Alt+Arrow, or pins one model. The Usage tab shows requests, success,
rate limits, time and tokens per model.

The Chat page has conversations (search, rename, delete), the thread, and a Settings sidebar
with the model choice and the key switches. Chat mode is general chat without workspace
access. Ask and Edit answers show "provider · model · ms", tokens and any fallback. The model
chip on Home and in the chat dock opens the same choice. Ctrl+J toggles the dock.

Checks: `vault.test.ts` (4, including real Windows data protection), `router.test.ts` (10),
`providers.test.ts`, `ask-http.test.ts`, `sanitise.test.ts`, `live-check-cli.test.ts`;
`keys-page.spec.ts` (2), `c1-providers.spec.ts` (browser and Electron), and the c3, c4, c5,
j7 and appearance-conversation specs. Screenshots in `.tmp/refresh/keys1/` and
`.tmp/refresh/chat1/` were looked at in both themes and at 390 px.

### Compact Notes and Graph (verified by Codex, 1 December 2026)

Notes has a compact file toolbar, document tabs, a centred reading column
and on-demand details. Focus on note hides the desktop section rail.
Split places Edit and Preview alongside each other on desktop and stacks
them on narrow screens. Live Markdown adds reading typography to headings,
links and emphasis while keeping the existing explicit save flow.

Right-click or press Shift+F10 on a tree item or in the editor for contextual
actions. Folder actions can create inside the chosen folder. Bookmarks and
the Live Markdown preference survive a service relaunch. Dragging across
text reveals formatting shortcuts for the selection.

Graph colours distinguish notes and issues. Labels prioritise the selected
node and available space. The connections panel scrolls independently of
the canvas. Edge verified a 33-link selection while scrolling down and up,
pointer-centred zoom, keyboard navigation and the 500-node fixture.
The browser checks are in `live-editor.spec.ts`, `note-files.spec.ts`
and `wf-graph.spec.ts`.

### Timetable and project planning (verified by Codex, 1 December 2026)

Calendar offers Day and Week alongside Month and Agenda. The timetable shows
timed event duration and overlap, all-day commitments, issue deadlines and
the current workspace time. Date and hour controls prefill event creation.
Events can carry a category, project, issue, location and description.
Project, category and entry filters work across views. The event form offers
duration presets, weekly series and discard confirmation.

**Schedule work** on an issue opens a prefilled event form. The resulting
event links back to the same issue. Weekly series retain their local start
time across a clock change and reminders open the correct occurrence.
Edits and deletion apply to the whole series.

Projects can be renamed in place. Board and Backlog share text, status,
priority, assignee, deadline and label filters, plus due date and priority
sorting. Card status can change from either view. The issue form saves labels
and checklist items, and cards show checklist progress.

Edge journeys in `wf-calendar.spec.ts` and `wf-board.spec.ts` checked
restart, stale writes, renderer-to-file persistence, keyboard actions and
390 px layouts. The [feature inventory](docs/design/TEMPORAL_FEATURE_INVENTORY.md)
links to local captures and the acceptance checklist.

### Recoverable note merge (verified by Codex, 30 November 2026)

Open **Merge note** on a saved note, select a destination and preview the
result. Confirmation appends once, retargets affected Markdown links,
wikilinks, issue links and calendar references, records previous note bytes
in history and archives the original source in trash. The destination opens
with its new contents. A stale preview or ambiguous reference is refused.

The Edge journey checked cancellation, the open editor, exact CRLF bytes,
a repeated heading, a preserved code example, history and the trash payload.
Eight service tests covered reference definitions, relative attachments,
stale plans, outside edits, and retry after interruption before or after
archival. One test terminated the service process during a write, restarted
it and replayed the confirmation against the recovered workspace.

### Manual note version history (verified by Codex, 30 November 2026)

Version history records the original bytes before a manual save or restore. Compare the prior text with the current path, inspect changed lines, then restore against the compared revision. Each path retains up to 30 distinct versions within 16 MiB; a restore also saves the content it replaces.

The file and draft suites passed 11 Edge journeys. The history test verified CRLF bytes after restart, restoring the replaced version, conflict refusal and pending review protection. The retention test passed for the count, deduplication and size limits.

### Workspace note tabs (verified by Codex, 30 November 2026)

Opening notes builds a workspace-scoped tab strip. Identical basenames show their full paths. Arrow keys, Home and End switch tabs; Delete closes the selected tab. Reopen closed tab restores the most recently closed available note. Closing even the last tab retains its draft in this browser session.

Fifteen browser and Electron file/draft journeys passed. The tab test switched between identical names, used Delete and reopen, reloaded the tab list, closed the last view and recovered a draft while the on-disk file stayed unchanged.

### Duplicate a saved note (verified by Codex, 30 November 2026)

Duplicate saved note publishes a numbered sibling using exclusive creation. The result offers an Open link and leaves the original editor and its draft intact.

Forty-one workspace tests and five file-operation journeys passed. Two concurrent requests produced distinct copies, skipped an occupied numbered sibling, preserved CRLF bytes, and reopening the original recovered its unsaved draft.

### Tree sorting and disclosure controls (verified by Codex, 30 November 2026)

Tree options sort each folder’s entries by name or modification time, and expand or collapse every folder. Missing timestamps sort last and equal values use a stable path comparison. File creation time is offered when supported Windows timestamps are available. Ctrl+K opens the existing quick search.

The sort unit test passed for tied and missing timestamps in both directions. Thirteen notes and layout journeys passed in Edge, including repeated disclosure toggles, same-named files and keyboard quick open.

### Desktop web tabs and history (verified by Codex, 30 November 2026)

Each note link can open a separate ephemeral web tab. Switch between tabs, navigate their independent Chromium histories, reload or stop, copy the current URL or open it externally. Finishing the last tab returns focus to the note link. A workspace change disposes all guest views.

Three browser and Electron journeys passed, including real link activation for Back/Forward, two independent tabs, copy, stop, restricted redirects, denied new windows, modal layering, external hand-off, last-tab closure and workspace switching.

### Isolated desktop web pane (verified by Codex, 30 November 2026)

In Electron, a note’s public HTTPS link opens next to the workspace in an isolated guest. Trusted controls show its origin, restricted or failed state, retry and an explicit system-browser action. Opening a dialog hides the native guest. Closing the pane releases it and keeps the note draft. See DEC-041 for transport limits.

Two network-policy tests and the controlled Edge/Electron journeys passed. The desktop fixture checked HTTP 403 and retry, the hand-off URL, guest isolation, refusal of a local service read, modal layering and disposal. External-site compatibility was not tested.

### Collapsible right-hand chat (verified by Codex, 30 November 2026)

Chat opens beside the current work on desktop and as a modal on small screens. It shares the full conversation’s composer, citations, errors and review flow. Close and reopen preserves the thread and unsent text. Expand transfers the current draft to the same conversation. Workspace changes clear panel state.

Thirteen conversation, Edit and shell journeys passed. Three focused panel tests also passed, covering AI off, the local provider double, a dirty note, citations, Escape and focus, a failed double-submit, workspace switching and an Edit that opened the review bar and returned to Ask.

### Explain a connection (verified by Codex, 30 November 2026)

Choose two nodes to trace a shortest path through visible, explicit links. The ordered text lists the direction of each hop, the drawing highlights its edges, and the result updates with the filters. Equal-length routes have a deterministic choice.

Ten graph unit tests and nine Edge graph journeys passed. The connection fixture distinguished a direct path, reverse traversal, equal-length alternatives, disconnected endpoints and a hidden endpoint.

### Local graph in Notes (verified by Codex, 30 November 2026)

Expand Local graph beside a note to see direct neighbours or include second-degree neighbours. The drawing and labelled text list share the same explicit edges, and Show in graph opens the full view focused on the note.

The Edge cycle fixture verified both depths, forward and reverse link labels, exact unique circles and list entries, and navigation to the focused graph.

### Find in graph (verified by Codex, 30 November 2026)

Search for a node by label, issue key or path. Results identify type, path and filter state. Choosing a result reveals, selects, focuses and centres its node. Opening the item and returning with Back retains its identity.

All seven graph journeys passed in Edge. The new test measured centring and selected the intended duplicate through a hidden-node filter.

### Graph viewport controls (verified by Codex, 30 November 2026)

Zoom around the pointer, drag the background to pan, or use the keyboard on the canvas. Fit restores the complete drawing and Centre selected moves the viewport to the selected item. The graph data and layout stay independent of the viewport.

Ten graph model and layout checks and six Edge journeys passed, including pointer anchoring, drag and keyboard pan, fit, filters, list parity, 390 px and the 500-note fixture.

### Static HTML reading (verified by Codex, 29 November 2026)

HTML attachments start in escaped Source. Reading reconstructs text and known document formatting from an inert template, discarding source attributes, forms, scripts, embeds and remote resources.

The Edge HTML journey verified the heading and bold text, absence of interactive and embedded elements, zero external requests, an unexecuted fixture script and unchanged file bytes.

### PDF attachment reader (verified by Codex, 29 November 2026)

PDF attachments up to 16 MiB open in a local PDF.js worker shared by Edge and Electron. The reader provides page navigation, zoom from 50% to 200%, a canvas and expandable page text. Password-protected or unreadable documents offer the original download. The lazy viewer and local worker add approximately 0.45 MB and 1.27 MB uncompressed respectively.

Edge rendered visible pixels and both pages of a synthetic PDF, zoomed to 125%, downloaded byte-identical content and showed the corrupt-file fallback. Electron displayed page two and its expected text. The Apache-2.0 dependency is listed in the licence record.

### PNG and static SVG previews (verified by Codex, 29 November 2026)

PNG files and simple SVG shapes render as labelled images. The service bounds the bytes read. The PNG viewer checks dimensions and the SVG reader falls back to escaped source for elements or resource references outside its static subset.

Edge decoded a PNG and a synthetic SVG, counted zero external requests for an SVG with a remote image, and recovered the originating unsaved draft with Back.

### CSV table preview (verified by Codex, 29 November 2026)

CSV attachments open as a keyboard-scrollable table with up to 1,000 rows and 100 columns. Quoted fields retain embedded commas, quotes and newlines. Source and download preserve the complete input.

The Edge CSV journey verified quoted multiline cells, empty trailing cells, formula-looking text, truncation, keyboard focus, exact source and disk bytes.

### Code and JSON previews (verified by Codex, 29 November 2026)

Python, TypeScript and CSS attachments display their source as inert, selectable text. JSON Reading indents the original tokens, retaining property order, duplicate keys and numeric spellings. Source restores the original text and invalid JSON remains readable.

The Edge JSON journey opened all four types, checked the formatted and source views, preserved a 20-digit integer and 1.50, and verified the original file on disk.

### Read-only attachments (verified by Codex, 29 November 2026)

Enable Attachments in Notes to show files in the folder tree. A relative attachment link opens the same read-only viewer. UTF-8 text supports refresh and original-byte download. Empty, invalid, oversized and unsupported files have distinct states.

Eighteen Edge and Electron journeys passed. After tightening direct note reads, all 41 workspace tests and the three attachment cases passed again, including authentication, a filesystem junction, a hidden path and exact download bytes.

### Outline and outgoing links (verified by Codex, 29 November 2026)

The existing outline follows the displayed draft and opens the chosen heading in Preview. Outgoing links beside backlinks use the shared wikilink rules, list ambiguous paths individually and mark unresolved targets.

The Edge notes and backlink suites passed 15 journeys with one optional capture skipped. Keyboard navigation reached the second repeated heading and the selected candidate’s section, and an outside edit refreshed both lists.

### Format selected Markdown (verified by Codex, 29 November 2026)

Both source and live editors apply inline or block formatting to the selected text. The controls cover bold, italic, inline code, links, six heading levels, paragraphs, bullet, numbered and task lists, quotes and fenced code. Ctrl+B and Ctrl+I also work. Focusing an external preview link shows its destination.

The transformation unit test checks exact Markdown and untouched neighbours. Two Edge journeys verified keyboard and toolbar edits, a single undo, preview link inspection, live completion and explicit saving.

### Live Markdown editing (verified by Codex, 29 November 2026)

Enable Live Markdown in Edit or Split to use the CodeMirror editor. Headings and emphasis show their syntax at the caret and render away from it. Switch back to source to inspect the complete draft. Both editors use the same explicit save and conflict path.

Edge verified source toggling, blank-line typing, keyboard wikilink completion, undo, composition input, Ctrl+S and exact original bytes before edits. Existing draft and backlink journeys also passed (11 checks, one optional capture skipped). DEC-040 records the dependency and stylesheet nonce.

### Split preview (verified by Codex, 29 November 2026)

Choose Split to edit and preview the same draft. The panes sit side by side on desktop and stack on narrow screens. Saving remains explicit, and linked headings are revealed below the measured sticky bars.

Fourteen Edge tests passed, including live GFM tables and checklists at 1360 px and 390 px, switching modes before save, comparing an outside edit, review navigation and heading positioning. Both split-view screenshots were inspected.

### Trash and restore notes (verified by Codex, 29 November 2026)

Move to trash asks for confirmation and keeps the note’s bytes and original path in private workspace storage. Trash lists items across restarts and restores to an unoccupied original location. Drafts in the initiating tab and pending note reviews are protected.

Verified with 41 workspace tests and four Edge file-operation journeys. The checks covered a link becoming unresolved and recovering, exact CRLF bytes, an occupied path, pending review, search exclusion and interrupted restoration.

### Move a note (verified by Codex, 29 November 2026)

Move note in the details pane opens a searchable destination picker. Choose a folder or Workspace root. The service reuses the rename checks and the same recoverable move, and the editor follows the resulting path.

Three Edge file-operation tests passed. The move test covered cancellation, root and nested moves, a missing folder, a collision, concurrent requests, a service restart, search and unchanged note bytes.

### Rename a note (verified by Codex, 29 November 2026)

Rename beside the breadcrumb edits the filename in place. Enter confirms and Escape cancels. Nexus checks the revision and destination, and refuses changes that affect stored issue or calendar links, conversation citations, review history or wikilink resolution. An unsaved draft in the current tab disables Rename.

Verified with 40 workspace tests and two Edge journeys, including Windows case-only renaming, stale saves, collisions, linked and ambiguous notes, a pending review, historical citations and restart recovery.

### Create empty note folders (verified by Codex, 29 November 2026)

Use New folder beside note search to create a directory at the root or inside an existing folder. With a note open, its parent is preselected. The tree and the new-note folder suggestions include empty directories.

The Edge folder journey created two directories, cancelled an invalid attempt, restarted the service and saved a Markdown file in the empty child. The service test simulates a read-only filesystem. The workspace tests passed (39), as did the notes and UI regression journeys (9).

### Nested note folders (verified by Codex, 29 November 2026)

In Notes, folders start expanded. Click a folder or focus it and press Enter
or Space to toggle it. Opening a note from search expands its ancestors and
reveals its row. The selected note and unsaved-draft dot follow the full
workspace-relative path, including when two folders contain the same filename.
At phone widths the hierarchy scrolls vertically within the file pane.

Evidence: the two nested-folder journeys in `tests/e2e/b2-notes.spec.ts`
passed in Edge at 1360 px and 390 px. Both screenshots were inspected.

### B1 workspace core (verified by Kiro, 2026-11-24; no human review yet)

- **Notes are plain Markdown.**
  - Create a note (optionally in a folder), edit it and save it, including
    with Ctrl+S.
  - The `.md` file contains exactly the editor's text.
  - The note shows a rendered preview (GitHub-flavoured Markdown, with no
    raw HTML), an outline of its headings and its linked issues.
  - Evidence: `workspace.test.ts` "stores notes byte-for-byte…", and the
    E2E test `b1-browser.spec.ts`, which checks the file contents.
- **Projects and issues are versioned JSON.**
  - Create a project and issues with keys `NEX-1`, `NEX-2` and so on, and
    edit an issue's title, status, priority, due date and description.
  - Each edit increments the issue's revision.
  - Evidence: `workspace.test.ts` and the E2E test.
- **Heading links work in both directions.**
  - From an issue, link a note or a heading in it. Opening the link
    scrolls to that heading, focuses it and labels it "Linked heading".
  - The note's "Linked issues" panel opens the issue.
  - If the heading is renamed, the link reports "heading not found"
    instead of breaking.
  - Evidence: the E2E test and `workspace.test.ts`.
- **Persistence across a restart.**
  - The note, the issue and the link survive stopping and restarting the
    service, and appear in a brand-new browser context.
  - The files on disk match the UI.
  - Evidence: `http.test.ts` "keeps a note and a linked issue across a
    restart…", and the E2E test.
- **Stale-save protection.**
  - A note save with an out-of-date revision writes nothing, keeps the
    editor's text and offers "Load latest" or "Overwrite with mine".
  - Issue updates behave the same way.
  - Evidence: the E2E test, which edits the file on disk while a draft is
    open, and `workspace.test.ts`.
- **Single writer.**
  - A second service refuses the workspace with `423 LOCKED`, names the
    holder's pid and port, and leaves the files unchanged.
  - The desktop app shows this message when the browser service already
    holds the workspace.
  - A lock left by a crashed process is taken over.
  - Evidence: `http.test.ts`, and the E2E test `b1-electron.spec.ts`
    "desktop app refuses a workspace…".
- **The browser session is protected (DEC-011).**
  - A fresh tab without a launch code makes no data request.
  - A launch code works once.
  - Every data route and the event stream returns `401` without a token.
  - A foreign `Host` header gets `403`.
  - No CORS headers are sent.
  - Logs contain no codes, tokens, the control secret, note paths or note
    text.
  - Evidence: `http.test.ts`, the "session model" tests and the E2E test
    "a fresh tab…".
- **Desktop app.**
  - The same UI runs in Electron 45. The renderer runs with `sandbox`,
    `contextIsolation`, no `nodeIntegration` and `webSecurity`.
  - The preload exposes only `appInfo` and `pickWorkspaceFolder`.
  - A note persists across quitting and relaunching.
  - Closing the window releases the lock.
  - Evidence: `b1-electron.spec.ts`, plus a manual run of
    `npm run desktop` closed through the window.
- **Usable with AI off.** Home shows "AI is off". No key is asked for
  anywhere.

### B5 change journal with fixed demo operations (verified by Kiro, 2026-11-24; no human review yet)

These changes come from **fixed, labelled demo operations, not AI**. Edit
runs (run 4, below) propose through the same engine.

- **Apply.** "Apply demo changes (fixed, not AI)" on Home writes two real
  changes:
  - It ticks "Hein builds the calendar view" in the kickoff note.
  - It moves `NEX-1`'s due date from 5 December to 3 December.

  The journal `.nexus/reviews/<runId>.json` is written before either file
  is touched, with per-file before and after hashes and stable `opId` and
  `changeId` values. Evidence: `engine.test.ts` and `review-http.test.ts`.
- **Review.**
  - The note opens on the exact list item, which is highlighted, focused
    and marked "Pending review".
  - The review bar moves between the note and the issue.
  - The issue page marks the due-date field and shows "5 Dec 2026 → 3 Dec
    2026" with its own Accept and Reject.

  Evidence: `b5-review.spec.ts`.
- **Mixed decisions across two files.** A user can accept the note change
  and reject the date. The rejection is undone straight away, Nexus asks why,
  and the reason is saved. The files hold exactly the accepted result after a
  restart. Evidence: the E2E test and engine tests, which read the files.
- **Reversals never guess.**
  - An unrelated manual edit to the note survives a rejection.
  - An edited target becomes `conflicted` (`missing`), and a duplicated
    paragraph with identical neighbours becomes `conflicted` (`ambiguous`).
    In both cases nothing is written, and "Keep current version" closes the
    change.
  - Editing another field of the issue does not block rejecting the date.

  Evidence: `engine.test.ts` and the fast-check property tests in
  `spans.test.ts`. A mutation check showed that the ambiguity test fails if
  reversal guesses.
- **Recovery.** Real service processes were killed mid-run and mid-rejection
  (`NEXUS_FAULT`, exit code 86), and recovered on restart:
  - A crash after the journal write, or between the two file writes, is
    rolled forward to `pending`, with the file hashes matching the journal.
  - A crash after the reversal was journaled is completed as `rejected`.
  - A file edited while the service was down becomes `conflicted`, and the
    newer text is kept.

  Evidence: `review-http.test.ts` and `engine.test.ts`.
- **Idempotent.** A repeated demo or a repeated `opId` applies nothing new.
  Repeating accept or reject is a no-op.
- **Pending dates do not schedule reminders.** At 09:30 London time on the
  proposed date, no reminder is due while the change is pending. One is due
  after it is accepted. Evidence: `GET /api/v1/reminders/due` in
  `review-http.test.ts`, plus `engine.test.ts`.
- **Accessibility.**
  - Every decision works from the keyboard.
  - The feedback box takes focus after a rejection.
  - With `prefers-reduced-motion`, the highlight is a static outline with no
    animation.
  - An unsaved note draft is kept when a change lands.

  Evidence: the second test in `b5-review.spec.ts`.

### B2 slice: section search and outside edits (verified by Kiro, 2026-11-24; no human review yet)

- **Section search.**
  - The Notes sidebar searches note sections: a heading with its text, plus
    any text before the first heading.
  - Heading matches rank first. Prefixes and small typos still match.
  - A result opens the note at that heading.
  - The index is held in memory, rebuilt from the Markdown when the
    workspace opens, and updated on every save and outside edit.
  - Evidence: `notes.test.ts` and `b2-notes.spec.ts` "search lands on the
    matching heading".
- **Outside edits.**
  - An edit in another editor is detected within 2 s, and Nexus's own
    writes are not reported as outside edits. With no draft, the open view
    reloads.
  - With a draft, the draft is kept and Nexus says the note "was changed
    outside the editor". The user can load the new version, or compare and
    overwrite with their own text.
  - A note deleted outside while a draft is open keeps the text and offers
    "Recreate with my text".
  - An outside edit to `issues.json` is reloaded. An invalid edit is never
    overwritten: Nexus keeps its last good copy and refuses writes.
  - Evidence: `notes.test.ts` and `b2-notes.spec.ts`.

### Phase 1 repairs (verified by Kiro, 2026-11-24; no human review yet)

Will ran the app and reported these defects on `2310608`, and Codex
independently reproduced them. Kiro reproduced them again in disposable
workspaces, then implemented and tested the fixes
(`docs/reviews/2026-11-24-phase1-defects.md`).

- **Partial review runs are honest** (`63cdc5b`).
  - Each file's real outcome is shown.
  - Files that failed or were not attempted are never written silently,
    even after a restart. A repeated demo reports the failure instead of
    "already applied".
  - **Retry** re-plans only the outstanding files against their current
    contents. It keeps unrelated newer edits and gives a conflict if the
    same field was edited.
  - **Discard** writes nothing and leaves written sibling changes
    reviewable.

  Evidence:
  - `partial.test.ts` (7 tests, which read the journal and the files);
  - the real-process test with a failed write, then Retry, in
    `review-http.test.ts`;
  - the E2E test in `b5-review.spec.ts`.
- **Note drafts survive** (`0b6c98e`).
  - A draft is kept across Projects, an issue link, Back, automatic review
    jumps and a reload of the tab, scoped to its workspace and note.
  - A save clears only the text it submitted. Text typed during a slow
    save stays as "Unsaved changes".
  - Compare shows the actual disk text and the draft together before
    anything is written.

  Evidence: `drafts.test.ts` and `b2-drafts.spec.ts` (4 tests, one of which
  delays the save on purpose).
- **Issue edits never overwrite each other silently** (`138f326`).
  - The editing base is captured when the first field changes.
  - Stale saves are merged field by field. Different fields from two tabs
    both survive, and the same field gives a conflict showing theirs and
    yours.
  - Adding or removing a link keeps an unsaved title and description.

  Evidence: `workspace.test.ts` "merges a stale edit field by field", and
  `b1-issue-edits.spec.ts` (3 tests, which check the form and the JSON).
- **Usability** (`943465b`).
  - At 390 × 844 and 1360 × 900, the selected change and its Accept and
    Reject are visible together.
  - An opened note starts above the review bar. Focus and the static
    outline under reduced motion still work.
  - Home offers "Open the kickoff meeting note", or "Create your first
    note", with AI off.
  - Product screens no longer show internal planning words.
  - The fixed demo stays labelled.

  Evidence: `usability.spec.ts` (5 tests), and Impeccable detect `[]` on
  the changed UI files.

### C read-only Ask (verified by Kiro, 2026-11-24, against the test double only; no human review yet)

Every answer below came from the deterministic test double
(`tools/provider-double/server.mjs`), a rule-based fixture that is not AI.
**No live provider has been tested**, so these entries show that Nexus's
side of the workflow works. They do not show how a real model behaves (Q1
is open). Spec: `.kiro/specs/ask-readonly/`.

- **Provider settings** (`00084bc`).
  - Settings adds, tests, selects and removes an OpenAI-compatible profile.
    The test probes tool calling and structured output separately and
    shows both results.
  - Remote base URLs must use HTTPS. Plain HTTP is accepted only for
    `localhost`, `127.0.0.1` and `[::1]`.
  - A rejected key (401), rate limiting (429, retried twice while honouring
    `Retry-After`), a timeout and a cancellation each give their own
    message.
  - `GET /providers` never returns a key. In the browser, the key is held
    in service memory only. In Electron, the key is encrypted with
    `safeStorage` in `secrets.bin`, survives a relaunch and never reaches
    renderer storage.
  - Evidence: `providers.test.ts` (4 tests, including a disk scan for the
    fake key) and `c1-providers.spec.ts` (browser and Electron).
- **Read-only by construction** (`f065fa2`, DEC-017).
  - Ask can only search notes, read a note section, query issues and give
    its final answer. A `propose_changes` call, even one prompted by an
    instruction planted in a note, is refused and recorded.
  - Citations use handles that the service assigns during the run.
    Invented handles are removed and counted, and a fact left with no
    sources becomes a suggestion.
  - The "Consulted" note is computed by the service, not by the model.
  - A pending change is reported as proposed, and the accepted value is
    given as the fact. A renamed or missing heading is reported as not
    found.
  - Profiles with structured output but no tool calling use
    retrieval-first mode.
  - Workspace files other than `.nexus/conversations/` are byte-for-byte
    unchanged after every Ask run.
  - Evidence: `ask.test.ts` (11 tests).
- **Home and conversations** (`e6b3aa6`).
  - Home shows the workspace, the model and where excerpts are sent. With
    AI off, the composer is disabled, explains why and still offers the
    notes.
  - An answer shows recorded facts, discrepancies, suggestions and the
    fixture label. Citations open the exact heading or issue, and "← Back
    to conversation" returns to the answer.
  - A run can be cancelled. A failed run offers Retry. A rejected key links
    to Settings. Only one run per conversation can be active at a time.
  - Conversations are saved in `.nexus/conversations/` and survive a
    restart. A run interrupted by a crash is marked as interrupted.
  - Evidence: `ask-http.test.ts` (2 tests against the real service) and
    `c3-conversations.spec.ts`.
- **End-to-end proof in two fictional workspaces** (`a5195b5`).
  - On the kickoff sample, "Which action from the kickoff still has no
    issue?" names "Will writes the judge instructions" as untracked, and
    says that NEX-1 tracks "Hein builds the calendar view".
  - After NEX-2 "Write the judge instructions" is created by hand, the
    same question reports the action as tracked by NEX-2.
  - A second workspace, with different people, actions and the key `OPS`,
    gets answers built only from its own data.
  - Evidence: `c4-ask-proof.spec.ts` (2 tests, with workspace hashes before
    and after), plus the matching service-level test in `ask.test.ts`.
    Kiro also inspected screenshots of the running app at 1360 × 900 and
    390 px wide.

### Corrective pass on `e61a3d4` (verified by Kiro, 2026-11-24, against the test double only; no human review yet)

Will reported six defects against the reviewed baseline `e61a3d4`. Kiro
reproduced each one, fixed it and committed it separately
(`docs/reviews/2026-11-24-e61a3d4-corrective.md`). Live AI behaviour is
still untested.

- **The live check reaches the provider and fails honestly** (`9c77f9c`).
  - `npm run live:check` checks every response and bounds start-up,
    requests and the answer wait. It stops its service on every path.
  - Its exit status shows the outcome: 0 live pass, 1 an answer check
    failed, 2 set-up, 3 key rejected, 4 timeout, 5 no usable capability,
    6 the test double answered (never a live pass), 7 other provider error.
  - The report checks that a recorded fact names the judge-instructions
    action as missing and cites the Actions heading, that NEX-1 is cited
    for the calendar work, and that both citation targets exist.
  - Evidence: `live-check-cli.test.ts` runs the real CLI. Against the
    double it gives exit 6 with all 7 checks passing, and each failure
    class gives its own status. The service process has gone afterwards.
- **Keys stay out of diagnostics** (`0652062`).
  - Provider error text is sanitised before Nexus shows, logs or saves it.
    The sanitiser removes the key, any 8-character fragment of it,
    key-shaped strings and control characters.
  - The live check reads the key at a masked prompt.
  - Evidence: `sanitise.test.ts`, with a synthetic sentinel key and a
    double that echoes it. The sentinel and its fragments are absent from
    the HTTP responses, `providers.json`, `service.log`, the conversation
    file, stderr, and the CLI report and output. The prompt was tested with
    a simulated terminal only.
- **Absence claims need full coverage** (`93310e4`).
  - Issue queries page and support word-based lookups.
  - An answer that says no issue tracks something, made before every
    issue record was read, is shown under "Not confirmed" with "Nexus read
    50 of 51 issues…".
  - Search snippets show accepted note text, with pending edits marked as
    proposed.
  - Evidence: `coverage.test.ts`, in both modes, with 51 issues: a match at
    NEX-51, a genuinely missing task, a claim that stays qualified, and a
    pending checklist tick. `c4-ask-proof.spec.ts` shows the qualifier in
    the browser.
- **One question at a time per conversation** (`9aa6eba`).
  - A second simultaneous send gets 409 with "This conversation is
    already answering a question…", until the first answer is saved.
  - Evidence: `ask-http.test.ts`, with two sessions sending at once, a
    burst of six, a delayed final save, and the conversation files checked
    after a restart.
- **Issue fields typed during a save stay** (`07d38ec`).
  - A save acknowledges only the submitted values. Later typing stays as
    "Unsaved changes", and a second save writes it.
  - Evidence: `acknowledge.test.ts` and `b1-issue-edits.spec.ts`, with the
    save delayed by 1.2 s. The earlier field-merge and link tests still
    pass.
- **Follow-ups use the same conversation** (`1c4cd75`).
  - "Which of those is already tracked?" after the kickoff question names
    NEX-1, using the last 3 answered turns as context: plain text, no
    handles, at most 4,000 characters. Evidence and citations are checked
    again each run.
  - After NEX-2 is created by hand, the next follow-up reports it.
  - Evidence: `ask-http.test.ts` (both modes), `context.test.ts` and
    `c4-ask-proof.spec.ts`.

### Run 5: repairs from the run-4 review, and B4 ordinary reminders (verified by Kiro, 2026-11-24; no human review yet)

The Codex extension, designated Astra 6.2, reviewed run 4 for Will. All eleven
findings are repaired (`1a9c27e`). The record is
`docs/reviews/2026-11-24-run4-review.md`, and each new test fails on an export
of `251188e`. B4 (`0c641a1`) works with AI off; its evidence uses a test clock.

- **Edit and review are safer** (DEC-022).
  - An Edit changes only lines in the section the run read, and only while
    that section still has the text that was read.
  - A proposal that overlaps a change still awaiting review, or builds on a
    proposed issue, is refused, and nothing is written.
  - A change is accepted only when what it needs is really in the files.
    **Discard** asks before undoing the changes that need what it drops.
  - A confirmed "Accept both" or "Reject all" completes after a crash.
  - A proposed issue's key is never reused, and an old link to a rejected
    one says so.
  - An Edit stays bound to the workspace it started in.
  - A failed Edit turn offers **Retry Edit**. When it already proposed
    changes, Nexus asks before running it again.
  - Evidence: `repairs.test.ts` (12 tests), `edit-http.test.ts` and
    `r5-repairs.spec.ts`.
- **Ask's evidence and headings** (DEC-024).
  - A tracked entry needs a strong match. An "untracked" entry is not
    confirmed when a record the run read matches it. A free-text fact about
    a tracked action is shown as not confirmed.
  - The live check fails any other recorded statement about the journey's
    actions. It is tested in two fictional vocabularies.
  - Headings are aligned across the whole document. Search, section reads
    and citations agree through pending, accepted and rejected renames,
    including a rename to another heading's name, and a rename with an
    inserted heading.
  - The retrieval-first issue cap is exact.
  - Evidence: `matching.test.ts`, `live-check-cli.test.ts`,
    `rename.test.ts` and `cap.test.ts`.
- **Dates** (DEC-023).
  - A date drafted in one board reports a conflict instead of overwriting
    another tab's newer date.
  - The date editor names its zone and the day the calendar uses. Calendar
    items show the time in the workspace zone.
  - A time in a clock gap is moved forward with a notice.
  - Evidence: `time.test.ts` and `r5-repairs.spec.ts`.
- **Ordinary reminders (B4)** (DEC-025, DEC-009, spec
  `.kiro/specs/reminders/`).
  - **When.** An all-day due date reminds at 09:00 in the workspace zone, and
    a timed due date or event 60 minutes before. Both can be changed in
    Settings, per workspace.
  - **Accepted data only.** Reminders come from accepted dates only: a date
    awaiting review passed 09:00 with no delivery.
  - **Once.** Each reminder is delivered once:
    - repeated ticks, two tabs and restarts did not repeat it;
    - a crash between recording the intent and confirming it left the
      reminder as missed, not shown again.
  - **While you were away.** Reminders that came due while Nexus was closed
    are listed once, under "While you were away", and are not repeated on
    the next start.
  - **Surfaces.** An in-app notification appears in every tab, with a badge
    on the rail. **Open** goes to the exact issue. An old or foreign
    reminder link explains itself.
  - **Test reminder.** **Send test reminder** delivers a labelled reminder
    at once.
  - **Desktop.** The desktop app adds a native notification from the same
    delivery, and its click opens the issue. With notifications denied, the
    in-app route still works and Nexus says why.
  - **Simulated in the desktop tests:** the Windows toast and its click.
    The test records the native call and emits the click; no OS toast was
    observed.
  - **Events.** Event reminders work from `.nexus/calendar.json`, tested
    with a synthetic event. Hein's event editing is not built yet.
  - Evidence: `reminders.test.ts`, `scheduler.test.ts`,
    `scheduler-http.test.ts` and `b4-reminders.spec.ts` (9 of 9 over three
    repeats).

### Run 4: Ask repairs, a first board and calendar, and the first Edit journey (verified by Kiro, 2026-11-24, against the test double only; no human review yet)

Will authorised five milestones. Every Ask and Edit answer below came from
the test double, so none of this shows how a live model behaves (Q1 is
open).

- **Ask matches meeting actions to issues by evidence** (`ab7d19b`,
  DEC-018).
  - A text lookup that finds nothing ("Hein calendar view") returns the
    project's records instead, so a model that searches with the owner's
    name still reaches NEX-1.
  - Tracking claims are structured entries. Nexus records one as a fact
    only when the run read the action's section and a related issue
    record, or, for "no issue", every issue record. A link to the same
    heading does not count as evidence.
  - Before it accepts an answer about issues, Nexus reads the remaining
    records itself (up to 200).
  - The phrase list for absence claims is gone. "The judge instructions do
    not appear on the board", made after reading no issues, is shown under
    "Not confirmed by the evidence".
  - Evidence: `matching.test.ts` (7 tests, using double variants that
    imitate the live failures), and the existing Ask tests and browser
    journeys.
- **The live check proves the two-turn journey** (`1f48735`).
  - **Turn 1:** the judge instructions are untracked, and NEX-1 tracks the
    calendar work, with the right heading and issue cited.
  - **Between the turns:** the check creates "Write the judge
    instructions" through the issue API.
  - **Turn 2:** asked again in the same conversation, NEX-2 must track the
    action.
  - Notes and issues must be byte-for-byte unchanged by both Ask turns.
  - Both evaluator bugs that Codex reported are fixed, with regression
    tests: a sentence denying the NEX-1 match no longer passes, and
    citation order no longer matters.
  - The browser journey `c4-ask-proof.spec.ts` uses the same evaluator.
  - Evidence: `live-check-cli.test.ts` (14 tests). Against the double, the
    real CLI passes its 17 checks and still exits 6, because a fixture is
    never a live pass.
- **A pending heading rename keeps search, reads and citations in step**
  (`cb92534`).
  - While "Approved heading" awaits a rename to "Pending preview", Ask
    finds the accepted heading, labels the proposed one as pending, and
    reads the section by either slug.
  - Citations open the heading that is on disk, before review, after
    acceptance and after rejection.
  - Evidence: `rename.test.ts` (5 tests), and `headings.test.ts` (3 tests)
    for the note page's link resolver. Both were shown to fail on the old
    code.
- **A first board and month calendar** (`58bcc94`, B3 partial, DEC-019).
  - `/projects/NEX` shows To do, In progress and Done, with the backlog
    kept as a second view.
  - On the board, the user can create issues and open them, and change a
    card's status by dragging it, with Alt+Left Arrow or Alt+Right Arrow
    (announced), or with its status control.
  - Due dates can be changed from a card.
  - `/calendar` shows dated issues on a Monday-first month, in the
    workspace time zone. A due-date edit from either view changes the
    same issue, and both views show it after a restart.
  - A date awaiting review shows as "Proposed" beside the accepted date.
  - At 390 px, the columns stack and the month reads as a list.
  - Everything works with AI off and by keyboard.
  - Not built (Hein's handoff): calendar events, the agenda view,
    ordering within a column and the final design.
  - Evidence: `b3-board-calendar.spec.ts` (3 tests, checking
    `issues.json`), `month.test.ts` (3 tests, including a clock change and
    a Tokyo workspace), and screenshots at both widths.
- **The first Ask → Edit → Review journey** (`1bde4e7`, DEC-020, spec
  `.kiro/specs/edit-first-journey/`).
  - After the kickoff answer, the user selects **Edit** and asks Nexus to
    create the missing issue, link it to its heading and update the note
    line. Nexus writes three changes for review:
    - new issue NEX-2 "Write the judge instructions";
    - its link to *Kickoff › Actions*;
    - the note line "Will writes the judge instructions (NEX-2)".
  - The note line opens focused and highlighted. The link and the new
    issue are highlighted on NEX-2's page, and each change opens from the
    answer's **Proposed changes** list.
  - Each change has its own Accept and Reject.
    - Accepting the note line first asks **Accept both**, because it
      needs the new issue.
    - Rejecting the new issue lists the link and the note line, offers
      **Cancel** or **Reject all 3**, and undoes all three.
  - An unrelated manual edit to the same note is kept, and the pending
    changes survive a restart.
  - Ask stays read-only. It is never offered the write tool, and it does
    not count a pending issue as a record until it is accepted.
  - Edit is chosen for one message at a time, and needs a model that has
    shown tool calling.
  - Evidence:
    - `create.test.ts` (6 tests: the journal, the files, a restart and a
      crash);
    - `edit.test.ts` (6 tests, on the coordinator);
    - `c5-edit-journey.spec.ts` (2 browser tests, checking the files and
      the journal);
    - screenshots at 1360 × 900 and 390 × 844.

### Run 6: run-5 repairs, light and dark appearance, the J7 correction loop, and backlinks (verified by Kiro, 2026-11-25; independently reviewed: not ready; R6 repairs re-reviewed in R7: not ready; R7 findings repaired, not yet re-reviewed)

Astra 6.2 reviewed run 6 and found R6-1 to R6-17
(`docs/reviews/2026-11-25-run6-review.md`). Kiro repaired all seventeen in `3828752` to
`26951fc` (DEC-031), each with a test that failed first. What now holds, on the paths
Kiro tested, is listed below.

**Re-review (R7, 27 November; `docs/reviews/2026-11-27-r7-review.md`):** not ready for
sign-off. Eleven repairs are resolved, or resolved for the reported case, and six are
partly resolved. Kiro repaired each gap it found on 27 November (`3b2871b` to `2a2fac8`,
DEC-036), each with a test that failed first; nobody has re-reviewed these yet. What now
holds, on the paths Kiro tested:
- **Reject** after a hand edit conflicts rather than rewriting another task in the same
  section (R7-2). A plain line deletion can be rejected, also after a restart (R7-4).
- **A single Accept** checks content. A resumed group never accepts a reference to an issue
  that has gone (R7-3).
- **Ask:** a note's date cannot certify a due date (R7-5).
- **Reminders:** an interrupted delivery followed by a lost log is listed once as missed,
  never shown twice (R7-8).
- **Appearance:** two processes on one profile both keep their choice (R7-16).
- **Links:** a formatted link alias is a link in the preview, the backlinks and the graph
  alike (R7-14).
- **Checklists:** an Edit may tick one of two identical items when their neighbours differ.

- **Edit and review:** Reject finds a note change only in its own section, so a shared
  neighbouring line elsewhere cannot make it rewrite another section. A change that cannot
  be found blocks new edits in its own section only. A saved group decision accepts
  nothing when a member's lines or value are gone, also in recovery (R6-1, R6-2). A single
  Accept still does not check the note's content.
- **Edit reads:** a section read returns the exact raw lines an Edit may change, and a
  line too long for one read is marked as not editable (R6-9).
- **Ask:** each clause of a recorded fact is checked against the record it names,
  negation included. A statement Nexus cannot check this way, including some correct
  wordy ones, is shown as "Not confirmed". A citation of one of two same-named sections
  with the same first line opens the right one, or says it cannot tell (R6-6, R6-10).
- **Corrections:** a reason is saved with its request, so a crash before the run starts
  leaves **Retry correction** after a restart. A rejected change is superseded only once
  its correction was written. A failed write shows "The corrected change was not written",
  and Discard offers the correction again. The engine refuses a correction that would
  change lines outside the rejected change's lines. Retry on a failed correction turn in
  the conversation retries the same correction (R6-3 to R6-5, R6-7).
- **Reminders:** a delivery log lost while the clock is set back does not repeat a
  reminder (R6-8).
- **Appearance:** an invalid `appearance.json` falls back to the default in the desktop
  app too. Two sessions choosing palettes at once both keep their choice. The scrollbar
  thumb passes 3:1 in every palette (R6-11, R6-12, R6-17).
- **Backlinks and completion:** a backlink opens its passage in an unsaved draft, or says
  it cannot and offers the saved version. The second of two same-named headings is linked
  by its own slug and opens itself. At 390 px the chosen suggestion stays in view, and the
  list opens above the caret near the bottom. A link in indented code is not a backlink
  (R6-13 to R6-16).
- **Evidence:** 356 of 356 unit and integration tests (50 files); 70 browser and Electron
  tests passing, with 2 screenshot runs skipped. The R6 tests are listed per finding in
  the review record's "Resolutions".
- **Not verified:** screen readers; Electron for the R6-13 to R6-15 changes; link
  detection in HTML blocks, table cells, link reference definitions and entities; any
  live model.

- **Run-5 review repairs** (`e2dd950`, DEC-027). All thirteen findings from Astra 6.2's
  run-5 review are repaired, each with a test that failed first. The record is
  `docs/reviews/2026-11-25-run5-review.md`.
- **Light and dark appearance** (DEC-028, PRD-081). It works with AI off, in the browser
  and in Electron.
  - A **Dark mode** switch sits in the side bar on every screen. It works by keyboard,
    keeps focus, and says On or Off. Above 760 px the side bar stays in view on long
    pages; at 390 px the switch is at the top of each page.
  - **Settings → Appearance** offers Light, Dark and Match system, and three palettes for
    each theme with a small preview each. The current one says "Selected" with a tick. A
    choice applies at once. Since 3 December choosing a palette also switches to its theme
    (DEC-062).
  - Match system follows the computer's setting while it is selected, without a reload.
  - The choice is kept in the local profile. It survives navigation, a reload, a
    restart on another port and a workspace switch, and the first paint already uses it,
    in Electron too.
  - Switching keeps a note draft, the conversation and the position in a review.
  - Every palette passes 4.5:1 for text on each surface and 3:1 for control edges and
    focus, computed from the real stylesheet.
  - The wireframe has the same palettes, a switch in its top bar and the same Settings
    section, with its choice in the browser's storage.
  - Evidence: `appearance.spec.ts` (8 tests plus a screenshot run),
    `appearance-conversation.spec.ts` (the provider double, not AI),
    `wireframe-appearance.spec.ts` (3 tests), `appearance.test.ts` (6 tests) and
    screenshots of both themes at desktop and 390 px.
- **The J7 correction loop** (DEC-029, PRD-064). Proved with the test double only, not a
  live model.
  - After a rejection, the review bar asks "What was wrong, or what should be kept?". Skip
    changes nothing more.
  - A reason for an Edit change to an issue field or to note lines starts a correction run in
    the same conversation. The corrected change opens on the same target, highlighted, and
    is accepted or rejected as usual. Rejecting it asks again, without limit.
  - The correction may change only that target. Base values come from the workspace, so
    accepted changes and manual edits stand.
  - Sending the reason twice starts one run. A failed, interrupted or empty correction keeps
    the reason, is listed in the bar after a restart, and offers **Retry correction** and
    **Keep it rejected**.
  - A demo change, a new issue or a new link keeps the reason only.
  - Journey in Edge: Ask, Edit with a date, accept the new task, reject the date, send a
    reason, restart, accept the corrected date. The files then hold exactly the accepted
    changes, and under the test clock the date reminds once and opens NEX-1.
  - Evidence: `correction.test.ts` (5 tests), `correction-http.test.ts` (7) and
    `j7-correction.spec.ts` (2).
- **Backlinks and `[[` completion** (DEC-030, PRD-021). They work with AI off.
  - The note page lists the notes that link to it, each with its section and the line, as
    the preview shows it. Selecting one opens the source note at that passage, focused and
    marked "Linked passage".
  - A link to a heading the note does not have says so. A name that two notes share equally
    is marked ambiguous in the preview and on both panels, and is not followed.
  - The panel follows edits made in Nexus or outside it within seconds, is the same after a
    restart, and shows only the open workspace.
  - In the editor, `[[` suggests notes, and `#` after a name suggests its headings. Arrow
    keys, Enter or Tab, and Escape work, Undo restores the typing, and an alias and the text
    around the link are kept. Shared names show their folders and insert the path.
  - Completion changes only the unsaved draft, which survives navigation until it is saved.
  - Evidence: `links.test.ts` (5 tests), `backlinks.test.ts` (3), `wikilinks.test.ts` (7)
    and `b2-backlinks.spec.ts` (3, in two fictional workspaces).

### Wireframe features: events, agenda, card order, assignee, activity, search and the graph (verified by Kiro, 2026-11-26; independently reviewed in R7: not ready; R7 findings repaired, not yet re-reviewed)

The features the wireframe showed with nothing behind them, built with AI off before the UI
port (`.kiro/specs/wireframe-features/`, DEC-033). Every check below was Kiro's, in Edge,
with fictional data. Electron ran only in the existing desktop specs.

**Independent review (R7, 27 November; `docs/reviews/2026-11-27-r7-review.md`):** not
ready for sign-off. Requirements 1, 2, 6, 9 and 13 are met within the limits the reviewer
states; the other nine are partly met. Kiro repaired every finding on 27 November
(`3b2871b` to `2a2fac8`, DEC-036), each with a test that failed first; nobody has
re-reviewed these yet. What now holds, on the paths Kiro tested:
- **Issues:** rejecting a proposed issue that was assigned or reordered by hand is a
  conflict that keeps the work (R7-1).
- **Events:**
  - editing changes only the fields the user changed, so a rename keeps the times;
  - a field changed outside Nexus since the form opened is a conflict, even at the same
    revision;
  - other rows stay exactly as written (R7-6, R7-7).
- **Calendar:** Month and Agenda show every day an event covers, with later days marked
  as continuing, and times in order (R7-15).
- **Reminders:** Scheduled lists only what will be delivered; after a clock rollback a
  listed reminder fires, and one that cannot is reported (R7-9). A hand-written
  31 February is reported, not shown.
- **Board and search:**
  - ranks are always unique, and a move with no room says so (R7-10);
  - a drag is refused if the card changed while held (R7-11);
  - search opens only results for the current text (R7-12).
- **Graph:** it follows a note's content even when its modification time is kept, and its
  links and mentions match the preview's (R7-13, R7-14).
- **Activity:** a description change shows the lines removed and added, under "Show what
  changed" (R7-17).

- **No workspace open.** The sections that need a workspace say "Open a workspace first" and
  lead to the Workspace page; Settings still works; "Try the sample" starts with a free
  folder in Documents. Opening a workspace no longer bounces back to the Workspace page.
- **Calendar events.** Create, edit and delete events (all-day or timed, with an end, a linked
  note and a reminder switch) from the calendar or the shell's **New** menu. They show on the
  month grid, are stored in `.nexus/calendar.json` with a revision, and a stale edit is
  refused. A file with an invalid row is never overwritten.
- **Agenda.** Month or Agenda, kept in the URL; Agenda opens by default on a narrow screen.
  Days from today, entries in time order, pending dates marked.
- **Event reminders** remind without a restart and open the event on the calendar.
- **Scheduled reminders.** Notifications lists the next seven days' reminders from accepted
  values, and says when a pending date keeps a reminder on the accepted date.
- **Card order.** Drag a card between others, or use Alt+Up and Alt+Down; the order survives a
  restart, and only the moved issue is written. Alt+Left and Alt+Right land at the end of the
  next column. Each column has **Add an issue**.
- **Assignee.** Set or clear a name on the issue page, with suggestions; cards and the
  backlog show an initial on a colour that passes 4.5:1. Older files are not rewritten.
- **Activity.** The issue page lists manual changes, and agent proposals with their review
  outcome, newest first. A failure to write the log never fails the edit.
- **Search everywhere.** Ctrl+K or Cmd+K, or **Search** in the shell, opens one dialog for
  pages, issues and note sections, by keyboard. Note search and Ask are unchanged.
- **Recent notes, projects and workspaces** in the shell, and "edited <time>" on a note.
- **Graph.** Every note and issue with their links, mentions and note links, laid out the same
  way each time; filters, a side panel, arrow keys along links, and a list view. 500 notes
  lay out in about 120 ms.
- **Evidence:** the per-stream tests in the spec's `tasks.md`; at `e18d3f1`, typecheck clean,
  476 of 476 unit tests (70 files), 99 browser and Electron tests passed with 4 screenshot runs
  skipped, the secret scan and `mcp:smoke`.
- **Not verified:** screen readers; touch screens (native drag and drop does not work there;
  the status control does); Electron for the new pages; a real model with any of these.

### UI port: the app in the wireframe's design (verified by Kiro, 2026-11-27; no human review yet)

Every screen now follows the wireframe (`wireframe/`) and `DESIGN.md`, with the app's real
content and controls (`.kiro/specs/ui-port/`, DEC-034). Behaviour, accessible names,
landmarks and test ids are unchanged, with two exceptions. On a phone, the button
"Recent notes and projects" gave way to the navigation drawer. The composer shows a
disabled **Send** while AI is off. Built in the worktree `.tmp/ui-port` (commits
`1d0432f`, `d9de83a`, `b625478`); `main` takes them after the R7 review.

- **The shell.** A 52 px top bar (brand, search with Ctrl K, the Dark mode switch, New), a
  236 px side bar (workspace switcher, sections with drawn icons and the Notifications badge,
  Projects and Recent notes, Settings at the bottom) and the work panel as a sheet. At 900 px
  and below the side bar is a drawer; at 640 px search and New are icon buttons that keep
  their names. An issue raises Projects and a conversation raises Home.
- **The review bar** floats over the panel with a Pending pill and "N awaiting review",
  Reject before Accept, and never covers its target or the end of the page. A change's
  target glows amber once, or has a static outline with reduced motion.
- **Screens.**
  - **Home:** the date line with open and due counts, the composer with its tool row, Recent
    conversations and Due soon (real issues; a date awaiting review is marked), and the
    review demo.
  - **Notes:** three panes, the sticky note bar, the outline, linked issues and backlinks.
    On a phone the tree is a row of chips, and the new-note fields wait behind a button
    while a note is open.
  - **Graph:** the canvas with the side panel and key.
  - **Board and backlog:** columns with an add button, cards with priority bars, due dates
    and assignee initials. On a phone the columns are snapping panes, and the backlog fits
    390 px.
  - **Issue:** the properties column, linked notes and the activity timeline.
  - **Calendar:** month and agenda, with the event form.
  - **Also:** Notifications, Settings, Workspace, Projects, the launch screen and Not found,
    which now leads back to Home.
- **Colours.** The six palettes are unchanged. Notices are neutral, and the test double's
  mark is a hollow Zinc square; both are recorded in `DESIGN.md`.
- **Evidence (Kiro, at `b625478`, in the worktree):**
  - Typecheck clean; 476 of 476 unit tests; 109 browser and Electron tests passed and 4
    screenshot runs skipped; secret scan (447 files); `mcp:smoke` 6 of 6.
  - The new tests are `ui-shell.spec.ts` (6) and `ui-port-review.spec.ts` (4). The latter's
    backlog and heading tests fail when their fix or margin is removed.
  - Screenshots of every screen in light and dark at 1360 and 390 px, looked at.
  - The contrast probe on Home, conversations, Settings, Workspace and Projects found no
    text under 4.5:1. The appearance tests check every palette's token pairs.
  - `impeccable detect` raised only advisories, which are sizes and radii taken from the
    wireframe.
  - A fresh design review (`docs/reviews/2026-11-27-ui-port-design-review.md`).
- **Not verified:** screen readers; touch screens; Electron beyond the existing desktop
  specs; Firefox and Safari (the tests use Edge). Phone month dots are below WCAG 2.2's 24 px
  target where two sit together; on a phone the calendar opens in Agenda.

### Second sample: the making of Nexus (checked by Kiro, 2026-11-27; no human review yet)

`samples/making-of-nexus/` is Nexus's own build log, from real project history (DEC-035),
opened by copying it and typing its path on the Workspace page (README, "A second sample").
It has 37 linked notes in folders and three projects (NEX, SUB, REV) with 31 issues, with
assignees, due dates, note links and activity. Its 12 events run up to the submission.

- **Evidence (Kiro, in the worktree):**
  - A copy loaded into the built service with no problems: every record, every issue's note
    link, and a calendar with no problems.
  - The graph has 68 nodes and 208 edges, and only one unlinked note.
  - Eleven reminders are scheduled. Search, backlinks and the fixed review demo work.
  - Every wikilink names a note and heading that exist, except one missing on purpose.
  - Screenshots of Home, notes, Graph, the boards, an issue, the calendar and Notifications,
    looked at.
- **Not verified:** Ask and Edit in this workspace, with the test double or a real model.

### Windows package (checked by Kiro, 2026-11-27, on the development machine; no human review yet)

`npm run package:win` writes `out/Nexus-win32-x64/` (361.8 MB) and
`out/Nexus-0.1.0-win32-x64.zip` (151.8 MB): a portable copy of the desktop app with Electron
45.4.1, run by double-clicking `Nexus.exe`, with nothing installed (DEC-037).

- **Evidence (Kiro, from the scripts committed in `e67694d`):**
  - `npm run package:smoke` passed 9 of 9. It unzipped the package into a new folder under
    `%TEMP%`, outside the repository, and started `Nexus.exe` with a temporary profile and
    no workspace. The app ran from that copy (its `resources/app`), named Nexus 0.1.0; the
    service started and the Workspace page loaded; **Copy and open** copied the fictional
    sample; the kickoff note opened; the board showed NEX-1; the workspace lock was held
    while it ran and released on quit; the service log went to the temporary profile.
  - The board screenshot from the packaged app, looked at, shows the UI port's design.
  - The secret scan passed over 530 files, the packaged app folder included.
  - `THIRD-PARTY-NOTICES.txt` lists 186 bundled packages with their licence text.
- **Not verified:** a clean machine, or one without Node.js (PRD-073, R-V6); SmartScreen's
  prompt, because a locally made zip carries no download mark; a Windows notification
  from the package, which may need a Start menu shortcut (in-app reminders do not); Ask
  and Edit from the package.

### Windows installer (checked by Claude Code, 3 December 2026, on the development machine)

`npm run package:installer` writes `out/installer/Nexus-Setup-0.1.0-x64.exe` (107.2 MB),
an installer for the same app as the zip, from the same build (DEC-061).
- **The wizard.** It installs for this user or for everyone, into a folder of the user's choice.
  It adds Start menu and desktop shortcuts and an Installed apps entry, and has an uninstaller.
- **Nexus.exe.** It carries Nexus's icon and its name, version and publisher.
- **The same files as the zip.** Its app files match the zip's file for file, except the
  zip's `README.txt`. The secret scan covers its app folder.
- **Evidence (Claude Code, `npm run package:installer-smoke`, 20 of 20):**
  - It installed silently for this user into a new folder under `%TEMP%`.
  - It checked the files, `Nexus.exe`'s details and both shortcuts' targets.
  - It checked the Installed apps entry: Nexus 0.1.0 and its publisher.
  - It followed the zip's first run from the installed copy (nine checks): the Workspace page,
    **Copy and open**, the kickoff note, the board, and the lock released on quit.
  - It uninstalled silently, and the files, shortcuts and entry were gone, with
    `%APPDATA%\Nexus` as it was.
  - The board screenshot from the installed copy was looked at, and the icons were extracted
    from `Nexus.exe` and the setup program and looked at.
- **Not verified:**
  - the wizard's pages, which the silent check skips;
  - an install for everyone, which needs an administrator;
  - a clean machine, or one without Node.js;
  - SmartScreen's prompt on a downloaded copy;
  - a Windows notification from the installed app.

## Engineering foundations

- **Workflow documents and steering** (Kiro, 2026-11-24). `AGENTS.md`,
  `.kiro/steering/workflow.md` and `.kiro/steering/source-boundaries.md`
  were observed loading as workspace rules. The `#[[file:STATE.md]]`
  reference resolves.
- **Toolchain** (Kiro, 2026-11-24): see `docs/toolchain.md`.
  - System Node 24.14.0 and Electron 45.4.1, whose bundled Node is 24.22.3.
  - `npm run typecheck` reports no errors.
  - At `0c641a1` (run 5), the unit and integration suite passes 213 of
    213. Because `vitest.config.ts` is deleted in the working tree, this
    used a temporary copy (`npx vitest run --config .tmp/vitest.config.ts`).
    Plain `npm test` currently finds only 13 tests (see `STATE.md`).
  - `npm run test:e2e` passes 41 tests in Edge and Electron. Two earlier
    flaky observations remain unexplained (see `STATE.md`).
  - `npm run scan:secrets` passes (300 files).
- **Kiro hooks** (Kiro, 2026-11-24). The review and reversal hooks fire on
  agent edits and on file saves, and record PASS or FAIL. See
  `docs/tooling.md`. In run 4 they fired but logged FAIL ("no summary"),
  because their Vitest run finds no tests without `vitest.config.ts`. The
  same tests pass with the temporary config.
- **Dev tooling** (Kiro, 2026-11-24): see `docs/tooling.md`.
  - The Impeccable detector and renders ran.
  - The Playwright MCP stdio smoke test passes 6 of 6 checks.
