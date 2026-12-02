# Personal agents design

Follow the [requirements](requirements.md) and [implementation checklist](tasks.md).

## Agents page

The new workspace-only `/agents` page uses the existing Nexus shell, page headers, form controls and Modal. A roster row shows the name, model and scope, with edit and confirmed delete. The empty state focuses on creating the first agent. Loading or read failure has its own message with a retry, and an unavailable saved model gets an explanation beside the choice. Keep rows and actions legible at 390 px. Later tasks place context, run controls and history in the same feature route.

## Storage and routes

Use `server/src/agents/`, `apps/web/src/agents/` and `packages/schema/src/agents.ts`. Add the page and routes at the shared registration points. `.nexus/agents.json` holds version 1 profiles with stable IDs, server-generated revisions and their model reference. The existing workspace service serialises and atomically writes collection updates. Missing storage is an empty roster. Malformed or unsupported storage stays untouched and returns a recoverable error. Revision conflicts preserve the latest saved values and stale clients can reload.

Read the model catalogue from the existing Keys response. The saved value is either Auto or a provider ID and model ID, with no credential. Creating or editing a profile does not change global routing. Use `AiContext` and `routeChat` for inference, with the saved route if supplied. A scope lists permitted workspace data groups. New profiles start with an empty scope and can be configured with AI switched off. Runtime tasks enforce that choice on the server.

## Runs and evidence

Construct one bounded accepted workspace snapshot for the data groups the agent is allowed to read. Use existing service and accepted-value helpers. Use up to six recently modified notes, twelve open issues and twelve events over the next fourteen workspace days. Send bounded excerpts. Omit notes with unsettled proposals until review ends, since an ambiguous span cannot reliably be reconstructed as accepted text. Use the accepted issue projection for issue fields. If scope is empty or no eligible evidence exists, show the reason and skip inference. Give the model source text as data and check returned citations against the snapshot before displaying them. Each run uses the workspace service instance it began with. Before persisting or returning a result, check that the workspace and profile revision still match. A missing pinned route is actionable and never silently widened.

Store output when follow-on tasks add history. Use separate new data files for runtime state as needed, with bounded retention. Plain-language suggestions are a draft, with no tool capable of applying them during a check. Name the source and intended change with each suggestion.

## Markdown memory and skills

Use normal workspace note paths so the user can inspect and edit the files outside the Agents page. Store each agent's memory in `Agent context/Memory/<agent-id>.md` and reusable procedures in `Agent context/Skills/`. The separate `.nexus/agent-context.json` stores the revision-checked skill selection for each agent. A check receives up to 2,400 characters of memory and 1,200 characters from each of up to six selected skills. Reuse the existing revision-checked note routes. Load only selected context; read it within fixed size bounds through existing path checks. Treat context files as user data and exclude those files from automatic note discovery so disabling a skill actually removes it from ordinary check-ins. Missing or empty files cannot rewrite the user's selection. Teach a task sends only the pasted steps or completed exchange to the agent's selected model. The returned Markdown stays in the editor until the user confirms a name and saves it to the skill library. A saved skill starts unselected.

## Schedule and review

Use an installer registered in `server/src/plugins.ts` with the existing workspace lifecycle and clock. Schedules start paused. Choose 15 minutes, one hour, three hours or one day. `.nexus/agent-schedules.json` holds each cadence, the next due slot and the latest outcome. Claim a due slot before inference and advance missed slots when reopening a workspace. Run check-in now invokes the same scoped check and keeps its result. Pause, rule changes and workspace closure cancel in-flight work. Recheck workspace identity, the run ID and the agent revision before keeping a result.

Read and report returns cited findings. Prepare suggestions for review can also keep cited draft suggestions. An issue status draft records the source issue, its accepted status and revision, and the suggested status. All other suggestions are advisory text. The check itself has no workspace edit tool.

A scheduled suggestion is distinct from Nexus's existing tentative write. The current review engine prepares changes by journalling and writing through the workspace service immediately. Open for review is the user action that starts this path. The Agents route admits one issue status suggestion from the current draft check-in. An optional guard in the journal runs under its workspace lock and rechecks the workspace, selected draft, agent revision, source scope and action rule. The route supplies one stable operation ID per draft. The journal verifies the issue revision and current status, deduplicates repeat requests and owns acceptance or reversal. The existing Review bar opens at the change.

## Concurrent integration

Reuse model and workspace APIs, Modal, palette tokens and an existing icon. Keep the new UI styles scoped to this feature. Chat integration and any required provider or coordinator change are tracked under Requests for Claude Code in [tasks.md](tasks.md).
