# External Markdown skills

In **Capabilities**, choose a workspace agent and open **Discover skills**.
Preview a catalogue entry or enter a public GitHub repository, branch, tag or
commit, and a path to `SKILL.md`. Nexus shows the exact commit, SHA-256 digest,
declared author, licence, version, tools and Markdown. **Install disabled**
saves those exact bytes under `Agent context/Skills/`. Enable the skill only
for the agents that should use it. Nexus sends bounded excerpts of selected
skills to the agent’s model. Workspace permissions still govern every tool.

## Supported format

- A regular UTF-8 `SKILL.md` in a directory named after the skill. The source
  blob is limited to 64 KiB and the installed text to 12,000 characters.
- A `---` front matter block containing `name` and `description`. The name
  uses lower-case letters, digits and single hyphens. The description can be
  plain, double-quoted, or a two-space-indented literal or folded block.
- Optional `license`, `metadata.author`, `metadata.version`, and
  `allowed-tools` as space-separated Nexus tool IDs. Supported licence
  identifiers are MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, CC0-1.0 and
  CC-BY-4.0. An absent declaration is shown as unknown unless the curated
  catalogue supplies the verified licence and notice.
- Optional `compatibility: Nexus text skills`. Other requirements, unsupported
  YAML features, linked files, submodules and executable entries are refused.
  Other files in the skill directory are listed as optional resources and
  stay upstream. The preview renders all Markdown as inert text.

## Provenance, updates and recovery

The pilot catalogue links to the archived Meeting notes example at an exact
commit and preserves its licence notice in the workspace manifest. Manual
sources need a public GitHub repository. Nexus resolves a ref once, checks its
Git tree entries and verifies the blob. It saves the reviewed copy even if the
branch moves before confirmation. GitHub requests are bounded and use the
public API without credentials. [Agent Skills specification](https://agentskills.io/specification) · [Git trees](https://docs.github.com/en/rest/git/trees) · [Git blobs](https://docs.github.com/en/rest/git/blobs) · [Curated licence](https://github.com/Azure-Samples/agent-skills-dotnet-demo/blob/6eb76d77b3c2990ddef8724b5571f5467b78ee27/LICENSE)

**Preview update** shows the changed lines from the saved copy and the new
revision. Applying the update requires an unmodified local copy. An edited
copy stays available in Notes. **Uninstall skill** detaches the procedure from
every agent and moves an unchanged copy to Recently deleted. An edited copy
stays in place as ordinary Markdown. Discovery failures leave installed
skills and their selections accessible.

`.nexus/skill-installs.json` records provenance and the staged operation.
When Nexus reopens the workspace, it completes publication if the note bytes
match the staged digest. If the new bytes never landed, the earlier entry
remains installed. A separately edited file stays on disk.
