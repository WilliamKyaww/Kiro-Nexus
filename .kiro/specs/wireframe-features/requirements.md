# Requirements: the features the wireframe shows

## Introduction

The wireframe in `wireframe/` (DEC-026) shows features that the working app does not have,
or that the local service cannot support yet. This slice builds them, with AI off, before
the app's UI is moved to the wireframe's design. Each feature gets a working, accessible UI
in the current app, so it can be used and tested end to end now; the later UI port restyles
it without changing what it does.

Will authorised this on 25 November 2026: "Implement what's left from what we found, before
we update the UI." What was found is listed in `PROJECT-HANDOVER.md` sections 6.2 and 6.3.
Hein is unavailable, so his board and calendar tasks (`.kiro/specs/board-calendar/` task 4)
are in this slice too, except the final visual design, which is the UI port.

- **Traces to:**
  - PRD-020 and PRD-021 (notes), PRD-030 to PRD-033 (board and calendar), PRD-040 to
    PRD-044 (reminders), PRD-070 (browser and Electron), PRD-080 (accessibility);
  - architecture section 6 (search over note sections and issues);
  - DEC-019 (board), DEC-025 (reminders), DEC-026 (wireframe), DEC-030 (links).
- **Approval:** written and self-reviewed by Kiro under Will's authorisation. Human review
  is pending.

## Glossary

- **Section link:** a link in the shell's "Sections" navigation (Home, Notes, Projects,
  Calendar, Notifications, Settings, and Graph from this slice).
- **Event:** a calendar entry in `.nexus/calendar.json` (`docs/data-format.md`).
- **Rank:** the string that orders issues within a board column.
- **Activity:** the history shown on an issue: manual edits, and agent changes with their
  review decisions.

## Requirements

### Requirement 1: No workspace open

**User story:** As a new user, I want to see why the sections do not open, so that I know to
choose a workspace first.

1. While no workspace is open, the section links that need one (Home, Notes, Graph,
   Projects, Calendar, Notifications) shall be marked unavailable, by `aria-disabled` and in
   their appearance, and shall say why in text that assistive technology reads ("Open a
   workspace first").
2. Activating an unavailable section link shall keep the user on the Workspace page and move
   focus to its first field.
3. Settings shall stay available with no workspace. Its appearance and AI provider sections
   shall work; its workspace and reminder sections shall say that no workspace is open.
4. The "Try the sample" field shall start filled with a real suggested path in the user's
   Documents folder, which the user can change.

### Requirement 2: When a note was edited, and recent notes

**User story:** As a user, I want to see when a note last changed and get back to the notes I
was just working on.

1. A note's view shall include its file's last modification time.
2. The note page shall show "Saved · edited <time>" with a relative time ("10 minutes ago",
   "yesterday", "23 Nov") and the exact time on hover and for assistive technology.
3. The service shall return the most recently modified notes, newest first, with each note's
   title (its first level-one heading, otherwise its file name) and time.
4. The shell shall list up to five recent notes, each opening its note. The list shall follow
   saves in Nexus and edits outside it within seconds.

### Requirement 3: Search notes and issues from anywhere (Ctrl+K)

**User story:** As a user, I want one search for notes, issues and pages, so that I can jump
anywhere without the mouse.

1. The service shall search issues by key, title and description, with the same prefix and
   small-typo matching as note search, and shall follow issue changes without a restart.
2. One request shall return note sections and issues, in separate groups, each ranked.
3. Ctrl+K (and Cmd+K on macOS), or a search button in the shell, shall open a search dialog
   from any page, including from inside a text field.
4. The dialog shall offer pages (the sections and Settings) before any typing, and matching
   pages, issues and note sections as the user types.
5. The arrow keys shall move through results, Enter shall open the active result and
   Escape shall close the dialog and return focus to where it was. It shall be a modal
   dialog with a combobox and listbox that assistive technology can follow.
6. Opening a note section shall open the note at that heading; opening an issue shall open
   the issue page.
7. Note search on the Notes page and Ask's note search shall behave as before.
8. Enter or a click shall open only a result found for the text now in the field (added
   after R7-12).

### Requirement 4: Calendar events

**User story:** As a user, I want meetings and deadlines on the calendar next to due issues.

1. The user shall be able to create an event with a title, an all-day date or a start time,
   an optional end, an optional linked note and a reminder switch, from the calendar and from
   the shell's New menu.
2. The user shall be able to edit and delete an event. Deleting shall ask for confirmation.
3. Events shall be stored in `.nexus/calendar.json` in the documented shape, with a
   `revision` per event. A stale edit shall be refused with the current event, as for issues.
4. Nexus shall never overwrite `calendar.json` while it holds a row that fails validation;
   it shall show the problem and offer no write until it is fixed.
5. The month grid shall show events on their days, timed ones with their time, and a linked
   event shall open its note.
6. Times shall be read and shown in the event's own zone and placed on days in the workspace
   zone, as for timed due dates (DEC-023).
7. Reminders shall keep working for events, including events created or edited in Nexus,
   without a restart.
8. Editing an event shall change only the fields the user changed; times the user did not
   change shall keep their exact instants and zones. A save shall be refused with the
   current event when a field it changes was changed by someone else since the form
   opened, including outside Nexus without a new revision (added after R7-6 and R7-7).

### Requirement 5: The agenda view

**User story:** As a user, I want a list of what is coming up, day by day.

1. The calendar shall offer Month and Agenda views, and remember the choice in the URL.
2. The agenda shall list, from today, each day that has events or due issues, with its
   entries in time order (all-day entries first). An event over several days shall be
   listed on each day it covers, for up to a year from the first day listed, with the later
   days marked as continuing ("Continues, day 2 of 3"; clarified after R7-15).
3. A pending proposed due date shall be marked as pending, as on the month grid.
4. At 390 px wide the calendar shall open in Agenda unless the URL asks for Month.

### Requirement 6: Event reminders open the event

1. Opening an event reminder (in-app or a desktop notification) shall open the calendar on
   the event's month with that event shown and focused (`?event=<id>`).
2. A reminder for an event that no longer exists shall say so on the calendar.

### Requirement 7: Scheduled reminders

**User story:** As a user, I want to see which reminders are coming, so that I can trust
them.

1. Notifications shall list the reminders due in the next seven days, soonest first, with
   their target and time, from accepted data only.
2. An issue with a pending date change shall show that its reminder stays at the accepted
   date until the change is accepted.
3. The list shall follow changes to issues, events and reminder settings.
4. The list shall show only reminders the scheduler will deliver. After the clock is set
   back, a reminder the delivery log does not hold is listed and delivered when the clock
   reaches it; one Nexus cannot deliver is reported under "Some items have no reminder"
   instead (added after R7-9).

### Requirement 8: Ordering within a column

**User story:** As a user, I want to put the most important card at the top.

1. The user shall be able to move a card above or below another card in the same column,
   by dragging and by Alt+Up and Alt+Down, and the order shall survive a restart.
2. Moving a card to another column shall place it where it is dropped, or at the end when
   moved by keyboard.
3. A move shall write only the moved issue's `rank` (and its status when the column
   changes), and shall be refused when that issue changed meanwhile.
