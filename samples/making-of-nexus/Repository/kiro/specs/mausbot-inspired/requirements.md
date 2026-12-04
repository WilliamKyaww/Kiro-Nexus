# Personal agents requirements

Will authorised the reference study and implementation on 2 December 2026. Codex (GPT 6.2 Sol) implements this increment on `codex/mausbot`. The [inventory](../../../docs/design/MAUSBOT_FEATURE_INVENTORY.md) records product evidence and adoption decisions. The submission deadline is Friday 4 December 2026 at 22:00 UK time.

## R1 · Agent profiles

A workspace can store several named agents. Each profile has a name, persona, a model choice from Nexus Keys (or Auto), and an explicit set of eligible workspace sources (notes, issues and calendar). The roster is editable without a configured provider. Profiles survive reload and service restart. A missing model remains visible and can be changed back to Auto. There is no change to the profile-wide routing preference.

## R2 · Scoped runs

The user can choose an agent and start a source-linked check on the Agents page. Filter for scope on the server and send only bounded accepted workspace evidence to inference. A saved persona describes the role. It cannot grant tools, increase scope or permit a write. The result identifies the agent and source records and can be empty. An unavailable model, missing source, invalid model output or interrupted run has a clear state.

## R3 · Memory and skills

Store user-readable and editable Markdown memory and skill documents in the workspace. A fresh profile has empty memory and no linked skills. Select which skills each agent may use. Use explicit, bounded reads, and make a missing document recoverable by editing the link. Text in either kind of document is reference material. It grants no access or permission. Saving or enabling a skill is a manual action.

## R4 · Proactive check-ins and action rules

Check-ins are off by default. The user can set a cadence, pause it and run an immediate check. Check-ins run only while the service owns the selected workspace. A routine can read and report, or read and draft a suggestion, according to a rule set on that agent. A quiet run needs no notification. Failed runs remain visible and cannot be mistaken for quiet runs. Changing a rule to a tighter boundary or switching workspace prevents stale in-flight results from entering the workspace.

## R5 · Teach a task

The user enters steps or pastes an excerpt of a completed conversation to draft a skill for an agent. The first output is editable. The user can discard it, retry after a failure or explicitly save it as Markdown. Generating the draft leaves workspace documents alone.

## R6 · Review suggested changes

A background run can queue a suggestion with a source and plain-language intent. It must leave notes, issues and calendar files untouched. The user explicitly starts a review from a selected suggestion. Actual operations must use the existing change journal and its accept/reject behaviour, with authoritative current values and scope rechecked before staging. Unsupported actions remain recommendations. The release cannot advertise review hand-off until that path is verified.

## Boundaries

Use Nexus's local service, existing Keys router and review contract. Keep the only implementation checklist in [tasks.md](tasks.md). The dated [source boundaries](../../steering/source-boundaries.md) govern the research. Fixtures use fictional data and AI tests use the provider double. This increment excludes external accounts, messaging, cloud computers, shell and browser control, automated skill execution and automatic bot-to-bot delegation.
