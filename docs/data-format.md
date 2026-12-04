# Nexus workspace data format (schema version 1)

A Nexus workspace is an ordinary folder. Everything in it can be read
without Nexus. The authoritative schemas are the Zod definitions in
`packages/schema/src/index.ts`.

```
<workspace>/
  **/*.md                 your notes (plain Markdown, never annotated by Nexus)
  .nexus/
    workspace.json        identity and time zone
    projects.json         projects
    issues.json           issues (tasks)
    calendar.json         calendar events
    reminders.json        reminder settings
    activity.json         manual issue changes (a log, not a source of truth)
    timetable.json        the weekly timetable, its terms and block types (DEC-049, DEC-144)
    sample.json           what the sample data added, while it is here (DEC-145)
    conversations/        Ask, Edit and Chat conversations
    trash/                notes in Recently deleted (30 days)
    archive/              archived notes (until restored)
    *.json.bak            previous good copy, written before each change
    state/                reminder state and any in-flight manual note relocation
    reviews/<runId>.json  change-review journal (B5)
    lock                  single-writer lock while Nexus has the workspace open
```

## General rules

A manual merge writes its plan under `.nexus/state/merge-note.json` before
changing files. The service checks the confirmed source and destination
revisions, referring note contents and structured records. It snapshots each
note it changes, rewrites the planned links and moves the original source to
trash last. A retry or restart recognises already-written bytes and the
reserved trash ID. A conflicting outside edit causes recovery to preserve
the divergent file and reverse only previously attempted writes that still
match their planned results. A small receipt replaces the finished journal.
Transactions are limited to 16 MiB of journalled before/after file data.

Manual note saves and restores capture the bytes they replace under
`.nexus/history/<path-hash>.json`. History belongs to a workspace-relative
path. The service checks the content hash before restoring. Each history file
retains the newest 30 distinct revisions within a total of 16 MiB of decoded
payload, with no time-based expiry. When a single original exceeds the cap,
the operation reports the limit and preserves the original on disk. Snapshots
are written before replacement, so a failed save can leave a snapshot of the
still-current file. Agent edits keep their existing per-change review journal.

Attachments remain ordinary non-Markdown files in the workspace. The Files
API lists visible entries on request and reads a regular file through an
authenticated handle bound to the current workspace. The viewer rejects
hidden paths, dependencies, linked targets and non-regular files. Text
previews are capped at 1 MiB before decoding as UTF-8. A separate explicit
download returns the original bytes. The note-writing, search and Ask paths
continue to operate on Markdown notes.

Renaming a note checks the submitted revision and the recorded references to
both names. On a filesystem supporting hard links, Nexus exclusively creates
the new name before removing the old one. While a move is in flight,
`.nexus/state/relocating-note.json` records the two paths and base revision.
On restart, if both names still refer to the same ordinary file, Nexus keeps
the original name. Independently changed files are preserved. A case-only
rename of the same Windows directory entry uses the native rename operation.

Renaming or moving a folder (DEC-140, `POST /folders/move` with
`{ workspaceId, path, parent, name }`) checks every note in it as a note's
rename is checked, all at once, then moves the folder in one native rename.
A link check follows the moved notes: only a link that would lead to another
note, or to none, refuses the move.

Moving a note to trash writes `.nexus/trash/<id>.json` with its original
relative path, deletion time and byte revision, then moves the Markdown file
to `<id>.md` in the same private directory. The ordinary note index, graph and
Ask exclude this directory. Restore checks the payload revision, recreates
the original filename exclusively and reconciles interrupted restores when
the trash is next read. The trash is shown as "Recently deleted": an entry is
removed for good 30 days after its deletion time, when the trash is next read,
and `POST /trash/purge` with `{ workspaceId, id }` removes one at once
(DEC-056).

Deleting a folder (DEC-140, `POST /folders/trash` with `{ workspaceId, path }`)
writes one trash entry for each note in it, as above, then removes the empty
folders. A folder holding anything but notes is refused. Restoring a note
makes its folders again when they are gone.