4. Ranks of existing workspaces shall keep their order, and ranks shall never need
   renumbering. A rank Nexus gives shall never be one already in use (added after R7-10).
5. A drag shall move the card only if it is unchanged since the drag started; otherwise it
   shall be refused with the stale-move message (added after R7-11).

### Requirement 9: Add an issue in a column

1. Each board column shall offer "Add an issue to <column>", which opens the board's Add issue
   popup with that column's status chosen; the issue it adds goes to the end of the column
   (amended by DEC-139: every Add asks in a popup, so the inline title field is gone).

### Requirement 10: Assignee

**User story:** As a team, we want to see who is doing each issue.

1. An issue may have an assignee: a person's name, up to 80 characters, or none.
2. The issue page shall let the user set and clear it, suggesting names already used in the
   workspace.
3. Board cards and the backlog shall show the assignee, with an initial on a colour that
   depends only on the name and passes 4.5:1 for its letter.
4. Workspaces from before this slice shall open unchanged: an issue without the field has no
   assignee, and Nexus does not rewrite the file just to add it.
5. Agent Edit shall not be able to change the assignee in this slice.

### Requirement 11: Activity

**User story:** As a user, I want to see how an issue got to where it is.

1. The issue page shall list its activity, newest first: when it was created, each manual
   field change (from and to; for a description, the lines removed and added, at most 20
   lines and 1,000 characters each side, marked when more changed; amended after R7-17),
   link added or removed, and each agent proposal with its review outcome (accepted,
   rejected, superseded, conflicted).
2. Manual entries shall be recorded when the change is saved. Agent entries shall come from
   the review journal, so the review engine's behaviour does not change.
3. The activity log shall be a log, not a source of truth: losing it loses no workspace
   data, and a failure to write it shall never fail or undo the edit it describes.
4. Issues created before this slice shall show at least their creation and their agent
   history.

### Requirement 12: Graph of notes and issues

**User story:** As a user, I want to see how notes and issues connect, so that an unlinked
note stands out.

1. The service shall return every note and issue as nodes, and as edges: wikilinks between
   notes (by the shared link rule, DEC-030, code ignored), issue keys mentioned in notes, and
   issues' note links.
2. A Graph page shall draw them, with notes and issues told apart by shape as well as
   colour, unlinked notes visible, and node size growing with links.
3. Hovering or focusing a node shall highlight its links and show its details in a side
   panel with an Open action. Every node shall be reachable by keyboard and named for
   assistive technology.
4. Filters shall hide issues and hide unlinked notes.
5. The same information shall be available as a list for users who cannot use the drawing.
6. The layout shall be deterministic for the same workspace, and the page shall stay usable
   with 500 nodes.

### Requirement 13: Shell actions

1. A New menu in the shell shall offer New note, New issue and New event, each opening the
   existing form with focus in its first field.
2. The shell's workspace control shall list recent workspaces to switch to, and "Open another
   folder…", which opens the Workspace page.
3. The shell shall list the workspace's projects, each opening its board.
4. The shell shall stay usable by keyboard and at 390 px wide.

### Requirement 14: Throughout

1. Everything in this slice shall work with AI off, in the browser and in Electron, by
   keyboard, and at 390 px wide.
2. Tests shall use fictional data only. The sample workspace shall not change in this slice.
3. No new dependency shall be added.
4. The agent's authority shall not change: no new agent tool or field.
5. Every write shall go through `WorkspaceService`, atomically, as before.
6. Existing tests shall keep passing; a test changed on purpose shall say why.
