# Frontend hooks

These React hooks live in the Nexus web application and run in both the browser and the trusted Electron renderer. For hooks that run during development, see [Kiro development tooling](tooling.md).

| Hook | Responsibility | Use |
| --- | --- | --- |
| [`useBoardFilters`](../apps/web/src/issues/useBoardFilters.ts) | Reads the project route's search, status, priority, assignee, deadline, label and sort controls. Returns the matching issues and open/overdue totals for both Board and Backlog. Uses the workspace day and accepted due date. | Pass the full issue list for the current project and open review changes. Keep writes in the existing issue hooks. Manual reordering uses the complete board in saved rank order. |
| [`useCalendarNavigation`](../apps/web/src/calendar/useCalendarNavigation.ts) | Owns the calendar view, active date, month, Monday-first week and previous/next/today actions. Uses URL parameters so a date and view can be shared within the workspace. | Pass today in the workspace zone. Use its navigation actions from the date picker, buttons and keyboard. The calendar page resolves one-time creation and reminder links. |
| [`useEvents`](../apps/web/src/calendar/useEvents.ts) | Fetches the canonical calendar records and writability status. | Calendar views and notifications rely on the same workspace file. Expand weekly series through the shared schema helper. Invalidate its query key after manual writes. |
| [`useWorkspaceDay`](../apps/web/src/issues/DueTag.tsx) and [`useNow`](../apps/web/src/shell/time.ts) | Calculate today's workspace date for issue displays and update the schedule's clock marker. | Keep time-zone interpretation in shared schema helpers. The timeline geometry lives in `timeBlocks.ts`, independently of React and the clock. |
| [`useIssueField`](../apps/web/src/issues/useIssueField.ts) and [`useMoveIssue`](../apps/web/src/issues/useMoveIssue.ts) | Write a field edit or a rank-relative card move, with conflict checks and query refresh. | Use the field mutation to change status in a filtered/sorted view. Use the move mutation for drag and keyboard reordering on the full board. |
| [`useAddInColumn`](../apps/web/src/issues/AddInColumn.tsx) | Opens the inline form and creates an issue in its column. | Keep its focus and completion behaviour when embedding the form. |
