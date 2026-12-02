# Assistant apps and conversation controls

Reviewed 2 December 2026 by Codex (GPT 6.2 Astra). Baseline: Nexus at `560ccdc` on `codex/assistant`. The research uses public documentation, release notes and published walkthroughs, without signing in. A product named in a row has evidence for the behaviour described there. An omitted product or an unspecified state means **unverified**. Web documentation does not establish desktop feature parity. Empty and failure behaviour proposed for Nexus is labelled separately. The [spec](../../.kiro/specs/assistant-harness/requirements.md) and its [delivery checklist](../../.kiro/specs/assistant-harness/tasks.md) distinguish the Thursday cut from later adaptations.

## Desktop reference points

| Product | What a desktop user can do | Consequence for Nexus |
| --- | --- | --- |
| ChatGPT | Reopen the Windows companion window with a shortcut and resume its chat in the main window. On macOS a code block has a copy control that stays reachable when scrolling. [Windows guide][ow] · [macOS releases][om] | Preserve the same conversation and unsent draft between the dock and full Chat. Put the code action on the block. |
| Claude | macOS offers quick entry from another application. Claude Desktop supports downloadable generated files and research with web search enabled on eligible plans. [Quick entry][cd] · [File creation][cf] · [Research][cr] | Let the reader inspect an output alongside the conversation. Expose the reason when a tool is unavailable. |
| Gemini | Windows offers a shortcut over the active application. The Mac app can take a user-selected window as context. The Computer help pages describe the web conversation controls. [Windows][gw] · [Mac][gm] · [Computer guide][g] | Keep context selection visible and removable. The current Nexus dock already covers quick access inside the app. |
| Grok | The consumer product is documented for the desktop web, iOS and Android. Grok Bot and Grok Build have distinct native clients. On the web a user can drop files into a message and delete a thread from history. [Downloads][xd] · [Consumer FAQ][xf] · [History controls][xh] | Use the consumer web experience for comparison. Native Bot and Build behaviours are identified separately where relevant. |
| Perplexity | Public release notes cover the Windows sidebar and file uploads. On Mac a shortcut summons Computer. Search threads expose sources and support follow-ups. [Windows][pw] · [Mac][pm] · [Search walkthrough][p] | Put verifiable sources close to the relevant statement. Keep the ordinary thread useful without a background agent. |

## Conversation actions

