# Graph comparison with Manuscript, 4 December 2026

Will asked: "Please compare Manuscript's graph in detail. Then look at ours. Create a list of
everything that's different in a detail granular fashion… why our graph looks ugly compared to
Manuscript's when on the same workspace vault (unlinked notes removed)". He chose a list and the
changes, each change in its own commit. This page is the list. [DEC-135](../../DECISIONS.md)
records the decisions.

## How it was compared

- Both apps opened a fresh copy of `samples/making-of-nexus` at the same window size, 1360 × 816,
  with unlinked notes hidden and colours by cluster.
- Manuscript ran with a throwaway profile. Only screenshots of its window were taken. Nothing of
  its code, files or data was read ([DEC-116](../../DECISIONS.md)).
- Each app was captured as opened, hovering the most linked note (Repository index), hovering a
  smaller note and zoomed in. Nexus was captured again after each change.
- The screenshots are not in the repository.
- Caution for a later comparison: when Manuscript was started again on the same profile, it
  opened a different vault instead of the copy. It was closed straight away. Before taking a
  screenshot, check that the window shows the copy.

## Why Nexus's graph looked worse

In order of effect:

1. **The layout.** A cluster linked to Repository index sat on top of it and pushed the hub's own
   notes out into a ring, and two pairs of clusters overlapped. Manuscript gives each cluster a
   place of its own round the hub. (G-10 to G-13)
2. **Every node was about the same size**, so the drawing read as a field of dots with no hubs.
   (G-20)
3. **Bright colours on a white page**, where Manuscript has deep colours on a soft canvas.
   (G-01, G-21)
4. **Hovering left pastel ghosts** of every colour and put the hub in an accent glow.
   (G-50 to G-53)
5. **The drawing had less room**: 480 px high against Manuscript's 570 or so, because the key
   to the kinds of line and the zoom controls each took a row. (G-04 to G-06)
6. **Heavy labels**, cut in the middle of a word, and a dark hover tip over them. (G-40, G-41,
   G-54)

## Every difference

**Changed** means Nexus now does it Manuscript's way or near it, in the commit named. **Kept**
means the difference stays, for the reason given. **Unverified** means the screenshots could not
show Manuscript's side.

### Page and canvas

| ID | Detail | Manuscript | Nexus before | Outcome |
| --- | --- | --- | --- | --- |
| G-01 | The drawing's surface | A soft warm fill behind the drawing | The page's own white, no surface | **Changed** in `91e0ee6`: a soft fill (`--fill-1`) |
| G-02 | The surface's shape | Edge to edge between the side bar and the Insights column, square corners | No surface | **Kept** as a rounded card inside the page's margins, as the Insights cards beside it are |
| G-03 | The surface's tone | Warm, Manuscript's own palette | White | **Kept** neutral, from Nexus's themes |
| G-04 | Key to the kinds of line | Right-aligned in the canvas's head, under the clusters' key | A row of its own in the head, above the drawing | **Changed** in `a4851e9`: floats in the canvas's lower left corner, as a map's key does |
| G-05 | Zoom controls | None visible: the wheel zooms | A row of its own under the drawing | **Changed** in `a4851e9`: float in the lower right corner. The buttons stay, for keyboard and touch |
| G-06 | Height of the drawing at 1360 × 816 | About 570 px below its keys, to the window's foot | 480 px | **Changed** in `a4851e9`: 544 px |
| G-07 | The count of items | "144 items · 366 connections" in small grey type at the canvas's top left | The same facts, right of the switches | **Kept**: it says what the switches hide too |
| G-08 | Rows under the canvas | None | A key to the shapes beside the keyboard help, then Explain a connection | **Kept**: Manuscript has no shapes to explain and no path finder. The help shares the key's row, so they cost one row between them |
| G-09 | Graph settings | No settings button on the canvas | A gear in the canvas's top right corner | **Kept**: the forces, labels and sizes are Nexus's own settings |

### Layout

