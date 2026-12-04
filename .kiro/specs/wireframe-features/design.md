# Design: the features the wireframe shows

## Approach

Each feature is built as a service capability with a typed contract, plus a plain,
accessible UI in the current app. The UI port later restyles these components; it should
not need to change what they do or the contracts below. Accessible names used in tests are
part of the contract, so the port keeps them.

The work runs as four streams with separate files (tasks 2 to 5). Shared files are changed
once, before the streams start (task 1), so no two streams edit the same file.

## Shared seams (task 1)

- `packages/schema/src/index.ts`:
  - `Issue.assignee`: `string (1 to 80) | null`, optional. Absent and `null` both mean
    unassigned. `IssuePatch` and `CreateIssueRequest` take it trimmed.
  - `NoteView.modifiedAt`: the file's modification time (UTC ISO).
  - `WorkspaceView.suggestedSamplePath`: a free path for "Try the sample", or `null`.
  - Re-exports of new modules, each owned by one stream: `search.ts`, `graph.ts` (C, D),
    `calendar.ts` (A), `board.ts` and `activity.ts` (B).
- `server/src/workspace/service.ts`:
  - `readNote` sets `modifiedAt`; `listNoteTimes()` returns every note's path and
    modification time.
  - `readDataFile` and two writers for `calendar.json` and `activity.json`:
    `writeDataFileUnlocked(name, bytes)` (the caller holds `exclusive`) and
    `updateDataFile(name, fn)` (read, transform and write under `exclusive`). Both write
    atomically and emit `file.changed`.
- `server/src/app.ts`: `GET /workspace` adds `suggestedSamplePath`:
  `<home>\Documents\Nexus sample`, or the first of `… 2` to `… 20` that does not exist.
- `server/src/plugins.ts` registers three new route plugins: `calendarRoutes` (A),
  `issueExtrasRoutes` (B) and `graphRoutes` (D).
