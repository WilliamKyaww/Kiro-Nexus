# Temporal feature inventory

Reviewed on 1 December 2026 against the supplied 15:38 recording, the existing local visual references and Nexus's board, issues, calendar, shell, stores and tests. Timestamps refer to `Vid 1.mp4`. The application demonstration ends around 14:20. The remaining footage shows files outside the application and was excluded from feature analysis. The reference folder supplied for this task contains only the recording. No isolated runnable build was available there.

**Nexus at intake** records the comparison before implementation. **Correct** means the existing Nexus equivalent is adequate, **Improve** means it exists and needs refinement, **Partial** means part of the workflow exists, **Missing** means there is no equivalent, and **Excluded** means the feature is outside this adaptation. Delivery status and acceptance criteria live in the [implementation checklist](../../.kiro/specs/temporal-inspired/tasks.md).

## Timetable and calendar

| ID | Feature | Temporal evidence and Nexus adaptation | Nexus at intake |
| --- | --- | --- | --- |
| CAL-01 | Week timetable | 00:17–00:27, 08:38–08:46. Monday-first columns with a shared hour scale. Put Week in Nexus Calendar so it uses the same records. | Missing |
| CAL-02 | Day timetable | 00:33–00:38. One dated time grid with an Agenda and Tasks panel. Use the same layout model as Week with dated issues alongside events. | Missing |
| CAL-03 | Month grid | 00:39–00:48. Compact entries on a Monday-first grid with today's date marked and adjacent dates subdued. | Correct |
| CAL-04 | Agenda | 00:35 and 08:47. Day agenda and weekly planner show commitments together. Nexus already has a chronological Agenda, including multi-day all-day events. | Correct |
| CAL-05 | Period navigation | 00:39–00:48 and 12:18–12:25. Previous, next and Today/This week. Extend Nexus's month navigation to Day and Week, with a direct date picker. | Partial |
| CAL-06 | Duration and overlap | 00:24. Timed blocks use their start/end for position and height. Simultaneous blocks appear side by side. Use separate space for deadlines and all-day events. | Missing |
| CAL-07 | Current time indicator | 00:24, 00:35, 08:40. Current date treatment and a live local time line. Use the workspace zone and the existing clock hook. | Partial |
| CAL-08 | Event creation | 01:33–01:54 and 03:11. New event form with title, date, start and end. The Day canvas shows a slot preview at 00:35. Offer a dated creation entry in Month and a timed slot entry in Day/Week. | Improve |
| CAL-09 | Duration choices | 01:45–01:50. Start/end plus 30m, 45m, 1h, 1h 30m and further preset choices. Nexus already accepts custom start/end times. | Partial |
| CAL-10 | Weekly recurrence | 01:33–01:54. “Every week” and “Does not repeat” in event creation. Recurrence editing, skipped dates and series deletion were not demonstrated. | Missing |
| CAL-11 | Event type | 01:36 and 06:33–07:36. Event-type selection, colour and grouping in settings. Adapt to workplace categories with semantic colours and text. | Missing |
| CAL-12 | Event project | 01:40. Optional module picker. Translate the relationship to an optional existing Nexus project. | Missing |
| CAL-13 | Event location | 01:48–01:52. Optional free-text location. Retain room and remote venue information. | Missing |
| CAL-14 | Event description | 01:51–01:54. Optional description/notes field. Nexus can already link a note. | Partial |
| CAL-15 | Event visibility and filters | 00:19–00:29, 01:19–01:31, 02:48 and 11:00. Classes-only/full schedule, category chips, module and event-type selectors, and Add to Calendar. Use project and item filters over one calendar. | Missing |
| CAL-16 | Colour controls | 00:24, 01:46 and 06:48. Inherited category/module colour, preset swatches and a custom colour picker. Use theme-aware semantic categories first. Free-form overrides need contrast and accessibility design. | Missing |
| CAL-17 | Event inspection/edit/delete | 00:24 shows a module context menu. The recording shows the event creation form, with no confirmed event-specific edit/delete sequence. Nexus already opens details, edits and confirms deletion. | Correct |
| CAL-18 | Event pointer interactions | 00:35 shows a time-slot hover preview. Dragging, resizing and right-clicking timed events were not confirmed. Treat those interactions as unverified. | Missing |
| CAL-19 | Conflict detection | Calendar visually lays out overlaps. A warning or hard rejection was not confirmed. Overlapping attendance and personal work can be intentional. | Missing |
| CAL-20 | Keyboard shortcuts | 03:00 and 04:16. Help lists Left/Right for period, T for today, M/W/D for views, E for new event, Escape for overlays and Ctrl+Enter to save. | Partial |
| CAL-21 | Deadline linkage | 00:50–01:15 and 02:19–02:36. Deadline opens the task form. A due date plus Add to Calendar controls display. Nexus already shares one issue due date between project and calendar. | Correct |
| CAL-22 | Calendar empty states | 00:33–00:38 and 13:48. Empty time grid remains functional, with an onboarding strip in an empty profile. | Improve |
| CAL-23 | Academic and provider settings | 06:40–07:00 and 13:10. Google Calendar setup, term dates, teaching week label, visible hours and week start settings. Term structures are excluded. Calendar sync needs a separate integration and visible-hours configuration can follow usage. | Excluded |