Archiving a note (DEC-056) uses the same record format in `.nexus/archive/`,
with `arch_` IDs: `POST /archive` takes `{ workspaceId, path, revision }`,
`GET /archive` lists entries and `POST /archive/restore` takes
`{ workspaceId, id }`. Archived notes have no expiry. Both moves are refused
while a change to the note awaits review.

- **IDs** are a type prefix plus a ULID, for example
  `iss_01KAR5Y3S2M8Q4K7Y2C9X5V6B3`. An ID is never reused. Issue keys such
  as `NEX-1` are stable and readable by people.
- **Timestamps** are UTC ISO 8601 strings.
- **Serialisation** is deterministic. Keys appear in schema order, with
  two-space indentation and a trailing LF, so the same data always gives the
  same bytes and the same hash.
- **Revisions:**
  - Each record has an integer `revision` that increases on every write.
  - A note's revision is `sha256:<hex>` of its exact bytes.
  - An edit must supply the revision it started from. If that revision is
    out of date, Nexus writes nothing and reports a conflict.
- **Writes** are atomic. Nexus writes a hidden temporary file in the same
  folder, flushes it to disk and renames it over the target.
- **External edits to JSON:** if a `.nexus/*.json` file changed on disk
  since Nexus last read it, Nexus reloads it and refuses the pending write.
  Nexus never overwrites newer data that it has not read.
- **Validation failure:** an invalid or unparseable file is reported by name
  and never overwritten. A file whose `schemaVersion` is newer than Nexus
  supports is also refused.

## `workspace.json`

```json
{ "schemaVersion": 1, "workspaceId": "wsp_…", "name": "Kickoff sample (fictional)",
  "timeZone": "Europe/London", "createdAt": "2026-11-24T09:00:00.000Z" }
```

## `projects.json`

```json
{ "schemaVersion": 1, "projects": [
  { "id": "prj_…", "key": "NEX", "name": "Nexus hackathon", "nextIssueNumber": 2,
    "createdAt": "…", "updatedAt": "…", "revision": 1 } ] }
```

`key` is 2 to 10 capital letters or digits and starts with a letter. The
next issue number is the larger of `nextIssueNumber` and one more than the
highest number already used. A crash between writing `issues.json` and
writing `projects.json` therefore cannot cause a key to be reused.
`PATCH /projects/:id` takes `{ name, baseName }` and changes the display
name. Project ID, key and sequence are stable. A competing rename is a
conflict. An intervening issue creation does not invalidate the rename.

- **Archive (DEC-052).** A project may carry `archivedAt` (UTC ISO). While it does, the board is
  archived: out of the side bar, the board switcher, Home and the choice of board for a new issue,
  with its issues kept. `POST /projects/:id/archive` takes `{ archived, baseRevision }`. Restoring
  removes the field. A stale revision is a conflict.
- **Delete (DEC-052).** `POST /projects/:id/delete` takes `{ baseRevision, confirmKey }`, where
  `confirmKey` must be the project's key. It is refused while any change on the project's issues
  awaits review.
  - It removes the project's issues from `issues.json` first, then the project from
    `projects.json`, so a crash between the two leaves an empty board, never orphaned issues.
  - Activity entries, calendar links and note mentions of the deleted issues stay as written
    (links show as unavailable).

### Deleting an issue (DEC-056)

`POST /issues/:key/delete` takes `{ baseRevision }` and removes the issue from `issues.json`. It is
refused while a change to the issue awaits review, and a stale revision is a conflict. The key is
never reused: the project's counter has already passed it. Activity entries and note mentions stay
as written. `POST /issues` also accepts `labels` and `checklist`, as a patch does.
  - A later project may reuse the key.

## `issues.json`

```json
{ "schemaVersion": 1, "issues": [
  { "id": "iss_…", "key": "NEX-1", "projectId": "prj_…", "title": "Build calendar view",
    "description": "Markdown text", "status": "in_progress", "priority": "high",
    "due": { "date": "2026-12-05" }, "rank": "00000001",
    "noteLinks": [{ "notePath": "meetings/2026-11-24 kickoff.md", "headingSlug": "actions", "headingText": "Actions" }],
    "createdAt": "…", "updatedAt": "…", "revision": 1 } ] }
```

