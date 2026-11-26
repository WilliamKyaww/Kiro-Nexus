# Requirements: move the app to the wireframe's design

## Introduction

The working app in `apps/web/` takes the design of the wireframe in `wireframe/`: its shell,
components, layout and screens, as `DESIGN.md` records them. The app already shares the
wireframe's six palettes and light and dark rules (DEC-028); its layout, side bar, icons and
components are older placeholders. Every feature, behaviour and accessible name stays as it
is: this slice changes how the app looks and is laid out, not what it does.

Will chose on 25 November 2026 to adopt the wireframe without waiting for Hein, and
authorised the port on 26 November ("Start the UI port."). The features the wireframe showed
with nothing behind them were built first (`.kiro/specs/wireframe-features/`, DEC-033).

- **Traces to:** PRD-010 (identity), PRD-070 (browser and Electron), PRD-080 (accessibility),
  PRD-081 (appearance); DEC-026, DEC-028, DEC-033; `DESIGN.md`;
  `.impeccable/surfaces/wireframe-index-html.md` (the wireframe's direction contract).
- **Approval:** written and self-reviewed by Kiro under Will's authorisation. Human review
  is pending.

## Glossary

- **Wireframe:** the static prototype in `wireframe/` (`index.html`, `wireframe.css`,
  `wireframe.js`), the approved composition.
- **Shell:** the top bar, the side bar and the work panel around every screen.
- **Screen:** one page of the app (Home, a conversation, Notes, Graph, a board, an issue,
  Calendar, Notifications, Settings, Workspace, Projects, the launch screen, Not found).

## Requirements

### Requirement 1: The shell

**User story:** As a user, I want the app to have the wireframe's calm workspace frame, so
that every screen feels like one product.

1. The shell shall have a 52 px top bar across the window, a 236 px side bar under it on the
   left, and the work panel as a sheet on the shell colour, 10 px in from the right and bottom
   edges, with a hairline border and 12 px corners (`DESIGN.md`, "Layout").
2. The top bar shall hold the brand (the mark and "Nexus"), the search trigger with its Ctrl
   and K keycaps (which opens the existing search dialog), the Dark mode switch and the New
   menu.
3. The side bar shall hold the workspace switcher, the section links with their icons (the
   current one raised, with an iris icon, and the Notifications badge), the Projects and
   Recent notes groups, and Settings pinned to the bottom.
4. The top bar and the side bar shall stay in view while the page scrolls.
5. With no workspace open, the unavailable sections shall keep their marking and text in the
   new design.

### Requirement 2: Narrow screens

1. At 1180 px and below, the note details shall move under the note.
2. At 900 px and below, the side bar shall become a 268 px drawer over a scrim, opened from
   a menu button in the top bar ("Open navigation", `aria-expanded`). Escape, the scrim and
   choosing a link close it, and focus returns to the menu button. The panel then fills the
   width with no margin or corners.
3. At 640 px and below, view padding shall shrink, search and New shall become 34 px icon
   buttons that keep their accessible names, and the Dark mode switch shall keep only its icon
   and knob on screen while keeping its name for assistive technology.
4. Every screen shall work at 390 px wide with nothing cut off or overlapping.

### Requirement 3: Components

1. Buttons, icon buttons, inputs, selects, checkboxes, segmented controls, tabs, chips,
   citations, mentions, badges, keycaps, rows and boxed lists shall follow `DESIGN.md`,
   "Components", in every palette.
2. Icons shall be drawn SVG on a 24 px grid with a 1.75 stroke and round caps and joins,
   shown at 16 px, from one shared set taken from the wireframe. Status shall be drawn as
   rings (empty, half-filled, filled with a check) and priority as bars or the urgent square.
3. Decorative icons shall be hidden from assistive technology; an icon that carries meaning
   alone shall have a name.

### Requirement 4: The screens

1. Home, a conversation, Notes, Graph, the board and backlog, an issue, Calendar (month and
   agenda), Notifications and Settings shall follow their wireframe views in composition,
   type and spacing, with the app's real content and controls.
2. Screens the wireframe does not show (Workspace, the Projects list, the launch screen, Not
   found, the event form, error and empty states) shall use the same system.
3. Content and controls the app has and the wireframe lacks shall be kept and placed within
   the same system; content the wireframe shows and the app does not have shall not be faked.

### Requirement 5: The review bar and the pending marker

1. The review bar shall float over the panel, centred, up to 860 px wide, 10 px above the
   bottom, with 14 px corners: Review Night in the light themes and the raised surface with a
   strong edge in the dark ones, with state pills and its existing controls.
2. While it is open the panel shall leave room for it, so it never covers content (the Bar
   Never Covers Rule).
3. When the bar moves to a change, the change's target shall glow amber once (1.9 s, ease
   out) and then keep its pending marker; under reduced motion the glow shall be a static
   2 px amber outline.
4. A pending item shall be marked with the amber wash, the amber hairline, a "Pending review"
   tag where it has room, and text for assistive technology, on the note, the issue, the
   board card and the calendar entry.

### Requirement 6: Behaviour does not change

1. Every feature, route, request, accessible name, landmark and test id shall keep working.
2. Existing tests shall keep passing; a test changed on purpose shall say why in a comment.
3. The app shall work with AI off, in the browser and in Electron, by keyboard, with visible
   focus, and with reduced motion respected.

### Requirement 7: Tokens and contrast

1. The six palettes shall keep their values. The tokens the wireframe adds (the review bar,
   status, project and avatar tiles, shadows, the glow) shall be defined for every palette.
2. Text shall pass 4.5:1 and control boundaries, focus, status marks and the scrollbar thumb
   3:1 in every palette, checked by tests that compute it from the real stylesheet.
3. No colour literal shall appear outside the token section of the stylesheet.

### Requirement 8: Evidence

1. Screenshots of every screen in both themes at 1360 and 390 px wide shall be taken and
   looked at.
2. Impeccable's detector shall report nothing on the changed files, or each finding shall be
   explained.
3. A fresh reviewer shall check the result against the wireframe and `DESIGN.md`, and its
   material findings shall be fixed or recorded.
4. `DESIGN.md` shall describe the app as built.
