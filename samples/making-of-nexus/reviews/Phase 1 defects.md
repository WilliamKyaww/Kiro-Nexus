# Phase 1 defects

Will ran the overnight build (`2310608`) and reported what broke. Codex
reproduced each defect on its own, and Kiro fixed them in the
[[Repair and Ask run]] (REV-1).

- A failed write left a review run half done, with no way to try again.
- Typing in a note and then navigating away lost the draft.
- Two edits to the same issue overwrote each other.
- The review bar covered a phone screen.
