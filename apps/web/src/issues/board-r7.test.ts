// R7-10 and R7-11 on the board's side: the live region's sentence when no rank fits where the
// card was asked to go, and a drag that keeps the revision it started from.
import { describe, expect, it } from "vitest";
import type { Issue, MoveLanding } from "@nexus/schema";
import { dragPayload, heldIssue, moveSentence } from "./board";

describe("R7-10: the move sentence when there is no room", () => {
  it("says Nexus could not fit the card there, and where it went instead", () => {
    const landed: MoveLanding = { above: "NEX-4", below: null, asked: false, noRoom: true };
    expect(moveSentence("NEX-5", "in_progress", "todo", landed, { status: "todo", above: "NEX-2", below: "NEX-3" }))
      .toBe("NEX-5 moved to To do. Nexus could not place it between NEX-2 and NEX-3, because the order there was set outside Nexus and leaves no room, so it is now below NEX-4, at the end of To do.");
    expect(moveSentence("NEX-5", "todo", "todo", { above: "NEX-3", below: "NEX-6", asked: false, noRoom: true }, { status: "todo", above: null, below: "NEX-2" }))
      .toBe("NEX-5 moved above NEX-6 in To do. Nexus could not place it above NEX-2, because the order there was set outside Nexus and leaves no room, so it is now above NEX-6 in To do.");
    // Without the target the board sent, it still says the card is not where it was asked to go.
    expect(moveSentence("NEX-5", "todo", "done", { above: null, below: null, asked: false, noRoom: true }))
      .toBe("NEX-5 moved to Done. Nexus could not place it where it was asked to go, because the order there was set outside Nexus and leaves no room, so it is now the only card in Done.");
  });

  it("keeps the wording for a column that changed meanwhile", () => {
    expect(moveSentence("NEX-2", "todo", "done", { above: "NEX-5", below: null, asked: false }, { status: "done", above: "NEX-9", below: null }))
      .toBe("NEX-2 moved to Done. The cards there had changed, so it is now below NEX-5, at the end of Done.");
  });
});

let n = 0;
const issue = (key: string, revision: number, title = `Fictional cables ${key}`): Issue => ({
  id: `iss_01KAR5Y3S2M8Q4K7Y2C9X5W${String(++n).padStart(3, "0")}`, key, projectId: "prj_01KAR5Y3S1M8Q4K7Y2C9X5V6B2",
  title, description: "", status: "in_progress", priority: "medium", due: null, rank: "00000001", noteLinks: [],
  createdAt: "2026-11-24T09:00:00.000Z", updatedAt: "2026-11-24T09:00:00.000Z", revision,
});

describe("R7-11: a drag keeps the revision it started from", () => {
  it("drops the card as it was when the drag started, though the board refreshed meanwhile", () => {
    const atStart = issue("NEX-1", 1);
    const payload = dragPayload(atStart);
    // Another client renamed it while the card was held: the board now has revision 2.
    const refreshed = { ...atStart, title: "Pack the cables", revision: 2 };
    const held = heldIssue([refreshed], payload);
    expect(held).toMatchObject({ id: atStart.id, key: "NEX-1", revision: 1 });
  });

  it("finds nothing for a card that has gone, or for data that is not a card", () => {
    expect(heldIssue([issue("NEX-2", 1)], dragPayload(issue("NEX-1", 1)))).toBeNull();
    expect(heldIssue([issue("NEX-1", 1)], "NEX-1")).toBeNull();
    expect(heldIssue([issue("NEX-1", 1)], "")).toBeNull();
  });
});
