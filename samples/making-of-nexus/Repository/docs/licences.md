# Licences and incorporated work

This page lists the third-party work in the repository, or used to build
it. The rules require disclosure of pre-existing work beyond standard
frameworks, libraries and templates.

Nexus's own code and documents are released under the MIT licence
(`LICENSE`, DEC-032). Each item below keeps its own licence.

## Committed third-party files

| Item | Location | Source | Licence |
| --- | --- | --- | --- |
| Impeccable skill 4.10.0 (Kiro dev tool) | `.kiro/skills/impeccable/` | <https://github.com/pbakaus/impeccable> via npm `impeccable` | Apache-2.0 (`.kiro/skills/impeccable/LICENSE`) |
| Telegram logo | `apps/web/src/assets/brands/telegram.svg` | `Logo.svg` from the logo pack linked on <https://telegram.org/tour/screenshots>, with only the drawing program's comment, title and description removed | Telegram's trademark, not under Nexus's licence. The page asks: "Just make sure people understand you're not representing Telegram officially." Nexus shows it only beside the name Telegram, to say where a connection goes (DEC-114) |
| Discord symbol (Blurple) | `apps/web/src/assets/brands/discord.svg` | <https://discord.com/branding>, unchanged | Discord's trademark, not under Nexus's licence. Used as the brand page allows: "Please do not edit, change, distort, recolor, or reconfigure the Discord logo". Use must not imply that Nexus is Discord or acts for it. Nexus shows it only beside the name Discord (DEC-114). See also the [Social SDK branding guidelines](https://docs.discord.com/developers/discord-social-sdk/design-guidelines/branding-guidelines) |
| GitHub mark (Octicons `mark-github`, 16 px) | `apps/web/src/assets/brands/github.svg` | `icons/mark-github-16.svg` from Primer Octicons (<https://github.com/primer/octicons>, MIT licence), unchanged | GitHub's trademark, not under Nexus's licence. The Octicons README says: "When using the GitHub logos, be sure to follow the GitHub logo guidelines." Those guidelines (<https://brand.github.com/foundations/logo>) allow "Use a permitted GitHub logo to link to GitHub", ask that it is not modified, and say it "should only appear in white, black, or in few cases grey or green". Nexus shows it only beside a link to github.com in a note, black in light themes and white (the stylesheet inverts it) in dark ones (DEC-123) |

Unlike the Impeccable skill, the two marks have no open licence. Nexus's MIT licence does not
cover them, so they cannot be reused under it.

## Art made for Nexus with an AI tool

| Item | Location | How it was made | Licence |
| --- | --- | --- | --- |
| Agent avatars (12) | `apps/web/src/agents/avatars/*.webp` | Will made them with ChatGPT (OpenAI) on 3 December 2026. Nexus ships 256 px WebP copies; his 1254 px PNG originals stay outside Git (DEC-069) | Nexus's own work, under its MIT licence with the rest of the repository |

## Dev tools run but not committed

| Item | Version | Licence |
| --- | --- | --- |
| `@playwright/mcp` (run with `npx`) | 0.0.86 | Apache-2.0 |

## npm dependencies (exact pins in `package.json` and `package-lock.json`)

The initial packages came from the public npm registry on 24 November
2026. The live Markdown editor packages were added on 29 November (DEC-040).

| Package | Version | Licence | Use |
| --- | --- | --- | --- |
| `@codemirror/state` | 6.7.6 | MIT | Editor state and transactions |
| `pdfjs-dist` | 6.5.438 | Apache-2.0 | Local, on-demand PDF rendering and text extraction in Edge and Electron |
| `mdast-util-from-markdown` | 2.1.0 | MIT | Identifies real Markdown links, images and reference definitions when merging notes |
| `@codemirror/view` | 6.44.2 | MIT | Live Markdown editing surface |
| `@codemirror/lang-markdown` | 6.5.3 | MIT | Markdown grammar |
| `@codemirror/language` | 6.13.1 | MIT | Syntax tree for formatting marks |
| `@codemirror/commands` | 6.11.2 | MIT | Keyboard editing and undo |
| `@codemirror/autocomplete` | 6.20.4 | MIT | Keyboard completion of workspace links |
| `@fastify/static` | 10.1.12 | MIT | Serves the built UI |
| `@tanstack/react-query` | 5.108.4 | MIT | UI server state |
| `chokidar` | 6.0.0 | MIT | File watching (B2) |
| `fastify` | 5.12.8 | MIT | Local HTTP service |
| `github-slugger` | 2.0.0 | ISC | Heading slugs |
| `minisearch` | 7.2.0 | MIT | Section search (B2) |
| `react`, `react-dom` | 19.3.1 | MIT | UI |
| `react-markdown` | 10.1.0 | MIT | Markdown preview. It renders no raw HTML |
| `react-router` | 8.5.2 | MIT | UI routing |
| `remark-gfm` | 4.0.1 | MIT | GitHub-flavoured Markdown |
| `ulid` | 3.0.2 | MIT | Stable IDs |
| `zod` | 4.6.7 | MIT | Schemas and validation |
| `@playwright/test` (dev) | 1.65.1 | Apache-2.0 | E2E tests |
| `@types/node` (dev) | 24.19.2 | MIT | Node.js types |
| `@types/react`, `@types/react-dom` (dev) | 19.3.0 | MIT | React types |
| `@types/mdast` (dev) | 4.0.4 | MIT | Markdown syntax tree types |
| `@vitejs/plugin-react` (dev) | 6.3.0 | MIT | Build |
| `electron` (dev) | 45.4.1 | MIT | Desktop wrapper |
| `electron-builder` (dev) | 26.18.0 | MIT | Windows installer (DEC-061) |
| `esbuild` (dev) | 0.28.2 | MIT | Node bundles |
| `fast-check` (dev) | 4.11.0 | MIT | Property tests |
| `typescript` (dev) | 7.0.2 | Apache-2.0 | Type checking |
| `vite` (dev) | 8.3.8 | MIT | UI build |
| `vitest` (dev) | 5.1.1 | MIT | Unit and integration tests |

`mdast-util-find-and-replace` 3.0.5 (MIT) stopped being a direct dependency on 3 December
2026, once the preview's links came from `packages/markdown`. It is still installed and
bundled through `remark-gfm`.

The installed tree has 243 packages. On 24 November 2026 their licences
were:

| Licence | Packages |
| --- | --- |
| MIT | 210 |
| ISC | 10 |
| Apache-2.0 | 8 |
| BlueOak-1.0.0 | 7 |
| BSD-3-Clause | 5 |
| MPL-2.0 | 2 |

`electron-builder`, added on 3 December 2026 (DEC-061), brought 255 more
packages, all build-time only: MIT 192, ISC 33, BSD-3-Clause 8,
BlueOak-1.0.0 7, BSD-2-Clause 5, Apache-2.0 5, and one each of Python-2.0
(`argparse`), WTFPL, WTFPL OR ISC, WTFPL OR MIT, and MIT OR CC0-1.0. None of
them is shipped. electron-builder also downloads NSIS 3.0.4.1 into its own
cache outside the repository when it builds the installer.

The two MPL-2.0 packages are `lightningcss` and its Windows binary. Vite
uses them at build time, and neither is shipped in the built output.

## Redistributed in the Windows package

`npm run package:win` (DEC-037) makes `out/Nexus-<version>-win32-x64.zip`,
which is not committed. It redistributes:

| Item | Licence | Notice in the package |
| --- | --- | --- |
| Electron 45.4.1 runtime, renamed `Nexus.exe` | MIT | `LICENSE.electron.txt` |
| Chromium and the other components inside Electron | Their own licences, as Electron ships them | `LICENSES.chromium.html` |
| Production packages bundled into Nexus's JavaScript (186 on 27 November 2026) | MIT 169, ISC 7, BlueOak-1.0.0 6, BSD-3-Clause 4 | `THIRD-PARTY-NOTICES.txt`, with each package's licence text |
| Nexus | MIT | `LICENSE.txt` |

The script writes `THIRD-PARTY-NOTICES.txt` from `npm ls --omit=dev` on
each run, so the list follows the lockfile.

The installer (`npm run package:installer`, DEC-061) installs the same files
and notices. It adds only NSIS's own code, in the setup program and in
`Uninstall Nexus.exe`. NSIS is under the zlib/libpng licence, which asks for
no notice in a binary. Its LZMA decompressor is under the Common Public
License 1.0, with NSIS's exception for code linked to it. electron-builder
itself is a build tool and is not shipped. One package, `abstract-logging`
2.0.1, ships no licence file; its `package.json` gives MIT, and the notice
says so.

## The project page (DEC-141)

`site/` is the page published at <https://williamkyaww.github.io/Kiro-Nexus/>. Its text,
stylesheet and screenshots are Nexus's own work, under its MIT licence: the screenshots show
Nexus on a throwaway copy of the making-of sample, and the logo and icons are Nexus's own
(DEC-128). It uses no web font or third-party file, and its one script is its own.

`.github/workflows/pages.yml` publishes it with GitHub's own actions. They run on GitHub's
machines and nothing of theirs is committed or shipped:

| Action | Version | Licence |
| --- | --- | --- |
| `actions/checkout` | v7 | MIT |
| `actions/configure-pages` | v6 | MIT |
| `actions/upload-pages-artifact` | v5 | MIT |
| `actions/deploy-pages` | v5 | MIT |

The installer and the zip are attached to the GitHub release `v0.1.0`, with the notices listed
above inside them.

## Redistributed in the Linux packages (DEC-142)

`npm run package:linux` makes a `.deb` and an AppImage, which are not committed. Both hold the
same app and the same notices as the Windows package: Electron's licence as
`LICENSE.electron.txt`, Chromium's as `LICENSES.chromium.html`, `THIRD-PARTY-NOTICES.txt` (written
the same way, by `scripts/package-app.mjs`) and `LICENSE.txt`. electron-builder (MIT) adds the
`.deb`'s install scripts and AppArmor profile from its own templates, and the AppImage's start-up
runtime. The tools it downloads to make them stay in its cache on the build machine.

The Linux packages workflow also uses `actions/setup-node` v7 and `actions/upload-artifact` v7,
both MIT, on GitHub's machines; nothing of theirs is committed or shipped.

## Pre-existing work

None. The repository history before 24 November 2026 holds only a one-line
`README.md`, which was later deleted. Nexus code is written fresh.
Inspiration products named in the brief contributed no code, assets or
configuration.

Manuscript and Temporal, Will's own earlier tools, are inspirations in the same way. Since
3 December 2026 (DEC-116) Claude Code may run them and copy what a person sees and does there,
such as a graph's clusters or a class's pop-up. No code, bundle, asset or configuration of
theirs is read or copied; Nexus's versions are written fresh.