| Feature | Public behaviour, entry and known states | Nexus baseline and verdict |
| --- | --- | --- |
| Copy one message or code block | Gemini offers both response copy and a control below each code block. ChatGPT documents block copy on desktop. Both require existing content. Clipboard denial UX is unspecified. [Gemini][g] · [ChatGPT][om] | Chat renders GFM and Ask renders structured answers. **Adopt** separate message and block copy. Preserve indentation, qualifiers, citations and fixture labels. On denial offer selectable text. [Chat reply][chatbits] · [Answer card][answer] |
| Retry a failure or regenerate a good answer, including with a different model | ChatGPT offers a regeneration action after a failed response. Claude documents editing and retrying after a model switch. A Perplexity walkthrough shows the answer menu reopening model selection for a rewrite. Access depends on the plan and available models. Empty thread has no previous answer. [ChatGPT failures][oerr] · [Claude][cs] · [Perplexity walkthrough][prw] · [Model selection][pp] | Failed or cancelled turns already retry. Edit has a duplicate-proposal warning and corrections remain bound. Successful replies lack a comparison action. **Adapt** by appending a fresh Ask or Chat answer from the selected question's original context, with a one-run route override. [Transcript][surface] · [Router][router] |
| Edit a sent prompt and resend | Gemini's prompt edit produces a new answer. ChatGPT on desktop web exposes previous versions where available. Claude documents alternate histories after edits. Original replies may leave the current view. [Gemini][g] · [ChatGPT versions][oh] · [Claude artifacts][ca] | Sent text is static. **Adapt** with an editable draft and explicit Send. Keep original turns and fresh answers visible. Reject stale selections and retain the draft. [Composer][composer] · [Runs][routes] |
| Branch at either side of an exchange | ChatGPT's message menu starts a separate thread at that point. Perplexity Computer can fork a task with its prior context and outputs. Exact behaviour during an active turn is unspecified. [ChatGPT releases][on] · [Perplexity release][pf] | One linear file per conversation. **Adapt later** to an independent prefix snapshot with inert review history and a source pointer. A fork is useful when comparing longer lines of work. [Conversation store][store] |
| Pin and unpin | ChatGPT and Gemini expose pinning in the sidebar. Gemini places the chat above recent items. Saving history depends on account settings. No pinned items is an ordinary history view. [ChatGPT releases][on] · [Gemini history][gh] | Chat orders by most recent activity. **Adopt** a persistent pinned group and a reversible menu action. [Chat list][list] |
| Rename | Gemini, Claude and Perplexity expose title changes in a history or sidebar menu. An existing row is required. Blank-title error wording is unspecified. [Gemini][gh] · [Claude][ch] · [Perplexity][ph] | Inline rename and server title validation exist. **Adopt existing**. Preserve the typed title on future conflict handling. [Chat list][list] · [Routes][routes] |
| Move to project | ChatGPT supports dragging a chat or using its menu. Certain chats cannot move. Claude offers a project destination from the chat title. [ChatGPT projects][op] · [Claude projects][cp] | Projects have stable IDs. Chat has no membership. **Adapt** with one optional project ID. Moving changes future scoped settings and leaves old answers and review ownership intact. Offer unassigned when there are no projects. [Chat list][list] · [Architecture][arch] |
| Archive, Archived list and restore | ChatGPT hides an archived chat from regular history, offers searchable archived items and restoration in data controls. An archived chat remains retrievable. Empty-list text is unspecified. [Archive][oa] · [Search][oh] | Chat offers deletion only. **Adopt** an Archived view inside Chat, restore and a count. Keep archived chats out of Home recents as well. [Chat list][list] · [History API][routes] |
| Delete | ChatGPT documents irreversibility. Claude, Gemini, Grok and Perplexity document history deletion. Grok web shows row controls on hover and requests confirmation. Managed Gemini accounts may disallow deletion. [ChatGPT][oa] · [Claude][ch] · [Gemini][gh] · [Grok][xh] · [Perplexity][ph] | Confirmation and busy-run refusal exist. **Adopt existing**. Future sidecars must clean up independently of parent/child threads and preserve the review journal. [Chat list][list] · [Routes][routes] |
| Search conversations | ChatGPT searches title and messages, including archived chats. Gemini offers search in its side panel. Google documents history/account prerequisites. [ChatGPT search][oh] · [Gemini][gh] | Chat filters titles locally and distinguishes empty history from no matches. **Adapt** to bounded text search with an explicit archived scope. Keep this separate from note search. [Chat list][list] |
| Export | ChatGPT account export delivers a history archive with a time-limited link. Grok offers a data download in settings. Perplexity documents exporting individual answers. An expired ChatGPT link needs a new request. [ChatGPT export][oe] · [Grok][xh] · [Perplexity tutorial][pex] | Local JSON exists, but exporting it exposes implementation details and omits human-readable evidence cues. **Adapt** to a single Markdown transcript downloaded from Chat with verified source labels, outcome and fixture status. [Conversation store][store] · [Answer card][answer] |

## Composer, tools and instructions

