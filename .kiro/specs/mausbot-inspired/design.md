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

Use normal workspace note paths so the user can inspect and edit the files outside the Agents page. Store each agent's memory in `Agent context/Memory/<agent-id>.md` and reusable procedures in `Agent context/Skills/`. The separate `.nexus/agent-context.json` stores the revision-checked skill selection for each agent. A check receives up to 2,400 characters of memory and 1,200 characters from each of up to six selected skills. Reuse the existing revision-checked note routes. Load only selected context; read it within fixed size bounds through existing path checks. Treat context files as user data and exclude those files from automatic note discovery so disabling a skill actually removes it from ordinary check-ins. Missing or empty files cannot rewrite the user's selection. Teaching creates a draft in the page and saves a new note on explicit confirmation.

## Schedule and review

Use an installer registered in `server/src/plugins.ts` with the existing workspace lifecycle. Keep scheduling opt-in, interval-based and single flight per agent. Record the latest slot and outcome so a restart cannot replay the same run. Advance missed slots while the service was down. Use Run now to invoke the same scoped check. Write results to the workspace only after current scope, rule and workspace identity checks.

A scheduled suggestion is distinct from Nexus's existing tentative write. The current review engine prepares changes by journalling and writing through the workspace service immediately. The agent page must get a separate user action before calling that path. Recheck the target and current scope under the normal write path. Keep the existing review engine in charge of final acceptance or reversal.

## Concurrent integration

Reuse model and workspace APIs, Modal, palette tokens and an existing icon. Keep the new UI styles scoped to this feature. Chat integration and any required provider or coordinator change are tracked under Requests for Claude Code in [tasks.md](tasks.md).
