# Data format

A workspace is an ordinary folder that you can read without Nexus. This one
looks like this:

```text
The making of Nexus/
  Start here.md
  product/  meetings/  decisions/  runs/  reviews/  journal/  submission/
  .nexus/
    workspace.json   its name and time zone
    projects.json    NEX, REV and SUB
    issues.json      every issue on the boards
    calendar.json    the events on the calendar
    activity.json    the changes you made by hand
```

## Rules worth knowing

- Every record has a `revision`. An edit made from an out-of-date revision
  writes nothing and reports a conflict.
- Writes are atomic: Nexus writes a temporary file, flushes it to disk, then
  renames it over the target.
- An issue links to a note's heading by its slug and its text. Nexus writes
  nothing into the note itself (DEC-006).
- `[[Note]]` links resolve by file name. When two notes share a name, Nexus
  says the link is ambiguous rather than guessing (DEC-030).

The agent's changes go through the review journal: see
[[DEC-007 Review journal]].
