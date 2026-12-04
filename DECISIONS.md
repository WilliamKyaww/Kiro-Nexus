# Decisions

Consequential choices only. Do not rewrite a decision; mark it superseded
and add a new one.

## DEC-001: Lean documentation layout with native Kiro specs

- **Status:** Accepted (Will, 2026-11-24)

**Context.** The workflow template has separate folders for checklists,
specs, planning and knowledge. Kiro specs already provide requirements,
design and an executable `tasks.md`.

**Decision.** Keep `docs/intake/`, `docs/PRD/`, `docs/journal/` and
`docs/reviews/`, plus one submission gate, `docs/submission-checklist.md`.
Each slice's tasks have one authoritative checklist: its
`.kiro/specs/<slice>/tasks.md`. `BACKLOG.md` links to specs.

**Alternatives.** Keep every template folder (familiar, but duplicates
specs and invites drift).

**Revisit when** a recurring need appears that no spec or existing file
covers.

## DEC-002: Minimal steering before the PRD

- **Status:** Accepted (Will, 2026-11-24)

**Decision.** Two always-included steering files now: `workflow.md` (embeds
`STATE.md` by reference) and `source-boundaries.md`. Foundation steering
(`product.md`, `tech.md`, `structure.md`) is added after the PRD and links to
`docs/PRD/` with `#[[file:...]]` rather than copying it.

**Alternatives.** Generate foundation steering from the intake now (would
need rewriting once the PRD changes defaults).

## DEC-003: Rules reference and verification

- **Status:** Accepted (Will, 2026-11-24)

**Context.** The live Devpost pages return HTTP 403 to Kiro's fetcher.

**Decision.** Use the saved rules page as the local reference, cite
<https://kiroween.devpost.com/rules>, record Codex's live check of 24
November 2026, and recheck the live rules as a submission-checklist item.

**Alternatives.** Pasting the live text into chat (more manual, no added
assurance given the Codex check).

**Revisit when** the live rules show an update date after 16 November 2026.

## DEC-004: Automatic local commits at verified milestones

- **Status:** Accepted (Will, 2026-11-24). Replaces the earlier rule that
  every Git action needs a separate request.

**Context.** A separate approval for every commit slows down handoffs.
Unreviewed work in the working tree is also easy to lose between sessions.

**Decision.** After each completed and verified major update, the agent
creates a local Conventional Commit without asking again. A completed PRD,
feature, substantive fix or workflow change qualifies. The agent stages only
the relevant files by name, reviews the staged diff, uses the configured
identity, omits every AI co-author or attribution trailer, and reports the
short hash. Pushing and any other change to a remote still need an explicit
request.

**Alternatives.**
- Ask before every commit. This is the safest option, but it is slower.
- Commit after every task. This creates noisy history and commits
  unverified work.

**Consequences.** History records verified milestones. Mistakes stay local
and can be fixed with a new commit, never by rewriting history.

**Revisit when** a commit includes unrelated or unverified work, or Will
changes the policy.

## DEC-005: One local service as the single writer, shared by browser and Electron

- **Status:** Accepted (Will, 2026-11-24, PRD approval at `7b775cd`). Session details amended by DEC-011.

**Context.** The same UI must run in a browser and in Electron (R-S1), with
a single writer for each workspace (R-S2).

**Decision.** A Node service owns all workspace reads and writes, takes
`.nexus/lock`, and serves the UI and a JSON and SSE API on `127.0.0.1`.
Every request must carry a bearer token that is created fresh each time the
service starts. Electron runs the service in `utilityProcess` and loads the
UI from the service. See `docs/PRD/architecture.md` sections 1 and 4.

**Alternatives.**
- Electron IPC only. This would make the browser route impossible.
- Writing through the browser File System Access API. Behaviour differs
  between browsers, the browser and desktop builds would need two writers,
  and Node cannot share the code.

**Consequences.** One code path for manual and agent edits (R-C6). The
loopback API needs hardening: a token, a host-header check and no CORS.

**Revisit when** a requirement calls for remote or multi-user access.

## DEC-006: Workspace data layout and anchoring

- **Status:** Accepted (Will, 2026-11-24, PRD approval at `7b775cd`)

**Decision.**
- Structured data lives in `.nexus/*.json`. Each file has a
  `schemaVersion`, and every record has a stable prefixed ULID and a
  revision counter.
- A note's revision is the SHA-256 hash of its content. Nexus never writes
  metadata into notes.
- A link to a heading stores the note path, the heading slug and the heading
  text, and is resolved in that order. Nothing is added to the user's
  Markdown to mark a heading.

**Alternatives.**
- Front matter IDs or block IDs (`^id`) in notes. These are more robust, but
  they change files the user owns.
- One file per issue. This gives cleaner diffs, but many more files to keep
  atomic.

**Revisit when** a heading rename breaks links often in testing.

## DEC-007: Write-ahead review journal with region-level reversal

- **Status:** Accepted (Will, 2026-11-24, PRD approval at `7b775cd`). Recovery data amended by DEC-012.

**Decision.**
- Validate the operations, then journal them as `prepared`, then write each
  file atomically, then mark the changes `pending`.
- On recovery, roll forward if the file is still at its base revision, and
  mark the change `conflicted` if neither the base nor the expected result
  matches.
- Reject reverses one change by checking only that change's region, either
  a field or a block's exact text, so other edits to the same file do not
  block it.
- Conflicts keep the newer work by default.
- Rejecting a change also rejects the changes that depend on it, after the
  user confirms.

See `architecture.md` section 7.

**Alternatives.**
- A shadow copy, with writes made only on accept. This is simpler, but
  breaks R-C2, which requires the change to be written to the real file.
- Git-based staging. This requires Git in the user's workspace.
- Treating the whole file's revision as the condition for rejecting a
  change. This is too strict: any unrelated edit to the file would block the
  rejection.

**Revisit when** property tests find a reversal that cannot be expressed per
region.

## DEC-008: Authority comes from an explicit Ask/Edit mode

- **Status:** Accepted (Will, 2026-11-24, PRD approval at `7b775cd`)

**Context.** R-A2: a question authorises reading, and an explicit edit
request authorises tentative changes.

**Decision.** The composer's mode decides which tools a run receives, and
the model's interpretation of the message never does. A suggestion made in
Ask mode can be turned into an Edit run with one click.

**Alternatives.** Let the model classify the user's intent. It is ambiguous,
and the classification could be steered by injected note text.

**Revisit when** user testing shows that the mode switch causes errors.

## DEC-009: Reminders are delivered at most once, using a delivery log

- **Status:** Accepted (Will, 2026-11-24, PRD approval at `7b775cd`)

**Decision.**
- Each reminder has a dedup key made of the target, the rule and the
  scheduled instant.
- The scheduler writes `delivering` to the log before it emits the
  reminder, and `delivered` after.
- An entry left at `delivering` after a crash is shown in the summary of
  missed reminders and is not sent again.
- Reminders are computed only from accepted values.

**Alternatives.** At-least-once delivery. This can produce a duplicate
after a crash, which breaks R-R3 and R-V5.

## DEC-010: Slice B is split, and the first spec is B1 workspace core

- **Status:** Accepted (Will, 2026-11-24, PRD approval at `7b775cd`)

**Decision.** Slice B becomes five specs:

| Spec | Scope |
| --- | --- |
| B1 `workspace-core` | Service, schemas, lock, atomic writes, a note and a linked issue persisting across a restart, a minimal UI, and a smoke test in the browser and Electron |
| B2 `notes` | The full notes feature set |
| B3 `board-calendar` | The board and the calendar (Hein) |
| B4 `reminders` | Reminders |
| B5 `change-journal` | The change journal, exercised with fixed operations, and the review UI |

B1 is specified first because every other slice depends on it, and because
R-D-B asks for persistence early.

**Alternatives.** One large spec for B. Its tasks would be too big to run as
bounded steps, and Hein could not work in parallel.

## DEC-011: Browser session through a launch code in the fragment and a bearer token

