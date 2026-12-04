# Temporal-inspired implementation

This is the sole implementation checklist for this increment. The [feature inventory](../../../docs/design/TEMPORAL_FEATURE_INVENTORY.md) records the evidence and intake comparison. Completed work requires checks in a synthetic workspace.

## T1 · Board and Backlog

- [x] **BRD-13, BRD-14, BRD-15, BRD-16 and BRD-18 · Find issues.** Use `BoardFilters` and `useBoardFilters` over the existing project query. Combine text, status, priority, assignee and accepted deadline. Check that reset clears the controls, zero matches are explained, and both views and reload retain the selection.
- [x] **BRD-19 and BRD-20 · Edit status and sort.** Use the issue field mutation for Backlog and sort by date or priority with rank as a tie-breaker. Check the same issue status reaches storage and moving it with filters active preserves its rank. Check the 390 px Backlog fits.
- [x] **TSK-05 · Open and overdue.** Compute project totals from workspace-local accepted dates and statuses. Check that changing an issue updates the project summary. Preserve the total when a filter narrows the result.

## T2 · Day and Week timetable

- [x] **CAL-01, CAL-02, CAL-06 and CAL-07 · Timed grid.** `Timetable` and `timeBlocks` position duration blocks, allocate lanes for overlaps and place a live marker in the workspace zone. All-day events and issue deadlines sit above the timed grid. Check overlap geometry, block heights and the clock position. Select a day at 390 px.
- [x] **CAL-05 and CAL-20 · Navigate.** `useCalendarNavigation` owns the active day and the view. Check period arrows, Today, direct date selection, view shortcuts and a reminder deep link. Preserve Month and Agenda entry points.
- [x] **CAL-08 and CAL-22 · Create from a date or an hour.** Month day and Week/Day hour controls open `EventDialog` with the date or time prefilled. Check that a saved event appears on the grid, an empty grid stays actionable, and event details fit the window.

## T3 · Event metadata and filtering

- [x] **CAL-09 · Duration presets.** In `EventDialog`, choose preset lengths or type an end time. Check the 45-minute and one-hour presets write the expected end, including the existing overnight rule and clock-gap handling.
- [x] **CAL-11 through CAL-14 and CAL-16 · Describe and identify events.** Add category, project, location and description to the existing store. Pair category markers with accessible text. Check older events load and stay byte-equivalent as rows, metadata round-trips, stale writes are refused and the project link opens the correct board.
- [x] **CAL-15 · Focus the calendar.** `CalendarFilters` applies project, event category and event/deadline selection across views. Switching views preserves filters. Project filtering includes an event linked through an issue. Category filtering applies to events. Check that the same event or issue appears according to those rules.

## T4 · Issue organisation

- [x] **BRD-09 and BRD-12 · Complete, reopen and scan.** Cards use the existing status mutation and show labels and progress. Check completion moves a card to Done, reopening moves it to To do, and its checklist survives both moves.
- [x] **TSK-02 and TSK-03 · Labels and checklist.** Use `IssueOrganisation` within the issue form and filter saved labels on Board and Backlog. Check case-insensitive label deduplication, checklist edits and counts, persistence after restart, an unrelated concurrent edit and rejection of a competing label edit.

## T5 · Weekly series

- [x] **CAL-10 · Repeat every week.** `EventDialog` saves a series of 2–52 occurrences in one record. The calendar and scheduler use shared expansion. Check a timed series across the UK clock change, the ranged API, reminder delivery and focus on its concrete occurrence, then shorten and delete the series.
- [ ] **CAL-10 follow-on · Edit or skip one occurrence.** Introduce exceptions only with explicit semantics for reminder history and edited dates. Check that skipping one occurrence leaves the remaining series and their reminder identities intact.

## T6 · Project identity and lifecycle

- [x] **BRD-02 · Rename a project.** `RenameProject` and the project store update the name by stable ID. Check that routes, issue links and numbering survive a restart. Reject a second rename from a stale name.
- [!] **BRD-03, BRD-04 and BRD-10 · Archive, delete and restore.** Define the effects on links, pending reviews, project memberships and upcoming reminders. Check a round trip with those references before shipping archive or card removal.
- [!] **BRD-05 and BRD-06 · Waiting and column configuration.** Waiting needs stable semantics across the board, search, reports and the coordinator. Column changes need a migration from the fixed workflow. Verify stable status mappings, order and safe handling of non-empty columns.

## T7 · Work allocation and timed interactions

- [x] **TSK-04 and UX-09 · Schedule work.** Open `EventDialog` from an issue with project, issue and title prefilled. Check that a saved work block opens the original issue after restart and the date on the issue remains its deadline.
- [!] **CAL-16, CAL-18 and CAL-19 · Custom colours, drag/resize and scheduling warnings.** Confirm Temporal's timed-event gesture behaviour with an isolated runnable build or further footage. Define keyboard and touch equivalents and when overlapping work warrants a warning. Planner drag from the unplanned list is evidenced separately in the reference capture.

## T8 · Interaction safeguards and follow-ons

- [x] **UX-06 · Guard mistaken dismissal.** On Cancel or Escape in a changed event form, confirm discard and return focus when the user keeps editing. Check the existing clean Escape and delete confirmation routes.
- [ ] **UX-04 and UX-05 · Search events and richer context actions.** Evaluate indexed event search and exact-occurrence routing within Ctrl+K. Confirm that new contextual actions remain keyboard and touch accessible.
- [!] **UX-07 · Undo manual record actions.** Define reversal per mutation and compare the current revision before reversing. Verify that an undo after a later edit reports a conflict and preserves the later edit.
