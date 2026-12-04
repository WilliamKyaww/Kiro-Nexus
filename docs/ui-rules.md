# UI rules

Every screen in Nexus follows these rules. Will asked for them in one file on 4 December 2026
(DEC-133). They are project rules, like those in `AGENTS.md`: read this page before changing
anything a person sees, and check a change against it before you call it done. `DESIGN.md`
holds the look in detail (colours, type, spacing and components), and each rule below names the
decision that explains it.

## Words

- **Add, never New or Create (DEC-118).** Making something new says Add: buttons, menu items,
  commands, the shortcut list, hover tips, icon buttons' names, empty states and dialog titles
  (Add note, Add issue, Add event, Add schedule, Add examples). A popup that adds is titled
  "Add …" and confirms with "Add …"; editing, it says "Edit …" and "Save". "New" may still
  describe something ("New label"), never start it.
- **No "…" in a button or a menu item (DEC-132).** A control names its action: Rename, Delete,
  Choose a folder, Saving. The ellipsis stays only where text is cut short, in a loading line
  (Opening editor…) and in a dialog's title that quotes a name.
- **Say what happened, in words.** A message names the thing and the change: Moved “Harbour” to
  Recently deleted, not "Done" or "Success".
- **British English** in every label, tip, message and document.

## Look

- **No borders (DEC-057).** Surfaces are told apart by fill: a container is `--fill-1`, an item
  or panel in it `--fill-2`, a control on that `--fill-3`. Lines stay only where they draw a
  grid or a table (the board, the calendar, the timetable).
- **The add button (DEC-066).** Every button that adds is `btn btn-primary` with
  `<Icon name="plus" />` before its label, or `is-add` on an icon-only +. No exceptions.
- **Icon buttons (DEC-064, DEC-067).** Where a symbol makes the action clear (Edit, Delete,
  History, Close), use an icon button named with `aria-label`; its hover tip comes from that
  name. Actions whose consequences a symbol would hide keep their words (Run now, Disconnect).
- **Delete and remove: the bin, in red, always (DEC-138).** Every control that deletes or removes
  something shows the bin (`<Icon name="trash" />`) and is red all the time, not only under the
  pointer. A text button is `btn btn-delete` (red on a soft red fill), an icon button
  `icon-btn is-delete`, a menu item `icon: "trash", danger: true` (in the file tree,
  `ContextAction icon="trash" danger`). An x that took something out of a list is a red bin now
  too. The x stays only for closing (a popup, a tab, a tip) and for clearing a search. A row's
  tools that appear on hover still appear on hover, red when they do. The unit test
  `apps/web/src/components/deleteStandard.test.ts` reads the source and fails a delete or
  remove button or menu item without the bin or the red, and any `window.confirm`.
- **Text boxes (DEC-068).** Never resizable by hand. Start big enough (`textbox`, `textbox-lg`)
  and grow with the text.
- **Avatars and marks (DEC-069, DEC-114).** An agent always shows its avatar beside its name.
  Telegram and Discord show their own marks beside their names, never recoloured.

## Layout

- **Pages fill the width (DEC-133).** A page of lists, tiles, a board, a calendar view or a table
  uses the whole content area, at every window size; it never sits in a narrow column with empty
  space beside it. Only running text keeps a reading width: a note's text, a chat transcript, a
  paragraph of help (about 70 characters). Three pages are centred columns by design: Settings'
  forms, Messaging's panel (Will, 3 December: "bigger and in the centre") and Home, whose
  dashboard grows to 1,080 px.
- **Fixed headers (DEC-120).** The side bar's top and foot, a page's head where it has tools, and
  Home's hero stay put while the content scrolls under them.
- **Nothing is cut off (DEC-132).** A menu, popover, flyout or tip stays inside the window: it
  opens to the other side, or higher, where it would run off an edge. A group in a menu opens
  beside it when the pointer rests on it, and by click, → or Enter.
