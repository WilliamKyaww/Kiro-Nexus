# Nexus

Nexus is a local-first Markdown notebook and project board in one
workspace. It runs in a normal browser and in an Electron desktop window,
and both are useful with AI switched off. It is Will and Hein's entry in the
Frankenstein category of Kiroween 2026, made mainly with Kiro, with a bit of help from Claude
and Codex when Kiro's credits ran out.

**Download:** the [project page](https://williamkyaww.github.io/Kiro-Nexus/) offers the right
file for your computer, and the
[v0.1.0 release](https://github.com/WilliamKyaww/Kiro-Nexus/releases/tag/v0.1.0) holds them all:
a Windows installer and portable zip, and for 64-bit Linux a `.deb` and an AppImage. Nothing
else needs installing. On a Mac, run Nexus from the source (below).

**Status:** working with AI on or off. With AI off you get:

- notes that save as you type, with section search, backlinks, `[[` link completion, tabs,
  version history, Live Markdown, templates, a daily note, editable properties (front matter)
  and protection of unsaved text against outside edits;
- projects with a board (filter pills, cards ordered within columns), a backlog, assignees and
  each issue's activity;
- a calendar with events, month, week, day and agenda views, drag to move or resize timed
  events, and reminders in the browser and as Windows notifications;
- a personal weekly **timetable** of classes and personal blocks (a fictional week ships with
  the samples);
- a **Home dashboard** with today's schedule, what is due and progress;
- Ctrl+K search and actions, a graph of notes and issues, and `?` for every shortcut;
- per-change review of every edit, demonstrated with fixed operations (not AI);
- light and dark themes with three palettes each.

With AI on, **Ask** answers questions about your notes and issues with citations, **Edit**
proposes changes you accept or reject one at a time, and **Chat** talks to the model directly.
Nexus keeps any number of free-provider keys on its **Keys** page and routes each question
down a fallback chain, moving on when a key is rate limited or rejected. A live check through
Google AI Studio passed on 1 December 2026 (`docs/judge-ai-route.md`). `FEATURES.md` lists what
has been verified, and `STATE.md` what comes next.

## Requirements

- Windows 10 or 11 (the first target), or 64-bit Linux for the packages; the browser route
  also runs elsewhere
- Node.js 24.14 or newer, within the Node 24 line (`.nvmrc`), or Node 26
- Microsoft Edge, which is used only for the end-to-end tests

## Try it

**One click (Windows):** double-click `Start Nexus.bat` in the repository folder.

- It checks for Node.js, installs the dependencies the first time, builds Nexus and opens
  it in your browser. A Nexus already running for your profile is stopped first, so the new
  build takes over.
- On the first run, Settings' Workspace lets you choose a folder or copy the fictional
  sample.
- To stop Nexus, press Ctrl+C in its window, or close the window. If it has no window, or to
  free the workspace for the desktop app, double-click `Stop Nexus.bat`.

From a terminal instead:

```powershell
npm install
npm run try          # build, copy the fictional sample to .tmp/try, open the browser
```

### The Windows installer and package (no Node.js needed to run them)

An installer (DEC-061), and a portable zip with nothing to install (DEC-037). To make them:

```powershell
npm run package:installer        # builds, the zip, then out\installer\Nexus-Setup-0.1.0-x64.exe (about 110 MB)
npm run package:installer-smoke  # optional: installs it in a temporary folder, checks a first run, uninstalls it
npm run package:win              # the zip alone: out\Nexus-0.1.0-win32-x64.zip (about 150 MB)
npm run package:smoke            # optional: unzips it into a temporary folder and checks a first run
```

The installer installs Nexus for you alone (no administrator needed) or for everyone, into a
folder you choose. It adds Start menu and desktop shortcuts, then opens Nexus. Uninstall it
from **Settings > Apps > Installed apps**; your notes and `%APPDATA%\Nexus` stay.

To run the zip, unzip the folder anywhere you can write to and double-click `Nexus.exe`. The
build (installer or zip) is not signed, so Windows SmartScreen may say it protected your PC: choose **More
info**, then **Run anyway**. In Settings' Workspace, which opens first, under **Try the
sample**, choose **Copy and open**. The package keeps its settings in `%APPDATA%\Nexus`, the same profile as
`npm start`. To remove it, delete the folder. `README.txt` inside the zip says the same.

### The Linux packages (DEC-142)

A `.deb` for Debian, Ubuntu, Mint and their relatives, and an AppImage for most other
64-bit distributions. They are built on Linux; the **Linux packages** workflow
(`.github/workflows/linux.yml`, run by hand) builds both on Ubuntu 24.04, runs the unit tests,
installs the `.deb`, checks a first run of each and keeps them as a download. On a Linux
computer:

```sh
npm run package:linux                # out/linux/nexus_0.1.0_amd64.deb and Nexus-0.1.0-x86_64.AppImage
npm run package:linux-smoke -- deb   # optional, after installing the .deb: checks a first run
```

Install the `.deb` with `sudo apt install ./nexus_0.1.0_amd64.deb` and start Nexus from your
apps or with `nexus`; on Ubuntu 24.04 and later, use the `.deb`, whose install script sets up
Electron's sandbox for Ubuntu's rules. For the AppImage, `chmod +x` it and run it; it needs
FUSE 2 (`libfuse2`). Settings and keys live in `~/.config/Nexus`.

### A second sample: the making of Nexus

`samples/making-of-nexus/` is Nexus's own build log, kept in Nexus: 37 linked notes in
folders, three projects with 31 issues, and a calendar running up to the submission. Unlike
the kickoff sample, it is real project history, condensed from this repository's documents
(DEC-035). Its `Repository` folder holds those documents themselves, with the same words;
`node scripts/sample-docs.mjs` refreshes it after they change (DEC-127). Copy the sample
somewhere first, so the repository's copy stays unchanged, then open the copy from the
workspace menu at the top of the side bar (**Open folder as workspace**), or type its path in
**Settings > Workspace**:

```powershell
Copy-Item -Recurse samples\making-of-nexus "$HOME\Documents\The making of Nexus"
```

Start with its *Start here* note, then try **Graph**, with its clusters and insights, and
**Calendar** (December).

### Working with notes and reference files

In **Notes**, a note opens in **Edit** with live preview, which hides Markdown's
marks away from the cursor (the pilcrow turns it off). A click in the tree shows
a note in the tab in view; Ctrl+click, the middle button or **Open in new tab**
gives it a tab of its own. A workspace's folders start folded, then open as you
left them. Use **Tree options** to sort folders and files. **Split** shows your
draft beside its Markdown preview. Right-click in the editor for links, search,
**Extract selection to a new note** and the **Format**, **Paragraph** and
**Insert** groups, which open beside the menu when the pointer rests on them.
Ctrl+S saves.

The **File** section contains duplication, move, trash, version history and
merge. Open a merge preview to see the destination, affected links and records
before confirming. The source remains recoverable from **Trash**. Enable
**Attachments** to open local text, code, JSON, CSV, images, PDF or static
HTML without changing the original file.

**Chat** opens the existing conversation beside your work. In Electron,
an HTTPS link in a note opens a separate web pane. In a browser it opens a
browser tab. **Local graph** shows nearby links from a note, while the full
**Graph** can find a node and explain the shortest visible path between two
items. Its gear opens settings like Obsidian's: a search filter that reads
the notes' text (`line:`, `section:`, `task-todo:`, `[status:draft]` and
more), tags, attachments and notes not yet written as nodes, colour groups,
arrows and forces. Drag a node to move it. `#tags` written in a note show as
pills that open the graph at that tag. See [verified features](FEATURES.md) for the
checks and limitations.

### A five-minute walkthrough (fictional sample)

1. **Home.**
   - A greeting for the hour and a summary of the day, then the next class,
     today's tasks (tick one off, or add one for today), what is upcoming and
     the week at a glance, all from the sample's files.
   - Press `?` for every shortcut. Ctrl+K (or `/`) searches pages, notes and
     issues and also runs actions: type "today" to open today's note. Keys 1
     to 9 open the side bar's sections.
2. **Notes.**
   - Open *meetings / 2026-11-24 kickoff*.
   - Create a note of your own with a few `##` headings and type: it saves by
     itself after a moment (Settings → Editing turns this off; Ctrl+S always
     saves).
   - Any note you put in `templates/` becomes a **Template** in the Add a note
     form, with `{{date}}` and `{{title}}` filled in.
   - In the note's details (the panel button at the top right), **Add a
     property**: it is stored as front matter at the top of the file.
3. **Projects.**
   - Open *NEX*: a board with To do, In progress and Done. Drag *NEX-1* to
     another column, or focus its card and press Alt+Right Arrow. A card at the
     bottom right says what moved; its **Undo** (or Ctrl+Z, outside a text
     field) moves it back, and **Redo** (Ctrl+Shift+Z) again. Adding, changing
     and deleting work the same way across Nexus. **Backlog** shows the same
     issues as a list.
   - The panel button on a card opens the issue over the board.
   - Open *NEX-1*. Under **Linked notes**, choose your note and a heading,
     then select **Add link**. Open the link: the note scrolls to that heading,
     and its **Linked issues** panel leads back.
4. **Calendar.** Go to December 2026. *NEX-1* is on 5 December. Change its date
   there, and the board's card shows the same date. In **Week**, add a timed
   event with **Add event**, then drag it to another day or time, or drag its
   bottom edge to change its end.
5. **Timetable.** A fictional student's week of classes and personal blocks.
   **Full schedule** adds calendar events and due dates, and **Fit week** shows
   the whole week without scrolling. Select an empty slot to add a class (the
   mark shows the hour it adds, from the half hour under the pointer), or drag
   a block to move it.
6. **Review.**
   - On **Home**, select **Apply demo changes (fixed, not AI)**.
   - Accept the ticked checklist item on the note page.
   - Reject the due-date change on `NEX-1`, and give a reason or skip.
   - Inspect `.tmp/try/workspace/` to see the real files.
7. **Restart.** Press Ctrl+C in the terminal, run `npm run try` again, and
   find everything intact.
8. **Outside edits.** Edit the kickoff note in another editor while it is
   open in Nexus, with and without unsaved text in the Nexus editor.

For AI, see [Try Ask and Edit](#try-ask-and-edit): the local test double needs
no account, and the **Keys** page takes free keys from several providers.

`npm run try` keeps running and prints the address. While it runs:

| Command | Effect |
| --- | --- |
| `npm run open -- --try` | Open a fresh browser session (for example in another browser) |
| `npm run stop -- --try` | Stop the service cleanly, which releases the workspace lock |
| Ctrl+C in its terminal | The same as `npm run stop -- --try` |

### Reminders

Nexus reminds you of dated issues while it is running, with AI off:

- **When.** An all-day due date reminds at 09:00. A timed due date reminds
  60 minutes before. Change both in **Settings → Reminders**.
- **Test it.** On **Notifications**, select **Send test reminder**. A
  labelled reminder appears at once; select **Open** to reach the issue.
- **Accepted dates only.** A date still awaiting review never reminds.
- **While you were away.** Reminders that came due while Nexus was closed
  are listed once, under "While you were away", the next time it opens.
- **In the desktop app**, the same reminder also appears as a Windows
  notification, and clicking it opens the item.

Desktop app on the same try workspace:

```powershell
npm run desktop      # close the browser service first: one writer per workspace
```

If the browser service is still running, the desktop app opens on
Settings' Workspace with a message that the workspace is in use. This is the
single-writer lock at work.

Start again from a clean sample with `npm run try:reset`.

## Try Ask and Edit

Ask answers questions from the open workspace and never changes your notes
or issues. It saves only the conversation, in `.nexus/conversations/`.
Edit, chosen for one message at a time, proposes changes. Nexus writes them
to the files for you to review, and keeps only what you accept.

### With the local test double (no account, no key)

The test double is a fixed, rule-based fixture, not AI. Every answer it
gives is labelled as such. Use it to see the interface.

```powershell
npm run double       # terminal 1: the test double on 127.0.0.1:47200
npm run demo:ask     # terminal 2: build, then open a separate copy of the sample (.tmp/ask-demo)
```

1. In **Settings → Add an OpenAI-compatible provider**, enter:
   - Name: `Local test double`
   - Base URL: `http://127.0.0.1:47200/v1`
   - Model: `nexus-test-double`
   - API key: any text

   Then select **Add provider**. Nexus tests it and reports "Tool calling:
   Yes".
2. On **Home**, paste "Which action from the kickoff still has no issue?"
   and select **Send**. The answer says that "Will writes the judge
   instructions" has no matching issue, and that NEX-1 tracks "Hein builds
   the calendar view".
3. Open the citations *Kickoff, 24 November 2026 › Actions* and *NEX-1
   Build calendar view*. Each one opens its target. **← Back to
   conversation** returns you to the answer.
4. In the same conversation, ask the follow-up "Which of those is already
   tracked?" The answer names only NEX-1. Ask uses the last few questions
   in the conversation as context, and checks the workspace again for
   each answer.
5. **Edit.** In the same conversation, select **Edit** above the composer
   and send "Create the missing issue, link it to its source heading and
   update the note line." Nexus proposes three changes, and opens the
   first one highlighted:
   - new issue NEX-2 "Write the judge instructions";
   - its link to *Kickoff › Actions*;
   - the note line "Will writes the judge instructions (NEX-2)".

   Then review them:
   - Select **Accept** on the note line. It needs the new issue, so Nexus
     offers **Accept both**.
   - The review bar moves to the link on NEX-2's page. Accept it.
   - To see dependencies the other way, reject the new issue instead.
     Nexus lists the link and the note line, then undoes all three.

   The answer's **Proposed changes** list shows each change's outcome.
   The composer is back in Ask, so asking the kickoff question again
   reports the action as tracked by NEX-2.

Without Edit, you can create the issue yourself in **Projects → NEX** and
ask again, with the same result.

If Ask could not read every issue record, an answer that says something
has no issue appears under **Not confirmed**, with how many records it
read. A conversation answers one question at a time. If you send a
question from another window while an answer is running, Nexus refuses it
with a message and keeps your typed question.

Edit needs a model that has shown tool calling in **Settings → Test**. A
model with structured output only answers in Ask.

`npm run demo:ask` uses its own profile and workspace, so it does not
affect `npm run try`. Stop it with Ctrl+C. To start again from a fresh
sample, delete `.tmp/ask-demo`. A workspace already used for an earlier
run may hold your own changes, so the steps above assume a fresh copy.

### With real providers: the Keys page

Open **Keys** in the side bar and choose **Add key**: pick a free provider (Google AI Studio,
Groq, OpenRouter, Cerebras, Mistral, Cohere and more, each with a "Get a key" link), paste the
key, and Nexus checks it at once. **Import .env** takes a whole `.env` file (lines such as
`GROQ_KEY=…`), so keys you already keep elsewhere arrive in one step. Any other
OpenAI-compatible endpoint can be added too; its address must use HTTPS, and plain HTTP is
allowed only for `localhost` and `127.0.0.1`.

- Each provider and each key has a switch. **Check all** tests every switched-on key. A key can
  be shown for 30 seconds, copied, renamed or replaced, limited to some models, flagged as not
  working (a note to yourself) or deleted. **Export** and **Download .env** warn first.
- **Models & routing** orders the fallback chain (drag, or Alt with the arrow keys) or pins one
  model. **Usage** shows requests, rate limits, time and tokens per model.
- Keys are encrypted in your user profile (`%APPDATA%\Nexus`), protected by Windows, never in
  the workspace or the repository, and they survive a restart in the browser and the desktop app.
- The **Chat** page lists conversations, and its Settings sidebar chooses Auto or one model and
  holds the same switches. Every answer says which provider and model answered and how long it
  took.
- A new chat offers examples to start from: an HTML poster and a bar chart, which Chat previews
  beside their code, a note it drafts for you to add, and questions about the workspace. A click
  puts the words in the composer; nothing is sent until **Send**.
- **Agents**, **Scheduled jobs** and **Capabilities** start empty. On each, **Add examples**
  fills that page: three agents (a Morning briefer, a Project tracker and a Note gardener), three
  schedules (a daily morning brief, an evening plan and a Friday review) or three skills Nexus
  wrote (Meeting notes, Status report and Weekly review), adding the agent a brief or a skill
  needs when there is none.

Free plans may use what you send for training, so use the fictional sample until you are happy
with that. To prove the route end to end, run `npm run build`, then
`npm run live:check -- --from-profile` (your profile's keys and chain), or `npm run live:check`
and paste one key at the masked prompt. Never type a key into a command line.
`scripts/import-keys.mjs <path-to-.env>` imports a `.env` into a running Nexus from a terminal,
printing only names, never values.

Nexus removes keys, fragments of keys and key-shaped strings from provider
error messages before it shows, logs or saves them.

## Your own workspace

```powershell
npm start                       # real profile in %APPDATA%\Nexus; opens the last workspace
npm start -- --workspace "C:\path\to\folder"
npm run desktop -- --real       # desktop app on the real profile
npm run desktop -- --profile "C:\path\to\profile" --workspace "C:\path\to\folder"
```

With `--profile`, the desktop app first asks a web Nexus already running on that profile to
stop, then takes over its workspace and its Telegram or Discord connection. If the desktop app
is already open on that profile, its window comes to the front instead. The window opens
maximised.

Notes are saved as `.md` files in that folder, and project data in its
`.nexus` subfolder (`docs/data-format.md`).

## How sessions work

The service listens only on `127.0.0.1`. The launcher opens the app with a
single-use launch code in the URL fragment, and the page exchanges it for a
session token held in that tab. A tab opened any other way shows "Open
Nexus from its launcher". In that case, run `npm run open`. See
`docs/PRD/architecture.md` section 4.1.

## Develop and test

```powershell
npm run typecheck
npm test             # unit and integration tests (runs the real service process)
npm run test:e2e     # builds, then Playwright: browser journeys in Edge plus Electron tests
npm run scan:secrets # looks for the test keys and real key shapes in files, builds and test output
npm run mcp:smoke    # dev tooling: Playwright MCP smoke test against the wireframe
npm run package:win  # Windows zip in out\, then npm run package:smoke to check it
npm run package:installer  # Windows installer in out\installer\, then npm run package:installer-smoke
```

The wireframe is in `wireframe/index.html`. It uses fictional data and runs
no AI.

## Documentation

`AGENTS.md` sets out the working rules, and `docs/README.md` maps every
document to the question it answers. Specs live in `.kiro/specs/`.

## Licence

Nexus is released under the MIT licence; see `LICENSE`. Third-party work
keeps its own licence and is listed in `docs/licences.md`, for example the
Impeccable skill in `.kiro/skills/impeccable/`, which is Apache-2.0.
