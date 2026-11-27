# Lessons learned

Bugs and surprises worth telling. All of them happened.

## The route clash

The plan gave the event list `GET /api/v1/events`. That address was already
the live update stream. Events moved to `GET /calendar/events`
([[DEC-033 Wireframe features]]).

## The graph that became a ball

The textbook force layout pulled 500 notes into one tight ball. Linear springs
spread them out again. The graph of this workspace uses the same layout.

## 15:0 and 0

An event's time wrapped onto two lines on the month grid, so it read "15:0"
and then "0". One line of CSS fixed it before the stream was committed.

## The empty calendar

The UI port lived in a separate worktree, so the app Will started from the
main folder still had the old design, and his sample had no events in
November. The wireframe's busy calendar was made-up data. Both facts were
true at once, which did not help ([[UI port]]).

## The class that was already taken

A new shared `.empty` style also matched the calendar's empty days, which
turned into dashed boxes. The screenshots caught it, and the class is now
`.empty-state`.

## A test that could not fail

A test for "a heading opened from a link lands below the note bar" passed
with the fix and without it, because an existing scroll margin already did
the job. The fix was removed, and the test now guards the margin.

## The missing config

`vitest.config.ts` turned up deleted on 24 November, with no replacement.
Every run since has used a copy in `.tmp/`. It is still a mystery (NEX-12).

## The junction

The worktree shares `node_modules` with the main folder through a directory
junction. Its `Start Nexus.bat` would have run `npm ci`, which would have
emptied the main folder's `node_modules` in the middle of Astra's review.
Kiro checked first, and nobody ran it.

## Reading instructions

"You know what to do" was read as permission to self-review specs and commit
locally, and that reading was written down in `STATE.md` so that nobody had
to guess.