| Feature | Public behaviour, entry and known states | Nexus baseline and verdict |
| --- | --- | --- |
| Model picker | ChatGPT makes model choices available by plan. Gemini describes automatic selection. Perplexity supports eligible manual choices before a query. Grok documents named modes on its website. A selected model can become unavailable. [ChatGPT capabilities][oc] · [Gemini][g] · [Perplexity][pp] · [Grok release][xm] | Auto and a chosen router model already appear in the composer and settings. Result footer records the actual route. **Adopt existing** and reuse the eligible model list for a single retry. [Model picker][chatbits] · [Router][router] |
| Attachments | All five document file input. Grok accepts drag/drop or a picker, confirms successful processing and describes size/type/load failures. Perplexity's web walkthrough shows dropping a document into search. [Grok FAQ][xf] · [Perplexity][p] · [ChatGPT][oc] · [Claude][cf] · [Gemini][g] | The workspace chip and quoted note-selection flow do not attach arbitrary files. **Adapt** with a capped local text/Markdown attachment first. Show name, size, removal and destination before send. [Composer][composer] · [Verified features][features] |
| @-mentions | ChatGPT uses @ for available apps. Grok automation instructions can mention a connector. Grok Build's desktop input uses @ to pick specific context. Neither establishes Nexus note/issue syntax. Empty matches and stale local selections are Nexus cases. [ChatGPT][oapp] · [Grok automations][xa] · [Grok Build][xat] | Ask already resolves accepted note sections and issues. **Adapt** to an accessible local picker, stable references and a fresh scope check on send. [Read tools][tools] |
| Slash commands | ChatGPT accepts a slash entry to start deep research from the composer. Perplexity Computer documents a command panel. Invalid-command UX varies or is unspecified. [ChatGPT][od] · [Perplexity][pf] | Nexus has a shell palette and explicit mode buttons. **Adapt** to a small discoverable composer menu for available local actions. Unknown text stays editable. [Composer][composer] |
| Stop | ChatGPT research allows interruption while working. Gemini task chat exposes a stop action. Neither source guarantees cancellation of completed work. [ChatGPT][od] · [Gemini tasks][gt] | Streamed Chat shows Stop, Ask shows cancellation and the service uses an abort signal. **Adopt existing**. Check mid-stream and after cancellation in replay tests. [Transcript][surface] · [Runs][routes] |
| Voice | ChatGPT and Grok offer voice input/conversation. Claude macOS quick entry documents a voice shortcut. Availability depends on platform and permission. [ChatGPT][oc] · [Grok][xh] · [Claude][cd] | Composer accepts text. **Skip** microphone capture and transcription for the deadline. Keyboard entry and source selection cover the demo. [Composer][composer] |
| Custom instructions, global / project / agent | ChatGPT project settings override global preferences in that project. Claude documents profile and project instructions. Perplexity Spaces accept scoped instructions. Gemini Gems carry specialist instructions. Empty settings use defaults. Exact invalid-text UI is unspecified. [ChatGPT][op] · [Claude][ci] · [Spaces][ps] · [Gems][gg] | Agent profiles already have a persona. General Chat has a fixed system message. **Adapt** by composing explicit owner-authored preferences by scope. Keep prompts, evidence and tool authority distinct. [Agent schema][agent] · [Chat run][run] |
| Search and read the workspace with visible steps | Claude project knowledge and Perplexity Spaces make selected material available to a chat. ChatGPT research exposes progress and source history. Public docs do not guarantee a discrete trace for every local read. [Claude][cp] · [Perplexity][ps] · [ChatGPT][od] | Ask has search, section reads, issue queries, transient progress and validated handles. **Adapt** with a small inspectable log of actual tool operations, including empty results, partial coverage and cancellation. [Coordinator][coord] · [Read tools][tools] |
| Search and fetch the web | Claude can search and retrieve a supplied URL with web search enabled. Grok searches current web/X content. Perplexity and ChatGPT link sources. Claude research requires web search. Empty/failed fetches provide no evidence in the Nexus design. [Claude][cw] · [Grok][xh] · [Perplexity][p] · [ChatGPT][od] | Desktop has an isolated reader. Ask has workspace tools only. **Adapt later** to a bounded public-page fetcher, separate search adapter and source receipts. [Desktop network policy][net] · [Read tools][tools] |
| Ask the user | ChatGPT research can request clarification. Claude Code documents a paused question with model-generated options. Codex plan mode asks follow-up questions in the IDE. The public sources do not promise an identical three-choice popup in consumer chat. [ChatGPT][od] · [Claude Code][cq] · [Codex IDE][oq] | The composer accepts ordinary replies. **Adapt** to one optional clarifier with about three choices plus Other, free text, explicit submission and cancellation. No default is sent on timeout. [Composer][composer] · [Coordinator][coord] |
| Connections and MCP | ChatGPT allows connected apps to be selected from the composer subject to permissions. Grok lists connectors for reading sources such as Drive. Missing authorisation can require account linking. [ChatGPT][oapp] · [Grok][xc] | Nexus has development tooling and a local workspace service. **Skip** runtime external connectors for submission. They add credentials and scopes unrelated to local evidence. [Architecture][arch] |
| Suggested follow-ups | Perplexity's guide describes following a related question and a published desktop capture shows the suggested list below an answer. Empty/error behaviour is unspecified. [Perplexity guide][p] · [Desktop capture][pcap] | Ask's suggestions are sections of the answer. **Adapt** to optional clickable draft prompts below a finished reply. Give the user the last word before sending. [Answer card][answer] · [Composer][composer] |

