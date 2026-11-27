# DEC-007: The review journal

An agent's change is recorded in a write-ahead journal, with the text before
and after, and then written to disk for you to look at. Rejecting it undoes
only that region, so the edits you made since are kept. After a crash, Nexus
recovers the review from the journal (DEC-012). A write that never happened
is reported, not quietly retried (DEC-016).

This is the most careful code in Nexus (NEX-3). Later runs read the journal
for an issue's activity rather than change the engine
([[DEC-033 Wireframe features]]).
