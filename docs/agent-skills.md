# External Markdown skills

A skill is a Markdown procedure that an agent follows, in the open
[Agent Skills format](https://agentskills.io/specification). Nexus installs a
skill as reviewed text. It never runs a skill's scripts, and a skill never
changes what an agent may do (DEC-096, DEC-110).

## Finding a skill

Open **Capabilities**, choose an agent, then **Browse skills**.

- **Recommended for Nexus agents.** Nine openly licensed skills, pinned to a
  commit and grouped as notes and writing, projects and planning, and
  research and review.
- **Search skills or paste a link.** Words filter the recommended skills, and
  **Search GitHub** looks further. **Open link** lists the skills in a
  linked repository, and a link to one skill opens its preview too. Nexus
  understands:
  - a GitHub repository, folder or `SKILL.md` link, including
    `raw.githubusercontent.com`;
  - a skills.sh or Agent Skills Hub page;
  - an install command such as `npx skills add owner/repo --skill name`,
    `/plugin marketplace add owner/repo` or
    `git clone https://github.com/owner/repo`;
  - `owner/repo`, `owner/repo@skill` or `owner/repo/path`.
- **Popular on GitHub.** Repositories with the `agent-skills` topic about
  notes, planning, writing, productivity or meetings, sorted by stars.
  **Browse** lists a repository's skills.
- **Find more on the web.** skills.sh, Agent Skills Hub, the GitHub topic and
  agentskills.io. In the desktop app they open in the web pane beside Nexus.
  When the pane shows a skill or a repository, Capabilities offers **Show its
  skills**. In a browser they open in a new tab: copy the page's link and
  paste it.

A repository's list shows every `SKILL.md` at one commit, with its
description. It also says why a skill cannot be installed: it is too long for
an agent, it is a link or an executable, or its name does not match its
folder.

## Preview and install

The preview shows the skill's Markdown, licence, repository, author, version
and exact commit. It also lists anything to know first: tools Nexus ignores, a
compatibility note, or other files in its folder. **Install skill** saves
those exact bytes under `Agent context/Skills/`, switched off. Switch it on
for each agent that should use it. The selected skills share 9,000 characters
of an agent's context per run, divided fairly, so most skills arrive whole.

## Supported format

- A regular UTF-8 `SKILL.md` in a folder named after the skill's `name`. The
  file is limited to 64 KiB and the installed text to 12,000 characters.
- Front matter with `name` and `description`. The name uses lower-case
  letters, digits and single hyphens. The description can be plain, quoted,
  or a literal or folded block.
- Nexus also reads `license`, `author`, `version`, `metadata.author`,
  `metadata.version`, `compatibility` and `allowed-tools`. It lists any other
  field as ignored instead of refusing the skill. Tools Nexus does not have are
  ignored and never granted, and workspace permissions still govern every
  tool. A `compatibility` note is shown before install.
- Linked files, submodules and executable entries are refused. Other files in
  the skill's folder are listed and stay upstream. The preview renders
  Markdown as inert text: links do not open and images do not load.

## Licences

- An open licence declared by the skill is accepted: MIT, MIT-0, Apache-2.0,
  BSD-2-Clause, BSD-3-Clause, ISC, 0BSD, CC0-1.0, CC-BY-4.0, CC-BY-SA-4.0,
  Unlicense or MPL-2.0.
- Otherwise Nexus reads the nearest `LICENSE`, `LICENCE` or `COPYING` file in
  the skill's folder or above it, and recognises the licence from its text.
- A licence that is declared or found but not open is refused. With none, the
  licence shows as unknown and the skill can still be installed.
- The install keeps the notice: the full text when it is short, otherwise its
  identifier and a link to the file at the pinned commit.

## How Nexus fetches

Nexus resolves a branch or tag to a commit once and reads that commit's tree
from the GitHub API. It downloads file bytes from `raw.githubusercontent.com`
and checks each against the Git blob hash in the tree, so the bytes are the
ones at that commit even if the branch moves. Requests carry no credentials.
GitHub allows 60 unauthenticated API requests an hour, and raw downloads do
not count against that limit. When the limit is reached, Nexus says when it
resets. Repository lists and searches are cached for ten minutes.
[Git trees](https://docs.github.com/en/rest/git/trees) ·
[Repository search](https://docs.github.com/en/rest/search/search#search-repositories) ·
[Rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api)

## Updates, uninstall and recovery

**Check for an update** shows the changed lines between the installed copy
and the newest revision. Applying an update requires an unmodified local
copy, and an edited copy stays available in Notes. **Uninstall skill** (the
bin) detaches the procedure from every agent and moves an unchanged copy to
Recently deleted. An edited copy stays in place as ordinary Markdown. If
discovery fails, installed skills and their selections stay available.

`.nexus/skill-installs.json` records provenance and the staged operation.
When Nexus reopens the workspace, it completes publication if the note bytes
match the staged digest. If the new bytes never landed, the earlier entry
remains installed. A separately edited file stays on disk.
