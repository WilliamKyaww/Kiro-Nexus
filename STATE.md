# State

- **Planning settings and sample data (4 December 2026, Kiro, Claude Opus 5.5).** Will asked for
  Temporal's useful Settings in a Project management area, Google Calendar left out, and a way for
  a new user, a judge say, to fill an empty Nexus with sample data from Settings and Home. Kiro
  worked from his six screenshots of Temporal's Settings; Temporal was not run or read.
  - **Will's answers:** a Project management group of three pages with a general Date and time;
    everything relevant from Temporal; a welcome on Home when no workspace is open.
  - **Done** (DEC-143 to DEC-145): Date and time; Projects, Calendar and Timetable settings; term
    dates, teaching weeks and block types; the sample data, added and removed in one click.
    Details and checks are in FEATURES.md.
  - **Left out, with reasons in DEC-143:** Google Calendar, profiles, export and import, Clear all
    data and Simulate date and time.
  - **Not yet updated:** `README.md` and the project page (`site/`) still describe v0.1.0's first
    run (Settings' Workspace, Try the sample, Copy and open). A new release needs both changed to
    Home's Add sample data; `scripts/first-run.mjs` and the zip's `README.txt` already follow it.

- **Linux packages, and a download for each visitor's system (4 December 2026, Claude Code,
  Opus 5.5).** Will passed on a friend's request: the page should offer the download for the
  visitor's system, and Nexus should have a Linux version (DEC-142).
  - **Linux:** a `.deb` and an AppImage, built and checked by the hand-run **Linux packages**
    workflow on Ubuntu 24.04 (run 47408247232, at `1f1ba97`). Unit tests and both packages'
    first runs passed there, and the two files are now in release `v0.1.0`.
  - **The page** offers the installer on Windows, the `.deb` or AppImage on Linux, and the source
    on a Mac; checked locally for nine kinds of visitor.
  - **Credits on the public pages** now say Nexus was made mainly with Kiro, with a bit of help
    from Claude and Codex when Kiro's credits ran out (Will's request). The records keep naming
    each tool's part.
  - **Not done:** a Mac build, and the Windows installer's own smoke check on this round's
    commits (its only change is the folder path examples).

- **Published on GitHub (4 December 2026, Claude Code, Opus 5.5).** Will asked for Nexus "deployed
  as a github.io". Pages serves static files only and Nexus needs its local service, so he chose
  a project page with the download, and to push `main` first (DEC-141).
  - **`main` pushed** at Will's request: 40 commits, `4fe5092..2f0512f`, a fast-forward, after the
    secret scan passed (1,078 files).
  - **Release `v0.1.0`** at `2f0512f`, with `Nexus-Setup-0.1.0-x64.exe` (107.4 MB) and
    `Nexus-0.1.0-win32-x64.zip` (153.1 MB), both built from that commit:
    <https://github.com/WilliamKyaww/Kiro-Nexus/releases/tag/v0.1.0>.
  - **The page** is `site/`, published by `.github/workflows/pages.yml` to
    <https://williamkyaww.github.io/Kiro-Nexus/>. Its six screenshots are the real app on a
    throwaway copy of the making-of sample. It was checked in Edge at 1440 px light and dark and
    at 390 px: no failed request, no sideways scroll.
  - **Next:** Will's demo. A later installer goes in a new release, and the page's download links
    move to it.

- **Will's twelve screenshots (4 December 2026, Claude Code, Opus 5.5).** After the graph round
  Will asked for:
  - a darker ground and a rounder graph, as Manuscript's;
  - one Add on Artefacts, with a menu of Workspace file and HTTPS link, every Add a popup like
    the others, and the rule in the agents' docs;
  - a folder's right-click menu closer to Manuscript's;
  - every delete and remove button red with the bin, every delete asking in a popup, and both
    rules in the agents' docs;
  - Projects' Add project as a popup from the top right;
  - the chat examples one size;
  - no “(Enter to send …)” in Chat's placeholder, and nothing in the composer moving when the
    mode changes.

  The results:
  - **Done** (DEC-136 to DEC-140), one commit each (`c52a273`, `29bff6a`, `fe9b5ab`, `0d6c353`,
    `b94c0fa`). Details and checks are in FEATURES.md.
  - **Found on the way:** the link check refused to move any note that another note linked to by
    name, though the link still led to it; it now follows the moved notes (DEC-140). On Windows
    the watcher's handles stopped a folder from being renamed; a folder's move and delete let go
    of them first.
  - **The full suite:** 253 passed, 4 skipped and 1 failed: the new `folder-menu` journey read the
    folder before Undo had brought back its second note. It now waits for both, and passed three
    runs in a row. All 811 unit tests and the 32 hook tests passed, and the secret scan.
  - **Next:** the installer and Will's demo.

- **Will's morning round (4 December 2026, Claude Code, Opus 5.5).** Will sent 16 screenshots
  at 4 am and asked for:
  - the editor's Format, Paragraph and Insert to open beside the menu on hover, never cut off;
  - his avatars folder in the repository's assets, and his transparent logo as Nexus's icons;
  - Rename and Delete without "…", and no "…" in any button;
  - a card at the bottom right for every action, with Undo and Redo;
  - the shortcuts button in the side bar, with nothing overlapping when it is collapsed;
  - workspaces switched from a popover, as Manuscript's vault menu, with Settings' Workspace as
    the only Workspace page;
  - the Agenda, and every page where it fits, at full width, and a UI rules file;
  - folders folded when a workspace is first opened;
  - no menu bar in the desktop window;
  - why Manuscript shows 1,190 links in his University vault and Nexus 1,162;
  - notes opened in Edit with live preview, and in the same tab;
  - the timetable's hover mark to follow the half hour;
  - example questions in Chat, especially for artefacts;
  - empty Agents, Scheduled jobs and Capabilities pages with a button that adds examples, for
    the demo;
  - a detailed comparison of Manuscript's graph with Nexus's, and changes to match it.

  The results:
  - **Done** (DEC-128 to DEC-134). Details and checks are in FEATURES.md.
  - **The graph** (DEC-135): `docs/design/graph-comparison-2026-12-04.md` lists 50 differences
    from Manuscript's graph, the six that made Nexus's look worse first, and eight commits
    (`3bc530a` to `f91f3a0`) changed the layout, sizes, colours, canvas, hover, room and labels.
    The full suite then passed (251 passed, 4 skipped), with all 799 unit tests and the 32 hook
    tests. Details and checks are in FEATURES.md.
  - **Will's answers:** one Add examples button per page, each filling just that page; demo from
    `%USERPROFILE%\Documents\The making of Nexus`, with the repository's test copy cleared; the
    tree menu drops only the "…"; and the graph gets a list of differences and changes, each in
    its own commit.
  - **The demo copy** in Documents has no agents, schedules or skills. The test copy in
    `.tmp/ui-port/.tmp/making-of/workspace` was cleared too; its agents, schedules, skill
    manifest, four skill files and scheduler state are in a dated backup beside it.
  - **The University count** (counts only, nothing copied): Nexus's 1,162 is every distinct
    link between two notes; Manuscript's 1,190 adds 25 links to attachments and 3 from a note
    to its own headings.
  - **The full suite** on the corner cards and notes changes: 245 passed, 4 skipped and 3 failed,
    each fixed and passing since, with the later changes' journeys (96 passed, 2 skipped). All
    793 unit tests and the 32 hook tests passed.
  - **Next:** the installer and Will's demo.

- **Will's night round (3 and 4 December 2026, Claude Code, Opus 5.5).** Will sent 26
  screenshots comparing Nexus with Manuscript and Temporal, with leave to run and use both but
  not to read them (DEC-116). He asked for:
  - one Add schedule button, and a popup for a new schedule with a category beside its name;
  - one word for every add button in the app, with the rule in `AGENTS.md`;
  - the collapsed side bar's expand button in full view;
  - a quieter file tree, as Manuscript's, and no Rename button in a note's header;
  - GitHub links and tables shown as Manuscript shows them;
  - a graph for his University vault, which showed no links;
  - a way to remove workspaces;
  - where the making-of vault is, to open it in Manuscript;
  - a side bar top and a Home header that stay put;
  - a popup for a timetable block, as Temporal's;
  - a fix for a select's list, unreadable in dark themes;
  - a note's right-click menu as Manuscript's;
  - a graph as clear as Manuscript's;
  - the making-of sample, refreshed with the repository's own documents.

  The results:
  - **Done,** each committed with its checks (DEC-117 to DEC-127). Details and checks are in
    FEATURES.md.
  - **Will's answers** to four questions: Add everywhere; the Timetable's categories, optional,
    with the type a separate choice; remove from the list only, leaving the folder on disk; and
    the accent kept on the tree's add buttons.
  - **Left out:** Temporal's module link (DEC-124); Manuscript's Make a card, Generate and AI
    menu items (DEC-125); and its module filter, Between modules tab and inferred and ambiguous
    relations (DEC-126).
  - **The full suite** on `25cdb5e`: 246 passed and 4 skipped, in 22.5 minutes. One journey
    failed because it looked for the workspace switcher where it was before DEC-120; updated,
    the appearance journeys pass. All 790 unit tests passed.
  - **On Will's machine.** The installed Nexus had the making-of sample open from a test copy
    in the repository's ignored `.tmp/` folder. A fresh copy to open in Manuscript is at
    `%USERPROFILE%\Documents\The making of Nexus`, outside the repository, so Manuscript's own
    files never land in it.
  - **Next:** Will's demo recording. Still open: the installer smoke, and the live Telegram and
    Discord checks.

- **Will's evening round (3 December 2026, Claude Code, Opus 5.5).** Will installed the
  overnight build, then asked for:
  - a shorter Check tip;
  - Telegram and Discord icons;
  - a bigger, centred Messaging box;
  - Nexus's icon on the taskbar;
  - a working Browse for GitHub skills;
  - his ChatGPT-made agent avatars, with a picker;
  - the tech stack rule for planning agents.

  The results:
  - **Done.**
    - Avatars (DEC-069).
    - The marks and Messaging (DEC-114).
    - Browse opens where it was clicked, with installable skills first (DEC-110, amended).
    - The taskbar (DEC-115).
    - The tip (DEC-067, amended).
    - The rule, in `AGENTS.md`, a new `CLAUDE.md` and Kiro's tech steering (DEC-111, amended).

    Details and checks are in FEATURES.md.
  - **The full suite** on this build: 244 passed and 4 skipped, in 10.6 minutes. All 771 unit
    tests passed.
  - **On Will's machine.**
    - The stray `Electron.lnk` that gave the installed Nexus Electron's atom was moved out of
      the Start menu (DEC-115).
    - The original avatars stay untracked in `Nexus Agent Avatars/` until Will decides
      whether to commit them.
  - **Next:** the further ideas Will will send after this batch, then his demo recording.
    Still open: the installer smoke, and the live Telegram and Discord checks.