- `apps/web/src/App.tsx`: a Graph section link and route (stream D's page), and live-update
  invalidation of the new query keys:

  | Event | Also invalidates |
  | --- | --- |
  | `file.changed` under `.nexus/` | `events`, `upcoming`, `activity`, `people`, `graph`, `search-all` |
  | `file.changed` of a note | `recent-notes`, `graph`, `search-all` |

## Contracts

All routes are under `/api/v1` and need the session, as every other route does.

| Route | Returns | Stream |
| --- | --- | --- |
| `GET /notes/recent?limit=5` | `{ notes: [{ path, title, modifiedAt }] }`, newest first. `title` is the first level-one heading, otherwise the file name without `.md` | C |
| `GET /search/all?q=&limit=8` | `{ notes: SearchResult[], issues: IssueSearchResult[] }`. `IssueSearchResult` is `{ key, title, status, projectKey, snippet }` | C |
| `GET /calendar/events?from=YYYY-MM-DD&to=YYYY-MM-DD` | `{ events: EventView[], problems: ReminderProblem[], writable: boolean }`. Without dates, every event. As built: first planned as `GET /events`, which is already the live event stream (DEC-033) | A |
| `GET /events/:id` | `EventView`, or 404 | A |
| `POST /events` | 201 `EventView` | A |
| `PATCH /events/:id` | `EventView`. Body `{ baseRevision, patch }`; a stale revision is 409 `REVISION_MISMATCH` with `{ current }` | A |
| `DELETE /events/:id?baseRevision=n` | `{ ok: true }`, or 409 as above | A |
| `GET /reminders/upcoming?days=7` | `{ upcoming: [{ kind, targetId, targetKey, title, detail, at, pendingChange }] }`, soonest first | A |
| `POST /issues/:key/move` | `IssueView`. Body `{ baseRevision, status, above: key or null, below: key or null }`: the cards the issue lands between in the target column | B |
| `GET /issues/:key/activity` | `{ entries: ActivityEntry[] }`, newest first | B |
| `GET /people` | `{ names: string[] }`: the distinct assignees, sorted | B |
| `GET /graph` | `{ nodes: GraphNode[], edges: GraphEdge[] }` | D |

`EventView` is a stored event plus `{ revision }` (0 for a row that has none yet).
`GraphNode` is `{ id, kind: "note" or "issue", label, path or key, status? }`, with ids
`note:<path>` and `issue:<key>`. `GraphEdge` is `{ from, to, kind: "wikilink", "mention" or
"note-link" }`.

**Query keys** in the UI: `["events"]`, `["upcoming"]`, `["activity", key]`, `["people"]`,
`["recent-notes"]`, `["graph"]`, `["search-all", q]`.

**URL contracts** between streams:

| URL | Opens | Owner |
| --- | --- | --- |
| `/notes?new=note` | Notes, with the new-note form focused | C |
| `/projects/<key>?new=issue` | The board, with the create form focused | B |
| `/calendar?new=event` | The calendar, with the new-event form open | A |
| `/calendar?month=YYYY-MM&event=<id>` | That month, with the event shown and focused | A |
| `/calendar?view=agenda` | The agenda | A |
| `/graph?focus=<node id>` | The graph with that node selected | D |

## Stream A: calendar events, agenda and reminders

- **Storage.** `calendar.json` keeps its documented shape. Rows written by Nexus add
  `notePath` (optional), `createdAt`, `updatedAt` and `revision`. The reminder reader
  (`CalendarEvent` in `reminders.ts`) already ignores fields it does not know.
- **Writes** go through `updateDataFile("calendar.json", …)`. Before a write the store
  parses every row strictly. If any row is invalid or repeats an id, the write is refused
  with `INVALID_DATA` and the problems, and the calendar shows them (Requirement 4.4). A
  missing file is created on the first write.
- **Times.** An all-day event has `start: { date }` and an optional `end: { date }`, the last
  day, inclusive. A timed event has `start: { dateTime, timeZone }` and an optional `end` in
  the same shape. Days are placed in the workspace zone with the existing helpers in
  `server/src/scheduler/reminders.ts` and `apps/web/src/calendar/month.ts`.
- **UI.** `apps/web/src/calendar/`: an event form (dialog), event entries on the month grid,
  an agenda list and a Month or Agenda switch (`aria-pressed`). Accessible names: the form
  "New event" or "Edit event", fields "Title", "All day", "Date", "Start", "End",
  "Linked note", "Remind me"; buttons "Save event", "Delete event".
- **Reminders.** The scheduler already reads `calendar.json` on every tick. Event reminders
  open `/calendar?month=YYYY-MM&event=<id>`. `GET /reminders/upcoming` uses the same
  `occurrences()` as delivery, from accepted values, over the next N days, minus occurrences
  already delivered.
- **Notifications.** A "Scheduled" region lists the upcoming reminders.

## Stream B: board, assignee and activity

- **Ranks.** A rank is a string over `0-9A-Za-z`, compared by code unit, which matches that
  alphabet's ASCII order. `rankBetween(a, b)` returns a string strictly between `a` and `b`
  (either may be absent), never ending in `0`, so another rank always fits between two.
  Existing zero-padded numeric ranks are valid ranks and keep their order. Property tests
  (fast-check) check ordering and that repeated insertion always fits.
- **Move.** `POST /issues/:key/move` takes the neighbours in the target column, computes the
  rank and writes only that issue's `rank` and `status`, refusing a stale `baseRevision`.
  The board orders each column by rank. Alt+Up and Alt+Down move a card within its column;
  Alt+Left and Alt+Right keep moving it between columns, now to the column's end. Dragging
  drops between the cards under the pointer. Each move is announced.
- **Add in a column.** Each column's "Add an issue to <column>" opens the board's Add issue
  popup with that status chosen (DEC-139); the issue is ranked after the column's last card.
- **Assignee.** The issue page has an "Assignee" text field with a list of suggestions from
  `GET /people`; clearing it unassigns. Cards and the backlog show an initial on a colour
  chosen by a hash of the name from a fixed set of six that each pass 4.5:1 with white text.
  Agent Edit has no assignee field (unchanged).
- **Activity.** `.nexus/activity.json` is
  `{ schemaVersion: 1, entries: ActivityEntry[] }`, oldest first, capped at the newest 5,000.
  An entry is `{ id, at, issueId, issueKey, actor: { kind: "you" }, action, field?, from?,
  to? }` with `action` one of `created`, `changed`, `linked`, `unlinked` and `moved`.
  `createIssue`, `updateIssue` and `move` append an entry after their own write, inside the
  same `exclusive`, through `writeDataFileUnlocked`. A failure there is logged and the edit
  still succeeds. Agent entries are not stored: the activity route reads the review
  journal's changes for the issue (`target.recordId` or the created record) and turns their
  history into entries with `actor: { kind: "agent" or "demo", label }`. The review engine
  is not changed. An issue with no stored `created` entry and no agent creation gets one
  from its `createdAt` (Requirement 11.4). Only the manual routes record "you": if the
  review engine writes issues through `createIssue` or `updateIssue`, those calls must not
  record an entry.
- **UI files:** `BoardPage.tsx`, `IssuePage.tsx` and `apps/web/src/issues/`.

## Stream C: shell, search and recent notes

- **No workspace.** The section links that need a workspace render as links with
  `aria-disabled="true"` and a visible and spoken "Open a workspace first". Activating one
  navigates to `/workspace` and focuses its first field. The redirect for direct URLs stays.
  Settings renders its appearance and provider sections without a workspace, and says "No
  workspace is open" for the rest.
- **Search.** An issue index (MiniSearch, the same options as the note index) is rebuilt from
  `listIssues()` when `.nexus/issues.json` changes. `/search/all` queries both indexes and
  returns two ranked groups. `/search` and Ask's `search_notes` keep using the note index
  only.
- **Command palette.** `apps/web/src/shell/CommandPalette.tsx`: a modal `<dialog>` named
  "Search notes, issues and pages", with an input (`role="combobox"`,
  `aria-controls`, `aria-activedescendant`) and a `listbox` of options grouped as Pages,
  Issues and Notes. A shell button "Search" (`aria-keyshortcuts="Control+K"`) opens it, and
  so do Ctrl+K and Cmd+K from anywhere. Focus returns to the element that had it.
- **Recent notes, projects and the workspace switcher** are separate `nav` landmarks
  ("Recent notes", "Projects") next to "Sections", so that no new link is inside "Sections"
  (several tests look up its links by partial name). The workspace control becomes a menu
  button "Workspace: <name>" listing recent workspaces and "Open another folder…".
- **New menu.** A menu button "New" with the items New note, New issue (the first project,
  or Projects when there is none) and New event, which open the URLs above.
- **Note times.** The note toolbar shows "Saved · edited <relative time>", with a `<time>`
  element carrying the exact time.
- **UI files:** `App.tsx`, `apps/web/src/shell/`, `NotesPage.tsx`, `WorkspacePage.tsx`,
  `SettingsPage.tsx` and `server/src/notes/`.

## Stream D: the graph

- **Service.** `server/src/graph/` builds the graph from `listNotes()`, each note's
  `linksIn` resolved with `resolveNoteTarget`, issue keys mentioned outside code (the
  preview's pattern, limited to keys that exist), and each issue's `noteLinks`. Duplicate
  edges are merged. An ambiguous wikilink adds no edge. The result is cached by the notes'
  revisions, read on every request, and the issues file's hash (R7-13). Mentions use the
  shared rule (`mentionsIn`, R7-14).
- **Layout.** In the browser, a deterministic force-directed layout: positions seeded from a
  hash of each node id, a fixed number of iterations, and a grid for repulsion so that 500
  nodes stay fast. No dependency.
- **Page.** `apps/web/src/pages/GraphPage.tsx`: an SVG in which each node is a link with an
  accessible name ("Note: <title>, 3 links"), notes drawn as circles and issues as rounded
  squares, a side panel (`aria-live="polite"`) for the selected node with "Open note" or
  "Open issue", filter switches "Issues" and "Unlinked notes", and a "Show as list" view.
  Arrow keys move between connected nodes.

## Testing

Each stream adds unit tests next to its code and one Edge spec:
`tests/e2e/wf-calendar.spec.ts` (A), `wf-board.spec.ts` (B), `wf-shell.spec.ts` (C) and
`wf-graph.spec.ts` (D). Every spec creates its data from fictional text in a temporary copy
of the sample, and checks the files on disk where data is written. New tests are seen to fail
before the code that makes them pass, where the code changes existing behaviour. The full
suites run at the end (task 6).

## Out of scope

- The wireframe's visual design: the next slice, the UI port.
- Agent access to events, assignees, ranks or activity.
- Recurring events, invitations and time-zone conversion of all-day events.
- Changing the sample workspace.