| Field | Values |
| --- | --- |
| `status` | `todo`, `in_progress`, `done` |
| `priority` | `low`, `medium`, `high`, `urgent` |
| `assignee` | Optional. A person's name, 1 to 80 characters (trimmed), or `null`. Absent and `null` both mean unassigned. Nexus writes it only when someone sets or clears it, and opening a workspace never adds it. Agent Edit cannot change it |
| `due` | `null`; `{ "date": "YYYY-MM-DD" }` for an all-day date, read in the workspace time zone; or `{ "dateTime": "<UTC ISO>", "timeZone": "<IANA>" }` |
| `rank` | Orders issues within a board column, described below |
| `labels` | Optional list of up to 12 distinct labels, case-insensitive, each 1 to 32 characters |
| `checklist` | Optional ordered list of up to 50 entries, each with a unique UUID `id`, a 1 to 200 character `text` and a boolean `done` |

Missing labels and checklist fields are treated as empty. Both are manual
issue fields and use `PATCH /issues/:key` with their base values. Saves
detect a competing edit to the same list. Checklist activity records that it
changed without retaining the checklist text in the activity log.

### Ranks

- A rank is a string of `0-9`, `A-Z` and `a-z`, compared by code unit (digits, then capitals,
  then small letters, not by locale). Ties are broken by `id`.
- A new issue keeps the zero-padded number (`00000002`) when that sorts last in its column;
  otherwise it gets a rank after the column's last card.
- A move gives only the moved issue a rank between its new neighbours. Ranks Nexus makes
  never end in `0`, so another always fits and nothing is renumbered.
- Zero-padded numbers from older workspaces are valid ranks and keep their order. A rank
  with other characters still sorts by code unit, but Nexus does not place cards using it.
  A new issue that an Edit proposes gets its rank by the same rule as one made by hand.
- Every rank Nexus gives is unique in the project: never another issue's rank, nor the start
  of one, nor all digits up to eight long (R7-10). When the cards a move asks for are side by
  side but no rank fits between them (only with ranks written outside Nexus, such as `A` and
  `A0`, or equal ones), the card goes to the nearest place with room, the move's `landed`
  has `noRoom: true`, and the board says so.
| `noteLinks` | Links from the issue to notes, described below |

### Note links (DEC-006)

Each entry in `noteLinks` stores three values, and Nexus writes nothing into
the note itself:

| Field | Meaning |
| --- | --- |
| `notePath` | The note's path relative to the workspace, with forward slashes |
| `headingSlug` | GitHub-style slug of the heading, or `null` to link the whole note |
| `headingText` | The heading's plain text, or `null` |

Nexus resolves a link in this order:

1. The exact slug.
2. Otherwise, a heading with the same text, if exactly one exists.
3. Otherwise, the note opens with a "heading not found" message.

Slugs come from ATX headings (`#` to `######`) outside fenced code blocks.
When a heading text repeats, the copies get de-duplicated slugs such as
`actions` and `actions-1`. Setext headings (text underlined with `===` or
`---`) are not yet recognised.

## Notes

- A note is any `.md` file under the workspace, except those in folders or
  files whose names start with a dot.
- Nexus saves the exact text from the editor. One exception: if a file uses
  CRLF line endings and the editor sends LF only, Nexus keeps CRLF, because
  browser text areas normalise line endings.
- `[[Note]]`, `[[Note#Heading]]` and `[[Note|alias]]` (or `[[Note\|alias]]` in a table
  cell) resolve by file name, case-insensitively, preferring the shallowest path. A known
  issue key such as `NEX-1` in text renders as a link to that issue. A key inside a link,
  URL, autolink, email address or code is not a mention (R7-14).
- Two folder conventions (nexus-refresh); both hold ordinary notes:
  - `templates/`: each note there can start a new note. `{{title}}`, `{{date}}`
    (YYYY-MM-DD), `{{time}}` (HH:mm) and `{{weekday}}` are filled in the workspace zone, and
    other `{{…}}` text is kept as written. A template without a `# ` heading gets the title as one.
  - `journal/YYYY-MM-DD.md`: today's note, created on first use from `templates/daily.md` if
    that exists, otherwise from a short plan.