- **Status:** Accepted (Will's amendment 1, 2026-11-24). Kiro designed the
  details.

**Context.** The browser must load the app shell and start a session.
Workspace data, mutations and event streams must be protected, the service
must stay on loopback, and tokens must stay out of logs and query strings.

**Decision.** See `architecture.md` section 4.1 for the full design.

- The static shell is served without authentication and holds no workspace
  data.
- Only the launching process can mint a single-use launch code, using a
  control secret kept in the profile directory. The code travels in the URL
  fragment and is exchanged through a POST body for a session token. The UI
  keeps that token in `sessionStorage`.
- Every API route requires `Authorization: Bearer`. Live updates use a
  `fetch` stream so that the header is kept.
- The service checks the `Host` header and sends no CORS headers.

**Alternatives.**
- *A token in the fragment for the whole session (the original PRD).* It
  stays in browser history.
- *An HttpOnly cookie.* Cookies do not separate localhost ports, so another
  local web app could make requests that carry the cookie.
- *A token in the query string.* It leaks into logs.

**Revisit when** Nexus needs access from another device.

## DEC-012: The journal stores per-file hashes and stable operation IDs for recovery

- **Status:** Accepted (Will's amendment 2, 2026-11-24). Kiro designed the
  details.

**Context.** Recovery must be possible from the saved data alone. Each file
write is atomic, but a run that touches several files can stop with only
some of them written.

**Decision.** See `architecture.md` sections 7.2 to 7.5.

- Before any write, the journal stores, for every file, the hash before the
  run and the hash expected after it, with stable `opId` and `changeId`
  values.
- JSON is serialised deterministically, so the expected hash can be
  recomputed.
- A rejection persists `reversal.{beforeHash, afterHash}` before it writes.
- Recovery compares each file's current hash with the saved hashes. It then
  rolls the change forward, marks it done, or marks it `conflicted`.
- A note span is reversed by splicing only its own region, which is found
  through its exact text and its neighbouring lines. If the span is
  repeated or has been deleted, the result is a conflict and nothing is
  guessed.

**Alternatives.**
- *Storing the full before and after content of every file.* This is
  simple, but large for JSON collections, and it still needs hashes to
  detect external edits.
- *Rolling back the whole run on any failure.* This throws away changes the
  user can still usefully review.

**Revisit when** property tests find a sequence of changes that the span
model cannot reverse.

## DEC-013: Keep Node 24.14.0 and record what actually runs

- **Status:** Accepted (Will's amendment 3, 2026-11-24)

**Decision.**
- Develop on the installed Node 24.14.0, which meets every requirement of
  the selected toolchain (techstack section 1).
- Pin it in `.nvmrc` and `engines`.
- Check Electron's bundled Node separately and record both versions in
  `docs/toolchain.md`.
- System-wide upgrades are a human decision.

**Revisit when** a dependency drops Node 24, or Will decides to upgrade.

## DEC-014: The live provider route stays open, and a team route is a release requirement

- **Status:** Accepted (Will's amendment 4, 2026-11-24)

**Decision.**
- Slice C tests the free candidate providers live.
- A judge supplying their own key is one option.
- A team-provided evaluation route that bundles no private key is a release
  requirement (PRD-091, Q5).
- A scripted replay may demonstrate the interface, but is never evidence of
  live AI behaviour.

## DEC-015: Issue saves merge field by field

- **Status:** Accepted (Kiro, 2026-11-24, during Phase 1 repair 3 under
  Will's authorisation; awaiting human review)

**Context.** Two tabs editing one issue silently overwrote each other after
a live refresh. The form used the newest revision as its base, so the
server could not detect the conflict.

**Decision.**
- The form captures its editing base when the first field changes.
- `PATCH /issues/:key` takes `baseValues`. If the revision is stale, each
  patched field is applied when its current value still equals the base
  value, or already equals the new value. Otherwise it is a conflict,
  reported with theirs and yours.
- Without `baseValues`, a stale write is still refused outright.

**Alternatives.**
- *Refuse every stale save.* Safe, but annoying when two people edit
  different fields.
- *A last-write-wins model.* This caused the bug.

## DEC-016: Writes left after a failed write are "not attempted", never written on restart

- **Status:** Accepted (Kiro, 2026-11-24, Phase 1 repair 1; awaiting human
  review). Amends architecture section 7.3.

**Decision.**
- When a file write fails, the files after it are marked `failed`
  ("not attempted"), not left `planned`. Otherwise restart recovery would
  roll them forward without being asked.
- **Retry** re-plans the outstanding files against their current contents,
  and journals the new hashes before writing.
- **Discard** writes nothing.

## DEC-017: Ask is read-only by construction, and its answers are validated by the server

- **Status:** Accepted (Kiro, 2026-11-24, slice C under Will's
  authorisation; awaiting human review)

**Decision.**
- Ask runs receive a `ReadOnlyWorkspace` facade with no write methods, and
  only the tools `search_notes`, `read_note_section`, `query_issues` and
  `final_answer`. Any other tool call is refused and recorded.
- The service assigns citation handles for each run, removes unknown
  handles, demotes unsupported facts to suggestions, and computes the
  "Consulted" scope note itself.
- The only write an Ask makes is its conversation file.
- Repeatable tests use a deterministic, labelled test double. It is never
  evidence of live AI behaviour (DEC-014).

**Alternatives.**
- *Trusting the system prompt to keep the model read-only.* This fails
  under prompt injection.
- *Letting the model state its own coverage.* The model could overstate
  it.

## DEC-018: Tracking claims are structured and checked against the run's evidence

- **Status:** Accepted (Kiro, 2026-11-24, run 4 under Will's
  authorisation; awaiting human review)

**Decision.**
- An Ask answer carries each claim that an action is or is not tracked as
  a structured `tracking` entry.
- Nexus confirms an entry only when the evidence the run retrieved
  supports it:
  - the action is in a section the run read;
  - a tracked entry cites a related issue record, not just one linked to
    the same heading;
  - an untracked entry rests on every issue record.
- Nexus composes the visible sentence for each entry itself.
- In tool mode, Nexus reads the remaining issue records itself before it
  accepts an answer about issues.
- The phrase list that used to detect absence claims is removed.

**Alternatives.**
- *A longer list of English phrases.* Codex showed that it misses
  ordinary wording ("do not appear on the board"), and Will asked for the
  distinction to rest on evidence.
- *Reading every issue record for every question.* It costs a model step
  and free-tier tokens on questions that have nothing to do with issues.

## DEC-019: The first board uses native drag and drop with explicit keyboard moves

- **Status:** Accepted (Kiro, 2026-11-24, B3 first slice under Will's
  authorisation; open to Hein's revision)

**Decision.**
- Cards move between columns by native HTML drag and drop with the mouse.
- With the keyboard, a focused card moves with Alt+Left Arrow and
  Alt+Right Arrow, and each card also has a labelled status control. Each
  move is announced.
- Saves use the existing field merge, so only the status field is
  written.

**Alternatives.**
- *dnd-kit (the tech stack's choice).* It adds a dependency and a licence
  entry in Hein's area just before his design work. The data path does
  not change if he adopts it.

**Revisit when** Hein designs the final board, or touch support is needed.
Native drag and drop does not work with touch, so touch users use the
status control.

## DEC-020: Edit proposes typed operations through a callback, and Nexus fills every base value

- **Status:** Accepted (Kiro, 2026-11-24, run 4 milestone 5 under Will's
  authorisation). Revised by DEC-022 in run 5: proposals now reserve their
  issue keys, and an Edit note change is limited to the section the run read.

**Decision.**
- The user chooses Edit for one message at a time. After sending, the
  composer returns to Ask.
- An Edit run gets the Ask tools plus `propose_changes`, with four typed
  operations: `create_issue`, `link_issue`, `edit_note` and
  `update_issue`.
- Nexus maps them to journal operations, and takes base revisions and
  `before` values from the workspace, never from the model.
- The coordinator receives a `propose` callback from the route, never the
  review engine, so it has no accept, reject or other write path.
- Each run makes one successful proposal, in at most three attempts. An
  invalid proposal returns its reason to the model, and nothing is
  written.
- A new issue's key comes from the project counter and the keys already
  used. A review run does not write `projects.json`, so a rejected agent
  issue's key can be reused.
- Edit does not ask the user to save open drafts first. The existing
  outside-change banner keeps a draft (architecture 7.3, an open point
  until now).

**Alternatives.**
- *Letting the model supply base revisions and `before` values.* A stale
  or invented value could pass validation.
- *Passing the engine to the coordinator.* This would give the loop more
  authority than it needs.
- *Advancing `nextIssueNumber` for a proposed issue.* Rejection would then
  have to reverse two files, or leave a gap in the numbering.
- *Keeping Edit selected after a send.* A follow-up meant as a question
  could then write.

## DEC-021: A reviewer relay after every major update, sent by Will to Astra 6.2 in Codex

- **Status:** Accepted (standing instruction from Will, 2026-11-24)

**Decision.**
- After every major implementation or update, Kiro writes a reviewer
  relay: a self-contained message that Will pastes into the reviewer
  unchanged. "Major" is defined under "Reviews" in `AGENTS.md`. Minor
  changes and tweaks need no relay.
- The current reviewer is Astra 6.2 in the Codex extension, run by Will.
  The reviewer may change. `AGENTS.md` names the current one in a single
  line.
- Relays are saved in `docs/reviews/relays/` and committed. A relay is a
  request, not a review: the review record is written only after the
  report comes back, with the reviewer named as the tool and the person
  who ran it.
- The first relay covers run 4 (`4093fa1..50a6a8f`).

**Alternatives.**
- *Giving the relay in the chat only.* Nothing would then show what the
  reviewer was asked to check, which the review record and the submission
  write-up both need.
- *A review after every commit.* Too much for copy and styling changes.
  Will excluded minor changes.

## DEC-022: Proposals may not overlap open changes, reserve their keys, and journal group decisions

- **Status:** Accepted (Kiro, 2026-11-24, run 5 stage 1 under Will's
  authorisation; repairs R4-1, R4-2, R4-3, R4-7 and R4-9). Revises two points of
  DEC-020.

**Decision.**
- **Overlap.** A new proposal is refused when it targets a field that already has an
  open change, or note lines that an open change wrote or will write. It is also
  refused when it links to, updates or names an issue that is itself still a
  proposal. A manual edit is never refused.
- **Scope.** An Edit note change names the section the run read. It carries the hash
  of the text read, and may change only lines inside that section while the section
  still has that text.
- **Prerequisites.** A change is accepted only when each prerequisite stands in the
  files. A pending prerequisite is accepted with it after confirmation. A
  prerequisite that was never written, was rejected or is in conflict blocks it.
  Discard asks before undoing the written changes that need what it drops.
- **Keys (revises DEC-020).** A proposal reserves its new issues' numbers in
  `projects.json` before the journal is written, so a key is never given to another
  issue. A rejected proposal leaves a gap in the numbering, and its old link says it
  was rejected.
- **Group decisions.** A confirmed decision on several related changes is saved on
  each of them before the first is carried out. Recovery finishes it in order.

**Alternatives.**
- *Tracking chains of overlapping edits.* Each decision order and conflict choice
  would need its own reversal rules, which is the source of R4-2. Refusing the
  overlap is simpler, and the user decides the first change before proposing again.
- *Not writing `projects.json` from a review run (DEC-020).* This kept reversal to
  one file, but let a saved link open different work (R4-7).
## DEC-023: A timed due date belongs to its own zone, and the calendar shows it in the workspace zone

- **Status:** Accepted (Kiro, 2026-11-24, run 5 stage 1; repair R4-10)

**Decision.**
- An all-day due date is a local date in the workspace zone, as before.
- A timed due date keeps its own IANA zone. Editing its date keeps its local time in
  that zone ("23:30 London" stays 23:30 London).
- The date editor names the zone, and when it differs from the workspace zone, says on
  which day the calendar shows it.
- The calendar places each item on its day in the workspace zone, and shows a timed
  item's time in that zone.
- A local time that does not exist on the chosen day, because the clocks go forward,
  moves forward by the gap. Nexus says so before saving. A time that occurs twice when
  the clocks go back uses its first occurrence.

**Alternatives.**
- *Editing every date in the workspace zone.* Moving a London deadline would change
  its London time across a clock change, which is not what its owner set.
- *Refusing a time in a gap.* The forward shift is the common convention for
  calendars, and the notice makes it visible.
## DEC-024: Tracking needs strong evidence, prose cannot override it, and headings are aligned document-wide

- **Status:** Accepted (Kiro, 2026-11-24, run 5 stage 1; repairs R4-4 and R4-8).
  Refines DEC-018.

**Decision.**
- **Tracked.** A "tracked" entry is confirmed only for a strong match: most of the issue
  title's content words appear in the action, at least two of them unless the title
  has one. One shared word is a weak match, and is shown as not confirmed, with the
  word.
- **Untracked.** An "untracked" entry is not confirmed when a record the run read
  matches it, strongly or weakly, even with full coverage.
- **Prose.** When an answer gives tracking entries, a free-text fact about one of those
  actions is shown under "Not confirmed". Only Nexus's own sentences state tracking. A
  discrepancy about an action is kept when it cites the issue that tracks it.
- **Evaluator.** The live check fails any recorded statement about the journey's
  actions other than those sentences. It takes the journey as a scenario.
- **Headings.** The headings of two versions of a note are aligned across the whole
  document. Unchanged lines keep their identity, and a changed heading follows its
  section's body. Each decision records how slugs moved. An Ask citation names the
  accepted heading at the time of the answer, and follows later moves.

**Alternatives.**
- *Matching by meaning with a model.* That is not evidence that Nexus can check
  itself.
- *Matching by position or slug.* This is what broke on collisions and changed
  heading counts (R4-8).

## DEC-025: Reminders are computed each tick from accepted data, with a test clock behind the control secret

- **Status:** Accepted (Kiro, 2026-11-24, run 5 stage 2, B4 under Will's
  authorisation; awaiting human review). Builds on DEC-009.

**Decision.**
- **Computing reminders.** The scheduler keeps no schedule of its own. Each tick
  computes every occurrence from accepted issues, the events in `calendar.json`
  and the settings. It delivers those that came due since the last tick and have
  no log entry.
  - An accepted date, a manual edit or a changed setting therefore needs no
    rescheduling. A data change makes it tick within 250 ms.
  - Occurrences that came due while Nexus was closed are recorded as missed on
    the next start, in that start-up's batch. They are shown once, under "While
    you were away", and never delivered.
- **Defaults.** An all-day date reminds at 09:00 in the workspace zone. A timed
  due date or event reminds 60 minutes before. Both can be changed in Settings,
  per workspace.
- **Surfaces.** In-app notifications go to every tab over the event stream. The
  desktop app adds the native notification from the same delivery, over the
  `utilityProcess` port. Every surface opens a reminder through
  `/notifications/open`, which checks the workspace and the item first.
- **Test clock.** `NEXUS_TEST_CLOCK` freezes the clock for tests. Only the process
  that started the service can move it (`POST /api/v1/control/clock`, which
  needs the control secret). Without the variable the route does not exist.

**Alternatives.**
- *A persistent schedule, updated on every change.* It can drift from the data,
  and every change path would have to update it.
- *A clock route available to browser sessions.* Any page with a session could
  then trigger or suppress reminders.
- *Delivering missed reminders on start.* After a long absence that would flood
  the user, and it would show a reminder whose time had passed as if it were new.

## DEC-026: The wireframe proposes the category-standard look, with Impeccable's records at the repo root
- **Status:** Proposed (Will chose the direction on 2026-11-25; Hein has not
  seen it). Adoption by the app needs Will's go-ahead and Hein's agreement,
  because Hein owns the final visual identity. **Update (run 6):** Will approved
  the light direction and authorised its colours and theme controls in the app
  (DEC-028). Hein's agreement on the final identity is still pending.
**Decision.**
- **Look.** The wireframe uses the category standard: a cool grey shell with
  a floating white panel, one iris accent, amber only for changes awaiting
  review, and system UI type. The craft bar is Linear (board and issues),
  Notion or Obsidian (notes) and Temporal (calendar and shell), borrowing
  behaviours and no branding.
- **Records.** `PRODUCT.md`, `DESIGN.md`, `.impeccable/design.json` and
  `.impeccable/surfaces/` are committed at the repository root, as Will
  asked. Impeccable's working folders (questions, mocks, review, shots)
  ignore themselves.
- **References.** The UI reference screenshots stay local in
  `docs/design/references/`, which Git ignores. The repository will be
  public, and some images are other companies' or come from Will's own
  apps.
**Alternatives.**
- *Impeccable's assigned roll ("Public-service plain") or its pick ("Galley
  proof").* Will preferred the familiar standard.
- *Committing the screenshots.* That would make them public permanently,
  because history is never rewritten here.

## DEC-027: Identity is proved, not assumed, in review and reminders (run-5 review repairs)
- **Status:** Accepted (Kiro, 2026-11-25, run 6 stage 1, under Will's overnight
  authorisation; awaiting human review). Refines DEC-012, DEC-022, DEC-024 and DEC-025.
  Record: `docs/reviews/2026-11-25-run5-review.md`. **Reviewed** by Astra 6.2 in run 6's
  review: partly resolved; findings R6-1, R6-2, R6-6, R6-8, R6-9 and R6-10, repaired
  under DEC-031.
**Decision.**
- **Spans.** A note change's span is its saved text plus at least one of its saved
  neighbouring lines. The same text elsewhere, with both neighbours different, is not the
  span (R5-1).
- **Edit scope.** An Edit may change only the raw lines a read returned, heading line
  included. A long section is read in parts with `fromLine` (R5-8).
- **Unlocated changes.** A change awaiting a decision whose lines cannot be found owns the
  lines between its neighbours. If even that is unknown, the note takes no new edit (R5-9).
- **Decisions.** A group decision is checked against the files before it is carried out,
  also by recovery. A missing target blocks Accept. An irreversible root makes the
  rejection a conflict and leaves its dependents pending (R5-2).
- **Keys.** Every key a journal ever proposed stays used, including in workspaces from
  before run 5 (R5-7).
- **Citations.** A citation keeps the first line it read. Where heading identity cannot be
  reconstructed, the link says so rather than guessing (R5-10).
- **Reminders.**
  - Only a missing delivery log means first use. A damaged log stops delivery until it is
    repaired, or replaced on request with a time boundary.
  - `prunedUpTo` stops a clock change from repeating a pruned delivery.
  - Records are validated one at a time, and a bad one is reported without stopping the
    others.
  - A stopped scheduler delivers nothing (R5-4 to R5-6, R5-13).
**Alternatives.**
- *Keep accepting a sole occurrence.* That is how R5-1 rewrote another paragraph.
- *Require both neighbours to match.* Any edit to an adjacent line would then turn a
  reversal into a conflict.
- *Treat an empty log as new.* It risks repeating deliveries, which DEC-009 forbids.

## DEC-028: Light and dark appearance, kept in the local profile
- **Status:** Accepted (Kiro, 2026-11-25, run 6 stage 2, under Will's overnight
  authorisation; awaiting human review). Adds PRD-081. Spec: `.kiro/specs/appearance/`.
  Will approved the light direction of the wireframe at `5ce82b4` on 25 November 2026 and
  authorised its colours and the theme controls in the working app. Hein keeps the final
  overall identity, the calendar and agenda, and card ordering (DEC-026). **Reviewed** by
  Astra 6.2 in run 6's review: findings R6-11, R6-12 and R6-17, repaired under DEC-031.
  **Amended by DEC-031:** `PUT /appearance` became `PATCH` with only the changed fields,
  and the preference carries a `revision`.
**Decision.**
- **Choices.** Light, Dark or Match system, with Match system for a fresh profile. Each
  theme has three original palettes and remembers its own: Porcelain (the approved look,
  the light default), Linen and Mist; Graphite (the dark default, a neutral graphite after
  Linear and Open WebUI), Midnight and Plum.
- **Tokens.** `<html>` carries `data-theme` and `data-palette`, and every colour is a
  semantic custom property per pair, in the app and in the wireframe. Four light values
  moved slightly so text passes 4.5:1 on every surface, hover included: Zinc to #62626d,
  Review Amber to #8a4f00, Brick to #b8301e and the Well to #f6f6f8.
- **Storage.** The app keeps `appearance.json` in the local profile, so the browser and
  desktop routes share it and a new port keeps it. The service writes the preference into
  the app shell's `<html>`, and the external `/theme-boot.js` sets the theme before the
  first paint (the CSP allows no inline script). Electron opens its window on the stored
  canvas colour. The wireframe has no service and uses `localStorage`.
- **Quick switch.** A switch named "Dark mode" shows the theme on screen. From Match system
  it chooses the opposite theme as an explicit mode, so one press always changes what the
  user sees.
- **Review bar.** It stays Review Night over the light themes. In the dark themes it is the
  raised surface with a visible edge, because a darker strip would sink into the panel.
**Alternatives.**
- *`localStorage` in the app.* It is tied to the origin, so a service on another port
  would forget it, and the browser and Electron would differ.
- *Per workspace.* Appearance belongs to the person and the computer. Switching workspaces
  would change the theme.
- *A three-state switch (light, dark, system).* One press would not always change what is
  shown.
- *Inverting the light tokens for dark.* It breaks the contrast floor and the meaning of
  amber.

## DEC-029: A reason corrects one rejected change, on its own target, once
- **Status:** Accepted (Kiro, 2026-11-25, run 6 stage 3, under Will's overnight
  authorisation; awaiting human review). Implements PRD-064 and architecture 7.4.
  Spec: `.kiro/specs/edit-first-journey/` Requirement 5 and task 5a. **Reviewed** by Astra
  6.2 in run 6's review: findings R6-3, R6-4, R6-5 and R6-7, repaired under DEC-031.
  **Amended by DEC-031:** two more correction states, `queued` and `unwritten`; supersede
  only once the correction can be reviewed; the binding checked in the engine by the
  lines actually changed; `correctionOf` on the correction's turns.
**Decision.**
- **Which changes.** A reason starts a correction run only for an Edit change to an issue
  field or to note lines. A fixed-demo change, a new issue or a new link keeps the reason
  and says so.
- **Durability.** The reason is the change's `feedback`, saved before anything else. The
  run's progress is the change's `correction`, in the same journal: `running`, `proposed`,
  `no-change`, `failed` or `dropped`.
- **Once only.** A synchronous admission set in the route and `beginCorrection` in the
  engine each stop a second run. While one is running or proposed, a new reason changes
  nothing.
- **Binding.** The run uses the change's conversation, is bound to the change through
  `correctionRunId`, and may propose only one operation on the same target: the same field
  of the same issue, or note lines that overlap the rejected change's original lines. Other
  proposals go back to the model as an error, and nothing is written.
- **Supersede last.** The rejected change becomes `superseded` only after the correction's
  journal is written and applied. Recovery completes a crash between the two, and marks a
  correction left `running` as `failed`.
- **Review bar.** After a rejection the bar stays on that change's page until the reason is
  sent or skipped. It lists running, failed and empty corrections with **Retry correction**
  and **Keep it rejected**, and opens the corrected change on its target once.
**Alternatives.**
- *A new conversation for each correction.* The user's context, and the original request,
  are in the change's conversation.
- *Supersede when the reason is sent.* A failed run would then leave the change marked as
  corrected with no correction.
- *Corrections of new issues and links now.* They need a new issue or link as the
  correction, and their dependents' review, which is more than this stage.
- *Moving on to the next change at once after a rejection.* The next page took focus from
  the reason box, and the correction would land on a page the user had left.

## DEC-030: One wikilink rule, which names ambiguous links rather than guessing
- **Status:** Accepted (Kiro, 2026-11-25, run 6 stage 4, under Will's overnight
  authorisation; awaiting human review). Refines architecture 6 and DEC-006.
  Spec: `.kiro/specs/backlinks-completion/`. **Reviewed** by Astra 6.2 in run 6's review:
  findings R6-13 to R6-16, repaired under DEC-031. **Amended by DEC-031:** indented code
  is code; a repeated heading is linked by its own slug; a backlink carries the link's raw
  text.
**Decision.**
- **Resolution.** A target matches a note's path, or the end of one, case-insensitively,
  with or without `.md`. An exact path wins. Among several notes with the name, the one with
  the most leading folders in common with the linking note wins, then the one with the
  fewest folders. If two are still equal, the link is ambiguous: the preview shows it as
  such with the candidates, and it is a backlink of each, marked.
- **One rule everywhere.** The preview, the backlinks and completion share
  `packages/markdown/src/links.ts`. Links in fenced code and inline code are ignored.
- **Completion writes unambiguous links.** It inserts the file name, or the path when
  another note has the same name.
- **Backlinks from the files.** They are computed on request through `WorkspaceService`,
  with no index, so outside edits, restarts and workspace switches are right by
  construction. The notes are small; an index can come later if a workspace grows.
- **Completion edits like typing.** It inserts through the browser's text input, so Undo
  and the draft store treat it as an ordinary edit, and nothing is saved until the user
  saves.
**Alternatives.**
- *Pick the first match, as the preview did.* With two notes of the same name it silently
  chose one, which hid the problem.
- *A backlink index kept by the watcher.* More state to keep right, for no measured need.
- *Setting the textarea's value directly.* It loses the browser's undo history.
## DEC-031: Changes are identified within their section, and corrections stay bound to them (run-6 review repairs)
- **Status:** Accepted (Kiro, 2026-11-25, under Will's authorisation "Fix all 17
  please"; re-reviewed in R7: not ready). Amends DEC-027 to DEC-030. Record:
  `docs/reviews/2026-11-25-run6-review.md`, "Resolutions". Commits `3828752` to
  `26951fc`. **Amended by DEC-036** (the R7 repairs): repeated lines are allowed where their
  neighbours tell the copies apart, and a single Accept checks content too.
**Decision.**
- **Section identity (R6-1, R6-9).** A note change is found again only in the section it
  was proposed in, following heading moves that later rejections recorded. Repeated text
  there needs both saved neighbours. A change that cannot be found blocks its own section
  only. An Edit may not write lines that would repeat other lines of its section. A read
  returns the exact raw lines it registers as editable.
- **Group decisions check content (R6-2).** Before a saved group decision is carried out,
  each member's lines, value, issue or link must still be in the files. Otherwise it is a
  conflict and nothing is accepted. A single Accept is unchanged.
- **Statements are checked clause by clause (R6-6, R6-10).** Each clause must agree with
  the record it names, negation included. Tracking statements use a strict word list that
  fails closed, so some correct statements show as "Not confirmed". A citation's excerpt
  keeps up to three lines, and a tie between same-named sections is reported as
  uncertain.
- **Corrections (R6-3 to R6-5, R6-7).** The correction states are now `queued`,
  `running`, `unwritten`, `proposed`, `no-change`, `failed` and `dropped`.
  - A reason saves the request as `queued` in the same write.
  - The rejected change is superseded only once its correction can be reviewed.
  - The engine checks the binding under the write lock, by the lines the edit will
    actually change.
  - A correction's turns carry `correctionOf`, so a retry from the conversation stays
    bound.
- **Reminder boundary (R6-8).** `scheduler.json` keeps `passedUpTo`, which never goes back,
  and a missing log takes its pruning boundary from it.
- **Appearance (R6-11, R6-12, R6-17).** One validator for the service and Electron main.
  `PATCH /appearance` with only the changed fields, merged per profile, with a
  `revision`. The scrollbar thumb is the control line colour.
- **Links (R6-13 to R6-16).** A backlink carries the link's raw text and is found in the
  draft, or the page says it cannot. A repeated heading is linked by its own slug. Links
  follow CommonMark's block rule, so indented code is code, in the preview and the
  backlinks alike.
**Alternatives.**
- *Find a change anywhere in the note by its neighbours (run 5).* Ordinary neighbouring
  lines such as "Checklist" occur in many sections; that is R6-1.
- *Keep the correction check at admission, against any occurrence of the text.* It
  checked overlap, not what the journal would change, and ran outside the write lock
  (R6-4).
- *One stored checkpoint for the scheduler.* It still repeated a delivery when the clock
  was set back and the log was then lost (R6-8).
- *A hand-written validator in Electron main.* Smaller, but two checks could disagree
  again (R6-11).
- *remark-parse for link detection.* It would match the preview exactly, but adding it
  needs Will's approval; Kiro's policy blocked the install. The shared rule agrees with it
  on all but 4 of 20,026 generated notes.

## DEC-032: Nexus is released under the MIT licence, and its history is public
- **Status:** Accepted (Will, 2026-11-25).
**Decision.**
- **Licence.** Nexus's own code and documents are under the MIT licence, in `LICENSE`,
  unmodified so that GitHub detects it. The copyright line names William Kyaww and Hein.
  Third-party work keeps its own licence (`docs/licences.md`); the committed Impeccable
  skill stays Apache-2.0.
- **Publication.** `main` is pushed to <https://github.com/WilliamKyaww/Kiro-Nexus> with its
  full history: the journals, reviews and relays included. The documents name Will's
  internal tools and their folder only; none of their content is in the repository, and
  the reference screenshots stay in the ignored `docs/design/references/`.
**Alternatives.**
- *Apache-2.0.* It adds an explicit patent grant, but is longer and asks contributors to
  mark changed files. Nothing in Nexus needs that.
- *Squash the history before publishing.* History is never rewritten here (`AGENTS.md`),
  and the journal is evidence for the Kiro write-up.

## DEC-033: The wireframe's features are built on the existing service, with no new dependency
- **Status:** Accepted (Kiro, 2026-11-26, under Will's authorisation of 25 November: "Implement
  what's left from what we found, before we update the UI"; awaiting human review). Spec:
  `.kiro/specs/wireframe-features/`. Takes over Hein's tasks 4.1 to 4.3 of
  `.kiro/specs/board-calendar/` and task 6 of `.kiro/specs/reminders/`, because Hein is
  unavailable. Amends the tech stack's ordering and drag-and-drop rows. Reviewed in R7: not
  ready. **Amended by DEC-036** (the R7 repairs to events, ranks, drags, search, the graph
  and activity).
**Decision.**
- **Events** live in `.nexus/calendar.json`, the file reminders already read, with a
  `revision` per event. Nexus refuses to write the file while any row is invalid, so a
  hand-edited mistake is never lost. The list route is `GET /calendar/events`, because
  `GET /events` is the live event stream.
- **Ranks** are Nexus's own strings over `0-9A-Za-z`, compared by code unit, placed by
  `rankBetween` so another always fits and nothing is renumbered. Existing zero-padded
  numbers stay valid. Drag and drop stays native HTML with Alt+Arrow keys (DEC-019).
- **Assignee** is an optional name on the issue, absent for older files, which are not
  rewritten to add it. Agent Edit cannot set it.
- **Activity** has two sources. Manual changes are appended to `.nexus/activity.json` after
  the change is written, and a failure there never fails the edit. Agent changes are read
  from the review journal, so the review engine is unchanged.
- **Search** across notes and issues uses a second index; the note index that Ask uses is
  unchanged.
- **The graph** is computed from the files by the service and laid out in the browser by a
  deterministic force-directed layout of Nexus's own.
- **Shell features** live in separate landmarks ("Recent notes", "Projects") beside
  "Sections", so existing link lookups stay unambiguous.
**Alternatives.**
- *The `fractional-indexing` package and dnd-kit,* as the tech stack named. Kiro's policy
  blocks `npm install` in this environment, and a short, property-tested function covers
  the need.
- *Recording agent activity in the review engine.* The engine is the most delicate code
  here; reading its journal gives the same history without changing it.
- *A separate events file per slice.* Two writers for one kind of record would disagree.
- *A server-side graph layout.* The layout is presentation, and doing it in the browser keeps
  the endpoint small and cacheable.

## DEC-034: The app takes the wireframe's design, built code-first on the existing app
- **Status:** Accepted (Kiro, 2026-11-27, under Will's authorisation of 26 November: "Start
  the UI port."; awaiting human review). Spec: `.kiro/specs/ui-port/`. Follows DEC-026 (the
  wireframe) and DEC-028 (appearance). Hein is unavailable, so Will chose to adopt the
  wireframe without his review.
**Decision.**
- **Code-led, with no comps.** The wireframe is the approved composition and `DESIGN.md`
  records it, so each screen was rebuilt from them directly, with the app's real content and
  controls. Nothing the app lacks is faked; Home's date line and Due soon list are built from
  real issues and pending changes.
- **The window scrolls, not the panel**, unlike the wireframe. Reveals, the review bar's
  measured height and the scroll tests depend on it. The note bar sticks under the top bar,
  and reveals and heading links allow for both.
- **The app's token names stay**, with the wireframe's as aliases (`--shell`, `--line-2`).
  Every colour, the six assignee colours included, is defined in the token section of
  `styles.css`.
- **One drawn icon set** in `apps/web/src/components/Icon.tsx`, with status rings and
  priority bars.
- **Stylesheets:** tokens, base styles and shared components in `styles.css`; each area's
  own rules in its own stylesheet, imported in order from `main.tsx`. A shared class takes a
  name no screen already uses.
- **Behaviour, names and copy are kept.** Where a screen shows less text than before (a
  card's "Pending", icon-only status and priority in the phone backlog), the full words stay
  for assistive technology. Tests changed on purpose say why in a comment. There are two
  exceptions. On a phone, the button "Recent notes and projects" gave way to the
  wireframe's navigation drawer, which holds the same lists. The composer shows a disabled
  **Send** while AI is off.
- **Two departures from the wireframe's colours**, from the fresh design review: information
  notices are neutral (the Well and a Strong Hairline), because the One Iris Rule keeps iris
  for what acts, where the user is and what opens elsewhere; and the test double's mark is a
  hollow Zinc square, not a Brick one, so it is not read as an answer's Discrepancies marker.
- **Isolation.** The port was built in a detached worktree, `.tmp/ui-port`, while Astra 6.2
  reviewed `67aeca0..2905f7a` on its own copy. Every build and test run waited until the
  reviewer's processes had stopped. `main` is fast-forwarded once that review is back.
**Alternatives.**
- *Comps first.* The wireframe already is the agreed composition; comps would only redraw it.
- *Panel scrolling, as in the wireframe.* It would break the reveal logic, the review-bar
  measurement and the tests built on window scrolling, for no visible gain.
- *Renaming the tokens to the wireframe's.* Churn across six palettes and the contrast tests
  with no visual change.
- *Truncating a long model chip* so Send stays on the composer's first row. It would hide the
  receiving host or "(test double)", which the user needs to see, so the row wraps instead.

## DEC-035: A second sample workspace tells how Nexus was built, from real project history
- **Status:** Accepted (Kiro, 2026-11-27, at Will's request: "populate the notes, graph,
  projects, calendar page with data regarding this development process … I'll leave the
  full creative freedom of populating our sampled data up to you"; awaiting human review).
**Decision.**
- **A second sample,** `samples/making-of-nexus/` ("The making of Nexus"): 37 notes in eight
  folders with 119 wikilinks, three projects (NEX, SUB, REV) with 31 issues, 12 calendar
  events up to the submission on 4 December, and 14 manual activity entries.
- **Real project history, not fictional data.** It departs from the rule in `AGENTS.md` that
  demos use only fictional data, because Will asked for it. It holds only what the public
  repository already records, condensed. It names only the people and tools the repository
  already names, and has no personal details, private paths, credentials or internal-tool
  names.
- **The fictional kickoff sample stays the default.** "Try the sample", `npm run try`, the
  tests, the fixed review demo and the judges' synthetic sample all keep using
  `samples/meeting-workspace/`. The new sample is used by no test. It has its own kickoff
  note and NEX-1, so the fixed demo also works in it.
- **Checked by loading it** into the built service. Every record loads, every issue's note
  link resolves, and the calendar reports no problems. Every wikilink names a note and
  heading that exist, except `[[Retrospective]]`, which is missing on purpose. Only
  *Ideas for after the hackathon* has no links. The fixed demo runs.
**Alternatives.**
- *Replacing the kickoff sample.* More than 30 tests, the fixed demo and `PRODUCT.md`'s
  evidence depend on it, and the judges need a fictional sample.
- *Generating the workspace at run time.* A folder that can be read without Nexus is the
  point of the product, so the sample is plain files.

## DEC-036: The R7 repairs keep manual work in every decision, check each field's source, and give one rule per question
- **Status:** Accepted (Kiro, 2026-11-27, under Will's authorisation "Fix all findings from
  Astra's review"; awaiting re-review). Amends DEC-031 and DEC-033. Record:
  `docs/reviews/2026-11-27-r7-review.md`, "Resolutions".
**Decision.**
- **Review (R7-1 to R7-4).**
  - Rejecting a created issue is a conflict after a manual assignment or reorder.
  - A single copy of a change's text is the change only if no saved neighbour it lacks is
    still elsewhere in its section.
  - A single Accept checks content, as group decisions do. A group resumed by recovery
    checks again that the issues and links it needs still exist; if one is gone, nothing
    is accepted and the change stays pending, so Reject remains possible.
  - A deletion is found by its adjacent neighbours, and one with blank lines around it is
    journaled with them, within the existing journal fields (no schema change).
  - An Edit must be found again where it was written; repeated lines are allowed where the
    neighbours tell them apart.
- **Deadlines (R7-5).** A date stated as a deadline must be the record's due date, in the
  validator and in the live evaluator alike. A dated note establishes the meeting's date,
  never the deadline.
- **Events (R7-6, R7-7, R7-15).**
  - An edit sends only the fields it changes, with each one's value when the edit began
    (`baseValues`). A field changed since, even at the same revision, is a conflict.
  - **Keep mine** saves only this form's changes over theirs, as issue saves merge field by
    field (DEC-015).
  - Every row Nexus does not change is written back exactly as it was read.
  - Month and Agenda show each day an event covers, and instants are compared as numbers.
- **Reminders (R7-8, R7-9).** `scheduler.json` records the reminders a tick has begun to
  show, so a lost log after an interrupted tick lists them as missed rather than showing
  them again. The Scheduled list and delivery share one rule. A clock set back is followed,
  and what the log's boundary holds back is reported, not dropped in silence.
- **Ranks, drags and search (R7-10 to R7-12).**
  - `freeRankBetween` never returns a taken rank, with no try limit, and a move with no
    room says so.
  - A rank a new issue gets is free in the whole project, whether a person or an Edit made
    the issue.
  - A drag carries the card's starting revision.
  - Search opens only results found for the text now in the field.
- **Links and the graph (R7-13, R7-14).** One detector finds links and mentions for the
  preview, the backlinks and the graph. The graph's cache is keyed by each note's
  revision, read on every request, not its modification time.
- **Appearance (R7-16).** Changes are made under `appearance.json.lock`, across processes,
  re-reading the file under the lock.
- **Activity (R7-17).** A description change keeps a bounded line diff (20 lines and 1,000
  characters a side), not the whole text.
- **The three defects without an ID.** Checklist repeats are allowed where they can be
  told apart; a 31 February is refused by both tolerant readers; an Edit's new issue takes
  its rank by the manual rule.
**Alternatives.**
- *Refusing every repeated line in a section (R6-1).* It blocked ordinary checklist edits.
- *Making a resumed group's blocked change `conflicted`.* A conflicted change can only be
  closed with Keep current; pending keeps Reject available.
- *Invalidating the graph from the watcher's change events only.* The watcher reports an
  outside edit only once the write has settled, so a request in between would still get
  stale edges; a content check on each request needs no event.
- *Storing the old and new description in full.* Up to 20,000 characters twice per entry,
  in a log that keeps 5,000 entries.
- *Not listing a reminder created inside a clock interval already passed.* It would hide a
  reminder the scheduler can safely deliver, since the log prevents a repeat.
- *Adding `unified` and `remark-parse` for link detection.* Still not approved; the shared
  detector now places links in the preview's own syntax tree instead.

## DEC-037: The Windows package is a portable zip made by Nexus's own script, not Electron Forge
- **Status:** Accepted (Kiro, 2026-11-27, under Will's request "build the installer").
  Amends the Packaging row of `docs/PRD/techstack.md`.
**Decision.**
- `npm run package:win` (`scripts/package-win.mjs`) builds Nexus, copies the installed
  Electron 45.4.1 runtime, renames `electron.exe` to `Nexus.exe`, removes Electron's
  default app and puts Nexus in `resources/app` in the repository's own layout: the three
  `dist` folders without source maps, the fictional kickoff sample and a minimal
  `package.json`. The desktop app and the service already find everything relative to
  their own files, so no app code changed.
- The folder `out/Nexus-win32-x64/` is zipped to `out/Nexus-<version>-win32-x64.zip` with
  Windows's own `tar.exe`. Nothing is installed: the user unzips it and runs `Nexus.exe`.
- The package carries `LICENSE.txt` (Nexus, MIT), Electron's licence, Chromium's notices and
  `THIRD-PARTY-NOTICES.txt` with the licence text of every production package bundled into
  Nexus's JavaScript (186 on 27 November), and a `README.txt` with the SmartScreen step.
- It is unsigned, as the techstack already planned, and has Electron's icon.
- `npm run package:smoke` unzips the package into a temporary folder outside the
  repository and follows a first run with a fresh profile. The secret scan covers the
  packaged app folder.
- The making-of sample (DEC-035) is not in the package: it is real project history, and the
  package's sample is the fictional kickoff.
**Alternatives.**
- *Electron Forge with its zip maker (the techstack's choice).* It is not installed, and
  this session cannot add dependencies. For a zip it would do the same copy and rename.
- *A classic installer (Squirrel through Forge, or NSIS through electron-builder).* It needs
  a new dependency and Will's approval, and the techstack judged an installer unnecessary
  for judges.
- *An `app.asar` archive.* It needs `@electron/asar`, and hides nothing worth hiding in an
  open-source app.

## DEC-038: Use the visual study as an incremental blueprint and keep hook authority local

28 November 2026. Will requested research, comparison, planning and justified
development hooks. Codex recorded the following choices within that scope.

- The inventory in `.kiro/specs/manuscript-inspired/requirements.md` is the
  shared reference. It cites local footage by timestamp and distinguishes an
  observed outcome from a menu entry or proposed Nexus design. Private frames,
  transcripts and viewer captures stay outside Git.
- Extend the existing Notes, graph and conversation entry points. Read-only
  attachments and an isolated Electron web pane have separate contracts.
  Each product increment awaits selection by Will. Their priorities apply
  within the blueprint and leave the submission priorities with the PRD.
- Finish the two Kiro guard drafts under the existing source boundaries.
  Visual-reference permission covers the installed UI with scratch data.
  The guards grant no authority. The existing review hooks can use the
  temporary Vitest config. The root config deletion remains Will’s decision.

## DEC-039: Codex takes over implementation

**28 November 2026, Will.** Codex implements the Manuscript-inspired work one
feature at a time while Kiro credits are unavailable. Will reported using
about 8,000 Kiro credits and considers his Kiro use sufficient for this project.
This is his assessment. The submission checklist continues to track evidence
of Kiro's actual contributions.

The standing Astra-in-Codex reviewer and automatic relay requirement in
DEC-021 are retired. The existing reports and unsent relays remain historical
records. Codex records its own implementation checks as such. Will or Hein can
request a separate review in future. Local milestone commits continue under
DEC-004.

## DEC-040: Live Markdown shares the existing draft and save path

29 November 2026. The PRD specifies CodeMirror 6. The six pinned MIT packages
in `docs/licences.md` provide the optional Live Markdown editor. The existing
textarea remains the initial source mode. Both surfaces use the same
workspace-scoped draft, revision check, explicit Save and wikilink rules.
Opening the live editor loads the editor bundle on demand. Nexus supplies
a fresh per-document style nonce so CodeMirror can install its styles while
the script policy remains restricted to same-origin scripts.

## DEC-041: Desktop web references run in an isolated Chromium guest

30 November 2026. An explicit HTTPS link in a note opens a sandboxed
`WebContentsView` with an ephemeral session and no Nexus preload. The
trusted window owns its controls and validates the IPC sender. The guest
has no permission grants, downloads, auxiliary windows or native dialogs.
Its authenticated loopback tunnel resolves the destination, rejects local
and reserved IPv4 addresses, and connects to the checked numeric address.
Chromium verifies the destination’s TLS certificate. This first version
supports public HTTPS on port 443 and IPv4 routes. A restricted or
unavailable site can be retried or explicitly opened in the system browser.

The web build keeps its separate-tab route. Electron tests use a fictional
HTTPS response and intercept the system-browser hand-off. The control and
isolation checks do not establish compatibility with arbitrary public sites.

## DEC-042: Confirm note merges against a recoverable file plan

30 November 2026. Codex implemented manual merge as a separate workspace
operation. Preview pins the original bytes of each affected record and note.
The writer rechecks the plan before confirmation, durably records which write
it is attempting, snapshots the destination, then archives the source last.
The service records one completion receipt. Recovery preserves divergent
outside edits and reverses known attempted writes on conflict.

Nexus uses its shared wikilink resolver and the locally pinned Markdown
parser for links, images and reference definitions. It remaps appended
heading slugs and preserves issue and calendar references. Ambiguous targets,
overlapping reference definitions, affected pending reviews and historical
citations to the source require user resolution. Raw source contents and
private journals stay inside the workspace. The executable checks are in
`server/src/workspace/merge.test.ts` and `tests/e2e/note-files.spec.ts`.

## DEC-043: Calendar commitments and issue deadlines share a view

1 December 2026. Codex adapted Temporal's timed grid inside the existing
Calendar. An issue keeps its accepted due date and can link to one or more
scheduled work blocks. A work block is an event with optional project and
issue IDs and uses the event store, its revision check and reminders. A
project rename updates its display name while its key and ID stay stable.

Weekly recurrence saves one event with a bounded occurrence count. The
calendar and scheduler use the same time-zone expansion and an occurrence
identifier derived from the series ID and week offset. The series is the
unit of editing and deletion. This supports repeat scheduling and concrete
reminder links without adding stored copies of each occurrence.

Board and Backlog share URL filters and sorting. Rank edits use the full card
order. Filtered and sorted views still allow direct status updates. Labels and
checklists are revision-checked manual issue fields. [Inventory and evidence](docs/design/TEMPORAL_FEATURE_INVENTORY.md).

## DEC-044: Compact Notes and a stable Graph viewport

1 December 2026. Will supplied visual references for a compact notebook,
context actions, aligned editing and preview, and a more legible graph.
Nexus keeps its palette system and adds focus mode and an on-demand details
pane. The local Nexus profile stores the optional Live Markdown preference
and workspace-scoped relative bookmarks across service relaunches.
Both editor surfaces use the existing draft and explicit save.

The selected node's connection list has its own scroll area. The graph fits
the actual drawing area and uses that geometry for zoom and drag. A fictional
33-link hub reproduces the canvas displacement in the previous layout.

## DEC-045: Provider keys live in a vault the user can manage

1 December 2026. Will asked for FreeLLMAPI's key management in Nexus: many free providers, many
keys each, switches, reveal, copy, rename, model scope, flag, check, delete, import and export.
Claude Code (Opus 5.5) re-implemented the behaviour from the user's side; FreeLLMAPI's source
was not read.

The service owns an encrypted key vault in the user profile folder (`keys.vault.json`, one
AES-256-GCM entry per key). On Windows its master key is wrapped with DPAPI for the current
user, through PowerShell, so no native dependency is added; elsewhere it is a local key file and
the UI says so. Browser and desktop modes share the vault, so keys now survive a restart in the
browser too. Electron main no longer stores keys: it forwards those in the old `secrets.bin`
once and renames the file.

This amends R-S7 and the slice C rule that no HTTP response carries a key. At Will's request,
reveal and export return a key, only on an explicit action, with `Cache-Control: no-store`,
never logged and never kept in renderer storage. A revealed key is hidden again after 30
seconds. Exports warn that the file holds working keys. The repository, workspaces, logs and
builds still never contain a key, and the secret scan and sanitiser tests still enforce it.

`providers.json` moves to schema 2: providers with model lists, keys with labels, a
four-plus-four-character hint, switches, a flag (a note that does not change routing), a note,
an optional model scope, health and cooldown, and the routing chain. Version 1 profiles migrate.
The Settings form's single-key routes stay as a view over the first model and key.

Nexus's provider catalogue is written from public documentation. Providers in Will's `.env`
with no confirmed public address are imported switched off until he adds it.

## DEC-046: A fallback router answers Ask, Edit and a new Chat mode

1 December 2026. Will asked for "a stable way of using different free API keys unified in one
system". Every model call now goes through `routeChat`. In Auto, a request goes down an ordered
chain of provider models. Within a provider, keys rotate least recently used first. A 429 cools
a key down, a 401 or 403 marks it rejected, and a model that refuses tools or a response format
is marked and skipped for that need. Timeouts, network errors and 5xx move on. A pinned route,
or the only route, behaves as a single profile did, with the adapter's retries.

Hand-added models must still be tested before Ask relies on them, so the earlier guarantees
hold. Catalogue and listed models with unknown capabilities are tried and corrected by the
provider's own refusal. An Ask run prefers the route that answered its previous step. Fallback
stays within the capability the run needs.

Answers record the provider, model, time, tokens and fallbacks, shown as
"provider · model · ms". A usage log in the profile (no keys, bounded at 2 MB) feeds the Keys
page's Usage tab.

A Chat page follows FreeLLMAPI's Playground: conversations (search, rename, delete), the
thread, and a Settings sidebar with the model choice and the same switches as the Keys page. A
new Chat mode is general chat without workspace access. Ask stays grounded and read-only, and
Edit still proposes changes for review only.

## DEC-047: A Manuscript-style shell, filter pills and data hues

1 December 2026. Will asked for a cleaner interface, closer to Manuscript, Obsidian and Notion
for knowledge and Temporal, Linear and Jira for planning, keeping Nexus's iris accent. This
supersedes the top-bar layout of DEC-034 on desktop:

- No top bar above 900 px. A full-height side bar holds the brand, the workspace switcher,
  search with its shortcut, New, the chat dock (Ctrl+J), the sections in groups (Knowledge,
  Plan, System), the Projects and Recent notes lists, Settings, the theme switch and the live
  status. It collapses to a 60 px icon rail with Ctrl+\, remembered in the browser. The work
  panel is flush, separated by a hairline.
- At 900 px and below the earlier top bar and drawer stay, with the chat trigger as an icon.
- Labelled dropdown filters become pills with visually hidden labels, so names for assistive
  technology and tests are unchanged. A pill that narrows the view is highlighted. Helper
  sentences under controls move to accessible descriptions.
- Eight data hues (iris, sky, teal, green, gold, rose, violet, slate) name modules, categories
  and personal blocks, in both themes, and are never action colours. "Amber" is not one of them;
  amber still means only a change awaiting review. Personal timetable blocks use a diagonal
  hatch, the one patterned surface besides the graph's grid.
- Home becomes a dashboard after Temporal's: a greeting and clock, the composer, Today's
  schedule with Done and Now, Due soon, Progress and recent conversations. With no working key
  it shows how to get a free one.

## DEC-048: Autosave is on by default

1 December 2026. Will chose autosave for the cleaner interface, reversing the explicit-save
default of the earlier slices. Notes save about 1.5 seconds after typing stops through the same
revision-checked save; a conflict, a newer file on disk or a failed save stops it until the user
resolves it. An autosave keeps a history version only when the newest is more than five minutes
old; Ctrl+S always saves at once and keeps one. With autosave on, an issue's status and priority
save as soon as they change. Settings → Editing → Save automatically restores manual saving; the
preference is stored in the profile. The browser test harness starts with autosave off
(`NEXUS_AUTOSAVE_DEFAULT=off`), so the existing draft and conflict specs keep testing the manual
path; `refresh.spec.ts` covers autosave.

## DEC-049: A personal weekly timetable in the workspace

1 December 2026. Will asked for a personal weekly timetable with dummy data like his Temporal
app's. Entries repeat weekly on a weekday between optional term dates, belong to an owner ("me"
or a person's name, as on issues) and may name a module with a hue. They live in
`.nexus/timetable.json`, beside notes and issues, so the folder stays the source of truth; a
file Nexus cannot read in full is reported and never rewritten, and every entry is
revision-checked. The Timetable page shows Timetable only or Full schedule (calendar events
too), category and module chips, a person switcher, add from a slot, details with edit and
delete, and drag to move or resize, snapped to 15 minutes. Both samples ship the same fictional
week; an empty timetable offers "Add a sample week".

## DEC-050: Front matter is note properties, never headings

2 December 2026 (Claude Code, Opus 5.5, under Will's 1 December request for the remaining
Manuscript and Obsidian features). A note may start with a YAML front matter block. The shared
Markdown package decides what counts (`frontMatterEnd`): a `---` first line closed by `---` or
`...` within 200 lines, with YAML-shaped lines between, including at least one `key:` line, so
a note that merely starts with a horizontal rule keeps its headings. Its lines are never
headings, so the service's titles, sections, heading links and review targets ignore them; before
this, a YAML comment such as `# draft` could become a note's title. The Notes page shows the
block as properties above the preview: simple values and lists edit in place and become the
draft, saving through the normal revision-checked path; YAML that Nexus would lose on rewriting
(comments, maps, block scalars, anchors, tags, repeated keys) stays read-only, as written.
Decision IDs DEC-070 to DEC-089 are reserved for Codex's parallel `codex/mausbot` branch.

## DEC-070: Named workspace agents draft before review

2 December 2026. Will authorised a public product study and one verified
implementation task at a time on `codex/mausbot`. Codex (GPT 6.2 Sol)
implements this increment. Kiro's prior implementation and Claude Code's
Nexus refresh are separate contributions.

A workspace agent has a saved role, model choice and allowed sources.
Build the roster first, then scoped checks, editable Markdown context,
local schedules, teaching and the hand-off to Nexus review. Store new
feature data in separate files. Use the existing Keys router for inference.
Scheduled scans can only report or draft, and run while the workspace is
open. A user starts review explicitly because Nexus's existing journal
writes the tentative change when review begins. The journal retains the
user's decision over each proposed change.

The public reference evidence, including the shared Grok Bot computer
and local MausBot executor, is in the
[MausBot feature inventory](docs/design/MAUSBOT_FEATURE_INVENTORY.md).
The [implementation checklist](.kiro/specs/mausbot-inspired/tasks.md)
records the hand-off dependency and verification.

## DEC-071: Check-in suggestions enter the journal by explicit choice

2 December 2026. The check-in runner saves observations and draft suggestions
in the agent schedule record. The first reviewable operation is an issue
status change. Suggestions about other fields, notes or calendar items
remain advisory. This keeps their source evidence visible and uses the
existing journal's verified status-change and reversal path.

Open for review selects one draft. The journal checks the current scope,
rule and selection under the workspace lock before staging it. The existing
issue revision and value checks still apply. A stable operation ID makes
repeat requests idempotent, and the existing Review bar owns Accept and
Reject. The hand-off opens the selected issue through its existing review URL.

Codex (GPT 6.2 Sol) implemented and verified this path with the local
provider test double. See the [checklist](.kiro/specs/mausbot-inspired/tasks.md).

## DEC-051: Notes open on live preview, and the new-note form is a dialog

2 December 2026 (Claude Code, Opus 5.5, Will's request of the same day to match Manuscript).
- **Live preview by default.** The Notes editor opens on live preview: Markdown marks are hidden
  away from the cursor, dashes show as bullets, and task boxes are checkboxes that edit the
  Markdown. The choice is stored under a new `livePreview` key in the profile's
  `notes-ui.json`. The old `live` key was written as `false` whenever any other preference was
  saved, so it cannot tell "never chose" from "chose off"; it is still written for older builds.
- **Test default.** `NEXUS_LIVE_DEFAULT=off` keeps the browser tests on the plain editor, as
  `NEXUS_AUTOSAVE_DEFAULT` does for autosave (DEC-048).
- **The empty Notes page.** With no note open, the page shows Manuscript's two actions: Create a
  note (the form, now a dialog) and Go to a note (Ctrl+O, the search palette). The form no
  longer waits open in the file list.
- **Tests.** Four browser tests that expected the old form were updated, and one Electron test.
  The wireframe's "fields show at once" check (M1) now checks the dialog instead.

## DEC-090 · Keep the Keys router and the existing conversation loop

**2 December 2026 · Assistant harness planning · Codex (GPT 6.2 Astra).** Every model step, including future research synthesis and clarification, uses the existing routeChat/routerLlm path. The router already owns key rotation, capability checks, cooldowns, model fallback and usage accounting. The Ask coordinator supplies validated tools and bounded execution, and Chat already streams. LangGraph.js would add checkpoints, LangChain.js an agent loop, and the Vercel AI SDK typed calls and streaming. Each would still require a Nexus adapter and regression tests for every routing outcome. None removes enough Thursday work to justify adoption. Reassess if persistent multi-stage jobs outgrow the existing coordinator. [Options and sources](docs/design/ASSISTANT_APPS_FEATURE_INVENTORY.md#infrastructure-choices)

## DEC-091 · Retain local retrieval and require a fetched source for web evidence

**2 December 2026 · Assistant harness planning · Codex (GPT 6.2 Astra).** Keep MiniSearch note sections and accepted-value issue queries for the vault. Benchmark representative missed questions and obtain consent for any vault egress before testing remote embeddings. Web discovery is a future, opt-in capability. A candidate search URL becomes citable only after the service safely fetches a public page and finds the quoted text in that run's saved evidence. Tavily Basic is the first candidate for a bounded trial with Will's approval. Thursday requires no new search key or package. [Search services](docs/design/ASSISTANT_APPS_FEATURE_INVENTORY.md#search-services-for-a-future-research-mode) · [Retrieval contract](.kiro/specs/assistant-harness/design.md#web-retrieval-and-citations)

## DEC-052: Boards can be archived, restored and deleted

2 December 2026 (Claude Code, Opus 5.5, at Will's request: "archive and delete boards").
A board is a project.
- **Archive.** It records `archivedAt` on the project and keeps every issue. An archived board
  leaves the side bar, the board switcher, Home's counts and cards, and the choice of board for
  a new issue. It stays reachable from Projects → Archived, which restores it, and from its own
  URL, which shows a "This board is archived" notice with Restore.
- **Delete.** You type the board's key. It removes the board and its issues, issues first,
  then the project. It is refused while a change on those issues awaits review, so the review
  journal never points at a record that has gone; archive is the way to keep them.
- **Revisions.** Both act on the revision the user saw.
- **Scope.** The calendar and search still show an archived board's issues; its project filter
  narrows them.

## DEC-053: The unit-test configuration lives in config/

2 December 2026 (Claude Code, Opus 5.5, at Will's request: "Commit the vitest bit").
The root `vitest.config.ts` had been missing from the working tree since 24 November, and every
run since used the temporary copy in `.tmp/`. Will chose to commit the deletion. Committing it
on its own would have left a fresh clone with no configuration, so `npm test` would have found
the Playwright specs and lost the `@nexus/schema` aliases.
- The same configuration is now tracked as `config/vitest.config.ts`.
- `npm test` and `npm run test:review` pass `--config config/vitest.config.ts`.
- The review-test hook looks there first.
- `.tmp/vitest.config.ts` is no longer needed.

## DEC-054: A browser tab browses for a workspace folder through the service

2 December 2026 (Claude Code, Opus 5.5, at Will's request: "Allow the user to browse through a
computer to find a workspace (vault), similar to Manuscript. Make it a clear and minimalistic
popup").
- **The popup.** "Open folder as workspace" offers Choose a folder… or a typed path, as
  Manuscript's "Open folder as vault". It opens from the workspace switcher; the Workspace page's
  Browse… uses the same browser.
- **Desktop.** Choose a folder… is the system's folder picker, as before.
- **Browser.** A page cannot learn the path of a folder picked with the system's picker. So
  `GET /api/v1/folders?path=` lists one folder's subfolders, plus Home, Documents, Desktop and the
  drives.
  - It lists names only: no file is listed or read.
  - Hidden and system folders are left out.
  - It says which folders are already a Nexus workspace or an Obsidian vault.
  - Like every API route it needs the session, and the request log records no paths.

## DEC-055: Chat's tools, with the user's permission

2 December 2026 (Claude Code, Opus 5.5, at Will's request: "our models don't have the tools to
build markdown/artifacts … a permission system where if the user asks file creation or some
tool call … if the user allows permission the LLM will have access to the documents knowledge
base vault").
- **Drafting a note.** Chat can call `propose_note` with a path and Markdown. Nothing is written.
  The reply shows the note with Create note, and only the user's click creates it, through the
  ordinary note API.
  - The path is made safe first: it must be relative and end in `.md`, with no hidden or parent
    folders.
  - The review engine has no note-creation operation. Adding one, with undo and crash recovery,
    was judged too risky two days before submission. A note the user creates with one click is
    their own action.
- **Reading the workspace.** Chat cannot read the workspace until the user allows it for that
  conversation.
  - The model calls `request_workspace_access`, and the reply shows a permission card.
  - Allow sets `access.workspace` on the conversation and asks the question again.
  - From then on, Chat turns there get the Ask tools: `search_notes`, `read_note_section` and
    `query_issues`. They read and never write.
  - The access line on the conversation turns it off.
- **When tools are offered.** A reply that calls tools cannot stream. So Chat offers its tools
  only when access is on, or when the message asks for a note or file or mentions the user's
  notes or workspace. Other turns stream as plain chat, as before.
- **Pages.** An `html` or `svg` code block in a reply has Code and Preview. Preview shows it in a
  frame sandboxed with no permissions: no scripts, forms or access to Nexus. The page's own
  security policy applies, so inline styles and outside images do not load.
- **Edit mode is unchanged.** It still proposes reviewed changes to existing notes and issues.
- **Projects and the schedule (added later on 2 December).** Once allowed, Chat also has
  `list_projects`, and `query_schedule` for at most 31 days. The schedule tool returns calendar
  events with repeats expanded, the weekly timetable on those days, and issues due then. Chat's
  instructions give today's date, weekday and time in the workspace's zone.
  - Ask still cites only notes and issues. Its "Not enough evidence" card offers Try in Chat,
    which asks the same question in Chat.
  - Adding events and timetable entries as Ask citations would touch its evidence checks, which
    was judged too risky two days before submission.

## DEC-056: Issues and notes can be deleted; notes can be archived

2 December 2026 (Claude Code, Opus 5.5, at Will's request: "delete button for project tasks too";
"When a note is right clicked there should also be a delete option … Ask user to confirm when
deleting notes. Be able to archive too, see archive notes somewhere and check recently deleted
(30 days) too").
- **Issues.** A card's Delete asks first.
  - `POST /issues/:key/delete` checks the revision and is refused while a change to the issue
    awaits review.
  - The key is never reused.
  - New issues come from a popup over the board, as Temporal's New task. The board stays where
    it is, and creation accepts labels and a checklist.
- **Notes.** A note's right-click menu has Archive and Delete….
  - Delete asks first and moves the note to the trash, now shown as Recently deleted. An entry
    there is removed for good 30 days after deletion, or at once with Delete now, which also asks.
  - Archive moves the note to `.nexus/archive/`, out of the tree, search and graph, until it is
    restored.
  - Both use the trash's record format and its restore rules. Both are refused while a change
    to the note awaits review.

## DEC-057: No borders: surfaces are told apart by fill

2 December 2026 (Claude Code, Opus 5.5, at Will's request: "Remove all white borders across the
whole app. The container sections … should be differentiated by colour contrast, brightness,
saturation etc. No borders please").
- **Line tokens.** `--line`, `--line-strong`, `--line-2` and `--line-3` are transparent, so no
  outline is drawn from them. `apps/web/src/borderless.css` holds the rules and loads after every
  other stylesheet.
- **Fills.** Containers and controls use fills one step apart: `--fill-1`, `--fill-2` and
  `--fill-3`, mixed from the ink into the panel, and `--lift` for items on a filled container.
  - Cards are lifted on their columns.
  - Lists are separate tiles.
  - Fields, secondary buttons, chips and toggles are filled.
  - Popups are raised and shadowed.
- **Grid lines remain.** The calendar, the timetable, tables and indent guides keep faint lines in
  `--grid`, an ink tint rather than a light edge.
- **Focus.** Keyboard focus keeps its ring, and the control-line token keeps its 3:1 contrast.
  - Fields no longer draw that edge at rest, so a field is found by its fill. This is a
    deliberate trade-off against WCAG 1.4.11's boundary guidance, at Will's request.

## DEC-058: The first Nexus on a profile keeps service.json

2 December 2026 (Claude Code, Opus 5.5). Found when Will opened the desktop app beside the browser
Nexus that Start Nexus.bat had started on the same profile.
- **What went wrong.** The desktop app's service replaced `service.json` and removed it on
  closing. The browser service was left running and holding the workspace, and neither Start
  Nexus.bat nor `npm run stop` could find it.
- **The rule.** A service writes `service.json` only when no other Nexus recorded there is alive
  and answering. It removes the file only when the file is its own, as before.
- **Tests and the desktop app.** The test harness, like the desktop app, now gives each service
  its control secret through `NEXUS_CONTROL_SECRET` instead of reading it back from the file.

## DEC-059: Obsidian's graph settings, kept in the browser per workspace

2 December 2026 (Claude Code, Opus 5.5, at Will's request: "add all the features of Obsidian
regarding the graph view that we don't have already. Basically to make our graph view
prettier", after a YouTube walkthrough of Obsidian's graph view).
- **Where settings live.** The graph's filters, groups, display and forces are kept in the
  browser's storage per workspace (`nexus.graph.settings.<workspace id>`), like the other view
  preferences. Tuning the graph never writes to the workspace. The Issues and Unlinked notes
  filters moved from the page header into the settings panel, as in Obsidian.
- **Tags.** Only a note's `tags` (or `tag`) property makes tag nodes. Nexus reads `#tags` in a
  note's body nowhere else, so the graph does not either.
- **New kinds of node.** Tags, attachments and notes not yet written are drawn only when
  switched on. The service sends attachment links only when asked (`/graph?files=1`), so the
  default graph costs no more than before.
- **The layout.** One layout covers every node, shown or hidden, so filters and searches hide
  nodes without moving the others (DEC-044's stable viewport).
  - Up to 300 nodes the layout settles on screen, and a dropped node stays where it was put
    until the forces change or Animate runs.
  - With reduced motion, or above 300 nodes, it settles at once, as before.
- **Not taken from Obsidian.** Searching note bodies (`line:`, `block:`, `section:` and plain
  words): plain words match a title, path, key or tag. Animate builds the drawing outward from
  the most linked nodes, not in the order files were created.
- **Superseded in part.** DEC-060 replaces the Tags point and the Not taken from Obsidian
  point, and DEC-135 the layout point: the Issues and Unlinked notes switches re-form the
  drawing, while a search still only hides.

## DEC-060: The graph searches the notes' text, and #tags in the text are tags

2 December 2026 (Claude Code, Opus 5.5, at Will's request: "Please add these features where
relevant and where what we have match's Obsidians. Add more relevant and appropriate features",
on the three things DEC-059 left out).
- **#tags in the text.** A `#tag` written in a note counts as one wherever Nexus shows tags: graph
  nodes, `tag:` searches, and pills in the note's preview and live editor. A pill opens the graph
  searching for that tag. Obsidian's rule decides what is a tag:
  - a `#` at the start of a line or after a space, then letters, digits, `_`, `-` or `/`;
  - not only digits, so `#2026` is not a tag;
  - none in front matter, code, links or URLs.
- **Issues.** An issue's labels are its tags when they have a tag's shape. The search reads an
  issue as a note: its status, priority, assignee, due date and labels as properties, then its
  title, description and checklist. So `[priority:high]` finds issues as `[status:draft]` finds
  notes.
- **Text only when asked.** The graph asks the service for the notes' and issues' text
  (`GET /graph/text`, each note cut at 200,000 characters) only while the search or a colour
  group needs it. The default graph costs no more than before, and live updates refresh the
  text with the graph.
- **Animate.** It plays the notes and issues in the order they were made
  (`GET /graph/created`). A note's time is its file's birth time, or its last change where the
  file system keeps none; an issue's is its `createdAt`. Tags, attachments and unwritten notes
  appear with the first note they are linked to. Without the times, Animate builds outward from
  the most linked nodes, as before.
- **Local graph.** It takes the graph's colour groups and folder colours, as last set for the
  workspace, and a Tags switch adds the note's tags. A tag is not a link, so it is a step
  whichever links the local graph follows. A colour group that searches text colours only on
  the graph page, which holds the text.

## DEC-061: A Windows installer made by electron-builder from the zip's app

3 December 2026 (Claude Code, Opus 5.5, at Will's request: "Build the actual installer. OK for
the new dependency"). Amends DEC-037 and the Packaging row of `docs/PRD/techstack.md`.
- **The tool.** `electron-builder` 26.18.0, pinned as a development dependency, with its NSIS
  target. Of the two routes STATE recorded, NSIS gives a familiar wizard, an uninstaller and an
  Installed apps entry, and needs no code for Squirrel's start-up events. Only the installer's
  and uninstaller's own NSIS code ships.
- **The same app as the zip.** `npm run package:installer` runs `package-win.mjs` first and
  wraps its `resources/app` with the installed Electron runtime, so the two hold the same files
  and nothing is downloaded for Electron. electron-builder adds:
  - Nexus's icon and version details on `Nexus.exe`, with the publisher taken from `LICENSE`;
  - Start menu and desktop shortcuts, an Installed apps entry and an uninstaller.
- **Kept as in the zip.**
  - No `app.asar`.
  - No `node_modules`: the code is bundled, and electron-builder would otherwise copy the
    repository's production packages in.
  - No Electron default app.
  - No `elevate.exe`, which serves electron-builder's auto-updater.
- **The wizard.** It installs for this user (the default, no administrator) or for everyone,
  into a folder of the user's choice, then opens Nexus.
- **The user's data.** The uninstaller never deletes `%APPDATA%\Nexus`. Electron would count it
  as the app's data, but it holds Nexus's settings and encrypted keys, so
  `deleteAppDataOnUninstall` stays false. Notes stay in their own folders.
- **App id.** `nexus.desktop`. `main.ts` gives Windows the same id, so the shortcuts, the
  taskbar button and notifications agree.
- **No updates, no signing.** Nothing is published, so there are no auto-update files. The
  installer is unsigned, as the zip is, so SmartScreen may warn about a downloaded copy.
- **The check.** `npm run package:installer-smoke` does the following:
  - installs silently for this user into a temporary folder;
  - checks the files, `Nexus.exe`'s details, the shortcuts and the Installed apps entry;
  - follows the zip's first run;
  - uninstalls, and checks that everything added is gone and `%APPDATA%\Nexus` is as it was.

  It refuses to run while Nexus is installed or running, or a Nexus shortcut exists.
- **Alternatives.**
  - *Forge with Squirrel.* It installs per user without choices, needs code for Squirrel's
    events in `main.ts`, and would replace DEC-037's script.
  - *Full packaging by electron-builder.* It would duplicate `package-win.mjs`.

## DEC-062: Choosing a palette switches to it, and the six palettes differ clearly

3 December 2026 (Claude Code, Opus 5.5, at Will's request: "the three colour palettes within
light and dark are way too similar to each other", and "if I click on Midnight, it shouldn't
select Midnight as the selected dark mode, it should outright switch to Midnight mode").
Amends DEC-028's appearance settings.
- **Choosing switches.** Choosing a palette of the other theme sets the mode to that theme, so
  Nexus shows it at once. Choosing one of the theme on screen keeps the mode, so Match system
  stays. Each theme still remembers its own palette, which the side bar's Dark mode switch
  goes to. Only the palette on screen says Selected; the other theme's choice says "Kept for
  light mode" or "Kept for dark mode".
- **Distinct palettes.** Porcelain and Graphite, the approved defaults, are unchanged. The
  other four have their own shell colour and accent:
  - Linen: warm sand and cream, with a teal accent;
  - Mist: blue-grey, with an ocean-blue accent;
  - Midnight: deep navy, with an azure accent;
  - Plum: aubergine, with an orchid accent.

  The desktop window's first-paint backgrounds follow them. Every palette still passes the
  appearance contrast check: 4.5:1 for text, 3:1 for control edges and focus.
- **Unchanged.** The stored preference keeps its shape, `{ mode, light, dark }`, and the
  wireframe keeps its own palettes as the earlier design reference.

## DEC-063: The graph opens nearly settled

3 December 2026 (Claude Code, Opus 5.5, at Will's request: "The start-up animation on graph is
too strong. Make it a LOT more subtle"). Amends DEC-059's layout point.
- **Before.** A new drawing started from scattered positions and played its whole layout on
  screen, rescaling as it went. On the fictional making-of sample the median node travelled
  about 300 px, in a zigzag over about 1,800 px of path, for 1.25 seconds.
- **Now.** A new drawing is laid out before it is shown. Each node then eases in a straight
  line from where the layout stood with a twentieth of its heat left to its settled place,
  over 450 ms, while the drawing fades in. On the same sample the median node moves 3.7 px,
  and none more than 13 px.
- **Unchanged.**
  - Animate still builds the drawing node by node.
  - Dragging, the force sliders and live updates still move the layout on screen.
  - With reduced motion, or above 300 nodes, the drawing appears settled, with no fade.

## DEC-064: The agent and messaging screens follow the fill rule

3 December 2026 (Claude Code, Opus 5.5, at Will's request: "apply the Nexus UI guidance … to the
incoming agent and messaging screens"). Extends DEC-057 to the screens merged from
`feature/agentic-platform-expansion`: Messaging, Scheduled jobs, Capabilities, Artefacts,
Notifications and the agent controls in Chat.
- **Fills, not lines.**
  - Panels, lists and editors are filled tiles on the current palette.
  - The chosen list row takes the accent's soft fill, with no outline.
  - No rule separates list rows.
- **Icon buttons where the action is clear.** These are icons:
  - a job's Edit, History and Delete;
  - an artefact's Download, Check source and Remove reference;
  - Back on the narrow Capabilities and Artefacts pages;
  - Copy beside the Discord pairing command.

  Each is named for assistive technology and shows a hover tip. Its name keeps the item where
  there are several.
- **Words where they matter.** Actions with consequences, or that a symbol would leave
  unclear, keep their words: Connect bot, Confirm private chat, Run now, Pause, Disconnect…,
  Retry delivery, Open for review, Confirm event and Discard draft.

## DEC-065: The desktop app opens maximised, with the HD logo on its taskbar button

3 December 2026 (Claude Code, Opus 5.5, at Will's request: "I dont like the way it's not full
screen when I open … Replace Electron logo with Nexus. HD version added").
- **Maximised, not full screen.** The window opens maximised, so the title bar and the
  taskbar stay. Restoring it gives the old 1280 × 860.
- **One logo source.** Will's 1254 px logo on its navy field replaces the 300 × 272 crop as
  `assets/brand/nexus-logo-source.png`. Every icon is cut from it with the N filling two
  thirds of the side:
  - the window icon and the installer's `icon.ico` (16 to 256 px);
  - the favicons;
  - the side bar mark;
  - an opaque Apple touch icon.
- **The taskbar shows Nexus.** On Windows the window takes `icon.ico`. A packaged Nexus also
  sets the window's app details, so the taskbar button and a pin made from it carry the logo.
  The zip's Nexus.exe still has Electron's own icon in Explorer; the installer's has Nexus's.
  The Electron icon in Will's screenshot came from the agentic branch's build, which predated
  the window icon.
- **One app on a chosen profile.** `npm run desktop -- --profile <dir> --workspace <dir>`
  opens the desktop app on any profile. It first asks a web Nexus already running on that
  profile to stop, so the new one takes over its workspace and connections. If the desktop
  app is already open there, that window comes to the front instead: stopping its service
  would leave the window without one.

## DEC-066: Every add or create button looks the same

3 December 2026 (Claude Code, Opus 5.5, at Will's request: "In this whole project every add or
create button should have the same colour and the plus symbol. This UI choice should be
universal across the whole platform").
- **The rule.** A button that adds or creates something is a primary button: the accent fill,
  its own text colour, and the plus icon before its label. That covers New …, Add … and
  Create … everywhere, including a create form's submit button.
- **Icon only.** An add button with no words (the side bar's +, a board column's +, New note
  and New folder in the file list, a new note tab, New chat, a day's + in the week view) is the
  same accent square with the plus. New folder draws a folder with a plus in it.
- **Applied across the app.** Artefacts' Add workspace file and Add HTTPS link, Scheduled
  jobs' Personal reminder and Morning brief, New skill and Create skill, Add label and Add
  item on an issue, Add link, Add property, the Keys page's Add key and Add another key, the
  routing chain's Add, Add module, Add a sample week, New group in the graph settings, New
  chat, Create a note, Create folder, Create project, Create issue, Add issue and Add
  provider.
- **Not add buttons.** Import .env keeps its upload icon, and Teach a task its sparkle: they
  start a flow rather than add one thing. Connect bot connects rather than adds.
- Recorded in `AGENTS.md` (UI rules) and `DESIGN.md` (Standing rules).

## DEC-067: Agents are tiles, and Check runs in one click

3 December 2026 (Claude Code, Opus 5.5, at Will's request: "There should be a contrast between
the agents", "make it buttons with relevant icons … At least delete button should be turned
into an icon", and "Do we really need two buttons to check and confirm check for agents?").
- **Tiles.** Each agent is a filled tile with a coloured initial (one of the six avatar tokens,
  chosen from its ID), its persona clamped to three lines, and its model and scope as chips. A
  panel opened from a tile is the next fill step inside it.
- **Icon actions.** Check (play), Check-ins (clock), Memory and skills (bookmark), Morning
  brief (sun), Edit and Delete are icon buttons with hover tips. Close in each panel is an X.
- **One click.** Check runs at once. What it sends is said three ways, so the old confirm step
  is no longer needed: the button's hover tip and accessible description ("sends excerpts from
  Issues and saved agent context to …"), a card in the bottom-right corner while it runs, and
  the result panel. An agent with no sources sends nothing and says so.
- **It survives navigation.** The run lives outside the page, so moving to Notes does not stop
  it; the corner card then offers the result (Show) and goes once it has been seen.
- **Check-ins have their own button.** Scheduled check-ins were a disclosure under the old
  two-step check; they now open from the clock.
- Supersedes the two-step disclosure of the mausbot check (T05): the disclosure stays, the
  extra click goes.
- **Amended the same evening (Will: "Too much info here").** Check's hover tip now says only
  "Check now". What it sends is still given in the button's accessible description, the
  corner card and the result panel. Will's avatars replaced the coloured initials (DEC-069).

## DEC-068: Text boxes are big and cannot be resized by hand

3 December 2026 (Claude Code, Opus 5.5, at Will's request: "Don't make chat text boxes
resizable. Just make it big").
- No text box in the app has a resize grip.
- A form's text box starts big enough for its job (`textbox`, four lines; `textbox-lg`, eight,
  for a persona, memory, a skill and a taught task) and grows with its text up to most of the
  window, then scrolls (CSS `field-sizing: content`).
- The agent editor is the wide dialog, so the persona box is the dialog's full width.
- The Scheduled jobs editor fills the page's centred column instead of a narrow panel on the
  left.

## DEC-069: Agents have avatars, chosen when they are made

3 December 2026 (Claude Code, Opus 5.5, at Will's request: "ChatGPT Astra … created some agent
avatars and I love it. Can we use those avatars please", and "when creating a new agent, allow
the user to select the agent's colour/profile picture").
- **Twelve avatars.** Will made them with ChatGPT: one hooded character in red, orange, amber,
  lime, leaf green, teal, sky blue, blue, indigo, violet, rose pink and slate.
- **Small copies ship.** Each original is a 1254 px PNG of 1.4 to 1.7 MB (18.8 MB in all).
  Nexus ships 256 px WebP copies of 4.7 to 6.5 KB (71 KB in all), in
  `apps/web/src/agents/avatars/`. The originals stayed in Will's `Nexus Agent Avatars` folder,
  outside Git, because Git would keep every byte of them for good. On 4 December Will asked
  for them to be in `assets/` instead, so they are committed in `assets/avatars/`, beside the
  logo's source: the art travels with the project, for 18.8 MB once.
- **Chosen when made, and changeable.** The agent editor shows the chosen avatar beside the
  name, with all twelve in a row below it. Each is a radio button named by its colour, so the
  arrow keys move between them, and the colour's name shows on hover. A new agent is offered
  the first colour that no agent shows yet.
- **Hover tips now show inside dialogs.** A modal dialog sits in the browser's top layer,
  above the page where the tips were drawn, so no tip had ever shown inside one. A tip for
  something in a dialog is now drawn inside that dialog. Every dialog's icon buttons, such as
  Close, get their tips too.
- **Stored with the agent.** `avatar` is an optional field of the agent profile in
  `.nexus/agents.json`, holding one of the twelve names. An agent saved before avatars has no
  avatar field. Nexus then shows the avatar its ID picks, the same one every time, until the
  agent is edited.
- **Where they show.** They show on the agent tiles, in the agent editor, beside the Workspace
  agent picker in Chat, and on the agent row of a Messaging connection. They are rounded
  squares, because each picture has its own background. They replace DEC-067's coloured
  initials.
- **Not yet.** An agent's answers in a conversation do not show its avatar (BACKLOG).
- **Checks.**
  - Unit tests cover the files, the ID fallback and the suggestion.
  - An HTTP test keeps, changes and refuses avatars, and reads an agent saved without one.
  - The agents journey chooses, saves and edits an avatar, and hovers one for its name.

## DEC-092: Use profile-owned SQLite for agent execution

2 December 2026 (Codex, T00). Adopt the built-in `node:sqlite` module for
`<profile>/agent-runtime.sqlite`, beginning at `PRAGMA user_version = 1`.
Use short transactions, unique logical keys, full synchronous commits and
one process owning the database through SQLite's exclusive lock. Keep schema
creation explicit. Reopening must refuse missing, read-only, corrupt or
unsupported storage. A store failure makes agent execution unavailable and
leaves ordinary workspace opening available.

The same synthetic fixture ran in standalone Node 24.14.0 (SQLite 3.51.2)
and the utility process of the unzipped Electron 45.4.1 Windows package
(Node 24.22.3, SQLite 3.54.1). In each runtime one initial transaction wrote
`receipt-1` and `claim-1`. A duplicate inserted zero rows. A second process
received `SQLITE_BUSY` while the owner waited at the post-commit barrier.
After a hard kill, a fresh process found exactly those two rows and two
retries inserted zero rows. Missing storage remained absent. Read-only and
corrupt database bytes were preserved. The existing fictional workspace
opened and returned its Markdown after the corrupt store was refused.

`npm run package:smoke -- --agent-receipts` reproduced both probes and the
nine ordinary package smoke checks. The fixture is built into the smoke
test's temporary directory. The release archive contains the normal app.
[Task evidence](.kiro/specs/agentic-platform-expansion/tasks.md#phase-0--storage-and-compatibility) · [SQLite locking mode](https://sqlite.org/pragma.html#pragma_locking_mode)

## DEC-093: Record scoped tool results

2 December 2026 (Codex, T02). Schema version 2 adds durable tool receipts.
Retain the original version-one database as a profile-local backup before
running the migration. Each receipt records the actual operation, outcome,
count and permitted source references. Provider arguments and raw results
stay in the active run. Summary events carry run identifiers and status.

Apply the selected agent's grant before offering tools and while dispatching
them. Omit unsettled notes and the agent context tree from note tools. Project
accepted issue fields and limit the timetable to `me`. Attach a source link
only to a handle issued by a successful read in the current run. Keep the
receiving route pinned once a model requests tools. If the selected route
cannot use tools, send a text-only request without workspace records and show
that limitation with the answer.

## DEC-094: Bind local drafts to one approval

2 December 2026 (Codex, T03). SQLite schema version 3 stores one approval per
normalised local draft. The service derives its workspace and agent binding,
hashes the draft, and rechecks the current grant and target at consumption.
An approval expires after ten minutes. Opening an issue draft hands its stable
operation ID to the journal for review. An event uses a reserved calendar ID
and the normal collection lock. An accepted note uses the existing Create
gesture. The profile records a processing intent before the filesystem write.
Recovery recognises a matching domain effect and records its receipt.
Unresolved effects become conflicts for the user to inspect.

## DEC-095: Let agents narrow individual tool grants

2 December 2026 (Codex, T04). Capabilities uses the existing Agent Context
selection for installed skills. Tool settings in `.nexus/agent-capabilities.json`
are versioned per agent and narrow the source groups already granted in its
profile. Nexus rechecks them when it offers and dispatches operations. A grant
change invalidates an outstanding local approval's settings revision. The hub
keeps installed details and permission controls usable while AI is off.

## DEC-096: Import external skills as reviewed Markdown

2 December 2026 (Codex, T05). Resolve GitHub refs and directory entries through
the public Git API, verify the blob and record its immutable commit and SHA-256.
Only the supported UTF-8 `SKILL.md` subset enters the installed library. An
import starts disabled and a skill never changes tool permissions. Stage the
manifest before changing Markdown. Recovery commits a matching payload or keeps
the previous entry. Uninstall detaches every selection and moves unchanged
Markdown to Recently deleted. It preserves locally edited copies. [Format and recovery](docs/agent-skills.md)

## DEC-097: Bind agent job activation to the profile

2 December 2026 (Codex, T06). Portable job definitions use
`.nexus/conversation-scheduled-prompts.json`. SQLite schema version 4 binds
activation and slot receipts to the canonical workspace and job revision.
A copied workspace must be explicitly reactivated. The agent schedule timer
owns both the existing check-ins and new jobs. A manual run has its own key.
The brief attaches its run to the durable slot in the run admission transaction.
A reminder completes deterministically with its text. Recurrence follows the
selected zone, advances through a spring gap and fires once in an autumn fold.
Nexus records one missed slot on reopen or outside the two-minute grace window
and advances to the next future occurrence.

## DEC-098: Track agent delivery separately from execution

2 December 2026 (Codex, T07). Schema version 5 stores a notification and
desktop outbox entry in the same transaction as a settled job or approval
notification. The renderer reads that receipt and checks the active workspace
before opening its target. Desktop acknowledgements cite the attempt ID. An
unconfirmed send becomes outcome unknown and needs an explicit resend.
The execution receipt stays authoritative. Quiet hours defer desktop delivery.
Native previews carry generic text. [Electron notification API](https://www.electronjs.org/docs/latest/api/notification)

## DEC-099: Publish managed reports before exposing their references

2 December 2026 (Codex, T08). Write a pending entry in the portable artefact
manifest, then atomically publish the bounded Markdown payload. Commit the
entry when its digest matches. On restart, use the saved conversation answer
to finish a missing morning brief without another provider call. Workspace
file references keep the original path and observed digest. The authenticated
reader rechecks those bytes before preview or download. HTTPS links open on
the user's click. The agent library and assistant F14 share the same format.

## DEC-100: Pair Telegram through a profile-bound private connection

2 December 2026 (Codex, T09). Schema version 6 holds bot identity, cursor,
pairing and peer binding in the execution profile. Reuse the vault primitive
inside a service-only namespace and persist a bot credential only with OS
protection. A short-lived nonce and a local confirmation bind one numeric
private sender. A workspace copy requires a fresh connection. Polling
persists the inbound disposition and cursor in one transaction. [Setup](docs/telegram-pilot.md)

## DEC-101: Keep Telegram execution and delivery distinct

2 December 2026 (Codex, T10). Schema version 7 adds remote inbox payloads,
reminder drafts, destination grants and the Telegram outbox. The exact
incoming event reserves one worker request and one conversation for that
peer. A confirmation reserves a one-off job ID. The workspace job and its
destination grant remain scoped to the paired generation. Brief delivery
sends a local readiness summary and citation count. Reports remain in Nexus.
Known rate limits reuse the outbox entry. An unacknowledged send requires
explicit retry and cannot start another run. The new general Chat schedule
tools on `main` (`d9c6a1a`) have a different consent and source boundary.
The pilot continues to use its per-operation scoped registry.

## DEC-102: Pair Discord through the existing private delivery boundary

3 December 2026 (Codex, X2). Schema version 8 preserves existing Telegram
connections and receipts and scopes connection uniqueness to the platform.
Keep Discord snowflakes as strings. Store the Gateway session, resume URL
and durable sequence with the connection. Advance the sequence in the same
transaction as each accepted message. Discord uses a private DM with local
confirmation and the standard direct-message intent. Delivery uses the
authenticated REST message endpoint so a scheduled job can reach the paired
DM after the original interaction has ended. The built-in WebSocket client
adds no package dependency. [Discord Gateway](https://docs.discord.com/developers/events/gateway) · [Setup](docs/discord-pilot.md)

## DEC-110: Find skills where people share them, and read them as the hubs write them

3 December 2026 (Claude Code, Opus 5.5, at Will's request: "Is there no way to embed skills
importing better? Not just GitHub … Can we use Chromium if necessary? … How does Hermes do it").
DEC-103 to DEC-109 are left for the agent platform's open tasks (X3 onwards).
- **Every hub points to GitHub.** skills.sh, Agent Skills Hub and the Hermes marketplace list
  skills, and each listing leads to a GitHub repository; none offers a shared download API.
  Nexus keeps one transport, public GitHub, and accepts every common way of naming a skill:
  repository, folder, file and raw links, skills.sh and Agent Skills Hub pages,
  `npx skills add …`, `/plugin marketplace add …`, `git clone …` and `owner/repo[@skill]`.
- **Browse, then preview.** A link lists every `SKILL.md` in the repository at one commit, with
  its description and the reason any cannot be installed. Each opens the existing pinned
  preview (DEC-096).
- **Recommended and popular.** Nine recommended skills about notes, planning and review, from
  Anthropic's public skills repositories, Obsidian's and an Azure sample, all MIT or
  Apache-2.0 and pinned to a commit. Popular repositories come from GitHub search on the
  `agent-skills` topic, narrowed to notes, planning, writing, productivity and meetings and
  sorted by stars. Coding skills are not recommended: Nexus agents do not run code.
- **Read skills as hubs write them.** Hub skills carry fields Nexus does not use (a `metadata`
  block, a `compatibility` note, Claude Code tool names). Nexus reads the fields it uses and
  lists the rest as ignored instead of refusing the skill. Unknown tools are ignored and never
  granted. A compatibility note becomes a notice in the preview.
- **Licences from the skill or its repository.** A declared open SPDX licence is accepted.
  Otherwise the nearest `LICENSE`, `LICENCE` or `COPYING` file is read and recognised from its
  text. A licence that is declared or found but not open is refused. With none, it stays
  unknown, as before.
- **Raw bytes, verified.** File bytes come from `raw.githubusercontent.com`, which does not
  count against GitHub's 60 unauthenticated API requests an hour. Each file is checked against
  the Git blob hash in the commit's tree, read in one recursive request where GitHub allows.
- **Chromium: the web pane, not an embedded hub.** The desktop app already has a hardened web
  pane (an isolated session behind Nexus's proxy, with every permission refused). Hub links
  open there. While the pane shows a skill or a repository, Capabilities offers **Show its
  skills**. Nexus does not make a hub's own page its skills screen. A remote page can break
  (Will's screenshot of the Hermes desktop app showed "Page Not Found" there), and it cannot
  be checked the way a pinned commit can.
- **Agents get whole skills.** An agent's selected skills share 9,000 characters per run,
  divided fairly, instead of 1,200 characters each, so a typical hub skill arrives whole. The
  12,000-character install limit stays.
- **Still open.** ClawHub's read API as a second catalogue (X7). Skills with scripts or assets
  install as instructions only, and their other files stay upstream.
  [Guide](docs/agent-skills.md)
- **Amended the same evening (Will: "I can't seem to browse GitHub skills. If I click it,
  nothing happens").**
  - **The listing opens where it was asked for.** Browse on a popular repository used to put
    its skills at the top of the page, out of view. Now they open under that repository's row,
    scrolled into view, and its button becomes **Hide**. The same applies to a recommended
    skill's preview, a problem, and the "Reading…" status.
  - **Installable skills come first.** A listing shows its first 120 skills. Folders that
    begin with a dot sorted first, and Nexus does not install from them (each folder name must
    start with a letter or digit). So one popular repository opened on 67 copies in
    `.gemini/skills` that could not be installed. Skills Nexus can install now come first. A
    copy it cannot install is left out when the same skill is listed from another folder.

## DEC-111: One as-built tech stack page, kept current with each change

3 December 2026 (Claude Code, Opus 5.5, at Will's request: "whatever new technology … that we
use … make sure it's always written and documented in the relevant docs").
- `docs/tech-stack.md` lists what Nexus uses today: languages, runtimes, libraries, Electron
  APIs, AI providers, the services it calls, build, packaging, tests and development tools,
  each with its decision. `docs/PRD/techstack.md` stays the plan, with "As built" notes where
  the build differs (no Luxon, ESLint, Prettier or axe; the DEC-045 vault for secrets).
- A change that adds, removes or replaces a technology updates that page and
  `docs/licences.md` in the same commit (`AGENTS.md`, "Tech stack").
- The audit found one unused direct dependency, `mdast-util-find-and-replace`, which the
  shared `packages/markdown` replaced (R7-14). It is no longer a direct dependency, and it
  remains installed through `remark-gfm`.
- **Amended the same evening.** Will asked that the planning and implementing agents always
  keep the page current, for the whole of development.
  - `AGENTS.md` says so.
  - A new `CLAUDE.md` says so for Claude Code and points to `AGENTS.md`.
  - Kiro's tech steering (`.kiro/steering/tech.md`) now loads the page.
  - A plan or spec that brings in a technology names it. The change that adds it updates the
    page.
  - The page now names each `@types` package. It counts tools that make committed work, such
    as ChatGPT for the avatar art (DEC-069), and third-party images, such as the Telegram and
    Discord marks (DEC-114).

## DEC-112: Agent tool calls go back with the provider's own fields

3 December 2026 (Claude Code, Opus 5.5), found by the live agent tests with Will's keys.
- **The fault.** Every agent run that called a tool failed on Google AI Studio's
  `gemini-flash-lite-latest`, the first route in Will's chain, with "The provider refused the
  request (400)". The agent worker rebuilds each tool call before sending it back. It kept
  Nexus's own ID and blank arguments, but it also dropped Gemini's thought signature
  (`extra_content`), which Gemini requires on every function call it made. A scheduled
  morning brief failed the same way. Chat's own loops send the calls back whole, so Chat and
  Edit were unaffected.
- **The fix.** The worker keeps every provider field on a call except its ID, type and
  function. Those stay as DEC-093's implementation chose: Nexus's own correlation IDs, the
  offered tool's name or "unavailable", and no arguments. Guessed private paths still never
  go back to the provider.
- **Clearer refusals.** Google's OpenAI-compatible endpoint wraps an error in an array. Nexus
  now reads the message from it, so a refusal says why.
- **Checks.**
  - A provider double signs its calls as Gemini does and refuses unsigned ones. Its journey
    fails on the old worker and passes now.
  - The privacy journey for guessed paths still passes, with all 18 agent runtime journeys.
  - Live, with Will's keys: the agent tests recorded in FEATURES.md.

## DEC-113: Agents draft timetable slots and changes to existing events

3 December 2026 (Claude Code, Opus 5.5). Will asked for the agent tests to cover "adding/editing
the calendar, kanban board, timetable". Agents could add events but not change them, and could
only read the timetable. Will had also said to go ahead with new ideas, and that he would ask for
changes or roll back. This decision has its own commit, so reverting that commit removes it whole.
- **Two new draft tools.** Like the other drafts, each is offered only for a source in the
  agent's scope, and Capabilities can switch it off. Agents whose scope already includes the
  calendar or the timetable get them too.
  - **Draft timetable slot** (`nexus.timetable.draft`). A weekly slot in my timetable (owner
    `me`) has a title, kind, weekday, start and end. It can also have a location, a module code
    already in the timetable, and first and last dates.
  - **Draft event change** (`nexus.calendar.draft_change`). It sets a new title, date, start
    or end for one event.
    - The agent names the event by a source handle that a calendar read issued in the same
      run, so it can change only an event it has read.
    - It works only on a one-off, timed event; a repeating or all-day event is refused.
    - Moving the start keeps the event's length unless the agent gives an end.
    - New times must be today or later, in workspace local time, as for a new event.
- **The user confirms each one** on its card in Chat. **Confirm change** shows each changed
  field as before → after; **Add to timetable** shows the slot. Nothing is written before then.
- **Never over an edit.** A change applies only at the revision the agent read, and only while
  each field it changes still holds the value the agent read (as a form's edit does, R7-7).
  Otherwise it is marked Conflict and the event keeps the user's edit.
- **Once only.** A slot's ID is reserved when it is drafted, as an event's is (DEC-094). A
  repeated or recovered confirmation finds that slot, or the change at the next revision,
  instead of writing again.
- **A repeated call stays one draft.** Live, Gemini repeated a correct draft call at every
  step until the run's step limit. The worker sends calls back without their arguments
  (DEC-093), and the result never said what had been drafted. Each draft result now says in a
  few words what it drafts, and not to draft it again. Repeating the same change in a run
  returns the existing draft and says so, even for an event or slot with its own reserved ID.
  This applies to every draft kind.
- **Not included.** Agents still cannot delete events or slots, change repeating events, or
  edit existing slots. Each would be a further draft kind.
- **Checks.**
  - Seven unit tests for the two writes, and 766 unit tests in all.
  - Four new journeys: confirm both drafts and repeat each, an edit made after the draft, and
    a crash after each write. The double also repeats each change.
  - 79 journeys across agents, messaging, skills, the calendar and the timetable, then the
    full suite: 244 passed and 4 skipped.
  - Live, with copies of Will's keys: `gemini-flash-lite-latest` made both drafts and answered
    after one draft each. Both were confirmed in the UI and written.

## DEC-114: Telegram and Discord show their own marks, and Messaging fills the centre

3 December 2026 (Claude Code, Opus 5.5, at Will's request: "Can we use telegram and discord app
icons? Please search the web and download them as assets if necessary", and, of Messaging,
"make the box bigger and in the centre. We're not saving space for other stuff on those pages,
are we?").
- **The companies' own marks**, in `apps/web/src/assets/brands/`.
  - Telegram's logo is `Logo.svg` from the logo pack on its screenshots page. Only the drawing
    program's comment, title and description were removed.
  - Discord's symbol is the Blurple (`#5865F2`) SVG from its branding page, byte for byte.
- **Used as each company asks.** Each mark sits beside the service's name: on the Messaging
  tabs, at the head of each platform's panel, and on the Connectors cards in Capabilities. It
  says where a connection goes, and nothing more.
  - Telegram: "Just make sure people understand you're not representing Telegram officially."
  - Discord: "Please do not edit, change, distort, recolor, or reconfigure the Discord logo".
    Its symbol is for use "only when the Discord brand is clearly visible".
  - Neither mark is recoloured, and neither stands for Nexus. The sources and terms are in
    `docs/licences.md`.
- **Messaging fills the centre.** The page is one centred column, up to 60 rem wide, and the
  platform's panel is as wide as the column. The agent and token fields sit side by side,
  40 px tall. On a phone they drop to one column.
- **Connectors are cards.** Telegram and Discord sit side by side, each with its mark.
- **A clash fixed on the way.** An unused rule for the old two-ring logo had the same class
  name and drew the marks on an accent square. That rule is removed, and the marks use the
  class `platform-mark`.

## DEC-115: Development runs have their own Windows app ID, so the taskbar shows Nexus

3 December 2026 (Claude Code, Opus 5.5, at Will's request: "Can we change the icon in the
taskbar too", with a screenshot of the installed Nexus showing Electron's atom).
- **The cause.**
  - Windows takes a taskbar button's icon from the Start menu shortcut with the same
    AppUserModelID.
  - Electron keeps a Start menu shortcut for the ID it shows notifications under.
  - Runs from the repository used the installed app's ID, `nexus.desktop`. So Will's machine
    had an `Electron.lnk` for that ID, pointing at the repository's `electron.exe`.
  - Windows gave the installed Nexus that shortcut's atom.
- **The fix.** Only the packaged app, from the zip or the installer, uses `nexus.desktop`, the
  ID the installer's shortcuts carry. `npm run desktop` and the tests use `nexus.desktop.dev`.
  Their notifications and taskbar buttons stay apart from the installed app's.
- **On Will's machine.** The stray `Electron.lnk` was moved out of the Start menu into this
  session's scratch folder, not deleted. The two `Nexus.lnk` shortcuts left both point at
  `C:\Program Files\Nexus\Nexus.exe`. The N should show once Nexus restarts. That has not been
  seen on his screen yet.
- **Still open.** The portable zip's `Nexus.exe` keeps Electron's own icon. Only the
  installer sets Nexus's icon on it (BACKLOG).

## DEC-116: Manuscript and Temporal may be run and used, never read

3 December 2026 (Claude Code, Opus 5.5, at Will's request: "You have full permission to open
Manuscript and Temporal and click around, see and test the features from there to copy here if
they aren't added already. Just please don't look at it's source code and copy, as I worked on
those projects before this hackathon.")
- **Allowed.** Claude Code may run Manuscript and Temporal, click through them, try their
  features and look at what they show, to bring features Nexus lacks into Nexus.
- **Still off limits.** Their source code, configuration, prompts, assets, bundles (including
  the packaged `app.asar` and its JavaScript) and Git history. Nexus's version of a feature is
  written fresh, from what the app shows.
- **Unchanged.** freellmapi and Clockwork stay named inspirations only, and the 2 December
  limits on Hermes, MausBot and OpenClaw stand.
- Recorded in `.kiro/steering/source-boundaries.md`, `AGENTS.md` (Source boundaries) and
  `docs/licences.md` (Pre-existing work).

## DEC-117: The graph counts Markdown links to notes

3 December 2026 (Claude Code, Opus 5.5, at Will's report: "The graph view of the University
folder workspace/vault in Nexus is not working. However, it works in Manuscript.")
- **The cause.** Nexus's graph drew a link only for a `[[link]]`. Will's University vault links
  its notes with ordinary Markdown links, 1,210 of them, most of the form
  `[text](../folder/note.md)`. So its 259 notes showed no links at all.
- **The rule.** A Markdown link (not an image) whose destination ends in `.md`, outside code,
  is a link between notes, the same edge kind as a `[[link]]`. Its path is decoded (`%20`) and
  read without its `#anchor`, first from the note's folder, then from the workspace's top (a
  leading `/` starts there too), matching case only when one note fits. Web addresses are not
  notes. A Markdown link to a note that does not exist is left out; it is not shown as a note
  not yet written.
- **The count.** 259 notes is right: the vault's other 212 Markdown files are in hidden folders
  (`.skb`), which Nexus never lists. With the rule, the vault's graph has 1,162 links between
  185 notes. Manuscript shows 185 items and 1,190 connections for the same vault.
- **Not yet.** Backlinks, rename and move still follow `[[links]]` only (BACKLOG).

## DEC-118: One word for making something: Add

3 December 2026 (Claude Code, Opus 5.5, at Will's request: "Make all the add buttons more
universal, in terms of naming as well. Standardise the wording. We currently have new, add,
create for creating new stuff. Stick to one word. Add this standardised wording bit to
agents.md." Will chose "Add" when asked.)
- **The rule.** Making something new says "Add", never "New" or "Create": buttons, menu items,
  commands, the shortcut list, hover tips, icon buttons' names, empty states and dialog titles.
  A popup that adds is titled "Add …" and confirms with "Add …"; the same popup editing says
  "Edit …" and "Save". "New" may still describe something ("New label", a review's "New issue
  NEX-2"), never start it.
- **Changed across the app.**
  - The side bar's + menu is named Add: Add note, Add issue, Add event. The command palette
    has Add note, Add issue, Add event and Add chat. The shortcut list's E is Add event.
  - Notes: Add note, Add folder, Add a note (the empty page), Add tab, Add your first note
    (Home), and the right-click menu's Add note and Add folder.
  - Projects: Add issue, Add project… and the Add project form. Calendar: Add event, Add timed
    event on …, Add event at … and the Add event popup, which confirms with Add event (Save
    event when editing). Timetable: the popup confirms with Add to timetable.
  - Agents: Add agent (Add agent or Save agent in its popup), Add skill. Chat: Add chat; a
    drafted note says Draft note, Add note and Added. Graph settings: Add group.
  - Messaging's Create pairing link and Create pairing command became Get pairing link and Get
    pairing command: they fetch a one-time code rather than add a thing.
  - Hints: "Add a workspace agent…", "Add an agent for this workspace.", "Add a Markdown
    skill…", "No notes yet. Add one below."
- Recorded in `AGENTS.md` (UI rules) and `DESIGN.md` (Standing rules). DEC-066's look (the
  accent and the plus) is unchanged.

## DEC-119: A quieter file tree, and notes renamed in the tree

3 December 2026 (Claude Code, Opus 5.5, at Will's request: "Make our folder section more similar
to Manuscript's folder section. It's "quieter" and cleaner", and "remove the rename button it's
unnecessary there". Will chose to keep the accent on the two add squares.)
- **Quieter.** No file icons. Names in the second ink at 13.5px, folders at 550 with a 12px
  chevron, faint indent guides. The open note is full ink at 650 on the hover fill instead of
  an accent tint. The file toolbar's tools are grey until hovered; Add note and Add folder keep
  the accent (DEC-066). This replaces the 2 December "readable at a glance" pass.
- **Bookmarks.** A bold heading with a chevron, open by default, then each bookmark by its name
  only (its path in the tip), in the tree's rows.
- **The workspace at the foot** shows up and down chevrons, as Manuscript's vault switcher.
- **Rename.** The note's header had the only Rename button. It is gone; the tree's right-click
  menu has Rename…, which turns the row into its name's field. Enter renames, Escape keeps the
  name, and leaving the field renames only when the name changed. A note with an unsaved draft
  cannot be renamed (the item is greyed with "Unsaved"). The rename reads the note's revision
  just before, so the server's revision check still applies, and a refusal (a taken name)
  shows under the field.

## DEC-120: The side bar's top and Home's hero stay put

3 December 2026 (Claude Code, Opus 5.5, at Will's requests: "When scrolling the left sidebar,
Nexus and the workspace section should be sticky", "Same with the Home page … That header bit
shouldn't be scrollable", "When left sidebar is minimised, expand sidebar button is cut off" and
a screenshot of the format list unreadable in a dark theme.)
- **Side bar.** The brand and the workspace switcher are one head, outside the Sections
  navigation, that stays at the top of the side bar when a short window scrolls it, as the
  foot already stays at the bottom. The switcher is still a button named "Workspace: …".
- **Collapsed side bar.** The expand button sits under the logo, in full view.
- **Home.** The hero (date, greeting, summary, shortcuts and clock) stays at the top while the
  cards scroll under it, with a hairline once the page has scrolled.
- **Dropdowns.** A select's open list takes the theme's colours from its options. The note's
  format box is see-through, so in a dark theme its list fell back to white behind light text.

## DEC-121: One way to add a schedule, in a popup with a category

3 December 2026 (Claude Code, Opus 5.5, at Will's requests: "instead of personal reminder and
morning brief, may be just have + Create schedule" and "When a new schedule is created it should
be a popup similar to how we add a new event, and add a class … beside the "Name" section have a
box for categories … Have save and cancel buttons". Will chose the Timetable's categories, with
the type as a separate choice and the category optional.)
- **One button.** Scheduled jobs has one Add schedule (DEC-118's word). The Personal reminder
  and Morning brief buttons are gone.
- **A popup.** Add schedule opens a modal, as Add event and Add class do. It holds the name
  with Category (optional) beside it; the type, Reminder or Morning brief (a brief needs an
  agent); the reminder's text, or the brief's agent and extra instructions; Repeats, the date or
  day, the local time and the time zone; Destination with Enabled beside it; and the next runs,
  worked out as the timing changes. Cancel and Add schedule (Save when editing) sit at the foot.
  A job's Edit opens the same popup. The name and the timing follow the type until they are
  changed: a reminder starts once, tomorrow at 15:00; a brief daily at 08:00. Agents' "Schedule
  a morning brief" opens the popup as a brief for that agent.
- **No separate preview step.** Preview schedule and Save and enable are gone. The next runs
  show while the popup is open, and saving with Enabled cleared keeps the job paused.
- **Categories.** A job may carry one of the Timetable's categories: Classes, Extracurricular,
  Social, Wellbeing, Life admin, Work or Other. There is no Study category, although the
  question put to Will listed one. The category shows as a chip beside the job's name. It is
  optional in the schema (`category`), so existing jobs read unchanged.

## DEC-122: Remove a workspace from the list

3 December 2026 (Claude Code, Opus 5.5, at Will's request: "Also add a feature to remove
workspaces." Will chose Remove from list: the folder stays on disk.)
- The Workspace page's Recent list has a remove button (×, named "Remove <path> from the list")
  at the end of every row but the open workspace's. It takes the path off the profile's
  `recent.json`. The folder, its notes and its `.nexus` data stay as they are, and a note says
  so: "Removed … from the list. The folder is still on disk, and Open a folder brings it back."
- The open workspace cannot be removed. The service refuses with 409 CONFLICT: "This
  workspace is open. Open another one before you remove it from the list."
- The switcher's list then leaves it out. Opening the folder again puts it back at the top.
- New route: `POST /api/v1/workspace/forget` with `{ path }`, answering `{ recent }`.

## DEC-123: GitHub links and tables in a note, as Manuscript shows them

3 December 2026 (Claude Code, Opus 5.5, at Will's request: "in the notes page, make it show
GitHub links better and also tables like Manuscript", with screenshots of a note in each app.)
- **GitHub addresses.** A bare address on github.com (`https://…` or `<https://…>`) shows as
  GitHub's mark and a short bold name on a soft fill, in the preview and in Live Markdown away
  from the cursor. The name follows Manuscript's: the repository (`harbour-survey`), with its
  branch (`harbour-survey (main)`), a folder or file in it (`tides · harbour-survey`), an issue
  or pull request (`harbour-survey#12`), a commit (`harbour-survey@0123456`) or the account. A
  link with its own words (`[project board](https://github.com/…)`) keeps them, led by the mark.
- **Opening one.** In the preview a click opens it as any link does. In the editor a click puts
  the cursor there, which shows the address to edit; Ctrl+click (Cmd+click) opens it.
- **The mark** is GitHub's own Octicons `mark-github`, unchanged: black in light themes, white in
  dark ones, as GitHub's logo terms ask, and only beside a link to GitHub (`docs/licences.md`).
- **Tables.** In Live Markdown a GitHub-flavoured table away from the cursor is drawn as a table,
  as the preview draws it, with each column's alignment and its cells' bold, italics, code,
  strikethrough, links and note links. A click in it, or the cursor reaching it, shows the
  Markdown to edit. The table is built from elements, never from HTML.
- Other bare addresses in Live Markdown are now coloured as links.

## DEC-124: A timetable block opens a popup, as Temporal's

3 December 2026 (Claude Code, Opus 5.5, at Will's request: "May be a full popup is better for
the Timetable page when clicking onto a block rather than just something on the bottom right.
Copy Temporal's UI where relevant and applicable", with a screenshot of Temporal's class popup.)
- **A centred popup** replaces the small panel in the bottom right corner. It is named by the
  block's title, closes with Escape, the close button or a click outside, and gives focus back
  to the block.
- **Chips** under the title: the kind in the block's colour (Lecture, Gym…), Classes for a
  class, and Weekly.
- **Rows led by icons**: the date the block was opened on with its times and length ("Monday
  30 November · 09:15 – 10:45 · 1 hour 30 min"); how it repeats, with its dates and, when it
  has both, which week this is ("Every Monday · 28 September to 11 December 2026 · week 10 of
  11"); the module's code and name; the place; and whose block it is.
- **Notes** on their own fill: the block's notes, or "No notes for this class yet." Add notes
  (or Edit notes) writes them in place, with Cancel and Save notes, without opening the form.
  Temporal's notes are separate documents; a block's notes stay one text field here.
- **The foot**: Delete on its own at the left, in red, then Duplicate and Edit. Delete asks
  first ("Delete … from every week?", Keep or Delete). Duplicate opens Add to your timetable
  filled from the block, so nothing is added until Add to timetable.
- Temporal's module link is left out: Nexus has no page per module.

## DEC-125: The editor's right-click menu, as Manuscript's

3 December 2026 (Claude Code, Opus 5.5, at Will's request: "Make right clicking on a note more
similar to manscript (like icons etc)", with screenshots of both menus.)
- **Icons on every item.** Format, Paragraph and Insert have their own icons and a chevron at
  the end, as groups.
- **The menu reads:** Add note link (`[[`), Add external link (Ctrl+Shift+K), Search for "…";
  Extract selection to a new note…, Ask about the selection; Format, Paragraph, Insert; Cut,
  Copy, Paste, Select all.
- **Search for "…"** opens search with the selection's first line typed in. Without a selection
  it reads Search notes.
- **Extract selection to a new note…** asks for a name. It suggests the selection's first line,
  without Markdown marks and cut at a word. It adds the note beside the open one, with the
  selection as its text, and puts a link to it in place of the selection. The link uses the
  note's name, or its path when another note has that name. A taken name is refused under the
  field.
- **Ask about the selection**, the floating bar's chat button, is in the menu too.
- **Paste** replaces Paste as plain text. The editor holds Markdown, so every paste is plain text.
- **Left out:** Manuscript's Make a card, Generate and AI items. Nexus has no cards, and Ask
  covers the chat.

## DEC-126: The graph, as Manuscript's: clusters, a quieter drawing and insights

3 December 2026 (Claude Code, Opus 5.5, at Will's request: "Manuscript's graph views are so much
nicer (screenshot 22 and 23) compared to ours (screenshot 24 and 25).")
- **Clusters.** The notes and issues fall into clusters: groups linked more among themselves than
  with the rest. Louvain community detection finds them, taking the nodes in a fixed order, so
  the same graph always gives the same clusters. Each cluster is named after its hub, the member
  with the most links inside it. Tags, attachments and notes not yet written take no part, so
  the filters never change a cluster.
- **Colour nodes**, under the title, chooses what a node's colour shows: its cluster (the
  default), its top-level folder (the old Colour by folder) or its type. The seven largest
  clusters have a hue each and the rest are slate. Colour groups still come first. A stored
  Colour by folder switch that was off reads as Colour by type. The local graph beside a note
  takes the same colours.
- **The key above the drawing** lists the clusters, largest first, with their sizes. Pressing one
  lights its members up while the rest steps back. Pressing it again, Show all, a click on the
  empty canvas or Escape puts them out. Beside it are the kinds of line in view: a link someone
  made is solid, a mention of an issue's key dashed, and a tag's or attachment's line dotted.
- **Insights**, beside the drawing and above the selected item, after Manuscript's study
  prompts. Up to eight suggestions, taking each kind in turn:
  - *Bridge:* an item whose links reach two or more other clusters ("Explain how “X” connects
    its cluster with the “Y” and “Z” clusters").
  - *Connection:* two items, not both issues, that share at least two links but do not link to
    each other. They are ranked by Adamic and Adar's score, so a shared hub counts for little,
    weighed by how much of the two items' links they share ("A connection you might have
    missed: “A” and “B”").
  - *Cluster:* a cluster of six or more members joined by under a quarter of the links they
    could have ("Tie together the “X” cluster", with its cohesion).

  An index, an item linked with over a quarter of the rest and with 30 links or more, is never
  a bridge or one end of a connection: it joins everything by design. Show in graph selects the
  subject, lights up the nodes it is about and centres the view. Open opens it.
- **A quieter drawing.** The drawing sits on the page, not in a box. Links are a neutral grey,
  labels sit beside their nodes, and hubs grow a little more with their links. A note with no
  links is a plain ring: the dashed ring drew as broken arcs at small sizes.
- **The filters** (Issues, Tags, Attachments, Unlinked notes) are checkboxes under the title, as
  well as in the settings panel. Find in graph and Show as list moved beside the title, and the
  counts sit at the end of the filter row.
- **Left out:** Manuscript's module filter and its Between modules tab (Nexus has no modules), and
  its inferred and ambiguous relations (every link in Nexus is written). Unlinked notes stay
  shown at first, as Obsidian shows orphans, where Manuscript hides them.

## DEC-127: The making-of sample holds the repository's own documents

4 December 2026 (Claude Code, Opus 5.5, at Will's request: "update "The making of Nexus"
workspace which serves as the example data for our knowledge base app with the same docs that we
use to develop it.")
- **What it holds.** `samples/making-of-nexus/Repository/` is a copy of the documents Nexus is
  built with: the root documents (README, AGENTS, CLAUDE, DECISIONS, FEATURES, STATE, DESIGN and
  BACKLOG), `docs/`, and Kiro's steering and specs, with a Repository index note that lists
  them. The sample's own short story notes stay as they were, and Start here links the index.
- **How it is made.** `node scripts/sample-docs.mjs` replaces the folder from the repository.
  Only Markdown is copied, each document in its own place, so the documents' links join them in
  the graph. Kiro's `.kiro/` becomes `kiro/`, as Nexus leaves folders that start with a dot out
  of a workspace, and links into it follow. A local path's user folder becomes
  `%USERPROFILE%`. The script writes nothing if a document looks as if it holds a key or a
  personal email address. Saved reference pictures (`docs/design/references/`) are left out.
- **When.** Run it after the documents change, before a demo or a milestone. The copy is a
  snapshot, not kept in step on every commit.
- **The graph.** The index links every document, so it is an index in DEC-126's sense: never a
  bridge or one end of a suggested connection. The sample's insights then suggest, for example,
  linking DECISIONS with the source-of-truth map, and FEATURES with STATE.

## DEC-128: Nexus's icons come from Will's logo on a transparent background

4 December 2026 (Claude Code, Opus 5.5, at Will's request: "I've added a background removed
version for our Nexus logo … Can you change the in-app logo icon and taskbar icon to it. If I like
it we'll keep it, if not we won't.")
- **The source** is `assets/brand/Nexus logo background removed.png`: the N alone, 1254 px, on a
  transparent background. The navy-field logo (`nexus-logo-source.png`, DEC-065) stays as the
  Apple touch icon's source, as iOS fills transparency with black.
- **Cut from it**, with the N filling nine tenths of the side and no tile: the window, taskbar
  and installer icon (`icon.ico`, 16 to 256 px, and `icon.png`), the favicons, and the side bar
  mark (`logo.png`). The N stays clear on light, dark and Nexus's own side bar at 16 px.
- **Made by** `scripts/brand-icons.ps1`, which Windows runs with its own System.Drawing, so a
  new logo needs one command. Pixels are scaled premultiplied, so the N's edges keep their colour.
- **On trial.** It is one commit, so reverting it brings the navy tiles back. An installed Nexus
  shows the new taskbar icon once its installer is rebuilt.

## DEC-129: The desktop window has no menu bar

4 December 2026 (Claude Code, Opus 5.5, at Will's request, a screenshot of File, Edit, View and
Window circled: "remove".)
- **No menu.** On Windows and Linux the desktop app sets no application menu, so the window shows
  only its title bar above Nexus's own side bar, and Alt shows nothing. macOS keeps its menu,
  which sits in the system's bar.
- **The useful keys stay.** The page keeps its own editing keys (copy, paste, undo and the rest
  work in text without a menu). The window handles the few the default menu gave: Ctrl+= or
  Ctrl++ to zoom in, Ctrl+- to zoom out, Ctrl+0 to reset, F11 for full screen, and, in a run
  from the repository only, Ctrl+R to reload and Ctrl+Shift+I or F12 for the developer tools.
- **Ctrl+W no longer closes the window,** which the default menu's Close did.

## DEC-130: Switch workspaces from a popover, and manage them in Settings

4 December 2026 (Claude Code, Opus 5.5, at Will's request, with screenshots of Manuscript's vault
menu and of the Workspace page: "allow the user to switch workspace (vaults) without having to
also go to a dedicated workspace. Do so like Manuscript", and "Settings -> Workspace page is
redundant… Remove that page".)
- **One popover, two buttons.** The side bar's workspace button and the notes tree's foot open the
  same menu: Open now (the workspace's name and folder), Show the workspace folder (in a browser
  tab, Copy the folder path, since a page cannot open a folder), Recent workspaces (one click
  opens one), Open folder as workspace (the folder dialog) and Manage workspaces. From the side
  bar, a switch goes Home; from the notes tree it stays in Notes, as Manuscript's does.
- **Settings' Workspace is the only Workspace page.** It shows the open workspace's name, folder
  and time zone, then Open a folder, Try the sample and Recent. The old page's address,
  /workspace, and every link that led there, including the sections that need a workspace while
  none is open, now open Settings at #settings-workspace, with focus in Folder path where it was
  before. Manage workspaces goes there too.
- **Show the workspace folder** asks the desktop app's main process to open the folder in the
  file manager. It accepts only an absolute path to an existing folder, never a file, so it
  cannot be used to run anything.
- **The keyboard shortcuts button moved** from Home's header to the side bar's fixed head, beside
  the collapse button, so it is on every page and does not scroll away. In the collapsed rail the
  two buttons stack above the workspace tile and nothing overlaps.

## DEC-131: Corner cards say what was done, with Undo and Redo

4 December 2026 (Claude Code, Opus 5.5, at Will's request, with Temporal's "Task deleted · Undo"
and "Undone: Deleted task · Redo" cards for reference: "when an action is done like
creating/adding, deleting/removing, changing/updating, undoing and re-doing, a card should pop up
in the bottom right temporarily… this isnt just restricted to removing a workspace".)
- **A card for each action.** Adding, deleting, removing, changing, undoing and redoing show a
  short card at the bottom right, above the agent activity card, saying what happened in words
  (Removed “second” from the list. The folder is still on disk.). At most three show at once; a
  card goes after five seconds, or nine when it offers a button, and stays while the pointer or
  focus is on it. Errors are cards too, announced as alerts; the rest are status messages.
- **Undo where it can be undone.** An action that can be reversed offers Undo; Undo shows
  Undone: … with Redo, and Redo shows Redone: … with Undo again. Ctrl+Z undoes the latest one and
  Ctrl+Shift+Z or Ctrl+Y redoes it, outside text fields, the editor, dialogs and menus, where the
  keys keep their own meaning. Nexus remembers the last 30 actions this way, until the page
  reloads.
- **Removing a workspace from the list can be undone.** Undo puts the entry back in its place by
  when it was opened, through a new POST /api/v1/workspace/remember, which takes the path and the
  time it was last opened.
- **Every page, the same day.** The cards replace the board's own Undo bar and the lines that
  said what was done under a page's heading or in a dialog.
  - Board and issues: moving an issue, by drag, keys or menu, can be undone and redone. So can
    a change to its title, status, priority, assignee or due date, renaming a project and
    archiving a board. Undo on a new issue deletes it. Deleting an issue or a board says so,
    without Undo.
  - Notes: moving a note to Recently deleted or the archive, restoring it, moving it, renaming
    it and bookmarking it can all be undone and redone. A new note, folder, duplicate, merge,
    extracted note, restored version and a note deleted for good say so.
  - Calendar and timetable: adding, changing, dragging and deleting an event or a block can be
    undone and redone. Undoing a deletion adds the event again, with a new id.
  - Scheduled jobs and Capabilities: pausing or resuming a job and turning a tool or skill on or
    off can be undone and redone. Saving, running, removing, installing and uninstalling say
    so, as do agents, keys, providers, artefacts, chats (renaming a chat can be undone) and
    messaging.
- **An undo works from the latest copy.** It reads the item first and changes only the fields
  the action changed. Issues and events also check that those fields still hold what the action
  left, so an undo never overwrites a later edit to them. When an undo cannot be done, for
  example because the item has gone, a card says why (Could not undo: …).

## DEC-132: Notes open in Edit, in the tab in view, with folders folded on a first visit

4 December 2026 (Claude Code, Opus 5.5, at Will's request: "When a file note is opened in the
Notes page, it should always be opened in edit mode with live preview on", "when the user has a
file open, and another file is clicked, the new file should be opened (in the same tab), not as a
new tab", "When a new workspace is opened/opened for the first time, always have the folders
collasped", "Format, Paragraph, Insert should open on the side when hovered" and "Also no "..."
in buttons".)
- **Edit with live preview.** A note opens in Edit, with live preview on unless it was turned
  off with the pilcrow, which Nexus remembers for the profile. A link to a heading, a line or a
  reviewed change still opens Preview at that place, as the jump needs the rendered note.
- **The tab in view.** A note opened from the tree, a link, search or Recent notes replaces the
  note in the tab in view, as Manuscript's tabs do. A note that has a tab switches to it. Ctrl,
  Cmd or the middle button, the tree's Open in new tab, a new note and a reopened tab give the
  note a tab of its own, and a tab with an unsaved draft is never replaced.
- **Folders folded on a first visit.** The first time a workspace's notes are shown, every folder
  is folded. After that the tree opens as it was left, remembered for each workspace in this
  browser profile, so opening a folder once keeps it open.
- **Format, Paragraph and Insert open beside the menu.** In the editor's right-click menu each
  group is a row with a chevron. Resting the pointer on it opens its items beside the menu, to
  the right, or to the left where the window ends, and higher where it would run off the bottom,
  so it is never cut off. A click on the row does nothing else. A click, → or Enter opens the
  group and moves into it, and ← or Escape come back. Each item has an icon and its shortcut or
  Markdown mark (Ctrl+B, `#`, `- [ ]`, `---`). Search for "…" drops Markdown's marks, so a search
  finds the words.
- **No "…" in buttons or menu items.** A button or item names its action: Rename, Delete, Add
  project, Choose a folder, Saving. The "…" stays only where text is cut short and in loading
  lines (Opening editor…).
- **The browser journeys** keep Preview and open folders through two test-only variables,
  NEXUS_NOTE_OPENS_IN and NEXUS_FOLDERS_START, as they do for autosave and live preview, and
  tests/e2e/notes-defaults.spec.ts runs with the product's defaults.

## DEC-133: A UI rules file, and pages that fill the width

4 December 2026 (Claude Code, Opus 5.5, at Will's request, with a screenshot of the Agenda in a
narrow column: "should take up whole space. I feel this is a repeated UI issue. Make sure other
pages are also take up the full screen where appropriate", and "Honestly we might need to create
a UI rules file at this point".)
- **`docs/ui-rules.md`** lists every rule for what a person sees, grouped as words, look,
  layout, feedback and checking a change, each with the decision behind it. `AGENTS.md`'s UI
  rules point to it as part of the project rules and repeat the three most often missed;
  `DESIGN.md`'s standing rules point to it; `.kiro/steering/ui.md` brings it into Kiro's context
  for files under `apps/`, `tests/e2e/` and the specs' designs.
- **Pages fill the width.** A page of lists, tiles, a board, a calendar view or a table uses the
  whole content area: the Agenda, Agents, Scheduled jobs, Capabilities, Artefacts, Keys,
  Notifications and Projects no longer stop at 720 px to 76 rem. Only running text keeps a
  reading width: a note, a chat transcript, a paragraph of help. Settings, Messaging (Will, 3
  December: "bigger and in the centre") and Home stay centred columns by design.

## DEC-134: Examples to start from: Chat's questions and Add examples

4 December 2026 (Claude Code, Opus 5.5, at Will's request: "in the chat page show example sample
questions. Especially the artefact related bit", and "remove all agents, scheduling and
capabilties that I have created installed… Leave those pages as blank, and have a button where if
the user clicks some present agents, scheduling and capabilities are placed/populated. This is so
that the demo can be easier". Will chose one button per page, each filling just that page.)
- **Chat's examples** sit under a new chat's composer in two groups. Make something: an HTML
  poster and an HTML bar chart, which Chat previews beside their code (DEC-055), and a note it
  drafts for Create. Ask about this workspace: recent decisions and open work (Ask, with
  citations) and what is due across projects, calendar and timetable (Chat, which asks to read
  the workspace first). A click puts the words in the composer in the mode that answers them
  and remembers that mode; nothing is sent until Send. The words avoid the ones that make a chat
  turn reach for tools, so the page and the chart stream in as they are written.
- **Add examples** is on the empty Agents, Scheduled jobs and Capabilities pages, beside Add.
  - Agents: a Morning briefer, a Project tracker and a Note gardener, each with a persona,
    sources and an avatar, on Auto routing.
  - Scheduled jobs: a daily morning brief at 08:00, a daily "Plan tomorrow" reminder at 21:00
    and a Friday "Weekly review" reminder at 16:00, all delivered in Nexus. The brief adds the
    Morning briefer when the workspace has none.
  - Capabilities: three skills Nexus wrote (Meeting notes, Status report and Weekly review)
    in the workspace's skill library, switched on for the agent in view, or for a Project
    tracker added when there is no agent.
  Nexus wrote every example, and nothing is fetched, so they work offline. The button shows only
  while its page is empty; an agent the workspace already has by name is reused, not added
  again, and a note that already has a skill's name is kept as it is.
- **The composer's placeholder** no longer names the kickoff sample in every workspace: Ask
  says "Ask about your notes, issues and projects", and Edit "Describe the change to your notes
  or issues".

## DEC-135: The graph laid out and drawn after a side-by-side look at Manuscript's

4 December 2026 (Claude Code, Opus 5.5, at Will's request: "Please compare Manuscript's graph in
detail. Then look at ours. Create a list of everything that's different in a detail granular
fashion… why our graph looks ugly compared to Manuscript's when on the same workspace vault
(unlinked notes removed)". Will chose a list and the changes, each change in its own commit.)
- **How it was compared.** Claude Code ran Manuscript with a throwaway profile on a copy of the
  making-of sample, opened its graph with unlinked notes hidden, and took screenshots of its window
  as opened, hovered and zoomed, beside Nexus's graph of the same copy at the same size. Nothing
  of Manuscript's was read (DEC-116). `docs/design/graph-comparison-2026-12-04.md` lists every
  difference found and what became of it.
- **The layout is a velocity simulation in an open plane**, as d3-force and Obsidian's graph are,
  in place of Fruchterman and Reingold's inside the box. Every node pushes every other away,
  computed with Barnes and Hut's quadtree, a well-linked node a little harder. A link pulls its
  ends to a rest length, more weakly between well-linked nodes, and the end with fewer links
  moves more. Each cluster's members are drawn gently towards the cluster's middle. A pull to the
  middle, a little harder up and down, gives the drawing the box's shape, and the result is
  fitted to the box. With the old layout, a cluster linked to a hub sat on the hub and pushed the
  hub's own notes out into a ring round it (Repository index in the sample); each cluster now has
  a place of its own, and a hub's notes gather round it. The same graph still gives the same
  drawing, 500 nodes still lay out in well under the 1.5 s the tests allow, and drags, warm starts,
  the opening glide and Animate work as before.
- **The layout covers what the switches show.** With Issues or Unlinked notes off, those nodes no
  longer keep their places in the layout, so the drawing has no holes where they were and fills
  the canvas. Turning a switch re-forms the drawing from where it is. A search still only hides,
  so typing never moves the drawing. This replaces DEC-059's layout point.
- **Sizes say how linked a node is.** A node's radius grows with the square root of its links
  from a smaller start, up to 80 links: a note with one link has a radius of about 3.5 px and a
  hub of 60 about 14 px, where before every radius was 5 to 14 px and the drawing looked like a
  field of dots of one size.
- **A canvas, and deeper colours.** The drawing sits on a soft fill with rounded corners, as the
  Insights and side panels beside it do, so it reads as one surface. In the light themes a
  cluster's or a group's colour is its data hue with a sixth of the ink mixed in, so a drawing
  of many nodes reads as ink rather than as bright dots; the key's dots, the settings panel's
  colours and the local graph match. The dark themes keep the hues as they are.
- **Hover keeps the colours.** The node under the pointer, or in focus, keeps its own colour
  inside its ring, where it used to turn the accent colour behind a blurred glow; its neighbours
  keep theirs, its links are drawn in dark ink, and the rest of the drawing turns a quiet grey
  with its links faded. Before, the rest faded to a fifth of its strength and left pastel
  ghosts of every colour. A selected node no longer turns black, and an insight or a cluster
  lights its nodes up the same way.
- **More room for the drawing.** The zoom controls and the key to the kinds of line float in the
  canvas's lower corners, as a map's key does, instead of taking a row each under and above the
  drawing; the clusters' key stays above it. At 1360 × 816 the drawing is 544 px high, where it
  was 480.
- **Labels are regular weight and cut at a word.** A label's type is regular, not medium, and a
  little lighter than body text, so a drawing of twenty labels no longer reads as a wall of bold
  type. A title longer than 28 characters is cut at the last word that fits, with an ellipsis
  after it (“Personal agent platform…”), where before a title over 26 characters was cut
  after its 25th, often in the middle of a word. The side panel and the node's accessible name
  still give the whole title.
- **No hover tip on the drawing.** The app's hover tip, which names an icon-only control after a
  moment, also named the node under the pointer (“Note: Repository index, 108 links”) in a dark
  box over the labels of its neighbours. The drawing already labels that node in bold and the
  side panel describes it, so nothing inside the drawing shows a hover tip now; the tips
  elsewhere are unchanged.
- **The highlight ends when the pointer leaves the node.** Before, it lasted until the pointer
  left the whole drawing, so after one hover the drawing stayed grey while the pointer crossed
  empty canvas, and through a zoom. Now it ends 150 ms after the pointer leaves the node, unless
  the pointer reaches another node first, so crossing the gap between two nodes does not flash.
  The node stays selected, and a node with keyboard focus keeps the highlight its focus gave it.

## DEC-136: The graph is one round ball, on a darker ground in the dark themes

4 December 2026 (Claude Code, Opus 5.5, at Will's request after seeing DEC-135's graph of his
vault beside Manuscript's: “It's very good … Can you please make background darker and make
the graph more circular like screenshot 2”.)
- **Round.** The pull to the middle is the same every way and much stronger (0.7 where it was
  0.12, in the plane's units), and a node's push reaches only three link lengths, as d3-force's
  `distanceMax` allows. Before, every node pushed every other however far, so the main part of a
  vault pushed a separate part far off to one side, as Will's screenshot showed, and the pull
  was harder up and down, so the drawing took the canvas's wide shape. Now the whole
  graph settles as one ball, each cluster a region of it and a separate part against its rim, as
  in Manuscript's graph. A unit test draws three clusters and a separate star and checks that the
  drawing is about as tall as it is wide and the star lies within two link lengths of the rest; it
  fails on the old settings. The round drawing is fitted to the canvas's height, so a wide canvas
  has room either side, as Manuscript's has. The forces in the graph's settings still scale these.
- **A darker ground in the dark themes.** The drawing sits on three parts of the theme's darkest
  tone to one of the page's, so it is darker than the page round it, as Manuscript's is; before,
  it was a little lighter. The light themes keep their soft fill, already darker than the page.

## DEC-137: A mode switch in the composer changes words, never places; the chat examples are one size

4 December 2026 (Claude Code, Opus 5.5, at Will's request: “I don't like the way the chat box
moves a bit when switching between ask edit and chat. The text input box shouldnt change nothing
should change in terms of location. fixed position for everything please, only the texts should
change”, “make the boxes even” and “remove the bracket section”.)
- **The new chat starts at a fixed height.** It was centred in the pane, so whenever a mode's notes
  under the box were a line taller or shorter, the box moved by half of that: up to 18 px between
  Ask, Edit, Chat and Agent. It now starts a set distance from the top.
- **The notes under the box keep one height.** The chips are one row that never wraps: a long
  workspace or model name ends in an ellipsis. In Agent mode the agent menu stands in that row,
  where the model chip was, instead of in a row of its own. Every mode's notes are drawn in the
  same spot and only the current mode's show, so the notes are as tall as the tallest mode's in
  every mode, and nothing under them moves either. The agents are loaded in every mode for this.
  The suggested follow-ups in a conversation no longer hide in Agent mode, so the box above which
  they sit does not jump there. This holds on Home, in the dock and in a conversation too: they
  share the composer.
- **Placeholders.** Chat's no longer adds “(Enter to send, Shift+Enter for a new line)”: people who
  use chat apps know it. A new chat's Ask placeholder is “Ask about your notes, issues and
  projects”; “Ask a follow-up” is kept for a conversation that has something to follow.
- **Even examples.** The two groups of examples share one grid, each group a subgrid, and the
  grid's three rows of tiles share the height of the tallest tile, so all six tiles are one size
  and line up in rows. Before, each group was a column of its own, and a tile was as tall as its
  text (81 to 117 px at the chat page's default width). In a narrow pane the groups stack and the
  tiles stay one size.
- An end-to-end test switches through the four modes and chooses an agent, and checks that the
  box, the chips, the notes and the examples keep their places and sizes, and that the six tiles
  are one size in three rows.

## DEC-138: Delete and remove are red with the bin, always, and every delete asks in a popup

4 December 2026 (Claude Code, Opus 5.5, at Will's request: “Delete UI should be standardised …
Bin icon and red colour should be the standard across the whole project. Sometimes there's no
bin icon, sometimes there's no red colour on the button, sometimes the red colour only appears
when hovered. Make it standard.” and “when deleting a chat, the confirmation should be a popup.
All delete confirmations should be a popup across the whole app as a standard.”)
- **One look.** Every control that deletes or removes something shows the bin and is red all
  the time: a text button is red on a soft red fill (`btn-delete`), an icon button a red bin
  (`icon-btn is-delete`), a menu item red with the bin (`danger`). Before, the calendar's Remove
  date was a plain button, the chat's, the jobs' and the keys' bins were grey, the Agents page's
  and a board card's bins turned red only under the pointer, a label and a checklist item had a
  “Remove” link, an x removed a checklist item, a property, an issue's link, a step of the
  fallback chain, a graph group and a recent workspace, and Delete board was red words with no
  icon. Menus with a delete have an icon on every item now, so the words line up.
- **Every delete asks in a popup.** `ConfirmDelete` is the one popup: the question as its title,
  what goes and whether it can come back, Cancel focused first so Enter does not delete, and a
  solid red button with the bin that names the action. It replaced the rows of Delete and Keep
  in the page (a chat, a scheduled job, a key, a timetable block, a calendar event, a note in
  Recently deleted, a Telegram or Discord bot) and the browser's confirm box (the selected keys,
  a provider on the Keys page, a timetable module). The popups that already asked (an issue, a
  board, an agent, a note) have its look. A popup over another popup (an event, a block, the
  Modules list) stands beside it in the code, so Escape closes only the top one.
- **Three deletes ask now that did not:** removing an artefact's reference, uninstalling a skill
  and Settings' Remove provider, which deleted a saved key at once. Removing a part of what is
  being edited (a label, a checklist item, a property, a graph group, a step of the chain) and
  taking a folder off the recent workspaces still act at once.
- **The words match what happens.** A timetable block and a calendar event can be undone from
  their corner card, so their popups say so; the event's said “This cannot be undone” before.
  The note panel's Move to trash is Delete note, with the file tree's popup and words.
- **A guard.** A unit test reads the web app's source with Vite's parser and fails a delete or
  remove button or menu item without the bin or the red, and any `window.confirm`; it also
  checks that it catches a planted bad control. `docs/ui-rules.md`, `AGENTS.md`, `DESIGN.md`
  and the Kiro steering hold the rule.

## DEC-139: Every Add asks in a popup, opened from the top right; several kinds share one Add

4 December 2026 (Claude Code, Opus 5.5, at Will's request: “Change it from one "Add" (add
something) instead of two. It should be a dropdown where the user can choose between workspace
file and HTTPs link. When either is clicked it should be a pop up like every other add feature.
Every add feature should be standardised.” and, on the Projects page's Add project form, an
arrow to the top right with “pop up”.)
- **The rule.** Adding a thing opens a popup titled Add, with Cancel and the plus button in its
  foot, its first field focused. A page's Add is the last control at the right of its head, a
  section's at the right of its heading, and a board column's or a Home card's plus at the right
  of their heads. A page that adds more than one kind of thing has one Add with a menu of them.
- **What changed.** Six adds were forms or fields in the page: Projects' Add project (a form at
  the foot of the list), Artefacts' two buttons and the form they unfolded, Settings' Add
  provider (a form under the providers), an agent's Add skill (a form that unfolded in its
  panel), a board column's plus (a title field at the foot of the column that added on Enter)
  and Home's Add a task for today (a field at the foot of the card). Each is a popup now.
  Artefacts has one Add, whose menu offers Workspace file and HTTPS link; Projects' Add project
  sits at the top right; Settings' Add provider sits at the right of the AI provider heading.
- **One Add issue.** A column's plus and Home's plus open the board's Add issue popup, started
  from the column's status or from today's date, so there is one way to add an issue. This
  replaces the wireframe features' Requirement 9.1 (“opens nothing else”), amended to match.
- **What stays in place.** A part of what is open for editing is added where it shows: a label or
  a checklist item, a property, a linked note, a step in the fallback chain, a colour group, a
  module in the Modules popup, a block's notes. Opening a folder as a workspace and copying the
  sample are not adds, and keep their forms on the Workspace settings.
- `docs/ui-rules.md`, `AGENTS.md`, `DESIGN.md` and the Kiro steering hold the rule.

## DEC-140: A folder's menu is Manuscript's: Move folder to, Copy path, Rename (F2) and Delete (Del)

4 December 2026 (Claude Code, Opus 5.5, at Will's request: “Write clicking onto a folder in
notes page should be closer to Manuscript”, with two screenshots of Manuscript's folder menu.
Nexus's menu was looked at in the screenshots only; Manuscript's code was not read, DEC-116.)
- **The menu.** Right-click (or the row's ⋯) on a folder in the notes tree opens, each item with
  its icon: Add note, Add folder, Move folder to; Bookmark, Copy path, Show in system explorer
  (in the desktop app only); then Rename (F2) and Delete (Del), Delete red with the bin. A note's
  menu gains the same F2 and Del hints. F2 and Delete work on a focused row without the menu; the
  hint is `aria-keyshortcuts`, so the item's name stays Rename or Delete.
- **Copy path** is a group, as Manuscript's: Relative path (in the workspace) or Full path (on
  disk, when the service knows the folder). The note's Copy path is the same group.
- **Move folder to** asks in a popup of the other folders, with a search box; the folder itself,
  the folders in it and its own parent are not offered. Rename edits the name in the tree.
  Both move every note in the folder in one rename, and say so in a corner card with Undo.
  Nothing moves while the folder has an unsaved draft, a link that would lead to another note or
  a conversation that cites a note in it, as for one note (the manuscript-inspired spec).
- **Delete** asks in a popup (DEC-138) and sends each note in the folder to Recently deleted, then
  removes the empty folders. Undo restores the notes, and the folders with them; restoring a note
  from Recently deleted now makes its folders again when they are gone. A folder holding anything
  that is not a note (a picture, a hidden file) is refused, because Recently deleted keeps only
  notes.
- **A link check fixed on the way.** Moving a note compared each link's target before and after
  the move by path, so a note that another note linked to by name could never move, though the
  link still led to it. The check now follows the moved notes: it refuses only a link that would
  lead to a different note, or to none. This holds for one note and for a folder.
- **Windows.** The watcher holds a handle on every folder it watches, and Windows will not rename
  a folder with a handle open inside it. A folder's move and delete let go of its watch first and
  take it up again after (`WorkspaceService.releaseWatch`); without that the move failed with
  “Another program has the folder open”.
- Routes: `POST /folders/move` (`{ workspaceId, path, parent, name }`) and `POST /folders/trash`
  (`{ workspaceId, path }`). Tests: `server/src/workspace/folder-actions.test.ts` (with the
  watcher running) and `tests/e2e/folder-menu.spec.ts`. `docs/ui-rules.md` holds the menu rule.

## DEC-141: The github.io site is a project page with a download, not the app

4 December 2026 (Claude Code, Opus 5.5, at Will's request: "I want this deployed as a github.io
if possible". Asked what the site should be, Will chose a project page with the download, and to
push `main` first.)
- **Why not the app.** GitHub Pages serves static files only, and every page of Nexus reads and
  writes through its local service (Fastify on `127.0.0.1`, DEC-005). The UI alone would load
  and then fail on every request. A browser demo would need an in-browser stand-in for the service
  and a spec of its own, which did not fit before the 22:00 deadline.
- **What is published.** `site/` is a static page with no build step: what Nexus is, six
  screenshots of the real app on a throwaway copy of the making-of sample, the AI review story and
  the download. Its colours are the app's Porcelain and Graphite tokens, with fills instead of
  borders (DEC-057). It claims only what `README.md` and `FEATURES.md` record as working, so the
  Telegram and Discord connections, still awaiting their live checks, are left out.
- **How.** `.github/workflows/pages.yml` uploads `site/` with GitHub's own Pages actions on every
  push to `main` that changes it, and Pages' source is GitHub Actions. The address is
  <https://williamkyaww.github.io/Kiro-Nexus/>.
- **The download** is the GitHub release `v0.1.0` at `2f0512f`: the installer and the portable
  zip built from that commit at 17:10 to 17:15. A later build goes in a new release, and the
  page's links name the file, so they change with it.
- **Amended the same evening: two jobs and a second try.** The first runs failed: `deploy-pages`
  looked for the artifact a second after `upload-pages-artifact` had finished it, in the same job,
  and found none (an open GitHub issue, actions/deploy-pages#451). Rerunning cannot help, because
  a rerun uploads a second artifact of the same name. The upload and the deploy are now separate
  jobs, and a failed deploy is tried once more after 30 seconds.

## DEC-142: Linux packages, a .deb and an AppImage, built and checked on Ubuntu by a workflow

4 December 2026 (Claude Code, Opus 5.5, at Will's request, passing on a friend's: "its for windows
only bro ... make the web page detect your operating system and change download button depending
on that ... make linux version").
- **What.** `npm run package:linux` makes a `.deb` (Debian, Ubuntu, Mint) and an AppImage (other
  distributions) with electron-builder 26, which Nexus already uses for the Windows installer. No
  new dependency. Both hold the same app as the Windows packages: the steps that assemble it and
  its notices moved from `package-win.mjs` to `scripts/package-app.mjs`, which both use.
- **Why it can work.** Nexus was written with other systems in mind: off Windows the key vault
  keeps its master key in a local key file and the Keys page says so (DEC-045), the profile is
  `~/.config/Nexus`, links open with `xdg-open`, and paths compare case by case.
- **Where it is built.** Linux packages are built on Linux, so `.github/workflows/linux.yml` builds
  them on GitHub's Ubuntu 24.04 machines when run by hand. It runs the typecheck and the unit tests
  there, installs the `.deb` as a person would and follows the Windows package's first run on it
  (`scripts/package-linux-smoke.mjs`), and does the same with the AppImage. It publishes nothing:
  the packages are attached to a release by hand once the run is checked.
- **Ubuntu's sandbox rule.** Ubuntu 24.04 stops programs from making unprivileged user namespaces,
  which Electron's sandbox uses. The `.deb`'s install script handles it (a setuid helper, and an
  AppArmor profile where needed), so the `.deb` is the download for Ubuntu. The workflow checks the
  AppImage both under Ubuntu's rule and without it.
- **Not Mac.** A Mac build would need a Mac to build on and Apple's signing to open without a
  fight; Mac visitors are pointed at running Nexus from the source.
- **The page offers each visitor's own download.** One small script of the page's own reads the
  browser's platform: Windows gets the installer, Linux the `.deb` (Fedora, openSUSE, Arch,
  Manjaro and Gentoo the AppImage), a Mac and an ARM Linux computer the source, and a phone or a
  Chromebook the list of downloads. The matching card moves first and says "Your system".
  Without the script the page still offers the Windows installer and lists every file.
- **Results (run 47408247232, at `1f1ba97`).** On Ubuntu 24.04: the typecheck and 811 unit tests
  passed; the installed `.deb` passed all 9 first-run checks under Ubuntu's rule; the AppImage
  passed all 9 both under the rule and without it. The `.deb` (98 MB) and the AppImage (122 MB)
  from that run were attached to `v0.1.0` beside the Windows files, and the release notes name
  the commit each was built from.
- **Found on the way.** The first-run check still looked for the old Workspace page and the
  sample's open folders; it now follows today's UI (Settings' Workspace, then Notes with folded
  folders), and the Windows package passed it again (9 of 9). Folder path examples in Settings'
  Workspace, Open folder and the service's error were always Windows paths; they now take the
  form of the computer's own system (`examplePath` in `apps/web/src/format.ts`).
- **Credit wording on the public pages.** At Will's request ("just say its mainly made by kiro
  ... and a bit of claude and codex when tokens ran out") the page, `README.md`, the release
  notes and `docs/tech-stack.md` say Nexus was made mainly with Kiro, with a bit of help from
  Claude and Codex when Kiro's credits ran out. The project records keep naming the tool behind
  each entry, as `AGENTS.md` asks.

## DEC-143: Settings gets Date and time and a Project management group, after Temporal's Settings
4 December 2026 (Claude Code, Opus 5.5, at Will's request: "a dedicated Project Management
Settings page covering Projects, Calendar, Timetable", from six screenshots of Temporal's Settings,
with Google Calendar left out; Will chose the layout and "everything relevant").
- **What.** Settings' list gains **Date and time** (first day of the week and the clock, 24- or
  12-hour) for the whole app, and a **Project management** group of three pages:
  - **Projects:** the default priority of Add issue, and whether a project opens as its board or
    its Backlog.
  - **Calendar:** the view it opens on, the hours its Week and Day views show, the drag step and
    the length Add event gives a timed event.
  - **Timetable:** the hours shown, the drag and click step, the default block length, Show
    weekends and Colour blocks by module or type, then the workspace's term dates and block types
    (DEC-144).
- **Where they live.** Like Appearance, these belong to the person on this computer:
  `preferences.json` in the profile, changed by field patches under `preferences.json.lock`, sent
  to every window as `preferences.changed`, and read before the first page draws. A damaged file
  falls back field by field. Each change is saved at once, as Temporal's are.
- **The week everywhere.** The calendar's month and week, the timetable and Home's week follow
  the first day; the timetable and Home's week overview leave out the weekend when it is off.
  Times on the timetable, the calendar's hours and Home follow the clock; a time typed in a field
  follows the computer's own setting.
- **The tests keep their meaning.** A new timed event has an hour's end by default now (Temporal's
  default); the browser tests start the service with `NEXUS_EVENT_LENGTH_DEFAULT=0`, the old "no
  end", as they do for autosave.
- **Left out.** Google Calendar (Will). Profiles: Nexus has workspaces and the switcher. Export
  and import: a workspace is a folder of Markdown and JSON, so copying it is the backup. Clear all
  data: it destroys data, and Remove sample data covers the demo. Simulate date and time: it would
  move reminders and scheduled jobs; the sample's dates are counted from today instead.

## DEC-144: Term dates, teaching weeks and block types of a workspace's own
4 December 2026 (Claude Code, Opus 5.5; Will: "everything relevant" of Temporal's Settings).
- **Term dates.** `.nexus/timetable.json` may hold terms: a name, the day week 1 starts, an
  optional last day and an optional break. Weeks are counted in sevens from week 1, and the break's
  days are not counted, so the first week back carries on the numbering (Will's term in Temporal:
  week 1 on 28 September, so 4 December is Week 10). The timetable's header shows the week, and
  Settings shows each term's current week.
- **Teaching weeks.** A class may run in some weeks only ("1-6, 8-11, 13"), kept as `weeks` on
  the entry. `appliesOn` checks them wherever terms are passed: the timetable, Home and the
  agents' timetable reads. Without a term covering the date such a class does not show.
- **Block types.** The built-in kinds can be renamed and recoloured (`kinds`), and a workspace can
  add types of its own (`types`: a name, a colour and one of the timetable's categories). An entry
  of an own type keeps `typeId` and is stored as the built-in kind its category counts as
  (Classes as Lecture), so filters, Home, agents and an older Nexus read it right; changing a
  type's category moves its entries with it, and deleting it keeps them as that kind.
- **Colours.** A block's colour is its own, then its module's or its type's, as Settings' Colour
  blocks by says, then the other (Temporal's "Colour events by"). Each built-in kind now has a
  colour of its own, used for a block with neither.
- **Older files.** All three are optional and left out of the file while empty, so a timetable
  that uses none of them is written exactly as before.

## DEC-145: Sample data, added and removed in one click, beside the user's own
4 December 2026 (Claude Code, Opus 5.5, at Will's request: "Someone downloads Nexus for the first
time. Perhaps they're one of our hackathon judges ... everything is empty"; Will chose a welcome
on Home with no workspace and an Add sample data card in an empty one).
- **One dataset.** A fictional term for a student who is also building a ferry departures app at a
  hackathon with three friends: 14 linked notes (meetings, a demo script, coursework, a reading
  list, tags, tables and issue keys), three boards marked "(sample)" with 19 issues (due dates
  around today, checklists, labels, note links), 10 calendar events tied to the boards, notes and
  issues (one weekly), and a timetable of 5 modules and 21 blocks with a term, a type of its own
  and a class in odd weeks. Its shape follows the making-of sample (DEC-035), with fictional
  people, as `AGENTS.md` asks; the making-of folder's own history and its copies of the
  repository's documents are not imported. Every date is counted from today in the workspace's
  zone, so the sample never looks stale. One dataset, not several: it already shows every page.
- **Beside the user's own data.** It goes into its own folder ("Sample data", or "Sample data 2"
  if taken), its board keys and module codes step aside from the user's, and every issue has the
  label Sample. The import is refused, with nothing written, if one of the user's links would lead
  to a sample note instead, or if the calendar or timetable file has a problem.
- **Clean removal, no duplicates.** `.nexus/sample.json` names every record and note before
  anything is written, and the whole import runs in one hold of the workspace's write lock. A
  second Add adds nothing. Remove takes away exactly what the list names: the notes go to Recently
  deleted, and a sample board or folder the user has added to stays, with the user's things in
  it. It is refused while a change to the sample awaits review. Add's corner card offers Undo.
- **Where.** With no workspace open, Home welcomes a new user with Add sample data (it makes the
  folder, `Documents\Nexus sample` unless changed, fills it and opens it) and Open a folder. An
  empty workspace shows the offer on Home. Settings' Sample data adds it to the open workspace or
  removes it, and can start a workspace of its own. Settings' Workspace points there: its old
  Try the sample, which copied the one-note meeting sample, is gone from the page. The tests'
  `--init-sample` still copies that small sample.
- **The package's first run** (`scripts/first-run.mjs`) now follows Home's welcome, the sample's
  Start here note and its board.
