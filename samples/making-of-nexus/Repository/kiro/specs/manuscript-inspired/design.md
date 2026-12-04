# Design for the Manuscript-inspired increments

This is a proposal for Nexus. The [inventory](requirements.md) records the evidence and [tasks](tasks.md) owns the checklist. Priorities order this work within the study. They do not change the submission backlog or authorise a dependency.

## Integration points at the audited revision

| Area | Existing Nexus entry points | What a new increment must preserve |
| --- | --- | --- |
| Files | `server/src/workspace/service.ts`, `paths.ts` and `atomic.ts` in the same directory, `apps/web/src/pages/NotesPage.tsx` | Single writer, exclusive create, revision-checked saves, hidden path exclusions, grouped note links, New note, selected row and unsaved draft indicators. Modified times feed Recent notes. Creation-time availability needs an explicit fallback. |
| Editor | `apps/web/src/notes/WikilinkEditor.tsx`, `drafts.ts`, `apps/web/src/components/MarkdownPreview.tsx`, `packages/markdown/` | A textarea with keyboard wikilink completion, GFM, ambiguous-target choices, citations to headings/passages and pending-review markers. Drafts belong to a workspace and path. A slow save must never clear later typing. See `tests/e2e/b2-drafts.spec.ts` and `b2-backlinks.spec.ts` in that directory. |
| Index and graph | `server/src/notes/`, `server/src/graph/`, `apps/web/src/pages/GraphPage.tsx`, `apps/web/src/graph/` | Existing graph endpoint, note/issue identities, accepted link rules, keyboard and list alternative, deep links and content-aware cache. A view change should not rebuild the graph. `tests/e2e/wf-graph.spec.ts` includes a 500-note case. |
| Chat and review | `apps/web/src/ask/Composer.tsx`, `apps/web/src/pages/ConversationPage.tsx`, `server/src/ask/`, `server/src/review/` | Conversations, source navigation, retry, provider-off state, server-validated Ask and per-change Edit decisions already have a normal route. Composer currently navigates a new conversation to its page. Reuse this service and make presentation selectable. |
| Desktop | `apps/desktop/src/main.ts`, `preload.ts` in the same directory | Existing local app window is sandboxed, context-isolated and origin-checked. External HTTPS links can open in the system browser. Only the trusted Nexus surface receives its preload and session. |

## Files and edits

Derive the first expandable tree from the existing note list. Stable, workspace-relative paths identify folders. A visit from search, a backlink or the graph expands ancestors. Represent empty directories only when the service supplies them. Keep labels disambiguated by parent, keyboard focus separate from expansion, and selection separate from whether a draft is dirty.

For manual rename and move, use the service writer and validate both source and destination at execution time. Check revision, destination absence, case-only renames on Windows, root containment and filesystem links. The simplest safe first policy is to **refuse** a move when a draft, pending review or affected recorded link cannot safely follow it. Name the affected references and offer cancellation. Include note–issue links, resolved wikilinks, ambiguous names and any persisted citation that would silently resolve to another file. Past citations must retain truthful provenance. Only offer automatic retargeting in a subsequent recoverable transaction. If the source vanishes or a second writer wins, leave both files intact and refresh the tree. Update selection, search, backlinks and graph after success.

Trash needs a durable original relative path, deletion time and identity for each item. Recover across interrupted moves between the workspace and a private trash area. Refuse to overwrite a newly created file on restore. Propose manual restore and no automatic expiry in the first slice. Manuscript advertises 30 days. Adding retention or recursive folder deletion would require a separate data-loss decision. Version history is an independent manual-edit feature. Merge depends on version history, safe trash, exact reference retargeting and restart recovery.

Both editor and preview consume the same current draft. Retain explicit Save, compare, stale-revision handling and review jumps. Start split preview on the current editor. Evaluate CodeMirror against the approved stack and installed dependencies in a later task. Selection transforms must preserve untouched text, newline style where supported and undo boundaries. Reuse the existing renderer and link parser for rendered tables, checklists, code fences and passage locations. A formatted paste or a selection must never itself send content to AI.

## Compatibility contract

All ten named fixtures were opened from the file tree of the installed reference app with attachment visibility on. Each had a read-only tab with Refresh and Download. Codex switched CSV, JSON and HTML to Source, then used Next page and Zoom in on the PDF. The reference app displayed the synthetic two-page document at 125%. The source, reading and final PDF screens are saved locally under `.tmp/manuscript-study/viewer-check/`.

