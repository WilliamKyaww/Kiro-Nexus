# Submission checklist

The single gate for submitting Nexus. Derived from
`docs/intake/kiroween-rules-summary.md` and intake R-V and R-E items. Tick
an item only with evidence (link, file or recorded check). Will and Hein
perform publication and submission; agents prepare only.

Markers: `[ ]` not done, `[~]` partly done (say what remains), `[x]` done.

## Rules

- [ ] **Final rules recheck.** Will or Hein rereads the live
  <https://kiroween.devpost.com/rules> (and overview/FAQ) before submitting,
  compares it with the rules summary, and records any change and its date.
- [ ] Kiro credit request sent before 1 December 2026, 20:00 GMT (if wanted).

## Repository

- [~] Public GitHub repository with all source, assets and instructions.
  `main` was pushed to <https://github.com/WilliamKyaww/Kiro-Nexus> on
  25 November 2026 at Will's request, with its full history. Remaining:
  push the final commit before submission.
- [x] Open-source licence file, shown in the repository's About section.
  MIT, in `LICENSE` (DEC-032). GitHub detects it: its licence API reported
  `"spdx_id": "MIT"` for the repository on 25 November 2026.
- [ ] Root `.kiro/` present with specs, steering and hooks; not ignored.
- [ ] `docs/licences.md` lists third-party and pre-existing work.
- [ ] Reproducible setup instructions checked on a clean machine.

## Working product

- [ ] Free working route for judges (test build and/or URL), no paid
  account, no bundled private key; synthetic sample workspace included.
- [~] Windows test build. `npm run package:win` makes
  `out/Nexus-0.1.0-win32-x64.zip`, a portable zip with the fictional sample
  and no key (DEC-037). On 27 November Kiro unzipped it outside the
  repository and `npm run package:smoke` passed 9 of 9 (`FEATURES.md`,
  "Windows package"). Remaining: rebuild it from the final commit, run it
  on a clean machine (PRD-073, R-V6), and attach it to a GitHub release
  (Will). An installer, `out/installer/Nexus-Setup-0.1.0-x64.exe`, followed
  on 3 December (DEC-061); `npm run package:installer-smoke` passed 20 of 20.
- [ ] Any fixture or replay clearly labelled.
- [ ] Release checks R-V2 to R-V6 passed and recorded.
- [ ] Demonstration journey R-V1 rehearsed end to end.

## Submission materials

- [ ] Public YouTube video under three minutes, no unlicensed music or marks.
- [ ] Text description of features and functionality.
- [ ] Kiro usage write-up, drawing on journal evidence (specs, steering,
  hooks, MCP, skills).
- [ ] Category Frankenstein (and any bonus categories) selected.
- [ ] Submitted by the team Representative before 4 December 2026, 22:00 GMT.
