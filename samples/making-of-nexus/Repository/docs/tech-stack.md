# Tech stack, as built

This page lists every language, runtime, framework, library, platform API,
external service and tool that Nexus uses. It was checked against the
repository on 3 December 2026 (Claude Code). Versions are the exact pins in
`package.json`.

- [Licences](licences.md) has each package's licence and the notices shipped
  in the Windows package.
- [Toolchain](toolchain.md) has the runtime versions on the development
  machine.
- [The PRD's stack](PRD/techstack.md) has the original plan and the
  alternatives considered.

**Keep it current.** Every planning and implementing agent keeps this page
current for the whole of development (Will, 3 December 2026, DEC-111). That
covers Kiro, Codex, Claude Code and any other. A plan or spec that brings in
a technology names it. The change that adds, removes or replaces one updates
this page and `docs/licences.md` in the same commit (`AGENTS.md`,
`CLAUDE.md`, `.kiro/steering/tech.md`).

## At a glance

| Layer | Technology |
| --- | --- |
| Language | TypeScript 7.0.2 (strict), ES modules, one root package with path aliases such as `@nexus/schema` |
| Runtimes | Node.js 24.14.0 (`.nvmrc`; `engines` allows `^24.14.0 \|\| >=26`); Electron 45.4.1, which bundles Node 24.22.3 and Chromium 156 |
| UI (`apps/web`) | React 19.3, React Router 8.5, TanStack Query 5, CodeMirror 6, react-markdown 10 with remark-gfm, PDF.js 6, plain CSS with design tokens |
| Service (`server`) | Fastify 5, Zod 4, chokidar 6, MiniSearch 7, ulid 3, `node:sqlite` |
| Shared (`packages/*`) | `schema`: Zod schemas and types for the UI, the service and the tests. `markdown`: links, tags, front matter and heading slugs, so the preview, backlinks and the graph agree |
| Desktop (`apps/desktop`) | Electron: `utilityProcess` for the service, `WebContentsView` for the web pane, native notifications |
| Build | Vite 8 for the UI; esbuild 0.28 for the service, desktop main and preload |
| Packaging | Nexus's own zip script, and electron-builder 26: NSIS for the Windows installer, `.deb` and AppImage for Linux (DEC-142) |
| Publishing | GitHub Releases for the installer and zip; a static project page on GitHub Pages, deployed by GitHub Actions (DEC-141) |
| Tests | Vitest 5, fast-check 4, Playwright 1.65 (Microsoft Edge and Electron), a local provider double |
| AI | Any OpenAI-compatible chat completions endpoint, through plain `fetch` |

## Languages and runtimes

- **TypeScript 7.0.2**, strict, everywhere. `npm run typecheck` runs
  `tsc --noEmit -p tsconfig.json`. Scripts in `scripts/` are plain ES-module
  JavaScript (`.mjs`). Type packages, for development only: `@types/node`
  24.19.2, `@types/react` and `@types/react-dom` 19.3.0, and `@types/mdast`
  4.0.4.
- **Node.js 24.14.0** runs development, the browser route (`npm start`) and
  the tests (DEC-013).
- **Electron 45.4.1** runs the desktop app. Its bundled Node runs the same
  service bundle in a `utilityProcess` (DEC-005).
- **Windows PowerShell** wraps the key vault's master key with DPAPI, so no
  native module is needed (DEC-045).

## UI (`apps/web`)

| Package | Version | Use |
| --- | --- | --- |
| `react`, `react-dom` | 19.3.1 | Components |
| `react-router` | 8.5.2 | Pages and links |
| `@tanstack/react-query` | 5.108.4 | Server state; a small hook reads the service's event stream (SSE) and refreshes queries |
| `@codemirror/state`, `view`, `commands`, `language`, `lang-markdown`, `autocomplete` | 6.x (see `package.json`) | The live Markdown editor and link completion (DEC-040) |
| `react-markdown` | 10.1.0 | Markdown preview, with no raw HTML. Wikilinks and issue keys are placed by `packages/markdown` (`preview-links.ts`) |
| `remark-gfm` | 4.0.1 | Tables, task lists and other GitHub-flavoured Markdown |
| `github-slugger` | 2.0.0 | Heading anchors, in `packages/markdown` |
| `pdfjs-dist` | 6.5.438 | PDF preview and text extraction, loaded on demand |

Built by hand, with no library:
- **Styling.** Plain CSS with custom-property tokens (`styles.css`, and
  `borderless.css` loaded last), system fonts (Segoe UI Variable), and
  Nexus's own SVG icons (`components/Icon.tsx`). See `DESIGN.md`.
- **The graph.** Nexus's own force layout (`graph/useSimulation.ts`), drawn
  in SVG. Its clusters come from Nexus's own Louvain community detection, and
  its suggested connections from the Adamic–Adar score (`graph/clusters.ts`,
  DEC-126).
- **Board drag and drop.** Native HTML drag and drop, with keyboard moves
  (DEC-019, DEC-033).
- **Dates and time zones.** `Intl` with IANA zones (DEC-023). There is no date
  library.

Images, imported through Vite:
- **Agent avatars.** Twelve 256 px WebP files in `agents/avatars/`, copies
  of Will's art, whose 1254 px originals are in `assets/avatars/` (DEC-069).
- **Telegram and Discord marks.** The companies' own SVGs in
  `assets/brands/`, unchanged (DEC-114, and their terms in
  [Licences](licences.md)).
- **The Nexus logo.** `logo.png` and the window, taskbar, installer and favicon
  icons, cut from `assets/brand/Nexus logo background removed.png` by
  `scripts/brand-icons.ps1`, with Windows' own System.Drawing (DEC-128). The
  Apple touch icon is still cut from `nexus-logo-source.png` (DEC-065).

## Local service (`server`)

| Package or module | Version | Use |
| --- | --- | --- |
| `fastify` | 5.12.8 | The HTTP API (`/api/v1`) and the event stream |
| `@fastify/static` | 10.1.12 | Serves the built UI |
| `zod` | 4.6.7 | Validation, with the schemas shared from `packages/schema` |
| `chokidar` | 6.0.0 | Watches the workspace folder |
| `minisearch` | 7.2.0 | In-memory search over note sections |
| `mdast-util-from-markdown` | 2.1.0 | Finds real links and images when notes are merged, and spots code in an answer when Chat suggests follow-ups |
| `ulid` | 3.0.2 | IDs |
| `node:sqlite` | built in | The agent runtime store, `agent-runtime.sqlite` in the profile (DEC-092) |
| `node:crypto` | built in | The AES-256-GCM key vault (DEC-045), SHA-256 digests and Git blob hashes |
| `fetch` | built in | AI providers, GitHub, Telegram and Discord |
| `WebSocket` | built in | The Discord Gateway (DEC-102) |

Board ordering uses Nexus's own `rankBetween` (DEC-033). Every write goes
through the one local service (DEC-005), and agent edits wait in its review
journal until the user decides (DEC-007).

## Desktop (`apps/desktop`)

Electron 45.4.1 provides:
- `utilityProcess`, which runs the service; a `BrowserWindow` loads its URL;
- `WebContentsView` for the web pane. Each page has its own session and goes
  through a local proxy that allows only public HTTPS destinations. Every
  permission is refused (`web-pane.ts`, `web-network.ts`, DEC-041). Skill hubs
  open here too (DEC-110);
- `Notification` for reminders and agent jobs, with an AppUserModelID on
  Windows: `nexus.desktop` for the packaged app, and `nexus.desktop.dev` for
  runs from the repository, so they never take over the installed app's
  taskbar icon (DEC-115);
- `nativeTheme`, `dialog`, `shell`, `clipboard`, a single-instance lock, and
  `contextBridge` in the preload;
- `safeStorage`, used only to move keys out of the pre-DEC-045 `secrets.bin`
  once.

## AI providers

- **One protocol.** Nexus speaks the OpenAI-compatible
  `/chat/completions` API, with tool calling, through plain `fetch`
  (`server/src/providers/openai.ts`). It uses no SDK.
- **25 providers in the catalogue**, plus any custom OpenAI-compatible
  endpoint: Google AI Studio, Groq, Cerebras, OpenRouter, NVIDIA NIM,
  Mistral, GitHub Models, Cohere, Zhipu AI, Cloudflare Workers AI, Hugging
  Face, SambaNova, SiliconFlow, Ollama Cloud, Reka, Requesty, Pollinations,
  Agnes AI, Routeway, OrcaRouter, UnoRouter, NavyAI, AINative, Aion Labs and
  B.AI.
- **Keys** live in the profile's encrypted vault (DEC-045). A fallback router
  tries the user's chain in order (DEC-046).

## Services Nexus calls

Nexus calls these only when the user acts or has scheduled something.

| Service | Why | Decision |
| --- | --- | --- |
| The chosen AI providers | Chat, Ask, Edit, agent runs and checks | DEC-045, DEC-046 |
| GitHub REST API and `raw.githubusercontent.com` | Previewing, browsing and installing skills, without credentials | DEC-096, DEC-110 |
| Telegram Bot API | The private Telegram connection | DEC-100, DEC-101 |
| Discord Gateway and REST API | The private Discord connection | DEC-102 |
| Any public HTTPS page | The desktop web pane, when the user opens a link | DEC-041 |

## Build

- **Vite 8.3.8** with `@vitejs/plugin-react` 6.3.0 builds the UI
  (`vite.config.ts`).
- **esbuild 0.28.2** bundles the service (`server/dist/main.mjs`, target
  `node24`) and the desktop main and preload (`scripts/bundles.mjs`).
- `npm run build` (`scripts/build.mjs`) builds all three.

## Packaging and running

| Command | What it does | Decision |
| --- | --- | --- |
| `npm start`, `npm run try`, `Start Nexus.bat` | Build, then run in the browser | DEC-011 |
| `npm run desktop -- --profile <dir> --workspace <dir>` | Build, then run the desktop app on a chosen profile | DEC-065 |
| `npm run package:win` | A portable folder and zip from the installed Electron runtime, with `THIRD-PARTY-NOTICES.txt` | DEC-037 |
| `npm run package:installer` | electron-builder 26.18.0's NSIS target: `Nexus-Setup-<version>-x64.exe`. NSIS 3.0.4.1 is downloaded into electron-builder's cache | DEC-061 |
| `npm run package:smoke`, `package:installer-smoke` | First-run checks of the zip and the installer | DEC-037, DEC-061 |
| `npm run package:linux` | On Linux only: electron-builder 26's `deb` and `AppImage` targets, `out/linux/nexus_<version>_amd64.deb` and `Nexus-<version>-x86_64.AppImage`, from the same app as the Windows packages (`scripts/package-app.mjs`). electron-builder downloads its Linux packaging tools into its own cache | DEC-142 |
| `npm run package:linux-smoke -- deb\|appimage` | The same first run, on the installed `.deb` or the AppImage, under `xvfb-run` on a machine with no display | DEC-142 |

The app is unsigned, so Windows SmartScreen asks once.

## Publishing (DEC-141)

| Service | What it holds |
| --- | --- |
| GitHub Releases | The installer and the portable zip, one release per build (`v0.1.0` at `2f0512f`) |
| GitHub Pages | The project page in `site/`, at <https://williamkyaww.github.io/Kiro-Nexus/>: plain HTML and CSS with no build step and no web font, and one small inline script that offers the download for the visitor's system (DEC-142) |
| GitHub Actions | `.github/workflows/pages.yml` publishes `site/` on a push to `main` that changes it, with `actions/checkout` v7, `actions/configure-pages` v6, `actions/upload-pages-artifact` v5 and `actions/deploy-pages` v5. `.github/workflows/linux.yml` (run by hand) builds and checks the Linux packages on GitHub's Ubuntu 24.04 machines, with `actions/setup-node` v7 and `actions/upload-artifact` v7; it installs Xvfb and FUSE 2 there for the checks only (DEC-142) |

The page's screenshots were taken with Playwright in Microsoft Edge, on a throwaway copy of the
making-of sample, and turned into WebP with Edge's own encoder, as the avatars were. Neither is a
new dependency. Pages cannot run Nexus itself, because every page needs the local service.

## Tests and checks

| Tool | Version | Use |
| --- | --- | --- |
| Vitest | 5.1.1 | Unit and HTTP tests (`npm test`, `config/vitest.config.ts`). Its global setup rebuilds the service bundle, so it must not run during an E2E run |
| fast-check | 4.11.0 | Property tests for the review journal, board ranks and the scheduler |
| Playwright | 1.65.1 | End-to-end journeys in the system's Microsoft Edge (`channel: "msedge"`) and in the Electron app (`_electron`), one worker |
| Provider double | `tools/provider-double` | A local OpenAI-compatible stand-in, so tests never need a real key |
| Secret scan | `scripts/secret-scan.mjs` | `npm run scan:secrets` |
| Hook guards | `scripts/hook-guards.test.mjs` | `npm run test:hooks`, with `node:test` |

The PRD planned ESLint, Prettier and `@axe-core/playwright`; none was
adopted. Accessibility is checked through the E2E tests' role and label
queries and by manual keyboard passes.

## Development tools (not shipped)

- **Kiro**: specs (`.kiro/specs/`), steering (`.kiro/steering/`), hooks
  (`.kiro/hooks/`, run by `scripts/hook-*.mjs`), and the Impeccable 4.10.0
  skill (`.kiro/skills/impeccable/`). See [Development tooling](tooling.md).
- **Playwright MCP** 0.0.86, run with `npx` (`npm run mcp:smoke`).
- **Codex** (OpenAI) and **Claude** (Anthropic, in Claude Code) helped when
  Kiro's credits ran out (DEC-039); Nexus was made mainly with Kiro. Project
  records credit each tool's part separately.
- **ChatGPT** (OpenAI, in its web app): Will made the agent avatars with it
  (DEC-069). The 256 px WebP copies were made once, with .NET's
  `System.Drawing` to resize and Microsoft Edge's WebP encoder. Neither is a
  dependency.
- `wireframe/` is the static design prototype, served by
  `scripts/serve-static.mjs`. `samples/` holds the sample workspaces;
  `--init-sample` copies `samples/meeting-workspace`, and
  `scripts/sample-docs.mjs` copies the repository's documents into
  `samples/making-of-nexus/Repository/` (DEC-127).