| ID | Detail | Manuscript | Nexus before | Outcome |
| --- | --- | --- | --- | --- |
| G-10 | The method | One round mass, settled as a force simulation in an open plane would be | Fruchterman and Reingold's layout inside the box, each node pushing only its near neighbours | **Changed** in `3bc530a`: a velocity simulation in an open plane, every node pushing every other (Barnes and Hut's quadtree), fitted to the box |
| G-11 | A hub's own notes | Spread round the hub, inside the mass | Pushed out into a ring round the hub | **Changed** in `3bc530a`: they gather round it. A link moves its less-linked end more |
| G-12 | A cluster linked to a hub | In a place of its own beside the hub | On top of the hub (Source-of-truth map on Repository index) | **Changed** in `3bc530a`: a cluster's members are drawn gently towards their middle |
| G-13 | Clusters overlapping | None | The making of Nexus over Submission checklist, NEX-1 over Repository index | **Changed** in `3bc530a` |
| G-14 | The drawing's shape | Round, filling the canvas's height | Round, in the middle of the canvas with wide empty margins | **Changed** in `3bc530a`: a pull to the middle, a little harder up and down, gives the drawing the canvas's shape, and it is fitted to the canvas |
| G-15 | Hidden nodes | Leave no gap | Kept their places, so the drawing had holes and did not fill the canvas | **Changed** in `3bc530a`: the layout covers what the switches show. Turning a switch re-forms the drawing from where it is. A search still only hides, so typing never moves the drawing |
| G-16 | A lone node | None: Manuscript's switch hides unlinked notes and sources | An issue with no links (NEX-15) is drawn, small, at the drawing's edge | **Kept**: the Unlinked notes switch hides notes only, and an issue is work even with no links |

### Nodes

| ID | Detail | Manuscript | Nexus before | Outcome |
| --- | --- | --- | --- | --- |
| G-20 | Size | Grows with links: a radius of about 4 px for a note with one link, about 14 px for the hub | Every radius between 5 and 14 px | **Changed** in `4119fe0`: the radius grows with the square root of the links, from about 3.5 px to about 14 px for 60 links |
| G-21 | Colour | Deep, muted hues: dark green, rust, slate blue, purple, olive | The data hues at full strength | **Changed** in `91e0ee6`: in the light themes, each hue with a sixth of the ink mixed in. The dark themes keep the hues |
| G-22 | Outline | None | A 1 px outline in the canvas's colour | **Kept**: it keeps overlapping nodes apart |
| G-23 | Shapes | Circles only | Notes are circles and issues squares. Attachments are diamonds, and a note not yet written is a dotted ring | **Kept**: Nexus draws more kinds of thing |
| G-24 | Keys that match the drawing | The clusters' key dots match the nodes | Bright key dots beside deepened nodes would not have matched | **Changed** in `91e0ee6`: the clusters' key, the settings panel's colours and the local graph use the same deepened colours |

### Lines

| ID | Detail | Manuscript | Nexus before | Outcome |
| --- | --- | --- | --- | --- |
| G-30 | Colour and weight | Thin, warm grey, all of one weight | Thin, neutral grey, all of one weight | **Kept**: the same, in Nexus's neutral tone |
| G-31 | Kinds of line | Stated (solid), inferred (dashed), ambiguous (dotted) | Link (solid), mention (dashed) | **Kept**: Nexus draws what the notes say, and infers nothing |
| G-32 | Arrows | None | None by default. A setting adds them | **Kept** |
| G-33 | Number of lines | 366 between 144 items | 428: 333 between the same number of notes, and 95 to or from the 31 issues | **Kept**: issues and their links are part of Nexus's graph, and the Issues switch hides them. Why Manuscript counts 33 more between notes cannot be seen from screenshots |

### Labels

| ID | Detail | Manuscript | Nexus before | Outcome |
| --- | --- | --- | --- | --- |
| G-40 | Weight and colour | Regular weight, dark grey | Medium weight (500), near-black | **Changed** in `4d4fa90`: regular weight, a little lighter than body text |
| G-41 | Long names | Shown whole | Cut after the 25th character, often in the middle of a word | **Changed** in `4d4fa90`: cut at the last word that fits within 28 characters, with an ellipsis |
| G-42 | What a label says | The file's name ("2026-11-24-kickoff", "AGENTIC_PLATFORM_INVENTORY") | The note's title | **Kept**: Nexus names notes by title everywhere, and titles read better |
| G-43 | Overlaps | Allowed: some labels sit on top of each other at rest, and many when the hub is hovered | Never: a label that would overlap another is left out | **Kept** |
| G-44 | Legibility over lines | Text drawn straight over the lines | A halo in the canvas's colour behind the text | **Kept** |
| G-45 | How many at rest | About 29 | About 21, more as the view zooms in | **Kept**: the count follows the room there is, without overlaps |
| G-46 | Side | Right of the node | Right of the node, left near the right edge | Already the same ([DEC-126](../../DECISIONS.md)) |

### Hover and selection