- Properties (front matter, nexus-refresh D5): a note may start with a `---` line, YAML lines and
  a closing `---` or `...` line within 200 lines. It counts only when its lines look like YAML
  (at least one `key:` line; otherwise list items, indented lines or comments), so a note that
  starts with a horizontal rule is unaffected. These lines are never headings, titles or links
  to sections.
  - Nexus edits `key: value`, quoted values and lists (`[a, b]` or `- item` lines). Saving a
    change rewrites the block in that shape: lists as `- item` lines, and values quoted only
    when YAML would read them differently.
  - Comments, maps, block scalars, anchors, tags and repeated keys are shown as written and
    are not edited; change them in Markdown.

## Drafts and saving (actual behaviour)

- **Drafts are not workspace data.** Unsaved text lives in the browser tab,
  in its session storage, keyed by workspace ID and note path. It survives
  page navigation, Back, automatic review jumps and a reload of that tab. It
  is lost when the tab or desktop window is closed, and Nexus warns before
  that happens.
- **The editing base.** A draft records the note revision at the moment
  the first character was typed. A save sends that base. If the file has
  changed since, the save writes nothing. Nexus then shows the actual disk
  text next to the draft, and the user chooses "Load latest" or
  "Overwrite with mine".
- **In-flight saves.** When a save succeeds, only the exact text that was
  submitted is cleared. Text typed while the save was in flight stays as a
  draft, now based on the saved revision, and the status reads "Unsaved
  changes" rather than "Saved".
- **Outside edits while a draft is open** keep the draft and say so.
  "Compare and choose" shows both texts before anything is written.
- **Outside deletion while a draft is open** keeps the draft and offers
  "Recreate with my text".

## Reminders (B4)

Schemas: `packages/schema/src/reminders.ts`. Spec: `.kiro/specs/reminders/`.

### `reminders.json` (user data)

```json
{ "schemaVersion": 1, "enabled": true, "allDayTime": "09:00", "timedOffsetMinutes": 60, "nativeNotifications": true }
```

- Created when reminder settings are first saved. Without it, the defaults
  shown apply.
- `allDayTime` is the local time, in the workspace zone, at which an all-day
  due date reminds.
- `timedOffsetMinutes` is how long before a timed due date, or a timed event
  start, the reminder fires.
- `nativeNotifications` is used by the desktop app only.

### `calendar.json` (events)

```json
{ "schemaVersion": 1, "events": [
  { "id": "evt_…", "title": "Demo rehearsal",
    "start": { "dateTime": "2026-12-02T15:00:00.000Z", "timeZone": "Europe/London" },
    "end": { "dateTime": "2026-12-02T16:00:00.000Z", "timeZone": "Europe/London" },
    "reminder": true, "notePath": "meetings/2026-11-24 kickoff.md",
    "createdAt": "…", "updatedAt": "…", "revision": 1 } ] }
```

- Nexus creates, edits and deletes events from the calendar (wireframe features run,
  DEC-033). Reminders read the same file.
- `start` is all-day `{ "date": "YYYY-MM-DD" }` or timed
  `{ "dateTime": "<UTC ISO>", "timeZone": "<IANA>" }`. `end` is absent, `null`, or the same
  shape as `start`. For an all-day event it is the last day, inclusive; for a timed event it
  is an instant after the start. Zones must be IANA zones the runtime recognises (R5-4).
- An all-day event is shown on each day from its start to its end. Month and Agenda place
  timed events on their start day. Day and Week show the timed interval across every day it
  occupies. The form reads and writes times in the event's own zone (DEC-023). The agenda
  lists an all-day event on each day it covers from
  today, for up to 366 days from the first day it lists it, and marks the later days
  "Continues, day N of M" (R7-15).
- `notePath` (optional) links a note by its path. The note must exist when the link is saved.
- `category` (optional) is `meeting`, `focus`, `milestone` or `other`. `location` and
  `description` are optional plain text of up to 200 and 4,000 characters.
- `projectId` and `issueId` are optional stable references to records in the same workspace.
  Scheduling a work block from an issue sets both links. The issue's `due` field is independent.
