# Wireframe features run, 26 November

> You know what to do. Implement what's left from what we found, before we
> update the UI. Continue.
>
> — Will

Four Kiro sub-agents built four streams in parallel, each in its own files,
and Kiro combined them.

| Stream | What | Commit |
| --- | --- | --- |
| A | Calendar events, the agenda, scheduled reminders | `3edd094` |
| B | Card order, adding an issue in a column, assignees, activity | `e2019d7` |
| C | The no-workspace state, Ctrl+K search, recent notes, the New and workspace menus | `0ddc5b8` |
| D | The graph you can open from this note | `e18d3f1` |

NEX-1 and NEX-7 were finished here. The decisions are in
[[DEC-033 Wireframe features]], and the bugs found on the way in
[[Lessons learned]].

At the end, 476 unit tests and 99 browser tests passed.