| ID | Detail | Manuscript | Nexus before | Outcome |
| --- | --- | --- | --- | --- |
| G-50 | The node under the pointer | Keeps its colour, with a light ring round it | Turned the accent colour, behind a blurred glow | **Changed** in `48f62e1`: keeps its colour inside its ring |
| G-51 | Its neighbours | Keep their colours, and every one is labelled | Kept their colours, and are labelled where there is room | **Kept**: labels still never overlap (G-43) |
| G-52 | The rest of the drawing | A pale grey, its lines paler | Faded to a fifth of its strength, leaving pastel ghosts of every colour | **Changed** in `48f62e1`: a quiet grey, its lines faded |
| G-53 | The node's own lines | Dark grey | The accent colour | **Changed** in `48f62e1`: dark ink, a little thicker |
| G-54 | A hover tip | None | The app's hover tip named the node ("Note: Repository index, 108 links") in a dark box over its neighbours' labels | **Changed** in `6a9f5a9`: no hover tip inside the drawing. The node's bold label and the side panel name it |
| G-55 | Leaving the node for empty canvas | Unverified | The highlight lasted until the pointer left the whole drawing, so it stayed grey across empty canvas and through a zoom | **Changed** in `f91f3a0`, on its own merits: the highlight ends 150 ms after the pointer leaves the node |
| G-56 | A selected node | Unverified | Turned black | **Changed** in `48f62e1`: keeps its colour, with an accent ring |
| G-57 | A cluster or an insight lit up | Unverified | The same pastel fade as hover | **Changed** in `48f62e1`: the same as hover, its nodes in colour and the rest grey |
| G-58 | Hovering also selects | Unverified | Yes: the side panel describes the node | **Kept** |

### Zoom and movement

| ID | Detail | Manuscript | Nexus before | Outcome |
| --- | --- | --- | --- | --- |
| G-60 | What zooming does | Nodes grow with the view (the hub became a disc about 80 px across); lines and labels stay the same size on screen | Nodes, lines and labels keep their size on screen, and the space between nodes grows | **Kept**: in a dense drawing, zooming in should part the nodes, as Obsidian's graph does |
| G-61 | Labels while zooming | Few, at the zoom captured | More as the view zooms in, faded in past a threshold | **Kept** |
| G-62 | Opening, dragging and settling | Unverified: screenshots do not show movement | The drawing glides into place, a dragged node stays where it is dropped, and Animate replays the build | **Kept** |

### Controls, filters and panels

| ID | Detail | Manuscript | Nexus before | Outcome |
| --- | --- | --- | --- | --- |
| G-70 | Switches | Concepts, Notes, Sources, Lectures, Modules, Topics, Code, a module menu, Proposed relations, Unlinked notes and sources | Issues, Tags, Attachments, Unlinked notes | **Kept**: each app's own kinds of thing |
| G-71 | Colour menu | Colour by cluster | Colour by cluster or by kind | **Kept** |
| G-72 | Find | A field and a Find button | A field with a search icon, and Show as list | **Kept** |
| G-73 | Insights | A column with Insights and Between modules tabs, white cards and outlined buttons | A column of cards on a fill, with borderless buttons, and a panel below for the node in focus | **Kept**: Nexus's buttons have no borders ([UI rules](../ui-rules.md)) |
| G-74 | Clusters' key | Dot, name and count for each cluster, above the drawing | The same | Already the same ([DEC-126](../../DECISIONS.md)) |
| G-75 | The dark theme | Not looked at | Bright hues on a dark canvas | **Kept**: checked after the changes. The hues stay as they are, and hover greys the rest |

## Commits

| Commit | Change |
| --- | --- |
| `3bc530a` | The layout: an open plane, each cluster in a place of its own, covering only what the switches show |
| `4119fe0` | Node sizes grow more with their links |
| `91e0ee6` | A soft canvas, and deeper colours in the light themes |
| `48f62e1` | Hover keeps the colours and greys the rest |
| `a4851e9` | The zoom controls and the key to the kinds of line float in the canvas's corners |
| `4d4fa90` | Labels are regular weight and cut at a word boundary |
| `6a9f5a9` | No hover tip covers the labels |
| `f91f3a0` | The hover highlight ends when the pointer leaves the node |

## After Will saw it

Later the same day Will compared the result with Manuscript's graph of his own vault: "It's very
good", and asked for a darker ground and a rounder drawing. [DEC-136](../../DECISIONS.md) made
both changes:

- G-03: in the dark themes the drawing sits on a ground darker than the page, as Manuscript's
  does. The light themes keep their soft fill.
- G-14: the drawing is one round ball, as Manuscript's is. The pull to the middle is the same
  every way and stronger, and a node's push reaches only three link lengths, so a separate part
  of the graph settles against the rest instead of being pushed off to one side.