## Kanban, tasks and projects

| ID | Feature | Temporal evidence and Nexus adaptation | Nexus at intake |
| --- | --- | --- | --- |
| BRD-01 | Create and switch boards | 04:56–05:09. Board selector changes the card set. A create-board flow was not confirmed. Nexus projects already create and open distinct boards. | Correct |
| BRD-02 | Rename board | 05:00–05:04. Ellipsis menu opens a name dialog. A Nexus project rename should preserve its key and existing issue links. | Missing |
| BRD-03 | Archive board | 05:00. Menu exposes an archive action. Restore behaviour was not confirmed. | Missing |
| BRD-04 | Delete board | 05:00. Destructive entry is visible. Result and linked task disposition were not observed. | Missing |
| BRD-05 | Workflow lanes | 03:33–05:12 and 08:53. To do, Doing, Waiting and Done each have an icon, count and add button. Nexus has To do, In progress and Done. Waiting needs an explicit status and semantics throughout the app. | Partial |
| BRD-06 | Configure columns | No column creation, rename, delete or reorder controls confirmed. Column plus opens task creation. | Missing |
| BRD-07 | Create card | 03:33–03:36 and 04:51. Global New task and per-column add. Nexus already creates global and per-column issues. | Correct |
| BRD-08 | Move and reorder | 03:34–03:37 and 09:08–09:32. Cards move between statuses with feedback. In-column reorder was not confirmed. Nexus already supports rank, drag and keyboard movement. | Correct |
| BRD-09 | Complete and reopen | 09:15–09:32. Card circle toggles completion with feedback and Undo. Nexus has a status selector and keyboard moves. | Improve |
| BRD-10 | Delete card and undo | 04:11 and 04:23–04:27. Delete confirmation and feedback with Undo. Nexus needs recoverable removal that respects stable issue keys and review links. | Missing |
| BRD-11 | Card details | 03:40–03:50. Pencil opens a wide editor with title, description and properties. Nexus has a routed issue view and in-card due-date editing. | Correct |
| BRD-12 | Card metadata | 08:53. Status, category, assignment badge, due/overdue, priority, tags and subtask progress. Nexus shows priority, due, assignee, pending review and linked notes. | Partial |
| BRD-13 | Board search | 08:57–09:03. Text input narrows cards in place. Search issue key, title and description. | Missing |
| BRD-14 | Status filter | 03:55, 09:10 and 09:35. Selecting a status focuses the matching lane. | Missing |
| BRD-15 | Category and priority filters | 03:58 and 09:35–09:49. Module and priority selectors. Adapt module filtering to project scope, assignee and labels. | Missing |
| BRD-16 | Deadline filter | 09:48–10:18. Date filters narrow the board and can produce empty lanes. Filter accepted Nexus dates in the workspace zone. | Missing |
| BRD-17 | Task type filter | 09:59–10:12. Tasks and assignments, tasks only, assignments only. The academic assignment type has no separate Nexus record. | Excluded |
| BRD-18 | Combine and clear filters | 10:15–10:25. Filters combine and can be reset. Add a filtered count and useful empty state. | Missing |
| BRD-19 | List and inline status | 04:39–04:49. Board/List switch and row status controls. Nexus Backlog shows the same issues with read-only status. | Improve |
| BRD-20 | Sorting | No explicit task sort control confirmed. Add a due date and priority order as workplace conveniences with saved rank preserved. | Missing |
| TSK-01 | Core fields | 02:18–02:36 and 03:40–03:50. Title, description, board, status, priority, due date and optional time. Nexus has these, plus assignee and activity. | Correct |
| TSK-02 | Subtasks | 03:47 shows an Enter-to-add checklist. 08:53 shows progress bars with 1/3 and 3/6. Adapt as checklist items within an issue. Child issues and dependency graphs were not observed. | Missing |
| TSK-03 | Tags | 01:10, 03:47 and 08:53. Project/category field, tag entry and tag chips. Use the existing project relationship and add issue labels. | Partial |
| TSK-04 | Planned date | 03:47, 08:47–08:49. Separate planner date, unplanned list with “Plan”, and drag onto a day as advertised in the saved planner. At intake, a calendar work block had no direct issue link. | Partial |
| TSK-05 | Progress summary | 00:00, 08:36, 08:53. Open/overdue counts and a weekly completion meter. Surface actionable board counts first. Academic progress and grades are excluded. | Partial |
| TSK-06 | Scratch notes and linked notes | 03:47. Two distinct sections, including a New note action. Nexus already links notes and headings. The existing Notes surface remains the knowledge workspace. | Correct |

