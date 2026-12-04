# Assistant harness requirements

**Owner and deadline.** Will commissioned this plan on 2 December 2026. Research and planning are by Codex (GPT 6.2 Astra). Implementation is assigned to Codex (GPT 6.2 Sol) after Will switches models. Kiro's source validation and review system, Claude Code's Chat and Keys router and the earlier Codex agent work are the starting point. Target a verified build on Thursday 3 December. Friday is for the demo before the 22:00 UK submission deadline on 4 December.

**User journey.** A judge can open Ask beside a fictional project, correct a short question without cluttering history, inspect a cited answer, try an edited question or another model and take away the transcript. No search account, new package or shared-shell change is required. [Public feature inventory](../../../docs/design/ASSISTANT_APPS_FEATURE_INVENTORY.md) · [Verified baseline](../../../FEATURES.md)

## Thursday release criteria

| ID | Observable requirement |
| --- | --- |
| R1 | A first send on Home, Chat or the dock validates the trimmed text and the selected route/mode before creating a conversation. Ask and Edit require 3–8,000 characters. Chat accepts 1–8,000. A refusal explains the field or availability problem, keeps the draft and focus, and leaves the list and disk unchanged. An accepted run contains its question even when its provider later fails. |
| R2 | A user can copy one question or completed reply, copy an individual fenced code block, and download the current transcript as UTF-8 Markdown. The transcript distinguishes speakers, unconfirmed claims, fixture answers, sources, Edit outcomes and incomplete runs. It is useful offline and free of private routing details. Clipboard refusal has a keyboard-usable fallback. |
| R3 | On a settled Ask or Chat turn, the user can regenerate, choose Auto or another eligible model for that one run, or edit the sent prompt and submit it again. The new answer appends to the same thread. The server derives historical context up to the original question, applies current evidence/permissions, and retains every earlier answer. Edit proposals and corrections keep their existing dedicated retry semantics. |
| R4 | After a completed, eligible answer, the user can select a suggested follow-up and edit it in the composer. The interaction preserves an existing draft, does not send on selection and does not enable Edit. Empty, running or failed turns offer no suggestion. |
| R5 | All four work through ordinary entry points with keyboard access, usable focus, a narrow window and the existing light/dark tokens. AI-off still permits local history, copy and export. Every generation honours the Keys router, route capability, cancellation, fixture marking and usage accounting. |

## Designed for later delivery

| ID | Observable requirement |
| --- | --- |
| R6 | Branch from any settled user or assistant message into a new conversation. Show the exact prefix and parent reference. Parent and child can continue or be deleted independently. Copied edits, historic tool calls, corrections and schedules never execute. |
| R7 | Pin/unpin, rename, assign/unassign a Nexus project, archive, list Archived, restore, delete, and search titles or message content. Old threads start active, unpinned and unassigned. Rename and delete already exist. Missing projects, empty lists, no matches, stale writes and busy threads each have an explicit outcome. |
| R8 | A composer can attach reviewed text files, mention a note section or issue, and discover available slash actions. Show what will be sent. Stop releases the run. Supported input stays editable if a source moves, exceeds a limit or falls outside the selected scope. |
| R9 | Support owner-authored global instructions across workspaces, per-project instructions and a selected agent's persona. Show the effective scopes before send. Allow clearing a level. New settings affect subsequent runs. Workspace data, imported skills and remote content have no authority over system policy. |
| R10 | Show the actual search/read, fetch, artifact and question steps in the answer with result, duration and terminal state. For a material ambiguity, ask once with around three distinct options plus Other and a text field. Reopening a pending question after reload must allow one answer or cancellation. |
| R11 | Import an Agent Skills folder containing SKILL.md into the existing agent skill library. Preview the text and unsupported resources, save with explicit confirmation, then select a skill for a scoped chat. The import and assignment are separate gestures. |
| R12 | Schedule an explicit prompt using the agent scheduler. Preview destination, next time, cadence and timezone before enabling. List, run now, pause, resume or delete. Service restarts and overlapping ticks cannot run the same slot twice. Closed-service misses are visible. |
| R13 | Create downloadable Markdown, HTML, CSV, PDF, DOCX, PPTX and XLSX artifacts. Each supported type gets its own validity check and a safe beside-chat preview, including a narrow-screen equivalent. Show exactly which formats the installed build supports. |
| R14 | Deep research shows a user-editable plan, bounded multiple searches and actual page reads, progress, Stop and a cited report with source excerpts. Distinguish an incomplete report, missing key, exhausted quota, rejected network target and inadequate evidence. |
| R15 | Persist any new durable feature state in its own versioned file under .nexus with optimistic revision checks. Existing conversation, project, agent, schedule and provider formats retain their contracts. Any proposed migration or new dependency goes to Will before implementation. |

[Design and data contracts](design.md) · [Sole checklist and cut line](tasks.md)