- **A row's menu (DEC-140).** Right-click (or the row's ⋯) opens the same menu on every row of a
  kind, each item with its icon, in groups: what adds in it, then moving, then keeping, copying
  and showing it, then Rename and Delete last, Delete red with the bin. A key that does the same
  on the focused row (F2 renames, Delete deletes) shows at the right of its item and works on the
  row without the menu. Copy path is a group: the path in the workspace, or the full path on disk.
- **Collapsed means collapsed.** In the side bar's collapsed rail nothing overlaps and nothing
  scrolls away (DEC-130).

## Popups

- **Every Add asks in a popup (DEC-139).** Adding a thing (a project, an issue, a note, a folder,
  an event, a class, a key, a provider, an agent, a skill, a schedule, an artefact) opens a popup
  titled "Add …": its fields, then Cancel and a `btn btn-primary` with the plus that names the
  action (Add project). The first field is focused; Cancel or Escape adds nothing and puts focus
  back on the button that opened it. Never a form that unfolds in the page.
- **A page's Add sits at the top right (DEC-139).** It is the last control in the page's head
  (after Chat beside page), so it is in the same place on every page. A section's Add sits at the
  right of its heading (Settings' Add provider). A column's or a card's plus sits at the right of
  its head and opens the same popup, started from that column's status (a board column) or from
  today (Home's Today's tasks).
- **Several kinds, one Add (DEC-139).** A page that adds more than one kind of thing has one Add
  button, `MenuButton` with the plus, whose menu lists the kinds with their icons (Artefacts:
  Workspace file, HTTPS link). Each kind asks in its own popup.
- **What adds in place.** A part of what is open for editing is added where it shows, not in a
  popup: a label or a checklist item on an issue or in Add issue, a property on a note, a linked
  note on an issue, a step in the fallback chain, a colour group in the graph's settings, a module
  in the Modules popup, notes on a timetable block.
- **Every delete asks in a popup (DEC-138).** A delete that cannot simply be taken back asks
  first, in `ConfirmDelete` (`apps/web/src/components/ConfirmDelete.tsx`): a popup titled with
  the question ("Delete Harbour?"), a sentence on what goes and whether it can come back, Cancel,
  focused first so Enter does not delete, and a solid red button with the bin that names the
  action (Delete chat, Remove provider, Delete for good). Never a "Delete? Yes / Keep" row in the
  page, never the browser's `window.confirm`. A popup opened from another popup (the calendar's
  event, a timetable block, the Modules list) stands beside it in the code, not inside it, so
  Escape closes only the top one.
- **What does not ask.** Removing a part of what is being edited (a label, a checklist item, a
  property, a graph group, a step of the fallback chain) and taking a folder off the recent
  workspaces list act at once: they are red bins all the same.

## Feedback

- **A corner card for every action (DEC-131).** Adding, deleting, removing, changing, undoing and
  redoing show a short card at the bottom right, with Undo where the action can be undone and
  Redo after an Undo. Ctrl+Z and Ctrl+Shift+Z work outside text fields. Do not also write the
  same message under a page's heading. Problems are cards too, announced as alerts; a problem
  with a field stays beside the field.
- **Undo from the latest copy.** An undo reads the item first and changes only the fields the
  action changed, so it never overwrites a later edit.
- **Empty pages offer a way in.** An empty list says what goes there and offers Add; Agents,
  Scheduled jobs and Capabilities also offer Add examples. Home with no workspace open welcomes a
  new user with Add sample data and Open a folder, and an empty workspace offers Add sample data
  on Home (DEC-145).
- **Settings save as they change (DEC-143).** A Settings row is its title and a line of help on
  the left and its control on the right; the change is saved at once, with no Save button, and a
  failed save puts the old value back and says why in a corner card.

## Checking a change

- Run the journeys the change touches (`tests/e2e/`), and add one for new behaviour.
- Look at the page in light and dark, at a desktop width and at 390 px, with Playwright
  screenshots of the app only.
- Keyboard: every control is reachable, Escape closes what opened, and focus returns to where it
  came from.