- `repeatCount` (optional) is a total of 2 to 52 weekly occurrences including the original.
  One row stores the series. Each instance after the first has a read-only identifier of the
  form `<id>.<week offset>`, used by the ranged calendar API and reminders. Edit and delete
  operate on the root ID and apply to the whole series. The timed series keeps the event's local
  wall time across changes of offset, using the shared clock-gap rule.
- Each optional metadata field can be removed with `null` in a patch. Older rows open without
  adding metadata.
- `reminder: false` turns off that event's reminder; when it is absent, the reminder is on.
- Nexus writes `createdAt`, `updatedAt` and `revision`, with keys in the order shown. A
  hand-written row without `revision` counts as revision 0 and gets 1 on its first change in
  Nexus. An edit or delete sends the revision it started from; a stale one is refused (409
  `REVISION_MISMATCH`, with the current event).
- Nexus writes only the row it creates or changes, with keys in that order. Every other row
  is written back exactly as it was read, and a changed row keeps the values of the fields
  the change does not name, so a hand-written title with spaces around it keeps them (R7-7).
- An edit sends only the fields it changes, each with its value when the edit began
  (`baseValues`). A field whose stored value is neither that base nor the new value is
  refused in the same way, with `conflictingFields`, even when the revision is unchanged,
  because a text editor can change a row without changing its revision (R7-6, R7-7).
- Event `id`s are unique in the file (R5-6).
- **Before any write**, Nexus checks every row: only the fields above, valid values, an end
  that matches and follows the start, and unique IDs. If any row fails, or the file is not
  valid JSON, is empty or comes from a newer Nexus, Nexus writes nothing and the calendar
  lists the problems. It still shows every row that reminders can read.
- Reminders still read rows one at a time: a row that is not valid, or that repeats an `id`,
  is skipped and listed under "Some items have no reminder" in Notifications, with its file
  and record. Other reminders are not affected. An empty file is reported in the same way.
  A date must be a real day: a hand-written 31 February is refused by the calendar and by
  reminders alike, which skip the row and name it.
- A missing file means there are no events; the first event creates it. Edits made outside
  Nexus are picked up within about a second, without a restart.

### `activity.json` (a log, not a source of truth)

```json
{ "schemaVersion": 1, "entries": [
  { "id": "act_…", "at": "…", "issueId": "iss_…", "issueKey": "NEX-1", "actor": { "kind": "you" },
    "action": "changed", "field": "due", "from": { "date": "2026-12-05" }, "to": { "date": "2026-12-08" } } ] }
```

- Manual issue changes are recorded when they are saved: `created`; `changed`, one entry per
  field that changed, with `from` and `to`; `linked` and `unlinked`, with the `noteLinks`
  entry; and `moved`, with the status from and to.
- A description change has no `from` or `to`. It has `diff`,
  `{ "removed": [...], "added": [...], "truncated": false }`: the lines the edit removed and
  added, in order, without the lines both texts share. Each side holds at most 20 lines and
  1,000 characters; a line cut short ends in "…", and `truncated` is `true` when more
  changed than is kept. Entries saved before R7-17 have no `diff` and are still read. An
  agent's description change shows the same `diff` on the issue's Activity, computed from
  its journal entry.
- Entries are oldest first, keeping the newest 5,000 across all issues.
- Agent and demo changes are not stored here. An issue's Activity reads them from `reviews/`,
  with their review outcome. An issue with no recorded creation shows its `createdAt`.
- Deleting the file loses no workspace data. A file that cannot be read or is not valid is
  left as it is, and no entries are added until it is fixed; the issue's Activity and the
  service log say so, and the edit still saves. A failed write of the log never fails or
  undoes the edit. Edits made to `issues.json` outside Nexus are not recorded, and the file is
  not watched for outside edits.
- The scheduler reads it again on every tick, at least every 30 seconds.

### `state/deliveries.json` (service state, not user data)

One record per reminder occurrence, shared by every surface (DEC-009):

