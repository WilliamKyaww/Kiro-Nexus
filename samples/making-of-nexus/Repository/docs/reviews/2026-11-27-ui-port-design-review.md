# Design review: the UI port, combined (27 November 2026)

- **Reviewer:** a fresh Kiro sub-agent (`general-task-execution`) with no history of the
  port, started by Kiro under requirement 8.3 of `.kiro/specs/ui-port/`. It worked read-only
  from screenshots, the wireframe, `DESIGN.md`, `PRODUCT.md` and Impeccable's craft floor,
  and ran no builds or tests. No human or other tool took part.
- **Scope:** the combined port in the worktree `.tmp/ui-port`: phase 1 (`1d0432f`), the
  stylesheet split (`d9de83a`) and the four screen streams, before their commit. Screens:
  every app screen in light and dark at 1360 and 390 px (284 screenshots), against the
  wireframe's nine views rendered the same way.
- **Verdict:** "The port matches the wireframe and DESIGN.md closely." Two phone layouts
  departed from the wireframe in ways a user would notice (M1, M2); the rest was polish.
- **Not a full Impeccable critique:** the run was delegated and read-only, so Impeccable's
  detector was not rerun in it. Kiro ran the detector itself (below).

## Findings and resolutions

| Id | Finding | Resolution |
| --- | --- | --- |
| M1 | On a phone with a note open, the New note form sat between the file chips and the note, so the note began about 385 px down | Fixed. At 900 px and below, with a note open, the fields wait behind a **New note** button that reveals them with focus on the title. The shell's New note still lands on the title. `ui-port-review.spec.ts` |
| M2 | At 390 px the backlog was cut off: Priority clipped, Due off screen | Fixed. At 640 px and below, status and priority show their marks and keep their words for assistive technology, cells are tighter and a date awaiting review takes two lines. `ui-port-review.spec.ts` fails without the fix (checked by removing it) |
| m1 | In a month cell the "Proposed" tag pushed the issue title out | Fixed. The word is visually hidden in month cells and stays for assistive technology; Agenda still shows it |
| m2 | No section was raised on an issue page or a conversation | Fixed. Projects is raised for an issue and Home for a conversation, with `aria-current="page"` kept for the page's own link. `ui-port-review.spec.ts` |
| m3 | Information notices were drawn in iris | Fixed. Notices sit on the Well with a Strong Hairline (One Iris Rule); `DESIGN.md` records it |
| m4 | The test double's mark was a Brick square, like an answer's Discrepancies marker | Fixed. A hollow Zinc square; `DESIGN.md` records it |
| m5 | A long model chip wraps the composer's tool row | Not changed. Truncating would hide the receiving host or "(test double)", which the user needs to see (DEC-034) |
| m6 | The review bar's pills kept their left margin at a line start; on phones the summary began with "·" | Fixed. Smaller margins, and on phones the separator is only heard |
| m7 | Board cards and columns are heavier than the wireframe's (a footer with the status select and Change due date) | Not changed. Those controls are the keyboard and touch path for status and dates (DEC-019); recorded for a later visual pass |
| m8 | On a phone the open note's chip could be off screen | Fixed. The chip row scrolls it into view, without moving the page |
| m9 | Not found offered no way on | Fixed. A **Go to Home** button. `ui-port-review.spec.ts` |
| m10 | Settings: Cancel sat above Save key's centre | Fixed |
| m11 | `DESIGN.md` did not describe the app as built | Fixed: the overview, the composer's focus colour, Iris Hairline, the sidebar, the top bar's data dot, notices, the test double mark and the small radii |

## The six known items

1. **The page scrolls under the floating review bar.** Confirmed as designed: the panel's
   bottom margin and `scroll-padding-bottom` keep the end of the page and focused controls
   clear, so nothing is unreachable. Not changed.
2. **"Ask never changes" said twice under the follow-up composer.** Fixed: the
   conversation's hint no longer repeats it.
3. **A Graph label can overlap the NEX-1 node on a phone in portrait.** Confirmed. Not
   changed: it comes from the layout, and **Show as list** is the fallback.
4. **Phone month dots are 8 px with a 16 px tap area**, under WCAG 2.2's 24 px target
   where two dots sit side by side. Confirmed. Not changed: on a phone the calendar opens in
   Agenda, which has full-size entries. Recorded as a risk in `STATE.md`.
5. **Date inputs use the browser's own format** ("03/12/2026"). Confirmed; native date
   fields follow the system locale. Not changed.
6. **Detector advisories on sizes and radii.** Dismissed as a defect: they come from the
   wireframe. `DESIGN.md` now names the small radii; the sizes were already in its prose.

## Kiro's own findings while combining

- **A class collision Kiro introduced.** A new shared `.empty` empty-state rule also styled
  the calendar's empty day cells, which already carried the class `empty`, as dashed
  placeholders. Seen on the month screenshots; the shared class is now `.empty-state`.
- **Stale screenshots.** The screenshot scripts serve the built app, so screenshots taken
  after a CSS edit and before a rebuild showed the old styles. Every screenshot set after the
  fixes was taken from a fresh build.
- **A heading test that could not fail.** A first test for "a heading opened from a link
  lands below the note bar" passed with and without Kiro's scroll change, because the
  headings' `scroll-margin-top` in `notes.css` already allows for the note bar. The scroll
  change was removed as unnecessary, and the test stays as a guard on the existing margin.
