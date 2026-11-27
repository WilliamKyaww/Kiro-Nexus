# Repair and Ask run, 24 November

## Phase 1 repairs

Four defects from Will's first run, each reproduced before it was fixed
([[Phase 1 defects]]):

- a review run left half done, now with Retry and Discard (`63cdc5b`);
- note drafts lost on navigation (`0b6c98e`);
- issue edits overwriting each other, now merged field by field (`138f326`);
- the review bar covering a 390 px screen (`943465b`).

## Read-only Ask

Slice C: provider settings with protected keys, the read-only coordinator,
and Home with conversations and citations (NEX-4,
[[DEC-017 Ask is read-only]]). Proved end to end in two fictional workspaces,
with the test double.

## Then a corrective pass

An independent review of `e61a3d4` found six more defects, fixed the same
day. Provider error messages are now cleaned so that a key can never appear
in them, and a claim that nothing tracks an action needs every issue to have
been read.