```json
{ "schemaVersion": 1, "seenUpTo": "2026-12-05T09:00:30.000Z", "deliveries": [
  { "id": "dlv_…", "key": "issue:iss_…:allday-0900:2026-12-05T09:00:00.000Z", "kind": "issue",
    "targetId": "iss_…", "targetKey": "NEX-1", "title": "Build calendar view", "detail": "Due today",
    "workspaceId": "wsp_…", "rule": "allday-0900", "scheduledAt": "2026-12-05T09:00:00.000Z",
    "status": "delivered", "deliveredAt": "2026-12-05T09:00:30.000Z", "batch": null }
] }
```

- `key` is the target, the rule and the scheduled instant. A key that is
  already in the log is never delivered again.
- `status`:
  - `delivering` is written before a reminder is shown;
  - `delivered` is written after;
  - `missed` means it came due while Nexus was closed, or a crash left it at
    `delivering`, or a tick was interrupted while showing it and the log was then lost
    (R7-8).
- The Scheduled list (`GET /reminders/upcoming`) uses the delivery rule, so it lists only
  what a tick will deliver. A reminder still to come on the clock but at or before
  `prunedUpTo` is neither listed nor delivered, and Notifications names it under "Some
  items have no reminder" with this file (R7-9).
- `batch` names the start-up that recorded a missed reminder. "While you were
  away" shows only the current start-up's batch.
- `seenUpTo` drives the unseen count on the rail.
- Old entries are pruned beyond the newest 500, but only once they are more
  than 60 days past. `prunedUpTo` (since run 6) is the latest scheduled
  instant pruned: nothing at or before it is delivered or recorded again,
  even if the clock is set back (R5-6).
- If the file is missing when Nexus opens a workspace whose `scheduler.json`
  shows it has run before, Nexus writes a new log at once whose `prunedUpTo`
  is the latest time it had reached (`passedUpTo`). Nothing at or before
  that is delivered or listed again, even if the clock is set back (R6-8).
- With no `scheduler.json` either, it is a first use.
- Only a missing file means first use. An empty file, a file that is not
  valid JSON or not in this format, or one that cannot be read is damaged
  (R5-5):
  - Nexus delivers no reminders and leaves the file as it is;
  - Notifications names the file and offers **Start a new delivery log**
    (`POST /api/v1/reminders/delivery-log/replace`). It first keeps a copy
    as `deliveries.damaged-<instant>.json` beside it, and the new log's
    `prunedUpTo` is the moment of the replacement, or the latest time Nexus
    had reached if that is later, so nothing that came due earlier is
    delivered or listed again;
  - after a repair by hand, reminders resume at the next tick, without
    reopening the workspace.

### `state/scheduler.json` (service state)

`{ "schemaVersion": 1, "lastTickAt": "…", "passedUpTo": "…", "delivering": [ … ] }`:

- `lastTickAt` records the end of the last period in which Nexus was
  delivering reminders. Occurrences between it and the next start count as
  missed. It follows the clock back, but never below the delivery log's
  `prunedUpTo`. A tick that finds the clock behind it delivers what comes due on the new
  clock from 30 seconds before now, unless the log holds it (R7-9).
- `delivering` (since the R7 repairs, usually absent) lists the reminders a tick has begun
  to show, each written before it is shown. A completed tick removes it. If the tick stopped
  and `deliveries.json` was then lost too, the next start records them as missed in its
  batch, never shows them again, and handles the tick's other reminders as usual (R7-8).
- `passedUpTo` (since the R6 repairs) is the latest time the scheduler has
  reached. It never goes back, so a delivery log lost after the clock was
  set back still keeps its boundary (R6-8). Files from before it have none,
  and then `lastTickAt` stands in.

## `timetable.json`: terms, teaching weeks and block types (DEC-144)

Schema: `packages/schema/src/timetable.ts`. Besides `modules` and `entries` (DEC-049), the file may
hold three optional parts, each left out while empty, so a timetable that uses none of them is
written as before:

```json
{
  "schemaVersion": 1,
  "modules": [],
  "entries": [
    { "id": "tte_…", "title": "Formal Methods seminar", "kind": "seminar", "weeks": [1, 3, 5, 7, 9, 11], "…": "…" },
    { "id": "tte_…", "title": "Mock exam", "kind": "lecture", "typeId": "typ_…", "…": "…" }
  ],
  "types": [{ "id": "typ_…", "label": "Exam", "hue": "rose", "category": "classes" }],
  "kinds": { "lecture": { "label": "Talk", "hue": "gold" } },
  "terms": [{ "id": "trm_…", "name": "Semester 1", "start": "2026-09-28", "end": "2027-02-05",
              "breakStart": "2026-12-21", "breakEnd": "2027-01-10" }]
}
```