## Skills, scheduling, artifacts and research

| Feature | Public behaviour, entry and known states | Nexus baseline and verdict |
| --- | --- | --- |
| Import a skill and use it in chat | Claude accepts an uploaded archive containing a skill folder. The open format defines required name, description and Markdown body and permits supporting resources. Missing metadata is invalid. [Claude skills][ck] · [Agent Skills format][as] | Agent context can create Markdown skills, select up to six and pass bounded excerpts into agent checks. **Adapt** the text subset as a reviewed folder import into that library, then select it explicitly in chat. Show unsupported resources before import. [Context service][ac] · [Agent schema][agent] |
| Scheduled prompts | ChatGPT can create a task from a conversation and list, pause or edit it. Active limits vary by plan. Grok can turn a chat request into a scheduled automation and exposes each run as a conversation. Gemini can schedule a chat action, pause it and report missing app connections. [ChatGPT Tasks][ot] · [Grok automations][xa] · [Gemini schedules][gs] | Agent check-ins already claim due slots, recover across restart, pause and expose the last outcome. **Adapt** to a bounded, explicit scheduled question with a destination thread. Show the next run, local-service requirement and missed/failed result. [Schedule service][sched] |
| Side-by-side artifact and download | Claude opens an artifact for refinement and supports downloadable files. Gemini Canvas opens editable content with its own export actions. ChatGPT supports canvas and report downloads. A fresh thread has no output. Capability restrictions can limit Claude file creation. [Claude artifacts][ca] · [Claude files][cf] · [Gemini Canvas][gc] · [ChatGPT research][od] | Nexus has rendered Markdown, a dock and a PDF reader. **Adapt** to a chat-owned inspector with download, a narrow-screen fallback and an accessible failure state. [Chat reply][chatbits] · [Chat list and layout][list] |
| Markdown and HTML | Claude documents Markdown artifacts and HTML output. Gemini Canvas previews code. Missing or broken previews may still leave source text. Exact error UX is unspecified. [Claude][ca] · [File types][cf] · [Gemini][gc] | **Adapt** Markdown preview and original-byte download first. HTML needs a sandboxed, network-disabled preview and tested safe download behaviour. [Chat reply][chatbits] |
| PDF and DOCX | Claude creates PDF and Word files from chat. ChatGPT research exports the report to both formats. Perplexity Computer offers either download from a Markdown report. These are document downloads, not necessarily live Office editors. [Claude][cf] · [ChatGPT][od] · [Perplexity files][po] | **Adapt later**. PDF reading exists, writing does not follow from it. Require a verified renderer, pagination, accessible text preview and a real document round trip. [Dependency manifest][pkg] |
| PPTX and XLSX or CSV | Claude can generate native PowerPoint and Excel, and plain CSV. ChatGPT also documents slide export. File creation can be restricted in certain connected-account chats. [Claude files][cf] · [ChatGPT slides][osl] | **Adapt** CSV ahead of OOXML. Show the table beside chat and protect spreadsheet readers from formula execution. Defer native deck/workbook writers to an approved packaging and fidelity test. [Dependency manifest][pkg] |
| Deep research | ChatGPT proposes an editable plan, reports activity and exports cited findings. Gemini lets the user edit a plan before running the research. Perplexity Computer decomposes a question, retrieves many sources and returns a sourced report. Claude Research also runs successive searches on eligible plans. Quota, unavailable tools and insufficient sources are distinct outcomes. [ChatGPT][od] · [Gemini][gd] · [Perplexity][pd] · [Claude][cr] | The Ask loop is bounded and validates workspace evidence. **Adapt later** to an approved plan, limited search/read budget and validated web quotations. A single search or an unfetched snippet cannot qualify as a research report. [Coordinator][coord] · [Network policy][net] |

