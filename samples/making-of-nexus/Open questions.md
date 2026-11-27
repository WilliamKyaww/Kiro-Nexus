# Open questions

## Q1 live AI

Every Ask and Edit answer so far came from a local test double: a fixed,
rule-based program labelled "test double, not AI". Q1 closes only when
`npm run live:check` passes with a real free provider (NEX-9).

## Q5 judge route

How do judges get AI without paying or seeing a private key? The options are
a team relay, the judge's own free key, or a local model. It is due on
1 December (SUB-1).

## Smaller ones

- Should a single Accept check a note change's content, as group decisions
  do?
- Should Nexus add the `unified` and `remark-parse` libraries for link
  detection?
- Why can the desktop app hang on close with an unsaved draft (NEX-11)?
- What happened to `vitest.config.ts` (NEX-12)?