- **`terms`.** Week 1 starts on `start`; each seven days after is the next teaching week. The days
  from `breakStart` to `breakEnd` (both optional, given together) are not counted, so the first
  week back carries on the numbering. `end` (optional) is the term's last day.
- **`weeks`** on an entry: the teaching weeks it runs in, distinct and in order. An entry without
  it runs every week. On a date no term covers, an entry with weeks does not show.
- **`types`**: block types of the workspace's own. An entry of one has `typeId`, and its `kind` is
  the built-in kind the type's category counts as (`classes` is stored as `lecture`, every other
  category as the kind of the same name), so a reader that knows only the built-in kinds still
  files it right. Changing a type's category changes its entries' `kind`; deleting a type takes
  `typeId` off its entries and leaves their `kind`.
- **`kinds`**: a built-in kind's own name or colour in this workspace; an absent field keeps the
  built-in one.

## `sample.json`: the sample data (DEC-145)

Written by Settings' or Home's Add sample data before anything else, and removed by Remove sample
data. It names every ID and note the sample added, so Remove takes away exactly those:

```json
{
  "schemaVersion": 1, "pack": "term", "version": 1, "state": "added", "addedAt": "2026-12-04T19:00:00.000Z",
  "folder": "Sample data",
  "projects": ["prj_…"], "issues": ["iss_…"], "events": ["evt_…"], "modules": ["mod_…"],
  "entries": ["tte_…"], "types": ["typ_…"], "terms": ["trm_…"],
  "notes": ["Sample data/Start here.md"]
}
```

- `state` is `adding` until every file is written; an import that stopped part-way is removed,
  then added again, never resumed.
- Remove keeps a sample board that holds an issue of the user's, and the folder if it holds a note
  of the user's. The sample's notes go to Recently deleted.
- A workspace without the file has no sample data in it, and Add is offered.

## The profile's preferences (DEC-143)

`preferences.json` in the profile (beside `appearance.json`, not in a workspace) holds Settings'
Date and time, Projects, Calendar and Timetable choices. Schema: `packages/schema/src/preferences.ts`.

```json
{ "schemaVersion": 1, "weekStart": "monday", "clock": "24h",
  "projects": { "defaultPriority": "medium", "defaultView": "board" },
  "calendar": { "defaultView": "month", "dayStart": 8, "dayEnd": 18, "interval": 15, "eventLength": 60 },
  "timetable": { "dayStart": 7, "dayEnd": 22, "interval": 15, "blockLength": 60, "weekends": true, "colourBy": "module" } }
```

A field that a newer or hand-edited file got wrong falls back to its default on its own.
`eventLength` 0 means a new event has no end.

## `lock`

`lock` holds `{ pid, instanceId, port, startedAt }`.

- It is created exclusively when Nexus opens the workspace and removed when
  Nexus shuts down cleanly.
- A second Nexus refuses to open the workspace while the holder's process is
  alive.
- A lock left by a process that is no longer running is taken over, and the
  takeover is logged.
- If another program happens to reuse the old pid, Nexus refuses to open the
  workspace and tells you which file to delete.

## Conversations: Chat's tools and read access (DEC-055)

A conversation file in `.nexus/conversations/` may carry `access: { workspace, at }`. It is the
user's choice, made with Allow on a chat reply or turned off from the conversation, and set by
`POST /conversations/:id/access` with `{ workspace }`. While it is true, Chat turns in that
conversation may read notes and issues through the read-only Ask tools.

A Chat answer may carry `chatTools`:
- `accessRequest: { reason } | null`: the model asked to read the workspace.
- `proposedNotes: [{ path, content, summary }]`: notes it drafted. Nothing is written. A note is
  created only when the user chooses Create, through the ordinary `POST /notes`.
- `read: string[]`: what it read once allowed: note paths and searches.