## Empty and error states for the Nexus adaptations

These are proposed local behaviours where the public guides leave a gap. The observations above cover product-specific cases such as Grok upload limits, ChatGPT's expired export link and managed Gemini history.

| Interaction | Nothing available | Refusal or interruption |
| --- | --- | --- |
| Copy, code copy, resend, regenerate, branch, follow-up, export | No turn means no turn action. No fence means no code-copy button. No usable suggestion means no chips. | Keep the original and draft on failure. Explain a stale turn or model, offer manual copy after clipboard denial, and let download be attempted again. |
| Pin, rename, move, archive, restore, delete, search | Empty history invites the first chat. Empty Archived and no matching results have different text. A workspace without projects offers unassigned. | Conflict reload keeps input. A removed project can be detached. Busy threads remain visible. Failed deletion or restore leaves the previous row in place. |
| Model, attachments, mentions, commands, Stop, voice | With AI off, show the Keys entry and retain local actions. An empty picker, missing source or unknown command leaves the prompt editable. Stop appears during a run. Voice has no Nexus entry point. | A disabled route offers Auto/another choice. Rejected files can be removed. A cancelled run retains its terminal status. A cancellation that lost a race shows the saved outcome. |
| Instructions, skills, schedules | Empty settings inherit defaults. No selected skill means no skill text. An empty schedule list shows how to make a local check-in. | Preserve the last valid settings on conflict. Name the invalid skill field or unsupported resource. A missed slot, quota refusal and removed agent each get a distinct schedule result. |
| Tool activity, clarifier, connectors | A direct answer has no fabricated tool steps. A clear request asks no question. No runtime connector is advertised. | Empty searches count as completed steps with zero hits. Failed operations show a reason. Closing a clarifier preserves its pending state and a stale response cannot resume twice. |
| Markdown, HTML, PDF, DOCX, PPTX, XLSX and CSV artifacts | Keep the chat at full width until the user opens a generated artifact. Only formats the build can produce appear. | A failed writer cannot publish a download. A preview failure on a valid file offers its safe source or download, with the format and failure identified. |
| Deep research | No plan runs until the user accepts it. With no successful reads the report explains the evidence gap. | Show stopped, quota-limited, timed-out and partial outcomes separately. Render only validated citations from fetched pages. |

## Infrastructure choices

| Candidate | What it would buy | Fit for Nexus |
| --- | --- | --- |
| LangGraph.js | Graph nodes, checkpointed state, resumable interrupts, progress streaming. [Graph guide][lg] | Useful for durable research jobs. It still needs a Nexus storage/checkpoint adapter and a model node wired through the router. Deferred. |
| LangChain.js | A ready-made agent loop, model/tool abstraction and middleware. [JS agents][lc] | Duplicates capability selection, tool validation and termination already in Ask. A model adapter and tests would still be needed for every router outcome. Deferred. |
| Vercel AI SDK | Tool schemas, multi-step generation, UI streaming primitives and stop conditions. [Tool calling][ai] | A custom provider adapter must preserve streaming cancellation, fallback and one usage record per attempt. Existing Chat and Ask already exercise those paths. Deferred. |
| Existing Nexus loop | Ask caps execution at eight steps and three minutes. Chat streams via the same router. [Coordinator][coord] · [Router][router] | **Adopt**. Route every generation, including later clarifiers/research synthesis, through the same service. Decision DEC-090. |
| Retrieval | MiniSearch indexes note sections with title/heading weights, prefix/fuzzy matching and an AND-to-OR fallback. Ask also reads accepted issue data. Google offers embedding models on the Gemini API with tier-dependent pricing/data terms. [Local index][index] · [Workspace reader][ws] · [Google pricing][emb] | **Adopt local search**. Remote embeddings add vault egress, refresh/deletion handling and model-specific vectors. Revisit only after a fictional paraphrase benchmark shows material misses on accepted evidence. Decision DEC-091. |