| Format | Reference result | Proposed Nexus acceptance |
| --- | --- | --- |
| Markdown | Editable note and GFM reading surface in both recordings. | Retain the existing note path, index, review and agent permissions. |
| TXT | Plain text, including the second line. | Selectable read-only text. Empty, invalidly encoded and oversized files have explicit states. |
| PY, TS, CSS | Source text under a read-only header. Syntax colour is visible in the Python capture. | Preserve indentation and line breaks, with a readable monospace fallback for highlighting. Opening code never executes it. |
| CSV | Numbered rows, quoted commas, escaped quotes, a newline inside one cell and an empty trailing cell. Reading announces a 1,000-row, 100-column display cap. Source retains original quoting. | Bounded table plus source. Show truncation and preserve original bytes for download. A cell beginning with a formula character is ordinary text. |
| JSON | Indented reading view and original one-line source. A 20-digit integer and the spelling `1.50` survive in both. | Preserve literal tokens and key order. Invalid JSON must still show the original text with a parse message. Do not parse and re-serialise with lossy numeric conversion. |
| PNG and SVG | Both opened as images. SVG visibly rendered a labelled figure. | Raster view with a text alternative and bounds. Treat SVG as active input. Use inert image rendering or a source fallback until scripts and external resources are excluded. |
| HTML | Reading rendered a heading and bold text. Source showed the original script and image reference. The script’s marker did not appear in Reading. The external image was unavailable in the isolated session. | Start with escaped source. Offer static reading only when scripts, external requests, navigation and active embeds are excluded. A missing image alone cannot prove a network policy. |
| PDF | Thumbnail list, page field/count, previous/next and zoom. The final capture shows page two. | Read-only document navigation and zoom, accessible page controls, fallback for corrupt, encrypted, large or unsupported files. Verify the actual page content after navigation in browser and Electron. |
| Office documents, archives, media and unknown binary formats | Outside this ten-file reference check. No conclusion about Manuscript support. | Initially show type, name and size and an unsupported-preview state. An explicit download is sufficient. Add any native reader only against a format-specific fixture and requirement. |

Propose a separate workspace file listing/reader. Preserve the Markdown-only resolver and note-writing API. The service validates the final file and its real ancestors, rejects hidden/private workspace records, traversal, links escaping the root and non-regular files, and enforces byte limits **before** decoding. Use an opaque authorised read or a same-session response. Never put a service bearer token in a URL. Serve active formats as downloads or inert representations. Keep attachment bytes outside search, the graph and AI retrieval unless a later scope decision admits them. Relative note links may open a viewer only after the same resolution and authorisation checks. Opening, refreshing, switching modes and downloading must leave the original bytes unchanged.

## Graph and the right-hand panel

Add viewport state to the existing drawing. Track pan/scale separately from layout, focus and filtering. Pointer zoom keeps the point under the cursor stable. Provide keyboard-operable zoom, fit and centre buttons. Find resolves labels to existing IDs and disambiguates duplicate names. Use existing graph edges for a one/two-hop neighbourhood and a bounded shortest path. When a path traverses a link backwards, say so. Show a text equivalent and an explicit no-path result.

A chat panel belongs to the application shell. A wide window can show the current note, board or graph and the same conversation together. At 390 px show an accessible overlay or the existing full-page route and restore focus and the underlying draft when dismissed. Propose one auxiliary surface at a time at narrow widths. Closing the panel never sends, cancels, discards a draft or approves a change. An explicit expand action opens the same conversation ID in the full view. Passage links navigate the work surface while retaining the conversation. Leave corrections, review decisions and access to the review bar on their existing routes. Preserve AI-off navigation and reset Edit authority after a send. A new workspace clears the previous workspace’s thread and unsent text from the panel.

## Chromium integration

The recording establishes side-by-side web behaviour. For Nexus, isolate the remote page in a desktop-owned Chromium view, such as an Electron `WebContentsView`, with a separate non-persistent session. Keep Node integration off, sandboxing, context isolation and web security on, and provide no Nexus preload, IPC bridge, credentials or inherited permissions. Validate destinations and redirects, deny local files, local service/private-network access and unexpected schemes, and constrain new windows, downloads and permissions. Any external-browser action is a deliberate user choice against a validated URL. The web build can keep opening an external HTTPS tab. [Electron security guidance](https://www.electronjs.org/docs/latest/tutorial/security/)

Render browser controls in trusted Nexus UI. Route an explicit note link to a web tab, show its origin and loading state, bind navigation to that tab, and close/dispose the view when the last tab, workspace or window closes. The remote view must respect clipping and yield to menus, dialogs and review controls. Prefer the external-browser route while isolation or z-order is unproved. Test success, offline, redirects, a restricted page and user-initiated fallback with controlled fictional pages. A site challenge belongs to the site. Web content has no route into a conversation or workspace edit through this feature.

## Scope decisions for individual increments

### Manual merge transaction

The preview pins the workspace, source and destination revisions and the exact
before/after contents of affected files. The user sees the append, backlink
updates, issue/event references, destination history and recoverable source.
Confirmation recomputes this plan under the workspace writer. A changed plan,
ambiguous link, unsafe relative reference, affected review or historical
source citation requires resolution before writing.

A private write-ahead record precedes all changes. Each write accepts its
expected original bytes or recognises its already-written result. The source
enters trash last under a reserved ID. Retry and startup use that same record.
If an outside edit intervenes before archival, preserve it and reverse only
writes whose bytes still equal the planned result. Keep a receipt to recognise
a repeated confirmation. All stored note snapshots and trash bytes remain
outside discovery, search, graph and Ask.

The implemented defaults are read-only attachments, explicit note saves, a narrow-screen chat overlay and HTTPS-only desktop browsing. The [task checklist](tasks.md) records which increments were verified. Its final paragraph identifies the remaining candidates for future scope decisions, including templates and bookmarks. Educational study tools, automatic inference of graph edges, provider replacement and automatic extraction of web content are outside the workplace use case. Submission readiness and real-provider verification are tracked separately in `STATE.md`.