## Shell and interactions

| ID | Feature | Temporal evidence and Nexus adaptation | Nexus at intake |
| --- | --- | --- | --- |
| UX-01 | Sidebar and active navigation | Throughout. Persistent sidebar with profile, primary routes and a fixed Settings entry. Reuse Nexus shell and its narrow drawer. | Correct |
| UX-02 | Profile switcher | 05:22–05:46, 06:00–06:25 and 13:20–14:15. Name/colour, profile switching, copy/empty creation and typed deletion confirmation. Nexus already uses separate workspace folders and a workspace switcher. | Correct |
| UX-03 | Global New menu | 03:05–03:19. New event, class, task, assignment and note routes. Nexus already offers contextual creation across the shell. | Correct |
| UX-04 | Search | Persistent text box and Ctrl+K or slash in the shortcut guide. Nexus Ctrl+K finds issues and notes. Event search was not exercised in the recording. | Partial |
| UX-05 | Context actions | 00:24 and 05:00. Small menus reveal actions; 08:53 shows card hover controls. Keep critical Nexus actions reachable through focus and touch. | Improve |
| UX-06 | Save/discard and feedback | 01:12, 03:48–04:27, 09:15–09:30. Modals dim background, prompt before discarding edits, confirm destructive actions and show contextual notifications. Nexus has conflicts, event deletion confirmation and live board announcements. | Improve |
| UX-07 | Undo and redo | 03:00 help; visible action toasts around 09:20. Nexus editor undo and agent review are already scoped to their own actions. Global reversal across persistent manual mutations needs operation-specific rules. | Partial |
| UX-08 | Responsive and appearance | 13:20–14:15 shows theme changes. The narrow timetable capture shows compact controls above a partial week grid. Preserve Nexus's theme tokens and use an explicit day picker to fit Week at 390 px. No distinct loading behaviour was confirmed. | Correct |
| UX-09 | Dashboard and weekly planner | 00:00–00:17 and 08:35–08:49. Current session, schedule, today, upcoming, week-at-a-glance, weekly focus, unscheduled work and daily notes. Reuse Nexus Agenda and Home. Only separate work allocation has a distinct project need. | Partial |
| UX-10 | Backup, import and debug clock | 07:37–08:14 and 11:35–13:15. Backup export, merge/create/replace import options, typed data clearing and clock override. Nexus uses portable workspace files. A Temporal importer and clock override are outside this task. | Excluded |
| UX-11 | Modules, academic progress and Notes page | Semester/module management and a separate notes editor. Project progress and linked notes have Nexus equivalents. | Excluded |

## Visual references

- Existing local captures show the [timetable](references/temporal/live/wide-dark-timetable.png), [calendar](references/temporal/live/wide-dark-calendar.png), [board](references/temporal/live/wide-dark-tasks.png), [task details](references/temporal/saved/task-details.png), [planner](references/temporal/saved/planner.png) and [narrow timetable](references/temporal/live/narrow-timetable.png).
- Supplemental private recording frames show the [event editor](../../.tmp/ui-reference/temporal/private/sheet-1-106.jpg), [shortcut guide](../../.tmp/ui-reference/temporal/private/sheet-1-180.jpg) and [board menu](../../.tmp/ui-reference/temporal/private/sheet-1-300.jpg). These paths resolve in the reviewed workspace. The underlying visuals stay local.
- Nexus browser captures use disposable fictional workspaces. See the [board](references/nexus-temporal/board.png), [labels and checklist progress](references/nexus-temporal/board-labels.png), [Week timetable](references/nexus-temporal/week.png), [narrow Week view](references/nexus-temporal/week-narrow.png) and [linked work block](references/nexus-temporal/work-block.png).