### Search services for a future research mode

Public offers checked 2 December 2026. Search can supply candidate URLs. Only Nexus's successful fetch and quote validation can supply report evidence.

| Backend | Credential and public allowance | Decision |
| --- | --- | --- |
| Tavily | Tavily API key. Researcher includes 1,000 credits/month, no card. Basic search uses one credit, advanced two. Researcher limit is 100 requests/minute across keys. [Credits][tav] · [Rate limits][tavr] | First candidate for an opt-in trial. A four-query basic run costs at most four search credits before retries. Leave paid usage off. |
| Exa | Exa API key. Starter resets to $10/month, up to 2,500 Lite searches at base pricing. Extra results can change cost. No payment method required. [Exa pricing][exa] | Credible alternative if a fixed fictional relevance set shows better coverage. No second integration for the demo. |
| Brave Search | Subscription token. The dashboard describes $5 recurring credit, equivalent to 1,000 Search requests, with card activation. The product page advertises up to $20 across offers. Eligibility must be confirmed before relying on that larger figure. [Dashboard FAQ][brf] · [Quickstart][brq] · [Product offer][br] | Defer card-backed activation. Do not assume a permanent free allowance or buy credits. |
| User-supplied public URLs | No search credential. Only known pages can be fetched. Subject to the same network and citation limits. | Useful future read-only mode. Label its scope explicitly. No web backend, search key or account is required for Thursday. |

Source links and the branch baseline are recorded here so the [design](../../.kiro/specs/assistant-harness/design.md) can be read alongside the implementation choices.