- **Will's overnight round (3 December 2026, Claude Code, Opus 5.5).** Will asked, at 5:09 am,
  for clearer agents, icon buttons, one-click checks, big text boxes, a wider job editor, one
  look for every add button, a better way to import skills, a tech stack inventory and live
  tests with his keys.
  - **Done: the UI pass.** Agent tiles, one-click checks with a corner card, check-ins in
    their own panel, big text boxes and the add rule (DEC-066 to DEC-068). Details and checks
    are in FEATURES.md.
  - **Done: the skills hub (DEC-110).** Browse skills has recommended skills, popular GitHub
    repositories and links to the hubs. A pasted hub link or install command opens its skills,
    and hub skills install with their licences checked. In the desktop app, the web pane offers
    the skills on the page it shows. Agents get whole skills. Details and checks are in
    FEATURES.md.
  - **Done: the tech stack inventory (DEC-111).** `docs/tech-stack.md` lists what Nexus uses,
    as built. The PRD's stack has "As built" notes, and `AGENTS.md` asks every change to keep
    the page current. One unused direct dependency was removed.
  - **Done: live agent tests with Will's keys.** They found that every agent run calling a
    tool failed on Gemini, the head of his chain. Fixed (DEC-112). Afterwards reads, drafts,
    confirmations, a hub skill, the check, a scheduled brief and its artefact, and Chat's Edit
    mode all passed live. Details are in FEATURES.md.
  - **Done: agent drafts for the timetable and existing events (DEC-113).** Will's request
    covered editing the calendar and the timetable, so agents now draft a weekly timetable
    slot and a change to a one-off event they read in the run, each confirmed by the user. A
    repeated draft stays one draft, which fixed a live run that hit its step limit. It has its
    own commit, so Will can revert it whole. Details and checks are in FEATURES.md.
  - **The full suite.** On `76fc86b`, with DEC-113, all 244 Edge and Electron journeys passed
    and 4 were skipped, in 13.7 minutes. On `7797315` before it, 238 passed: that run stalled
    for 2.1 hours, probably while the laptop slept, and its two timeouts (Chat's Auto fallback
    on the Keys page, and R4-3's review bar) passed when rerun alone on the same build.
  - **Next:** Will's demo recording. Still open: the installer smoke, which needs the
    installed Nexus 0.1.0 removed first, and the live Telegram and Discord checks.

- **The personal agent platform is on `main` (3 December 2026, Claude Code, Opus 5.5).** At
  Will's request, `feature/agentic-platform-expansion` (`9ae98b4`, implemented by Codex) was
  merged into `main` with a normal merge (`3d6ffbc`).
  - **Conflicts, as Codex previewed.**
    - `DECISIONS.md` and `FEATURES.md`: both sides kept.
    - `ConversationPage.tsx`: main's AnswerCard props and chat tools, with the agent
      sources, run details, approvals and messaging provenance.
    - `package-smoke.mjs`: main's shared first-run flow, with the durable receipt check as
      optional steps behind `--agent-receipts`.
  - **Checks on the merge.** Typecheck, build, 725 unit tests and the secret scan passed.
    The full Edge and Electron suite gave 237 passed and 4 skipped.
  - **Follow-ups, each committed separately.**
    - The incoming screens follow the fill rule (DEC-064).
    - The desktop app opens maximised, with Will's HD logo as every icon (DEC-065).
    - `npm run desktop -- --profile <dir> --workspace <dir>` runs one desktop app on a
      chosen profile, after stopping a Nexus already running there.
  - **Package checks on the combined build.**
    - The zip passed `npm run package:smoke -- --agent-receipts` (12 of 12).
    - The installer's unpacked app passed the shared first run (9 of 9).
    - The installer was rebuilt (`Nexus-Setup-0.1.0-x64.exe`, 107.4 MB).
  - **The worktree is gone (at Will's request).** The full suite passed again on `5955328`
    (237 passed, 4 skipped). The merged branch was then deleted and its worktree
    unregistered. The sibling folder `Kiro-Nexus-agentic-platform-expansion` now holds only
    `.tmp\try`, the profile and workspace where Will's Discord bot is paired. It stays at that
    path because the connection is bound to the workspace folder, and a copy needs a fresh
    connection (DEC-100). Codex's evidence moved to `.tmp\agentic-evidence\` in `main`. A
    web service left running from the T11 live pilot was stopped cleanly first.
  - **Still open.**
    - `npm run package:installer-smoke` did not run, because Nexus 0.1.0 is installed on
      Will's computer. It installs and removes its own copy, so it needs that copy
      uninstalled first.
    - The live Telegram and Discord checks with Will's bots (below).

- **Personal agent platform pilot (3 December 2026, Codex, `feature/agentic-platform-expansion`).** T00–T10 are verified. T11's fixture verification is green on product revision `04a4c34` with 681 Vitest passes, 231 Edge/Electron passes, four opt-in captures skipped and all 12 Windows package checks passed. The [pilot checklist](.kiro/specs/agentic-platform-expansion/tasks.md) records the three journeys and release evidence. Will designated a dedicated bot and his private chat. The isolated Messaging session awaits local token entry and pairing before the live reminder and disconnect check.

- **Discord private delivery (3 December 2026, Codex, `feature/agentic-platform-expansion`).** The synthetic Gateway and REST journey verified private replies, reminder confirmation, scheduled delivery, replay after restart and disconnect. Will's dedicated bot reached **Ready for private messages** in the isolated sample profile after the Gateway reset timer fix. Live pairing and delivery are pending. [X2 evidence](.kiro/specs/agentic-platform-expansion/tasks.md#expansion-after-the-pilot) · [Setup](docs/discord-pilot.md)

- **Assistant harness (2 December 2026, `codex/assistant`).** Codex (GPT 6.2 Astra) completed the [public inventory](docs/design/ASSISTANT_APPS_FEATURE_INVENTORY.md) and [implementation plan](.kiro/specs/assistant-harness/tasks.md) on the merged agents and redesign baseline. Codex (GPT 6.2 Sol) verified first-send admission with 10 HTTP tests and four Edge journeys. Transcript copy and Markdown export passed two unit tests and two Edge journeys. Historical retry and edited resend passed 21 focused tests and three Edge journeys. Suggested follow-ups passed three unit tests and eight Edge journeys. The Thursday cut is verified on product revision `48357e2` with 670 Vitest passes, 187 Edge/Electron passes, four opt-in captures skipped and a separate Electron smoke check in both themes. The checklist holds the Friday demo sequence. Full branching is the first post-cut task. Merged into `main` on 2 December (`878fe56`).

- **Nexus refresh (1 to 2 December 2026, Claude Code, Opus 5.5).** Will asked for FreeLLMAPI's
  key management and Playground, a Manuscript- and Temporal-style redesign with autosave, a
  personal timetable and the remaining features. The
  [nexus-refresh checklist](.kiro/specs/nexus-refresh/tasks.md) is the active spec.
  - **Done.**
    - Key vault, fallback router, Keys page and Chat page (`13dc154`, DEC-045, DEC-046).
      Will's 23 keys are in `%APPDATA%\Nexus`; his chain leads with Google
      `gemini-flash-lite-latest`. **Q1 is closed**: `npm run live:check -- --from-profile` gave
      a live pass (`docs/judge-ai-route.md`).
    - Shell, Home dashboard, autosave and timetable (`1cc70bf`, DEC-047 to DEC-049).
    - Issue peek, today's note, the `?` sheet, "Ask about the selection" and graph colours
      (`1cf8c60`).
    - Templates (`dd3bfad`), calendar drag (`14dced8`) and board undo (`a9119b7`).
    - Note properties (`0dc0cd7`, DEC-050).
    - A desktop-only fix: a duplicate React key had added a "Chat beside page" button on
      every page visit (`67b74ba`).
  - **Not started:** the Waiting status, issue archive, and single-occurrence event edits
    with colours. On 2 December Will chose demo readiness over these data-format changes.
    Board archive, restore and delete followed later that day at Will's request (below).
  - **Evidence on `67b74ba`:** full Edge suite 175 passed, 4 skipped; 643 unit tests; secret
    scan clean. The Windows package was rebuilt from it and passed `npm run package:smoke`
    (9 of 9). The README walkthrough covers the redesign.
  - **Merged with Codex's work:** at Will's request on 2 December, `codex/mausbot` (the
    MausBot-inspired agents below, DEC-070 and DEC-071) was merged into `main` with a normal
    merge (`3b951da`). Checks on the merge: typecheck, build, 660 unit tests and the secret
    scan passed. The full Edge suite gave 178 passed, 4 skipped and 3 failed:
    - Two shell tests still listed the navigation without the new Agents entry. Their
      expectations were updated, and both pass.
    - One Electron theme test failed under load, then passed alone three times.
  - **Will's UI round (2 December, 03:00 onwards).**
    - Brighter colours and hover tips (`1aa1e4b`).
    - Manuscript-style notes with live preview by default (`a874a1d`, DEC-051).
    - A calendar that fits the window (`028b282`).
    - Fit week on the timetable (`22703a3`).
    - Home as Temporal's dashboard (`ccd880e`).
    - The board switcher and menu, and a sticky board header (`aa17687`, `1dda57f`).
    - Polish: Settings' section list, project progress bars, a shorter Notifications intro.
    - Also: `/` and 1 to 9 keys, quiet scrollbars, and "+N more" on busy month days.
    Details are in FEATURES.md and the nexus-refresh checklist.
    **Evidence on `03bcb96`:** full Edge suite 187 passed, 4 skipped. The Windows package was
    rebuilt from it and passed `npm run package:smoke` (9 of 9).
  - **Codex's assistant work merged (2 December).** At Will's request, `codex/assistant` was
    merged into `main` with a normal merge (`878fe56`). That branch holds Codex's work (GPT 6.2
    Astra, then Sol): first-send admission, transcript copy and export, retry and edited
    resend, and follow-ups (DEC-090, DEC-091). The DECISIONS.md and FEATURES.md conflicts
    kept both sides. Codex's evidence under `.tmp/` was copied across. Then, also at Will's
    request:
    - A short message such as "hi" is a valid Ask. Only a blank or over-long message is
      refused (`77f85e6`).
    - Four causes of flaky tests were removed (`7365a21`):
      - the review demo opened the first change only after its refresh, which raced the
        review bar;
      - four service tests polled with the 5-second default, which ran out under load;
      - the warm graph build is now timed as the best of three;
      - three Electron appearance tests now wait for the window to load first.
    - Boards can be archived, restored and deleted (`d42f9f7`, DEC-052).
    **Evidence on `d42f9f7`:** full Edge suite 194 passed, 4 skipped, none failed or flaky;
    675 unit tests; secret scan clean. The Windows package was rebuilt from it and passed
    `npm run package:smoke` (9 of 9).
  - **Pushed and tidied (2 December).** `main` was pushed to `origin` at Will's request. Both
    Codex worktrees were removed; their branches remain locally, fully merged.
  - **Will's second round (2 December, late morning).** At Will's request:
    - The `vitest.config.ts` deletion was committed, with the configuration tracked as
      `config/vitest.config.ts` (`08892a6`, DEC-053).
    - Start Nexus.bat stops a running Nexus first.
    - The shell, notes, boards, settings, timetable and workspace popups were reworked.
    - New issue became a popup.
    - Issues and notes can be deleted, and notes archived, with Recently deleted kept for 30
      days (DEC-056).
    - Workspaces can be browsed for (DEC-054).
    - Chat drafts notes, and reads the workspace only after Allow (DEC-055).
    - The model picker lists only usable models.

    Details are in FEATURES.md.
    **Evidence on `12f2550`:** full Edge suite 196 passed, 4 skipped, none failed; 679 unit tests; typecheck and the secret scan clean. The Windows package was rebuilt from it and passed `npm run package:smoke` (9 of 9). Live check on Will's profile: Chat with Auto (Google `gemini-flash-lite-latest`) answered "create a one-paragraph Markdown note on what Nexus is" by calling `propose_note` (`what-is-nexus.md`); nothing was written, and the test conversation was deleted. Start Nexus.bat stopped the running service and started the new build.
  - **Will's third round (2 December, afternoon).** At Will's request:
    - no borders (DEC-057);
    - his logo as the favicon, side-bar mark and window icon;
    - the notes file list kept beside an open chat;
    - no side-bar scroll bar;
    - Chat reads projects and the schedule once allowed, and Ask offers Try in Chat (DEC-055);
    - Stop Nexus.bat.

    Codex works in parallel in `Kiro-Nexus-agentic-platform-expansion`
    (`feature/agentic-platform-expansion`); Claude Code leaves it alone.
    **Evidence (this commit):** full Edge suite 196 passed, 4 skipped, none failed; 681 unit tests;
    typecheck clean.
    - Live check with Will's keys on a temporary copy of the fictional "making of Nexus" sample,
      on a temporary profile that was then deleted. Chat with Auto (Google
      `gemini-flash-lite-latest`) asked before reading anything.
    - After Allow it read the week's schedule (2026-11-30 to 2026-12-06) and the projects, and
      answered both correctly.
  - **Follow-up fixes (2 December, late afternoon).**
    - Hidden labels inside a scrolling area no longer stretch the page below the app.
    - Recent notes keeps its heading in place while its list scrolls.
    - A second Nexus on one profile no longer takes over or removes the first one's
      `service.json` (DEC-058).

    **Evidence:** full Edge suite 196 passed, 4 skipped, none failed; 682 unit tests; typecheck
    clean; the page height measured equal to the app's on 14 pages.
  - **Obsidian's graph view (2 December, evening).** At Will's request, everything Obsidian's
    graph view has that Nexus lacked, taken from a YouTube walkthrough (DEC-059):
    - a settings panel with a search filter, colour groups, arrows, text fade, node size, link
      thickness and forces;
    - tag, attachment and unwritten-note nodes;
    - a live layout with node dragging and Animate;
    - the local graph's depth, directions and neighbour links.

    Details are in FEATURES.md.
    **Evidence (this commit):** full Edge suite 199 passed, 4 skipped, none failed (three new
    graph journeys); 704 unit tests; typecheck and the secret scan clean. Screenshots in
    `.tmp/graph-obsidian/after/`, on a temporary copy of the fictional sample.
  - **Obsidian's graph view, second round (2 December, night).** At Will's request, the three
    things the first round left out, and more where Nexus matches Obsidian (DEC-060):
    - the search and colour groups read the notes' and issues' text (`content:`, `line:`,
      `block:`, `section:`, `task:`, `/regex/`, `[property:value]`, brackets);
    - `#tags` in a note's text are tags, with pills in the preview and live editor that open the
      graph;
    - Animate plays in creation order;
    - the side panel shows a note's opening words, and the local graph takes the graph's
      colours and a Tags switch.

    Details are in FEATURES.md.
    **Evidence (this commit):** full Edge suite 201 passed, 4 skipped, none failed (two new
    graph journeys); 721 unit tests; typecheck and the secret scan clean.
    - Two one-off failures did not recur. `wf-graph.spec.ts`'s zoom journey, which this round
      does not touch, failed once in six runs. One unit run made beside the Edge suite had a
      failure that was not identified. Three later unit runs passed.
    - Screenshots are in `.tmp/graph-obsidian/shots2/`.
    - The Windows package was rebuilt from `96cc179` on 3 December and passed
      `npm run package:smoke` (9 of 9). Its web and service bundles hold the new graph code, and
      the secret scan covers it.
  - **Windows installer (3 December).** At Will's request, with his approval of the new
    dependency (electron-builder, DEC-061): `npm run package:installer` makes
    `out/installer/Nexus-Setup-0.1.0-x64.exe` from the same app as the zip.
    **Evidence:**
    - `npm run package:installer-smoke` passed 20 of 20 (install, first run, uninstall);
    - `npm run package:smoke` passed 9 of 9 with the shared first run;
    - the Electron journeys passed (23, 1 skipped), and 721 unit tests;
    - typecheck and the secret scan were clean.
  - **Graph opening and palettes (3 December).** At Will's request:
    - the graph opens nearly settled and glides a few pixels into place (DEC-063);
    - the six palettes differ clearly, and choosing one switches to it (DEC-062).

    **Evidence:** full Edge suite 200 passed, 4 skipped, 1 failed. The failure was a Chat
    journey that counts a conversation file while its save's temporary file can still exist;
    it passed 9 of 9 on rerun and is unrelated to this change. 722 unit tests; typecheck and
    the secret scan were clean. Details are in FEATURES.md.
  - **Next:** Will records the demo, and tries the installer's wizard once by hand.

- **MausBot-inspired personal agents (2 December 2026, Codex (GPT 6.2 Sol), `codex/mausbot`).** Public research and planning complete (DEC-070). See the [feature inventory](docs/design/MAUSBOT_FEATURE_INVENTORY.md) and the [sole implementation checklist](.kiro/specs/mausbot-inspired/tasks.md). The workspace agent roster is verified. Typecheck, build, all 635 Vitest tests, the Edge roster journey and the secret scan passed. A read-only scoped check is verified through the provider double. All 639 Vitest tests and both Edge Agents journeys passed. Markdown memory and skill selection are verified across restart. All 640 Vitest tests passed on the two-worker rerun. Opt-in scheduled check-ins, action rules and persisted drafts are verified. All 643 Vitest tests and four Edge Agents journeys passed. Teaching from a pasted exchange or written steps is verified. All 644 Vitest tests and the Edge teaching journey passed. The review hand-off is verified (DEC-071). All six tasks are complete. Final checks passed with 647 Vitest tests, six Edge Agents journeys, typecheck, build and the secret scan. AI verification used the local provider double.

- **Notes and Graph refinement (1 December 2026).** Codex implemented the
  compact Notes layout, context actions, profile-scoped preferences and
  the stable Graph viewport in DEC-044. The
  [implementation checklist](.kiro/specs/manuscript-inspired/tasks.md)
  records the desktop, mobile and graph scroll evidence. Build, typecheck,
  609 unit tests and 25 targeted Edge and Electron journeys passed.

- **Temporal adaptation (1 December 2026):** Codex delivered the timetable,
  calendar and project board increments in DEC-043. The [reference inventory](docs/design/TEMPORAL_FEATURE_INVENTORY.md)
  links to the visual evidence. The [active spec](.kiro/specs/temporal-inspired/tasks.md)
  records the verified work and open follow-ons. The next bounded lifecycle
  task is to define project and issue archive/restore behaviour around links,
  pending reviews and reminders.

- **Date updated:** 2026-12-01. The Manuscript research and development-hook
  audit is complete (DEC-038). See `docs/journal/2026-11-28.md` for the
  starting evidence and checks, and `.kiro/specs/manuscript-inspired/` for
  the inventory, design and sole implementation checklist.
- **Implementation owner:** Codex. Will retired the Astra-in-Codex review
  workflow on 28 November (DEC-039). The existing Manuscript and R7 relays
  are historical. The R7 repairs have no independent re-review on record.
- **Windows package (Will, 2026-11-27: "build the installer"): built and
  smoke-checked; not yet run on a clean machine.** `npm run package:win`
  makes `out/Nexus-0.1.0-win32-x64.zip`, a portable zip with no installer,
  from Nexus's own script rather than Electron Forge, which is not installed
  (DEC-037; the milestone log below). A classic installer would need a new
  dependency and Will's approval.
- **R7 review: both parts not ready for sign-off; all findings repaired, not
  yet re-reviewed.** Astra 6.2 reviewed the R6 repairs and the wireframe
  features through `2905f7a` and found R7-1 to R7-17
  (`docs/reviews/2026-11-27-r7-review.md`). At Will's request `main` was
  fast-forwarded to the UI port, and Kiro then repaired all seventeen, plus
  three defects the reviewer described without an ID, each with a test that
  failed first (`3b2871b` to `2a2fac8`, DEC-036; the milestone log below).
- **Manuscript-inspired implementation:** all numbered increments in
  `.kiro/specs/manuscript-inspired/tasks.md` are verified. The latest
  increments are the Notes and Graph refinement (DEC-044). The unnumbered ideas at
  the end of the spec remain candidates for a future product decision.
  Slice C’s separate live check still needs Will’s free key.
- **Integrated on 27 November:** the UI port (`.kiro/specs/ui-port/`) and
  the second sample workspace, `samples/making-of-nexus/` (DEC-035), reached
  `main` by fast-forward to `c9c7119`.
- **The worktree `.tmp/ui-port` is kept** (Will, 2026-11-27: "we can keep it
  instead of removing, as we might need a temporary folder again"). It is a
  detached Git worktree, ignored by Git through `.tmp/` in `.gitignore`, and
  still at `c9c7119`. Its `node_modules` is a junction to the main folder's,
  so never run its `Start Nexus.bat` or `npm install`/`npm ci` there: the
  install check would empty the main folder's `node_modules`. To reuse it,
  first move it to the current `main` with
  `git -C .tmp/ui-port checkout --detach main`.
- **Hein is unavailable** (Will, 2026-11-25): Will and Kiro continue on their
  own. `PROJECT-HANDOVER.md` was written for Hein and is kept as an overview;
  its "What is left" sections 6.2 and 6.3 are now largely built.
- **Last spec:** `.kiro/specs/backlinks-completion/` tasks 1 to 5 are done.
  Also in run 6: `.kiro/specs/appearance/` (tasks 1 to 7) and
  `.kiro/specs/edit-first-journey/` task 5a.
  `.kiro/specs/reminders/` task 6 (event writing and click-through on a real
  event) is still Hein's.
- **Also touched in run 5:**
  - `.kiro/specs/ask-readonly/` (task 10);
  - `.kiro/specs/board-calendar/` (task 5);
  - `.kiro/specs/edit-first-journey/` (task 6).
- **Baselines:**
  - `2310608` for Phase 1: Will ran the app and reported the defects,
    Codex independently reproduced them, and Kiro implemented and tested
    the fixes (`docs/reviews/2026-11-24-phase1-defects.md`).
  - `e61a3d4` for the corrective pass: independently reviewed, with six
    defects reported by Will
    (`docs/reviews/2026-11-24-e61a3d4-corrective.md`).
- **PRD:** approved by Will at `7b775cd`, with amendments 1 to 4 (DEC-011
  to DEC-014).

## Authorisation

- **1 December, nexus-refresh (Will, to Claude Code, Opus 5.5).** Plan approved in plan mode,
  then auto mode. Scope: FreeLLMAPI-style keys, routing and chat; the Manuscript/Temporal
  redesign with autosave on by default; a personal weekly timetable in the workspace; then every
  catalogued gap and other valuable features, in value order. Will allowed running FreeLLMAPI,
  Manuscript and Temporal as a user and reading FreeLLMAPI's `.env` export to import his keys
  into the profile's vault (`.kiro/steering/source-boundaries.md`). Their source stays off limits.
  Local milestone commits under DEC-004 without AI trailers; no push.

- **1 December, Temporal-inspired implementation.** Will authorised the
  recording study and implementation, one verified group at a time, with
  source code off limits and Codex self-review. The local screenshot
  references and checked-in inventory use the existing reference boundaries.

- **28 November, feature implementation.** Will authorised Codex to begin the
  Manuscript-inspired work one feature at a time. Select a bounded task from
  `.kiro/specs/manuscript-inspired/tasks.md`, verify it and commit locally.

- **28 November, Manuscript study.** Will authorised the audit, research,
  blueprint and justified custom development hooks. This planning run is
  complete. Product implementation awaits a named increment.

- **Windows package (requested by Will on 2026-11-27): used up.** "For now
  can you please build the installer." Built as a portable zip with no new
  dependency, and committed locally; not pushed or published.
- **R7 repairs (granted by Will on 2026-11-27): used up.** All are done and
  committed (the milestone log below). "Fix all findings from Astra's
  review", and on integration: "Sure, fast-forwarding main now and repairing
  on top. However way you deem as most appropriate."
  - **Done first:** `main` was fast-forwarded to `c9c7119` (the UI port, its
    records, the second sample and the R7 record). The worktree
    `.tmp/ui-port` is kept for later use (see the top of this file).
  - **Scope:** R7-1 to R7-17 (`docs/reviews/2026-11-27-r7-review.md`), plus
    three defects the reviewer described without an ID: checklist edits
    refused because a ticked item already has the same text, a hand-written
    31 February accepted by the tolerant readers, and an agent-created
    issue's numbered rank colliding with a hand-written one.
  - **Method:** as for R6. Each finding is reproduced with a test that
    fails first, with the output saved under `.tmp/r7/`. Kiro sub-agents
    work in parallel streams, each on its own files. Kiro combines, runs the
    full checks, writes the records and commits each verified group locally
    (DEC-004). No push.
  - **Boundaries:** fictional data; no new dependency; the `vitest.config.ts`
    deletion kept; Will's demos (`.tmp/try`, `.tmp/ask-demo`) and the
    worktree left alone.
- **UI port (granted by Will on 2026-11-26: "Start the UI port."): used up.**
  Built and verified in the worktree, and on `main` since the fast-forward
  to `c9c7119` on 27 November. The worktree is kept at Will's request (the
  milestone log below). Spec: `.kiro/specs/ui-port/`. Move the working app to the
  wireframe's design (DEC-026), which Will chose on 25 November to adopt
  without waiting for Hein. Kiro's reading, as for the earlier runs: native
  spec self-review, routine reversible decisions and verified local commits
  are allowed; pushing needs a separate request. Boundaries as before:
  fictional data, Will's demos and keys left alone, the `vitest.config.ts`
  deletion kept, no new dependency, behaviour unchanged. Astra 6.2 is
  reviewing `67aeca0..2905f7a` meanwhile, on its own copy in
  `.tmp/review-r7/`; leave that folder alone.
  - **Isolation from the review (Will: "Make sure nothing interferes"):**
    - The port is built in a detached Git worktree, `.tmp/ui-port` (no
      branch), at `e82acd4`. Its commits stay off `main` until the review
      report is back; then `main` is fast-forwarded to them.
    - The main folder is left exactly as Astra found it: `HEAD` at
      `e82acd4`, no edits, no builds and no test runs there.
    - The worktree shares only `node_modules` (a directory junction), read
      only. Its builds, test results and services are its own.
    - Before every build or test run, Kiro waits until no process of
      `.tmp/review-r7` is running, so neither side's timing-sensitive tests
      compete for the CPU (`.tmp/kiro-port-hold/wait-for-reviewer.ps1`).
      `mcp:smoke`, which uses the fixed port 47101, runs only then too.

- **Wireframe features run (granted by Will on 2026-11-25: "You know what
  to do. Implement what's left from what we found, before we update the
  UI. Continue."): used up.** All six tasks are done and committed (the
  milestone log below). Spec: `.kiro/specs/wireframe-features/`.
  - **Scope:** the features `PROJECT-HANDOVER.md` sections 6.2 and 6.3
    found missing: section links unavailable without a workspace; note
    times and recent notes; Ctrl+K search over notes and issues; calendar
    events, the agenda, event click-through and scheduled reminders; card
    ordering and adding an issue in a column; assignee; activity; the
    graph; the New menu, workspace switcher and projects list.
  - **Hein is unavailable** (Will, 2026-11-25), so his board and calendar
    tasks (`.kiro/specs/board-calendar/` 4.1 to 4.3) are in this run. The
    final visual design is the next slice, the UI port.
  - **Kiro's reading:** "You know what to do" allows native spec
    self-review, routine reversible decisions and verified local commits,
    as in earlier runs. Pushing needs a separate request.
  - **Boundaries:** fictional data; Will's demos and keys left alone; the
    `vitest.config.ts` deletion kept; no new dependency; no change to the
    agent's authority; the sample workspace unchanged.

- **Push to GitHub (granted by Will on 2026-11-25: "please push to main,
  update the repo"): used up.** One fast-forward push of `main` to
  `origin/main` (<https://github.com/WilliamKyaww/Kiro-Nexus>), with the
  full history and the MIT licence added first (DEC-032). A second push
  published `PROJECT-HANDOVER.md`, as step 1 of Will's handover plan ("We
  push to main"). Each later push still needs Will's request.

- **R6 repairs (granted by Will on 2026-11-25: "Fix all 17 please"): used
  up.** All seventeen are repaired and committed, and the relay is written.
  Its scope, kept for the record: reproduce each of R6-1 to R6-17 with a
  test that fails first, repair it, and commit each verified group locally
  under DEC-004. Record the resolution in the review record, and write a
  DEC-021 relay when done. The boundaries of run 6 still applied: fictional
  data, Will's demos and keys left alone, `vitest.config.ts` kept as it is,
  no push. The Electron close with an unsaved draft is not one of the
  seventeen.

- **Standing:**
  - Local milestone commits under DEC-004. Stage only the relevant files
    by name, review the staged diff, add no AI trailers, report the short
    hash, and never push.
  - DEC-039 retires the Astra relay. Record Codex’s implementation checks in the handoff.
- **Overnight run 6 (granted by Will on 2026-11-25, by sending
  `.tmp/2026-11-25-kiro-overnight.md`): used up.** All four stages are
  delivered and committed (the run-6 milestone log below), and the relay is
  `docs/reviews/relays/2026-11-25-run6.md`.
  1. **R5 repairs.** Reproduce, test and fix R5-1 to R5-13 from Astra 6.2's
     independent run-5 review (`.tmp/review-run5/2026-11-25-independent-review.md`),
     record it under DEC-021, and make the E2E suite portable to the Kiro
     IDE environment.
  2. **Appearance.** Light, dark and Match system, a quick toggle in the
     shell, and three palettes for each mode in Settings. This applies to
     both `wireframe/` and the real app in `apps/`. Will approved the light
     direction at `5ce82b4`. Hein keeps the final overall identity, the
     calendar, the agenda and card ordering.
  3. **J7 correction loop.** Reject, then Skip or Send a reason, then a
     revised proposal on the disputed target (PRD-064, architecture 7.4,
     `edit-first-journey` task 5), proved with the labelled local double.
  4. **B2 backlinks and keyboard wikilink completion** (PRD-020 and
     PRD-021).
  - **Allowed:** native spec self-review, routine reversible decisions,
    verified local milestone commits, and the public visual-reference
    lookup.
  - **Boundaries:** fictional local workspaces only; leave Will's demos,
    private data and provider keys alone; keep the `vitest.config.ts`
    deletion; no push or publication. Q1, live Edit, Q5, the licence and
    Hein's sign-off stay separate decisions.
- **Run 5: run-4 repairs, then B4 ordinary reminders (granted by Will on
  2026-11-24, by sending
  `.tmp/review-run4/2026-11-24-consolidated-relay.md`): used up.** Both
  stages are delivered (the run-5 milestone log below). Its scope, kept for
  the record:
  - **Stage 1.** Reproduce and repair the review findings R4-1 to R4-11
    (reviewer: the Codex extension, designated Astra 6.2, run by Will).
    - For each one: state its acceptance condition, verify it, and record
      the evidence and resolution under DEC-021.
    - R4-6 came from reading the source, so verify it the same way.
    - Priority: R4-2, R4-5, R4-7 and R4-10, because reminders depend on
      accepted dates, concurrent edits, durable targets and time zones.
    - If a finding needs Will, record exactly what is blocked and finish
      the independent work.
  - **Stage 2.** B4 ordinary reminders (journey J4, with AI off):
    - the sources: PRD-040, PRD-041, PRD-043, PRD-044 and PRD-066,
      architecture sections 6, 7.7 and 8, and DEC-009;
    - the native spec at `.kiro/specs/reminders/`, self-reviewed;
    - delivery: in-app and Electron native, a click that opens the item,
      "Send test reminder", and timing in Settings;
    - durable identity and workspace association;
    - at-most-once delivery through the delivery log;
    - "While you were away";
    - event reminders through the shared event contract, using a
      synthetic event if Hein's event service is not there yet.

    Hein keeps event creation, editing and deletion, the agenda, card
    ordering and the final design. Personalised wording stays with
    slice D.
  - **Allowed:** self-review of the B4 spec and routine implementation
    decisions; a local commit after each verified milestone (DEC-004).
  - **Boundaries:**
    - fictional workspaces and installed local tools only;
    - leave Will's demos (`.tmp/try`, `.tmp/ask-demo`) alone, and the
      reviewer's scratch folders in `.tmp/review-run4/`;
    - leave Will's pending decision on `vitest.config.ts` alone;
    - no credentials, no paid services and no remote publication.
  - **Finish:**
    - typecheck, the full unit discovery (with `.tmp/vitest.config.ts`),
      the Edge and Electron E2E suite, and the secret scan;
    - update the specs, `STATE.md`, `BACKLOG.md` and `FEATURES.md`;
    - report the commit hashes and any open dependency;
    - write one DEC-021 relay that covers both stages.

    Q1, live Edit and the judge route (Q5) keep their own evidence
    requirements.
- **Run 4: Ask repairs, B3 board and calendar, first Edit journey
  (granted by Will on 2026-11-24): used up.** All five milestones are
  delivered (the run-4 milestone log below). Its scope, kept for the
  record:
  - **Scope:**
    1. Ask reliably matches meeting actions to issues. It recovers from an
       empty narrow search by checking the project's records and comparing
       the actual actions. A shared heading is not evidence of which action
       an issue tracks. A claim about an action's tracking is a recorded
       fact only if the run's evidence supports it, which does not depend
       on a list of English phrases.
    2. The live CLI proves the two-turn journey (missing action, then NEX-2
       created through the issue API and recognised in the same
       conversation), checks that Ask leaves notes and issues unchanged,
       and fixes two evaluator bugs. Fixture exit 6 stays. Q1 closes only
       after a real free-provider pass, and Q5 stays open.
    3. Search, section reads and citation navigation agree during a pending
       heading rename, and after its acceptance or rejection.
    4. A first working B3 slice: a three-column board with the backlog kept,
       creating and opening issues, drag and keyboard status changes,
       priority and due dates, and a month view of dated issues. A due-date
       edit from either view updates the same issue and survives a restart.
       It must work with AI off, by keyboard and at narrow width. Calendar
       events, the agenda view and the final visual design stay with Hein,
       and B3 stays partially complete.
    5. The first Ask → Edit → Review journey (one J7 slice). It uses typed
       operations and the existing journal, per-change decisions,
       dependencies, preserved manual edits and restart recovery. Ask stays
       read-only.
  - **Allowed:** self-review of native specs and routine decisions without
    waiting; a local commit after each verified repair or increment.
  - **Boundaries:**
    - isolated fictional workspaces;
    - leave Will's demos (`.tmp/try`, `.tmp/ask-demo`) alone;
    - no credential search and no paid services;
    - no remote publication.
  - **Found at the start:** `vitest.config.ts` was deleted in the working
    tree, with no replacement. Kiro did not restore it or commit the
    deletion. Tests in this run use a temporary copy,
    `.tmp/vitest.config.ts`.
- **Corrective pass on `e61a3d4` (granted by Will on 2026-11-24): used
  up.** Items 1 to 6 are delivered (the milestone log below). Its
  boundaries matched the repair and Ask run below. Agent edits, reminders,
  deployment and pushing still need separate authorisation.
- **Repair and Ask run (granted by Will on 2026-11-24): used up.** Both
  phases are delivered. Its scope, kept for the record:
  - **Phase 1.** Reproduce, add regression coverage for, fix, verify and
    commit each of the following:
    1. partial review runs, with Retry and Discard (architecture section
       7.3);
    2. note drafts lost on navigation or during an in-flight save, and
       Compare showing both texts;
    3. issue edits overwriting each other, including during link add and
       remove;
    4. the review bar covering a 390 px screen, a working action on Home
       when AI is off, and internal wording on product screens.
  - **Phase 2.** Slice C, read-only Ask:
    1. Write the native spec, self-review it and commit it.
    2. Build provider settings (one OpenAI-compatible adapter and one
       candidate free route), the read-only coordinator, and the Home and
       conversation UI.
    3. Prove the workflow end to end with a deterministic provider double
       and two fictional workspaces.
    4. Run a live check only if an explicitly configured free profile
       exists.
  - **Allowed:**
    - self-review of native specs and routine decisions without waiting;
    - incremental local commits after each verified repair or increment.
  - **Boundaries:**
    - Hein owns B3 and the final visual identity. Keep his slice buildable
      on its own.
    - Leave Will's `.tmp/try` workspace alone, and use isolated profiles
      and synthetic data.
    - Do not search for credentials, and use no paid services.
    - Agent writes, reminder delivery and remote publication are outside
      this run.
- **Previous overnight authorisation:** used up.
- **Not authorised now:** any new slice or increment beyond the wireframe
  features run above, until Will names one. This includes:
  - the rest of D (the correction loop, new notes, "Restore original",
    personalised reminders);
  - fixes for findings from the run-5 review, until Will sends its report;
  - Hein's B3 and B4 handoffs, which are his to start.
- **Never authorised without an explicit request:**
  - remote Git actions, publication, deployments, account changes and paid
    services;
  - system-wide installs;
  - provider credentials.

## Milestone log (overnight)

| Milestone | Status | Commit | Evidence |
| --- | --- | --- | --- |
| A. PRD amendments, B1 spec, W4 tools, wireframe | Done | `9b5b23a` | Kiro self-reviewed the B1 spec. Impeccable detect returned `[]` after one fix, and its renders were checked. The Playwright MCP stdio smoke test passed 6 of 6 |
| B. B1 workspace core | Done | `beb2b68` | Tests passed (38 unit and integration, 4 E2E). Manual runs of `try`, `open`, `stop` and `desktop` behaved as documented |
| C. B5 change journal and review UI | Done | `556b1ca` | Tests passed (64 unit and integration, 6 E2E). Real crash recovery, property tests and a mutation check passed. The Kiro hooks fire and record PASS or FAIL |
| D. B2 search and outside edits | Done | `2310608` | 71 unit and integration tests, stable across 3 runs. 8 E2E tests, 24 of 24 across 3 repeats |

Will ran the overnight build up to `2310608` and reported the Phase 1
defects. Codex independently reproduced them, and Kiro implemented and
tested the fixes.

## Milestone log (repair and Ask run)

| Increment | Commit | Evidence |
| --- | --- | --- |
| 1. Partial review runs: honest outcomes, Retry and Discard | `63cdc5b` | Reproduced first. `partial.test.ts`, a real-process failed write then Retry, and the E2E test in `b5-review.spec.ts` |
| 2. Note drafts across navigation and in-flight saves | `0b6c98e` | Reproduced first. `drafts.test.ts` and `b2-drafts.spec.ts` (4 tests, one with a deliberately delayed save) |
| 3. Issue edits merged field by field (DEC-015) | `138f326` | Reproduced first. `workspace.test.ts` and `b1-issue-edits.spec.ts` (3 tests) |
| 4. Narrow review bar, Home action with AI off, product wording | `943465b` | Measured first. `usability.spec.ts` (5 tests) and Impeccable detect `[]` |
| Phase 1 documentation | `0a3e674` | n/a |
| Slice C spec, self-reviewed | `b8c3819` | n/a |
| C1. Provider settings and protected keys | `00084bc` | `providers.test.ts` and `c1-providers.spec.ts` (browser and Electron safeStorage) |
| C2. Read-only coordinator (DEC-017) | `f065fa2` | `ask.test.ts` (11 tests) |
| C3. Home, conversations and citations | `e6b3aa6` | `ask-http.test.ts` and `c3-conversations.spec.ts` |
| C4. End-to-end proof in two fictional workspaces | `a5195b5` | `c4-ask-proof.spec.ts` (2 tests) |
| Plain status words in the test double's answers | `77f2d4b` | Found on a 390 px screenshot. `ask.test.ts` |
| One-command Ask demo and README walkthrough | `65f951a` | `npm run demo:ask` started twice: the first run copied the sample, the second reused it |

**Final checks (Kiro, at `65f951a`):**

- `npm run typecheck` reported no errors.
- `npm test` passed 100 of 100.
- `npm run test:e2e` passed 26 of 26.
- `npm run scan:secrets` passed (242 files).

Earlier in the run, an E2E sweep with `--repeat-each=2` passed 52 of 52.
One previous sweep had a single failure of the b5 test "a failed issue
write is reported honestly…" with no saved error context. The test then
passed 8 of 8 on its own and in the next full sweep. The cause is unknown,
so treat it as a possible flake.

Every check in this run was done by Kiro, and every answer came from the
test double. `e61a3d4` was then independently reviewed, which led to the
corrective pass below.

## Milestone log (corrective pass on `e61a3d4`)

Each defect was reproduced by Kiro before it was fixed. The details are in
`docs/reviews/2026-11-24-e61a3d4-corrective.md` and slice C task 6.

| Item | Commit | Evidence |
| --- | --- | --- |
| 1. The live check reaches the provider and fails honestly | `9c77f9c` | `live-check-cli.test.ts`: the real CLI against the double gives exit 6 (fixture) with 7 of 7 checks passing; each failure class has its own status; the service process has gone afterwards |
| 2. Provider diagnostics sanitised; masked key prompt | `0652062` | `sanitise.test.ts`: a sentinel key and a 16-character fragment are absent from the API, `providers.json`, `service.log`, the conversation, stderr and the CLI report and output |
| 3. Absence claims need full issue coverage; accepted-text snippets | `93310e4` | `coverage.test.ts` (both modes, 51 issues) and the "Not confirmed" browser test |
| 4. One question at a time per conversation, until saved | `9aa6eba` | `ask-http.test.ts`: two simultaneous sends, a burst of six, a delayed final save, and the files checked after a restart |
| 5. Issue fields typed during a save stay unsaved and visible | `07d38ec` | `acknowledge.test.ts` and `b1-issue-edits.spec.ts` (delayed save); the field-merge and link tests still pass |
| 6. Follow-ups use the same conversation | `1c4cd75` | `ask-http.test.ts` (both modes), `context.test.ts` and the follow-up browser test |

**Checks (Kiro, at `1c4cd75`; the documentation commit after it changes no
code):**

- `npm run typecheck` reported no errors.
- `npm test` passed 139 of 139.
- `npm run test:e2e` passed 29 of 29, and 58 of 58 with `--repeat-each=2`.
- `npm run scan:secrets` passed.
- `ask-http.test.ts` ran 33 times: 32 passed, and one run failed after
  51 s with no output captured. The failure has not recurred, and the
  cause is unknown.

**No human has reviewed the corrective pass yet.**

## Milestone log (overnight run 6)

| Stage | Commit | Evidence |
| --- | --- | --- |
| 1. R5-1 to R5-13 repaired; E2E portable to the Kiro IDE (DEC-027) | `e2dd950` | `docs/reviews/2026-11-25-run5-review.md`. Every new test failed on the unrepaired code first. 267 of 267 unit tests (37 files), 45 of 45 E2E, and the Electron specs pass 7 of 7 with `ELECTRON_RUN_AS_NODE=1` |
| 2. Light and dark appearance in the app and the wireframe (DEC-028, PRD-081) | `c12dd03` | `.kiro/specs/appearance/tasks.md`. `appearance.test.ts` (6), `appearance.spec.ts` (8, Edge and Electron, plus a screenshot run), `appearance-conversation.spec.ts` (provider double), `wireframe-appearance.spec.ts` (3). Typecheck clean; 273 of 273 unit tests (38 files); 57 of 57 E2E with 1 skipped (the screenshot run); secret scan (332 files); `mcp:smoke` 6 of 6. Screenshots in `.tmp/appearance-shots/` (`before/` at `e2dd950`, `after/`, `wireframe/`) |
| 3. The J7 correction loop: Skip or a reason, a correction on the same target, supersede, Retry (DEC-029) | `37a0c55` | `.kiro/specs/edit-first-journey/tasks.md` task 5a. `correction.test.ts` (5), `correction-http.test.ts` (7, real service), `j7-correction.spec.ts` (2, Edge), all with the test double. Typecheck clean; 285 of 285 unit tests (40 files), twice; 59 of 59 E2E with 1 skipped; secret scan (336 files). Screenshots in `.tmp/j7-shots/` |
| 4. B2 backlinks and `[[` completion (DEC-030, PRD-021) | `95816ac` | `.kiro/specs/backlinks-completion/tasks.md`. `links.test.ts` (5), `backlinks.test.ts` (3), `wikilinks.test.ts` (7), `b2-backlinks.spec.ts` (3, Edge, two fictional workspaces, an outside edit and a restart). Typecheck clean; 300 of 300 unit tests (43 files); 62 of 62 E2E with 2 screenshot runs skipped; secret scan (347 files). Screenshots in `.tmp/b2-shots/` |

**Independent review (Astra 6.2, Codex, run by Will):** not ready for sign-off.
Six high, nine medium and two low findings (R6-1 to R6-17). Of the R5 findings,
R5-4, R5-5, R5-7 and R5-11 to R5-13 are resolved for the reported case, and R5-1 to
R5-3, R5-6 and R5-8 to R5-10 are partly resolved. The record is
`docs/reviews/2026-11-25-run6-review.md`. All seventeen are now repaired (below).

## Milestone log (Windows package, DEC-037)

At Will's request ("build the installer"), in the main folder, after `b4dc180`. No app
code changed and no dependency was added.

| Increment | Commit | Evidence |
| --- | --- | --- |
| `npm run package:win` and `npm run package:smoke`; the secret scan covers the packaged app | `e67694d` | `package:smoke` 9 of 9 from a copy unzipped under `%TEMP%`, with a fresh profile: the Workspace page, **Copy and open**, the kickoff note, the board, the lock released on quit. The board screenshot (`.tmp/package-smoke/board.png`) looked at. Secret scan passed (530 files) |
| Records | records commit | DEC-037, the techstack, `docs/licences.md`, the README, `FEATURES.md`, the submission checklist and the journal |

Zip 151.8 MB, folder 361.8 MB, Electron 45.4.1, 186 bundled packages' licences in
`THIRD-PARTY-NOTICES.txt`. The unit and browser suites were not rerun, as no code they
cover changed.

## Milestone log (R7 repairs, DEC-036)

In the main folder, after the fast-forward to `c9c7119`. Six Kiro sub-agents worked in
parallel streams, each limited to its own files and sharing one lock for builds and browser
tests. Kiro applied the cross-stream changes, tightened the rank rule, combined, checked and
committed. Every finding was reproduced with a test that failed first; the saved output is
in `.tmp/r7/<stream>/before-*.log`. Every check was Kiro's, in Edge and Electron, with
fictional data.

| Group | Commit | Evidence |
| --- | --- | --- |
| A. R7-1 to R7-4, checklist repeats, agent ranks | `3b2871b` | `repairs-r7.test.ts` (28), `spans-r7.test.ts` (8, with a property) |
| B. R7-5, R7-16, R7-17 | `59e40f8` | `evidence-r7.test.ts` (5), `appearance-r7.test.ts` (5, two processes), `activity-r7.test.ts` (6), `activityText-r7.test.ts` (3), `activity-r7.spec.ts` (1) |
| C. R7-6, R7-7, R7-15 | `72a2791` | `events-r7.test.ts`, `store-r7.test.ts`, `calendar-r7-http.test.ts`, `r7-calendar.spec.ts` (3) |
| D. R7-8, R7-9, 31 February | `72aae7b` | `scheduler-r7.test.ts` (12, with a property and a mutation check), `scheduler-r7-http.test.ts`, `reminders-r7.test.ts` (3), `calendar-dates-r7.test.ts` (2) |
| E. R7-10 to R7-12 | `8a7beb6` | `rank-r7.test.ts` (6, with a property), `board-r7.test.ts`, `palette-r7.test.ts` (3), `r7-board-search.spec.ts` (3) |
| F. R7-13, R7-14 | `2a2fac8` | `graph-r7.test.ts`, `links-r7.test.ts` (6), `preview-r7.test.ts` (6, generated notes), `r7-links.spec.ts` |
| Records | records commit | `docs/reviews/2026-11-27-r7-review.md` "Resolutions", DEC-036, the data format, architecture and requirements |

**Final checks (Kiro, at `2a2fac8`):**
- typecheck clean;
- 593 of 593 unit and integration tests (89 files);
- 118 browser and Electron tests passed and 4 screenshot runs skipped (7.4 minutes);
- after Kiro's last rank change, the board, Edit and shell specs again: 27 passed and 2
  skipped;
- secret scan passed (515 files);
- `mcp:smoke` 6 of 6.

In the first full unit run, `correction-r6-http.test.ts` failed once with `ECONNRESET`. It
then passed three runs alone and the next full run, so treat it as a possible flake.

## Milestone log (UI port, DEC-034)

Built in the detached worktree `.tmp/ui-port`, from `e82acd4`. Every build and test run
waited until Astra 6.2's processes in `.tmp/review-r7/` had stopped. Kiro sub-agents built
phase 1 and the four screen streams; Kiro combined, reviewed and committed them. Every check
was Kiro's, in Edge and Electron, with fictional data.

| Task | Commit | Evidence |
| --- | --- | --- |
| Spec and this run's authorisation, self-reviewed | `c1595c7` | n/a |
| 1. Phase 1: tokens, icons, shared components, the shell, the review bar | `1d0432f` | `ui-shell.spec.ts` (6); 105 browser tests passed, 4 skipped |
| Stylesheet split by area | `d9de83a` | Screenshots identical apart from times |
| 2 to 5. Streams E, F, G and H, combined, with the design review's fixes | `b625478` | `ui-port-review.spec.ts` (4); `docs/reviews/2026-11-27-ui-port-design-review.md` |
| 6. Records | records commit | DEC-034, `DESIGN.md`, `docs/journal/2026-11-27.md` |

**Final checks (Kiro, at `b625478`, in the worktree):** typecheck clean; 476 of 476 unit and
integration tests (70 files); 109 browser and Electron tests passed and 4 screenshot runs
skipped; secret scan (447 files); `mcp:smoke` 6 of 6. One earlier full unit run failed the
graph's 500-note timing test (1,144 ms against 1,000 ms); it passed 10 of 10 alone and in
every later full run. Screenshots of every screen in both themes at 1360 and 390 px are in
`.tmp/ui-port/.tmp/port-final2/`.

**Integrated:** `main` was fast-forwarded to `c9c7119` on 27 November (the port, its
records, the second sample and the R7 record), and the R7 repairs were made on top.

**Kept:** the worktree stays for later isolated work, at Will's request. Never run its
`Start Nexus.bat`: its install check would run `npm ci` through the `node_modules`
junction. If it is ever removed, remove the junction itself first (`cmd /c rmdir`), never
recursively, then run `git worktree remove .tmp/ui-port`.

## Milestone log (wireframe features, DEC-033)

Kiro wrote and self-reviewed the spec and made the shared seams. Four Kiro sub-agents then
built the streams in parallel, each limited to its own files and sharing one lock for builds
and test runs. Kiro checked, combined and committed them. Every check was Kiro's, in Edge,
with fictional data.

| Task | Commit | Evidence |
| --- | --- | --- |
| Spec (requirements, design, tasks), self-reviewed | `3bab6f6` | n/a |
| 1. Shared seams | `3cd3510` | Typecheck clean; 356 of 356 unit tests |
| 2. Stream A: calendar events, agenda, event click-through, scheduled reminders | `3edd094` | 21 unit tests, `wf-calendar.spec.ts` (5); failing first in `.tmp/agent-a/before.log` |
| 3. Stream B: card order, add in a column, assignee, activity | `e2019d7` | 44 unit tests (fast-check ranks), `wf-board.spec.ts` (8); failing first in `.tmp/agent-b/before.log` |
| 4. Stream C: no-workspace state, Ctrl+K search, recent notes, New and workspace menus | `0ddc5b8` | 35 unit tests, `wf-shell.spec.ts` (11); failing first in `.tmp/agent-c/before.log` |
| 5. Stream D: the graph | `e18d3f1` | 20 unit tests, `wf-graph.spec.ts` (5, with 500 notes) |
| 6. Combined checks and records | records commit | See below |

**Final checks (Kiro, at `e18d3f1`):** typecheck clean; 476 of 476 unit and integration
tests (70 files); 99 browser and Electron tests passed with 4 screenshot runs skipped (4.2
minutes); secret scan passed (431 files); `mcp:smoke` 6 of 6. The screenshots in
`.tmp/agent-a` to `.tmp/agent-d` (`shots/`, both themes, 1360 and 390 px) were looked at;
they found one defect, an event's time wrapping on the month grid, fixed in `3edd094`.

**Existing tests changed on purpose:** `b3-board-calendar.spec.ts` asks for the month view
at 390 px, where the calendar now opens in Agenda; `b1-electron.spec.ts` looks for its note
in the Notes list, because Recent notes links to it too.

**Independent review (R7, Astra 6.2, Codex, run by Will, 27 November):** not ready for
sign-off. Requirements 1, 2, 6, 9 and 13 are met within stated limits; the other nine are
partly met. Part 2 findings: R7-1, R7-6, R7-7 (high), R7-9 to R7-13, R7-15 (medium), R7-17
(low), and R7-14 shared with part 1. The record is `docs/reviews/2026-11-27-r7-review.md`.

## Milestone log (R6 repairs, DEC-031)

Each finding was reproduced with a failing test first. Streams A to E were Kiro
sub-agents working in parallel on separate files; Kiro did the corrections group and
R6-17, then combined, checked and committed everything. Per-finding tests and the saved
failing output are in the review record's "Resolutions".

| Group | Commit | Evidence |
| --- | --- | --- |
| R6-1, R6-2, R6-9: section identity, group decisions check content, exact read lines | `3828752` | `repairs-r6.test.ts` (10), `read-scope-r6.test.ts` (4) |
| R6-6, R6-10: clause-by-clause evidence, repeated excerpts | `e2770a7` | `evidence-r6.test.ts` (6), `citation-r6.test.ts` (2), `headings.test.ts` (4 new) |
| R6-11, R6-12: one appearance validator; `PATCH` with `revision` | `692c072` | `appearance.test.ts` (2 new, 1 changed from `PUT`), `appearance.spec.ts` (Electron `null`, two Edge sessions) |
| R6-13 to R6-16: backlink passages in drafts, repeated headings, suggestions in view, indented code | `4987458` | `links.test.ts`, `wikilinks.test.ts`, `backlinks.test.ts`, `b2-backlinks.spec.ts` (4 new) |
| R6-8: `passedUpTo` keeps the delivery boundary | `4a4e39a` | `scheduler-r6.test.ts` (6) |
| R6-3, R6-4, R6-5, R6-7: corrections queued, bound in the engine, superseding only when written | `92ee37c` | `correction-r6.test.ts` (6), `correction-r6-http.test.ts` (2), `j7-correction.spec.ts` (conversation Retry) |
| R6-17: scrollbar thumb at 3:1 | `26951fc` | `appearance.spec.ts`, `wireframe-appearance.spec.ts` (1 each); screenshots in `.tmp/r617-shots/` |
| Test helper: poll `appearance.json` before it exists | `fac0151` | The R6-12 test had failed with ENOENT once under load |

**Final checks (Kiro, at `fac0151`):** typecheck clean; 356 of 356 unit and integration
tests (50 files); 70 browser and Electron tests passed with 2 screenshot runs skipped
(2.8 minutes); secret scan passed (356 files); `mcp:smoke` 6 of 6. One full unit run had
a single failure in `notes.test.ts` ("section search…"): the search ran before the new
note was indexed, because the index updates asynchronously after a change event. It
passed 5 of 5 alone and in the next full run. Treat it as a test race, not yet fixed.

**Independent review (R7, Astra 6.2, Codex, run by Will, 27 November):** not ready for
sign-off. Seven R6 findings are resolved, four resolved for the reported case, and six
partly resolved: R6-1, R6-2, R6-6, R6-8, R6-12 and R6-16, which continue as R7-2, R7-3,
R7-5, R7-8, R7-16 and R7-14. R7-4, a line deletion that cannot be rejected, is older than
the repairs. The reviewer did not see the section-search flake in six runs. The record is
`docs/reviews/2026-11-27-r7-review.md`.

## Wireframe overhaul (Will's request, 2026-11-25)

Only `wireframe/` changed, plus the Impeccable records (`PRODUCT.md`,
`DESIGN.md`, `.impeccable/design.json`, the surface brief) and
`.gitignore`. The details and evidence are in `docs/journal/2026-11-25.md`
and DEC-026.

- **Result:** every view is rebuilt with fictional data, including a new
  graph, month calendar, board, cited Ask answer and Ctrl K search.
- **Checks:** `npm run mcp:smoke` passed 6 of 6, and Impeccable's
  first-viewport check passed at 1440 and 390 px. The finish review ran in
  fresh sub-agents: one review and two verdict passes. Its last two small
  items were fixed but not re-scored.
- **Since then:** Will approved the light direction, and run 6 applied its
  palettes and the light and dark rules to `apps/` (DEC-028). The app's
  layout and components are still placeholders, and Hein has not seen
  either.

## Milestone log (run 5)

| Milestone | Commit | Evidence |
| --- | --- | --- |
| Stage 1. Repairs R4-1 to R4-11 from the run-4 review (DEC-022 to DEC-024) | `1a9c27e` | `docs/reviews/2026-11-24-run4-review.md`. Each new test fails on an export of `251188e`. At that commit, 200 unit and integration tests and 38 browser tests passed |
| Stage 2. B4 ordinary reminders (DEC-025) | `0c641a1` | `.kiro/specs/reminders/tasks.md`: `reminders.test.ts` (4 tests), `scheduler.test.ts` (6), `scheduler-http.test.ts` (3, real process with a crash) and `b4-reminders.spec.ts` (3, browser and Electron; 9 of 9 with `--repeat-each=3`). Screenshots at 1360 and 390 px |

**Checks (Kiro, at `0c641a1`; the documentation commit after it changes no
code):**

- `npm run typecheck` reported no errors.
- The unit and integration suite passed 213 of 213 (31 files), run with
  `npx vitest run --config .tmp/vitest.config.ts`.
- `npm run test:e2e` passed 41 of 41 in Edge and Electron.
- `npm run scan:secrets` passed (300 files).
- **Found by the full suite:** three Ask browser tests compared the hashes
  of every workspace file. They then counted the scheduler's own
  `.nexus/state/` files as a change made by Ask. The tests now exclude
  `state/`, as the live check already did. Ask writes nothing there.

**Run 5 has not been reviewed yet.** The relay is
`docs/reviews/relays/2026-11-24-run5.md`.

## Milestone log (run 4)

For the repairs (milestones 1 to 3), each defect was reproduced, or each
new test was shown to fail, before the fix. Milestones 4 and 5 are new
features. Every Ask and Edit answer came from the test double. Details are
in the journal (`docs/journal/2026-11-24.md`, "Run 4").

| Milestone | Commit | Evidence |
| --- | --- | --- |
| 1. Ask matches actions to issues by evidence (DEC-018) | `ab7d19b` | `matching.test.ts` (7 tests), with double variants that imitate the live failures |
| 2. The live check proves the two-turn journey | `1f48735` | `live-check-cli.test.ts` (14 tests): 17 checks pass against the double, and the check still exits 6. `c4-ask-proof.spec.ts` uses the same evaluator |
| 3. Search, reads and citations agree through a pending heading rename | `cb92534` | `rename.test.ts` (5 tests) and `headings.test.ts` (3 tests), both shown failing on the old code |
| 4. First B3 slice: board, backlog, status moves, due dates, month view (DEC-019) | `58bcc94` | `b3-board-calendar.spec.ts` (3 tests), `month.test.ts` (3 tests), screenshots at 1360 and 390 px |
| 5. First Ask → Edit → Review journey (DEC-020) | `1bde4e7` | `create.test.ts` (6 tests), `edit.test.ts` (6 tests), `c5-edit-journey.spec.ts` (2 tests), screenshots at 1360 and 390 px |

**Checks (Kiro, at `1bde4e7`; the documentation commit after it changes
no code):**

- `npm run typecheck` reported no errors.
- The unit and integration suite passed 173 of 173, run with
  `npx vitest run --config .tmp/vitest.config.ts`, because
  `vitest.config.ts` is deleted in the working tree.
- `npm run test:e2e` passed 34 of 34, and 68 of 68 with `--repeat-each=2`.
- `npm run scan:secrets` passed (278 files).

**Run 4 was reviewed** by the Codex extension, designated Astra 6.2, which
Will ran. Its eleven findings were repaired in run 5
(`docs/reviews/2026-11-24-run4-review.md`).

## Unverified

- **Live AI (Q1): closed on 1 December.** Will's own keys through the Auto
  chain answered the kickoff question twice with every check passing
  (Google `gemini-flash-lite-latest`, tool mode). Still untested live: Edit
  proposals, the correction loop and other models' tracking entries.
- **Masked key prompt in a real console.** It was tested with a simulated
  terminal; Will's PowerShell window has not been tried.
- **Tracking claims from a real model.** The wording heuristic was
  replaced by structured tracking entries checked against evidence
  (DEC-018). Whether a free model fills `tracking` reliably is untested.
  A model that answers only in free text gets nothing confirmed, which
  is honest but unhelpful.
- **Edit with a real model.** Edit has run only against the test double.
  Nothing shows whether a free model proposes valid operations, quotes
  the note's lines exactly, or recovers from a refused proposal. The
  correction loop (run 6 stage 3) is the same: the double reads its
  `CORRECTION_REQUEST_JSON` block, and no real model has read the
  correction prompt or stayed within its target.
- **Team route (Q5, PRD-091).** Proposed in `docs/judge-ai-route.md`, but
  neither decided nor built.
- **Packaged build on a clean machine.** The Windows zip (DEC-037) has run
  only on the development machine, unzipped under `%TEMP%`. Not checked: a
  machine without Node.js or the repository (PRD-073, R-V6), SmartScreen's
  prompt on a downloaded copy, a Windows notification from the package
  (Windows may want a Start menu shortcut for it; in-app reminders do not),
  and Ask or Edit from the package. The Electron tests still run against
  the local build.
- **Playwright MCP inside Kiro.** It has been tested over stdio only; a
  human still has to register it.
- **Review hooks for one Phase 2 edit.** The hooks did not run for the
  `server/src/workspace/service.ts` change in `e6b3aa6`, possibly because
  it was made with a shell command (not confirmed). They fired and passed
  when retested at 11:47 (see the journal), and the full suite covers that
  change.
- **Review hooks in runs 4 and 5.** They fired on every review-code edit
  but logged FAIL ("no summary"), because Vitest finds no tests without
  `vitest.config.ts`. The same tests passed with the temporary config.
- **Native notifications.** In the Electron tests, main records the native
  notification and the test emits its click. The Windows toast and a real
  click have not been observed. Will can check them with
  `npm run desktop` and **Send test reminder**.
- **Event reminders.** These are tested only against a synthetic event in
  `.nexus/calendar.json`. Clicking through to a real event waits for Hein's
  event service. An event reminder opens its month.
- **Coverage while records change.** Whether Ask's issue coverage stays
  consistent when records change during a run is not established. The
  reviewer raised this; it is not addressed.
- **R6 and R7 repairs, not re-reviewed since R7.** The R7 findings are
  repaired by Kiro's tests only; the limits that remain are in
  `docs/reviews/2026-11-27-r7-review.md`, "Limits that remain". From the
  run-6 notes, still true:
  - heading moves are followed only when a later rejection recorded them;
  - the UI does not fetch the appearance preference again after an
    event-stream reconnect, and another process's sessions see a change
    only when they next fetch it;
  - link detection does not handle HTML blocks, an unescaped `|` in a table
    cell's link, link reference definitions and the links that use them, or
    a backslash escape inside an email address or URL. R7-14 fixed the
    formatted alias, `\|`, links inside Markdown links, URLs and autolinks,
    and entities. No parser dependency was added;
  - screen readers were not tried, and the R6-13 to R6-15 changes ran in
    Edge only.
- **Wireframe features, not yet reviewed.** Kiro's own tests only, in Edge.
  Known limits:
  - Electron ran only in the existing desktop specs; screen readers and touch
    screens were not tried (native drag and drop does not work on touch);
  - a timed event longer than 24 hours can only be written by hand, and a
    timed event past midnight shows on its start day only;
  - Agent Edit's new issues still get numbered ranks, so in a column with
    hand-written ranks they can sort above those cards;
  - activity does not record edits made to `issues.json` outside Nexus;
  - the issue search finds agent changes still awaiting review, because it
    reads the file on disk (Ask is unaffected);
  - graph zoom and pan have since shipped in the Manuscript-inspired work.
    Every node remains a Tab stop and the graph also offers a list view;
  - the comments in `packages/schema/src/reminders.ts` and
    `server/src/scheduler/scheduler.ts` still say Hein's slice writes events.
- **Electron close with an unsaved draft.** The reviewer's Electron test
  timed out when closing with a draft unsaved. It is not one of the R6
  findings, and Kiro has not investigated it beyond reading the source
  (`docs/reviews/2026-11-25-run6-review.md`, "Other observations").

## Human actions pending

1. **Done (1 December, Claude Code): the live check passed** with Will's
   imported keys (`npm run live:check -- --from-profile`, exit 0). Will:
   paste your current Groq key on the Keys page if the 7 November one is
   retired, and fix or remove the keys the check reported as refused
   (NavyAI's free plan is paused; OrcaRouter says its key was reset; Reka,
   Requesty, Ollama, AINative and Hugging Face ask for credit).
2. **Will: add the reviewer's name** to
   `docs/reviews/2026-11-24-e61a3d4-corrective.md`. The review of
   `e61a3d4` is recorded without attribution.
3. **Will: decide Q5**, the judge route (PRD-091). The deadline in the PRD
   is 1 December.
4. **Register Playwright MCP in Kiro.** Kiro's policy blocks agent writes to
   `.kiro/settings/`. The exact steps and JSON are in `docs/tooling.md`.
   Then confirm that Kiro discovers the server, and run one tool call.
5. **Final rules recheck before submission** (`docs/submission-checklist.md`).
6. **Done: the licence is MIT** (`LICENSE`, DEC-032). Will: check that
   the copyright line ("William Kyaww and Hein") is how you both want to
   be named, and that GitHub shows MIT in the repository's About section.
7. **Done (`08892a6`): the unit test config is `config/vitest.config.ts`.** The deleted
   root `vitest.config.ts` stays deleted, and `npm test` runs every unit test (766 on
   3 December).
8. **Will: open decisions from R7.** The Astra relay was retired under DEC-039. Decide:
   - whether to add `unified` and `remark-parse` for link detection (R6-16;
     the shared detector now places links in the preview's own syntax
     tree, so the need is smaller);
   - (settled by R7-3: a single **Accept** now checks content) whether a
     single **Accept** should check a note change's content, as
     group decisions now do;
   - whether Kiro should investigate the Electron close with an unsaved
     draft.
9. **Will: look at a real desktop reminder.** Run `npm run desktop`, open
   Notifications and select **Send test reminder**. Check that a Windows
   notification appears, and that clicking it opens NEX-1.
10. **Will: try the ported app** once `main` has it: `Start Nexus.bat` or
    `npm run try`, in light and dark and in a narrow window. Will adopted
    the wireframe on 25 November and authorised the port on 26 November
    (DEC-034).
11. **Done in run 6:** `.kiro/steering/source-boundaries.md` now names both
    spellings of the internal-tools folder, and the visual-reference
    convention. Will: check the wording.
12. **Hein: look at run 6's appearance and the wireframe's dark theme.** He
    keeps the final identity, the calendar and agenda, and card ordering
    (DEC-028).
13. **Will: try the Windows zip** (`out/Nexus-0.1.0-win32-x64.zip`, DEC-037).
    Unzip it outside the repository and double-click `Nexus.exe`. Before
    submission, rebuild it from the final commit (`npm run package:win`,
    then `npm run package:smoke`), run it once on a clean machine or
    account without Node.js (PRD-073, R-V6), and attach it to a GitHub
    release if that is the judges' route. The installer
    (`out/installer/Nexus-Setup-0.1.0-x64.exe`, DEC-061) is built the same
    way: `npm run package:installer`, then `npm run package:installer-smoke`.

## Assumptions to check

| # | Assumption (Kiro's) | For |
| --- | --- | --- |
| 1 | A single root package with path aliases replaces npm workspaces (techstack section 1) | Will |
| 2 | The textarea remains the initial source editor. Live Markdown now offers CodeMirror 6 (DEC-040). | Will, Hein |
| 3 | The web UI takes a typed folder path, because browsers have no native picker. Electron has **Browse…** | Hein |
| 4 | The app follows the wireframe's design (DEC-034), adopted by Will without Hein's review. Hein may still revise the identity | Hein |
| 5 | Impeccable telemetry is left on globally and disabled per call. Decide whether to run `npx impeccable telemetry off` | Will |
| 6 | The E2E tests use the system Microsoft Edge (`channel: msedge`), with no Playwright browser download | Hein |
| 7 | TypeScript 7.0.2 is used only for type checking. esbuild and Vite transpile | Will |
| 8 | The browser and desktop routes share the `npm run try` workspace, so running both shows the lock message, which is intended | Will |
| 9 | For a field with an unsettled change, reminders use its `before` value only while the field still holds the proposed value. A newer manual edit stands (B5 design) | Will |
| 10 | Agent edits fire both review hooks (tool and save), so the 3-second test run happens twice | Will |
| 11 | "Overwrite with mine" after an outside edit replaces the outside text without merging. The user chooses it after comparing | Will, Hein |
| 12 | Drafts live in the tab's session storage, so they survive navigation and a reload but not closing the tab | Will, Hein |
| 13 | When a search for every word finds nothing, search falls back to any word, because questions rarely match every word | Will |
| 14 | The composer's submit button is called **Send**, so it does not clash with the Ask/Edit switch. Edit is enabled for models that have shown tool calling (run 4) | Hein |
| 15 | In the browser, provider keys are held in service memory for the session only, so a browser user re-enters the key after a restart | Will |
| 16 | Follow-up context is the last 3 answered turns, capped at 4,000 characters, sent as plain text with citation labels and no handles | Will |
| 17 | Retrieval-first mode reads at most 200 issues. Tool mode pages 50 at a time within its 8-step limit, so about 250 at most unless the model makes a targeted lookup. Beyond that, absence claims show as "Not confirmed" | Will |
| 18 | A send to a busy conversation is refused (409) rather than queued; the composer keeps the typed question for a later send | Will, Hein |
| 19 | "Not confirmed by the evidence" is a separate answer section. Its styling is a placeholder for Hein | Hein |
| 20 | Edit applies to one message. After sending, the composer returns to Ask, so a follow-up question cannot write by accident (DEC-020) | Will, Hein |
| 21 | A proposal reserves its new issues' key numbers, so a rejected agent issue leaves a gap (NEX-2 rejected, then the next issue is NEX-3). This replaces the run-4 behaviour after R4-7 (DEC-022) | Will |
| 22 | An Edit run does not ask the user to save open drafts first. The outside-change banner keeps them (DEC-020) | Will, Hein |
| 23 | Board drag and drop is native HTML, with Alt+Arrow keys and a status control for the keyboard. Touch users use the status control (DEC-019) | Hein |
| 24 | When the Edit answer arrives, the tab that sent it opens the first change by itself. Other tabs and later visits do not navigate | Will, Hein |
| 25 | Reminders default to 09:00 on an all-day date (workspace zone) and 60 minutes before a timed one. Both are set per workspace in Settings (DEC-025) | Will |
| 26 | Reminders that came due while Nexus was closed are listed once as "While you were away" and never delivered late (DEC-025) | Will |
| 27 | On a narrow screen only the newest in-app reminder shows, at the bottom. The Notifications list has them all | Hein |
| 28 | A timed due date is edited as a day in its own zone. The calendar shows it on its day in the workspace zone, and a time in a clock gap moves forward with a notice (DEC-023) | Will, Hein |
| 29 | The six palette names and values, the review bar as a raised strip in dark, and the switch in the side bar (app) or top bar (wireframe) are Kiro's choices within Will's brief (DEC-028) | Will, Hein |
| 30 | Four approved light values moved slightly so every text pair passes 4.5:1, hover included: Zinc #62626d, Review Amber #8a4f00, Brick #b8301e and the Well #f6f6f8 | Will, Hein |
| 31 | Since the UI port the Dark mode switch is in the top bar, as in the wireframe. Above 900 px the side bar is sticky; below, it is a drawer. The workspace name truncates with its full name on hover | Hein |
| 32 | Information notices are neutral and the test double's mark is a hollow Zinc square, where the wireframe used iris and Brick (the fresh design review, DEC-034) | Will, Hein |
| 33 | Home shows a date line and Due soon built from real issues, where the old Home had neither; its heading stays "What do you need?" rather than the wireframe's greeting | Will |

## Blockers and risks

- **Blocker:** none for the existing work.
- **Unblocked:** the live check passed on 1 December (Q1 closed).
- **Risk:** the R7 repairs (`3b2871b` to `2a2fac8`) and the UI port are
  verified by Kiro's tests only. The R7 review showed that Kiro's tests can
  pass while adjacent cases fail. Independent re-verification is outstanding.
- **Risk:** the free model route is unverified (Q1). A real model may call
  the tools, fill tracking entries, cite sources or propose edits less
  reliably than the test double does.
- **Risk:** the missing `vitest.config.ts` hides most unit tests from
  `npm test` until Will decides (human action 7). The review hooks now
  select the temporary config when available.
- **Risk:** the team evaluation route is still open (Q5, PRD-091).
- **Risk (accessibility):** on a phone, month-view dots are 8 px with a
  16 px tap area, under WCAG 2.2's 24 px target where two sit together.
  The calendar opens in Agenda on a phone, which has full-size entries.
- **Dates:** Kiro credit requests close on 1 December at 20:00 GMT. The
  feature freeze is on 2 December. Submission closes on 4 December at
  22:00 GMT.

## Next action

- **Codex:** the numbered implementation checklist is complete. Release
  checks remain under `docs/submission-checklist.md`. The Windows zip
  recorded on 27 November predates these features.
- **Will:**
  - Try the ported app from the main folder: `Start Nexus.bat` now
    rebuilds it with the new design. The making-of sample is in README, "A
    second sample".
  - Try the Windows zip and plan its clean-machine run (human action 13).
  - Push the new commits when you want them public (nothing since `4506eec`
    is pushed).
  - Try the run-6 walkthrough: the Dark mode switch and Settings →
    Appearance; the J7 correction with the provider double; backlinks and
    `[[` in a note (`docs/reviews/relays/2026-11-25-run6.md`, "Trying it by
    hand").
  - Try reminders (README, "Reminders"), including one in the desktop
    app.
  - Decide about `vitest.config.ts`.
  - Run `npm run live:check` with a free Groq key, and record the exit
    status and report in `docs/judge-ai-route.md` and here. Close Q1 only
    on exit 0.
- **Hein:** unavailable. His board and calendar tasks 4.1 to 4.3 are built;
  4.4, the final design, is the UI port.

### Continuation instruction for a fresh implementation session

> Read `AGENTS.md`, this file and the active spec. Continue in order from its
> task checklist. The previous Kiro runs are historical. To check the project, run:
>
> - `npm run typecheck`;
> - the unit suite: `npm test` if `vitest.config.ts` has been restored,
>   otherwise `npx vitest run --config .tmp/vitest.config.ts`;
> - `npm run test:e2e`;
> - `npm run scan:secrets`;
> - for the Windows zip, `npm run package:win` then `npm run package:smoke`
>   (9 checks).
>
> At completion of the Manuscript-inspired spec, Codex verified 609 unit
> and integration tests in 98 files and 32 development-hook tests. The
> standard Edge/Electron run passed 154 cases. All four opt-in capture cases
> then passed separately, producing 64 local screenshots. Both reports
> recorded zero failures and zero flaky cases.
> The build, typecheck and secret scan passed. A separate local TLS fixture
> also exercised the production Electron guest and authenticated tunnel;
> DNS and the final socket were mapped to a disposable local HTTPS server.
>
> If Will supplies a live-check result, record it in slice C task 5 and
> in `docs/judge-ai-route.md`. Close Q1 only on exit 0 from a real free
> provider. If Will supplies an independent report, follow "Implementation and reviews" in
> `AGENTS.md`. When a slice is authorised:
>
> 1. Write its native spec under `.kiro/specs/<slice>/`.
> 2. Follow the working loop in `AGENTS.md`.
> 3. Commit each verified milestone locally under DEC-004, and never push.
