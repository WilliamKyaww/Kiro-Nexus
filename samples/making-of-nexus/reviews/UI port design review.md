# UI port design review

A fresh Kiro sub-agent with no history compared 284 screenshots of the ported
app with the wireframe and the [[Design system]] (REV-5).

## Verdict

"The port matches the wireframe and DESIGN.md closely." Two phone layouts
were not right.

## What was fixed

- On a phone, the new-note form sat above every note.
- On a phone, the backlog table was cut off at the right.
- Nine smaller things: month cells keep the issue's title, an issue page
  highlights Projects, notices are neutral, Not found has a way back to Home,
  and more.

## What stays

- A long model name wraps the Ask toolbar rather than being cut short, so you
  can still see where your question goes.
- Phone calendar dots are smaller than the 24 px touch target guideline
  (NEX-13).
