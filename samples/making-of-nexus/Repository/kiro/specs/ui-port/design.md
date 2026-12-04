# Design: move the app to the wireframe's design

## Approach

The wireframe is the composition to match, and `DESIGN.md` its written system. The app is an
Operate surface, so the build is code-led: the wireframe's CSS and markup are the reference,
translated into the app's components and tokens, with no generated comps. Each screen keeps
its React components, queries, routes, accessible names and test ids; markup changes only
where the layout needs it.

The work runs in two phases. Phase 1 lays the foundation every screen uses: tokens, base
styles, icons, shared components, the shell, the review bar and overlays. Phase 2 restyles
the screens in four parallel streams, each owning its files. Kiro then combines, checks and
reviews.

## Isolation from the running review

Astra 6.2 is reviewing `67aeca0..2905f7a` from its own copy in `.tmp/review-r7/`. The port
is built in a detached worktree, `.tmp/ui-port`, so the main folder keeps `HEAD` at
`e82acd4` and no edits, builds or test runs. The worktree's `node_modules` is a junction to
the main folder's, used read only. Every build and test run first waits until no process of
`.tmp/review-r7` is running. When the review report is back, `main` is fast-forwarded to the
worktree's commits and the worktree is removed.

## Decisions

- **The window scrolls, not the panel.** The wireframe scrolls inside `.panel` with the body
  fixed. The app keeps window scrolling: the top bar is sticky at the top, the side bar is
  sticky below it with its own overflow, and the panel is a sheet in the page flow at least
  as tall as the viewport. The first viewport looks the same; when scrolled, the panel's top
  edge passes under the top bar. This keeps `review/reveal.ts`, the review bar's
  `--review-bar-h` reservation and the tests that scroll the window working. Pinned parts
  (the note bar, the issue properties) are sticky below the top bar.
- **Token names.** The app keeps its names (`--canvas`, `--surface`, `--line-strong`), which
  the contrast tests read. `--shell` and `--line-2` become aliases, as `--panel` already is,
  so rules taken from `wireframe.css` read the same. The wireframe's other tokens are added to
  the app's token section for every palette, with the wireframe's values: the review bar
  (`--rb-*`), status (`--st-*`), `--teal`, `--violet`, `--urgent`, `--accent-icon`,
  `--on-pend`, `--inverse`, `--on-inverse`, `--doc-ink`, `--faint`, `--line-3`,
  `--pend-wash`, `--ring-soft`, `--cite-hover`, the glow, the shadow scale (`--whisper`,
  `--rise`, `--lift`, `--composer-shadow`, `--pop`) and the identity tiles. The contrast tests
  gain the pairs the wireframe's test checks.
- **Icons.** `apps/web/src/components/Icon.tsx` draws the wireframe's 26 symbols as inline
  SVG (`aria-hidden` unless given a name), with `StatusIcon` and `PriorityIcon` for the
  status rings and priority bars. The icons are Kiro's own drawings from the wireframe.
- **Stylesheets.** `apps/web/src/styles.css` holds the tokens, base elements, the shell,
  shared components and the review bar. Each area keeps its own file (`shell/shell.css`,
  `calendar/calendar.css`, `issues/issues.css`, `graph/graph.css`), and areas without one get
  one (`ask/ask.css`, `notes/notes.css`, `pages/settings.css`), imported by their
  components. Rules for one area move out of `styles.css` into its file.
- **Classes that tests use stay**, for example `.pending-block`, `.pending-field`,
  `.save-state`, `.palette-card`, `.palette-selected`, `.link-suggest`, `.preview`,
  `.line-target`, `.heading-target`, `.day-title`, `.board-announce`, `.note-main`,
  `.pending-change`, `.theme-switch-label`, `li.day[data-date]`, `ol.transcript` and every
  `data-testid`. New classes follow the wireframe's names where a rule is taken from it.
- **Landmarks stay as they are:** the "Sections" navigation (with the workspace control
  inside it), "Recent notes", "Projects", `main#main`, the skip link and "Changes awaiting
  review". The top bar is a `header` (banner).
- **The glow** is the one authored animation (`DESIGN.md`, "The One Glow Rule"), applied
  where the app already flashes a change's target (`.flash`).
- **Breakpoints** follow the wireframe: 1180, 900 and 640 px. The older 760 px breakpoints
  move to these.

## Phase 1 (task 1): the foundation

Files: `apps/web/src/styles.css`, `apps/web/src/App.tsx`, `apps/web/src/shell/**`,
`apps/web/src/components/Icon.tsx` (new), `apps/web/src/theme/ThemeSwitch.tsx`,
`apps/web/src/review/ReviewBar.tsx`, `apps/web/src/notifications/Toasts.tsx`,
`apps/web/src/components/ErrorNote.tsx`, `apps/web/src/pages/PlaceholderPage.tsx`, the
launch screen in `App.tsx`, and the contrast tests in `tests/e2e/appearance.spec.ts`.

- Tokens and aliases, base elements (type scale, links, focus, `kbd`, `code`, selection,
  scrollbars), and the shared components as classes: `.btn`, `.btn-primary`, `.icon-btn`,
  `.seg`, `.chip`, `.badge`, `.row`, `.rows-boxed`, `.mini`, `.pending-tag`, `.count`, `.due`,
  `.card` and form fields. The plain `button` and `input` defaults become the wireframe's
  controls, so screens that do not yet use the classes already look right.
- The shell: top bar (menu button below 900 px, brand, search trigger, Dark mode switch,
  New), side bar (workspace switcher, sections with icons, Projects, Recent notes, Settings
  at the bottom), the panel, the drawer and scrim, the no-workspace marking.
- The review bar, the toasts, the command palette and the menus in the new style.

## Phase 2 (tasks 2 to 5): the screens

| Stream | Screens and files |
| --- | --- |
| E | Home, a conversation, the Ask components (`apps/web/src/ask/**`), Settings and its appearance and provider sections (`apps/web/src/theme/AppearanceSettings.tsx`), Workspace, Projects |
| F | Notes (`NotesPage.tsx`, `apps/web/src/notes/**`, `components/MarkdownPreview.tsx`, `components/NoteSearch.tsx`) and Graph (`GraphPage.tsx`, `apps/web/src/graph/**`) |
| G | The board and backlog (`BoardPage.tsx`), an issue (`IssuePage.tsx`), `apps/web/src/issues/**` |
| H | Calendar (`CalendarPage.tsx`, `apps/web/src/calendar/**`) and Notifications (`NotificationsPage.tsx`) |

Phase 2 streams do not edit `styles.css`, `App.tsx` or another stream's files. A missing
shared piece is reported, and Kiro adds it.

## Testing and evidence

- After each phase: typecheck, the unit suite, the full Edge and Electron suite and the
  secret scan, in the worktree, after the wait for the reviewer.
- Screenshots of every screen in light and dark at 1360 and 390 px, taken by a scratch
  Playwright script and looked at; `impeccable detect` on the changed files.
- A fresh review (a sub-agent with no history) against the wireframe, `DESIGN.md` and the
  craft floor, with the screenshots; material findings fixed once.
- `DESIGN.md` updated to say the app is built to this system.
