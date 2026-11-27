# Run 6 review

Astra 6.2 reviewed run 6 and reported 17 findings, R6-1 to R6-17: six high,
nine medium and two low. The verdict was "not ready for sign-off".

## A few of them

- R6-1: a note change could be matched in the wrong section of its note.
- R6-8: changes to the clock could make a reminder fire twice.
- R6-17: the scrollbar was too faint to see in some palettes.

## Resolution

> Fix all 17 please.
>
> — Will

Each one was reproduced with a failing test first, and all 17 were fixed
(REV-3). Whether the fixes hold is the question for the [[R7 review]]. How
reviews are requested: [[DEC-021 Reviewer relays]].