[oerr]: https://help.openai.com/en/articles/7996703-troubleshooting-chatgpt-error-messages
[xa]: https://grok.com/news/grok-automations
[po]: https://www.perplexity.ai/changelog/what-we-shipped--march-27-2026
[ow]: https://help.openai.com/en/articles/9982051-using-the-chatgpt-windows-app
[om]: https://help.openai.com/en/articles/9703738-chatgpt-macos-app-release-notes
[cd]: https://support.claude.com/en/articles/12626668-use-quick-entry-with-claude-desktop-on-mac
[cf]: https://support.claude.com/en/articles/12111783-create-and-edit-files-with-claude
[cr]: https://support.claude.com/en/articles/11088861-use-research-on-claude
[gw]: https://blog.google/innovation-and-ai/products/gemini-app/gemini-app-now-on-windows/
[gm]: https://blog.google/innovation-and-ai/products/gemini-app/gemini-app-now-on-mac-os/
[g]: https://support.google.com/gemini/answer/13275745?co=GENIE.Platform%3DDesktop&hl=en
[xd]: https://grok.com/product/download
[xf]: https://docs.grok.com/grok/faq
[xh]: https://x.ai/legal/faq
[pw]: https://www.perplexity.ai/en-GB/changelog/what-we-shipped-may-19th
[pm]: https://www.perplexity.ai/en-GB/personal-computer
[p]: https://www.perplexity.ai/en-GB/hub/blog/getting-started-with-perplexity
[cs]: https://support.claude.com/en/articles/16049681-why-claude-switched-models-in-your-conversation-with-opus-5-or-opus-5-5
[prw]: https://omidsaffari.com/blog/what-model-does-perplexity-use
[pp]: https://www.perplexity.ai/help-center/en/articles/10352903-what-is-pro-search
[oh]: https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt
[ca]: https://support.claude.com/en/articles/17153992-what-are-artifacts-and-how-do-i-use-them
[on]: https://help.openai.com/en/articles/6825453-chatgpt-release-notes
[pf]: https://www.perplexity.ai/changelog/deep-research-command-panel-forking-inline-actions-and-enterprise-controls
[gh]: https://support.google.com/gemini/answer/13666746?hl=en
[ch]: https://support.claude.com/en/articles/8230524-delete-or-rename-a-conversation
[ph]: https://www.perplexity.ai/changelog/what-we-shipped---december-5th
[op]: https://help.openai.com/en/articles/10169521-projects-in-chatgpt
[cp]: https://support.claude.com/en/articles/9519177-how-can-i-create-and-manage-projects
[oa]: https://help.openai.com/en/articles/8809935-deleting-and-archiving-chats-in-chatgpt
[oe]: https://help.openai.com/en/articles/7260999-exporting-your-chatgpt-history-and-data
[pex]: https://www.perplexity.ai/en-GB/hub/workshops/ai-workflows-for-business-development-teams
[oc]: https://help.openai.com/en/articles/9260256-chatgpt-capabilities-overview
[xm]: https://grok.com/release-notes/oct-03-2026
[oapp]: https://help.openai.com/en/articles/11487775-connected-apps-in-chatgpt
[xat]: https://docs.grok.com/build/agents-window/help/customization/context
[od]: https://help.openai.com/en/articles/10500283-deep-research-in-chatgpt
[gt]: https://support.google.com/gemini/answer/17094507?hl=en
[ci]: https://support.claude.com/en/articles/10185728-understanding-claude-s-personalization-features
[ps]: https://www.perplexity.ai/en-GB/hub/blog/a-student-s-guide-to-using-perplexity-spaces
[gg]: https://support.google.com/gemini/answer/15146780?hl=en
[cw]: https://support.claude.com/en/articles/10684626-enable-and-use-web-search
[cq]: https://code.claude.com/docs/en/agent-sdk/user-input
[oq]: https://developers.openai.com/blog/run-long-horizon-tasks-with-codex
[xc]: https://grok.com/product/grok/connectors
[pcap]: https://assets.nextleap.app/submissions/LIP3PerplexitysUIforcitationsandfollow-ups-Shalini-dab5b065-328a-4c1c-b3e8-5915c832f8bf.pdf#page=4
[ck]: https://support.claude.com/en/articles/12512180-use-skills-in-claude
[as]: https://agentskills.io/specification
[ot]: https://help.openai.com/en/articles/10291617-scheduled-tasks-in-chatgpt
[gs]: https://support.google.com/gemini/answer/16316416?hl=en
[gc]: https://support.google.com/gemini/answer/16047321?hl=en
[osl]: https://help.openai.com/en/articles/20001605-creating-and-collaborating-on-slides-in-chatgpt
[gd]: https://support.google.com/gemini/answer/15719111?hl=en
[pd]: https://www.perplexity.ai/en-GB/hub/products/deep-research
[lg]: https://docs.langchain.com/oss/javascript/langgraph/thinking-in-langgraph
[lc]: https://docs.langchain.com/oss/javascript/langchain/agents
[ai]: https://ai-sdk.dev/docs/ai-sdk-core/tools-and-tool-calling
[emb]: https://ai.google.dev/gemini-api/docs/pricing
[tav]: https://docs.tavily.com/documentation/api-credits
[tavr]: https://docs.tavily.com/documentation/rate-limits
[exa]: https://exa.ai/pricing
[brf]: https://api-dashboard.search.brave.com/documentation/resources/help-feedback
[brq]: https://api-dashboard.search.brave.com/documentation/quickstart
[br]: https://brave.com/search/api/
[chatbits]: ../../apps/web/src/chat/ChatBits.tsx
[answer]: ../../apps/web/src/ask/AnswerCard.tsx
[surface]: ../../apps/web/src/pages/ConversationPage.tsx
[router]: ../../server/src/providers/router.ts
[composer]: ../../apps/web/src/ask/Composer.tsx
[routes]: ../../server/src/ask/routes.ts
[store]: ../../server/src/ask/conversations.ts
[list]: ../../apps/web/src/chat/ChatPage.tsx
[arch]: ../PRD/architecture.md
[features]: ../../FEATURES.md
[tools]: ../../server/src/ask/tools.ts
[agent]: ../../packages/schema/src/agents.ts
[run]: ../../server/src/ask/chatRun.ts
[coord]: ../../server/src/ask/coordinator.ts
[net]: ../../apps/desktop/src/web-network.ts
[ac]: ../../server/src/agents/context.ts
[sched]: ../../server/src/agents/schedules.ts
[pkg]: ../../package.json
[index]: ../../server/src/notes/search.ts
[ws]: ../../server/src/ask/workspace.ts
