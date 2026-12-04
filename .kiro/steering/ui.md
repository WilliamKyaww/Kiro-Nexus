---
inclusion: fileMatch
fileMatchPattern: ["apps/web/**/*", "apps/desktop/**/*", "tests/e2e/**/*", "DESIGN.md", ".kiro/specs/**/design.md"]
---

# Nexus UI rules

`docs/ui-rules.md` holds every rule for what a person sees (DEC-133). Read it before changing a
screen and check the change against it. The rules most often missed: Add, never New or Create;
no "…" in a button or menu item; fills, never borders, except in grids and tables; pages that
fill the width; a corner card with Undo for every action; menus that stay inside the window;
delete and remove controls red with the bin, always, and every delete asking in a popup
(`ConfirmDelete`), never `window.confirm` (DEC-138).
`DESIGN.md` has the look in detail.
