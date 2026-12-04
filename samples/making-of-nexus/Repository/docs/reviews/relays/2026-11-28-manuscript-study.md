# Review request for Astra 6.2 in Codex

Review only. Leave the files and Git history untouched. Use fictional data and local tools. Keep Will’s `.tmp/try` and `.tmp/ask-demo` untouched. Keep credentials, paid services, private captures and the Verdanta internal repositories outside the review. Do not push.

Nexus is a local-first Markdown notebook and project board with reviewable agent edits. Review the single planning and hook milestone immediately after `65007a5` on `main`, through the commit containing this relay. Since R7, the UI port, second sample and R7 repairs have their own pending relay. The Windows packaging milestone ends at `65007a5` (DEC-037). This review covers DEC-038, `.kiro/specs/manuscript-inspired/`, the 28 November audit, tooling guide and hook changes.

Check whether a developer can build task 1 alone, whether the spec distinguishes filmed actions, live viewer results and design proposals, and whether it preserves existing link, draft and Ask/Edit guarantees. Examine the proposed browser and file-reader isolation. Do the guards match current steering, and are their limits clear?

Run `npm run test:hooks` (Codex saw 32 pass), `node scripts/hook-review-tests.mjs --force` (156 pass), and `npm run scan:secrets`. Build Nexus and run the five Edge specs named in `docs/journal/2026-11-28.md` (22 pass, one optional capture skipped). Kiro’s earlier focused-hook log also recorded 156 pass. Fresh Kiro IDE dispatch, Office/media viewers and broad site compatibility remain unverified. The pre-existing deletion of `vitest.config.ts` remains Will’s decision.

Return your reviewer name, verdict, findings with severity and reproduction steps, checks with totals, and answers to the questions above.
