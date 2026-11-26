// Board moves (wireframe features, Requirement 8): the neighbours a keyboard move or a drop
// sends to the service, the order of a column, and what the live region says.
import { describe, expect, it } from "vitest";
import type { Issue } from "@nexus/schema";
import { columnOf, dropMove, isCurrentPlace, keyboardMove, moveSentence, slotAt } from "./board";

let n = 0;
const issue = (key: string, status: Issue["status"], rank: string): Issue => ({
  id: `iss_01KAR5Y3S2M8Q4K7Y2C9X5V${String(++n).padStart(3, "0")}`, key, projectId: "prj_01KAR5Y3S1M8Q4K7Y2C9X5V6B2",
  title: `Fictional task ${key}`, description: "", status, priority: "medium", due: null, rank, noteLinks: [],
  createdAt: "2026-11-24T09:00:00.000Z", updatedAt: "2026-11-24T09:00:00.000Z", revision: 1,
});
const board = [
  issue("NEX-1", "in_progress", "00000001"),
  issue("NEX-2", "todo", "a"),
  issue("NEX-3", "todo", "B"),
  issue("NEX-4", "todo", "00000004"),
  issue("NEX-5", "done", "00000005"),
];
const find = (key: string) => board.find((i) => i.key === key)!;

describe("board moves", () => {
  it("orders a column by rank code unit, then ID", () => {
    expect(columnOf(board, "todo").map((i) => i.key)).toEqual(["NEX-4", "NEX-3", "NEX-2"]);
    const tied = [issue("NEX-7", "todo", "V"), issue("NEX-6", "todo", "V")];
    expect(columnOf(tied, "todo").map((i) => i.key)).toEqual(["NEX-7", "NEX-6"]); // the older ID first
  });

  it("moves up and down past the neighbour, and says when it is at an edge", () => {
    expect(keyboardMove(board, find("NEX-2"), "ArrowUp")).toEqual({ target: { status: "todo", above: "NEX-4", below: "NEX-3" } });
    expect(keyboardMove(board, find("NEX-3"), "ArrowUp")).toEqual({ target: { status: "todo", above: null, below: "NEX-4" } });
    expect(keyboardMove(board, find("NEX-4"), "ArrowDown")).toEqual({ target: { status: "todo", above: "NEX-3", below: "NEX-2" } });
    expect(keyboardMove(board, find("NEX-3"), "ArrowDown")).toEqual({ target: { status: "todo", above: "NEX-2", below: null } });
    expect(keyboardMove(board, find("NEX-4"), "ArrowUp")).toEqual({ edge: "NEX-4 is already at the top of To do." });
    expect(keyboardMove(board, find("NEX-2"), "ArrowDown")).toEqual({ edge: "NEX-2 is already at the bottom of To do." });
  });

  it("moves left and right to the end of the next column", () => {
    expect(keyboardMove(board, find("NEX-3"), "ArrowRight")).toEqual({ target: { status: "in_progress", above: "NEX-1", below: null } });
    expect(keyboardMove(board, find("NEX-1"), "ArrowRight")).toEqual({ target: { status: "done", above: "NEX-5", below: null } });
    expect(keyboardMove(board, find("NEX-5"), "ArrowRight")).toEqual({ edge: "NEX-5 is already in Done." });
    expect(keyboardMove(board, find("NEX-2"), "ArrowLeft")).toEqual({ edge: "NEX-2 is already in To do." });
  });

  it("drops between the cards under the pointer, ignoring the dragged card", () => {
    expect(slotAt([100, 200, 300], 50)).toBe(0);
    expect(slotAt([100, 200, 300], 250)).toBe(2);
    expect(slotAt([100, 200, 300], 900)).toBe(3);
    expect(dropMove(board, find("NEX-1"), "todo", 0)).toEqual({ status: "todo", above: null, below: "NEX-4" });
    expect(dropMove(board, find("NEX-1"), "todo", 3)).toEqual({ status: "todo", above: "NEX-2", below: null });
    // Within its own column the dragged card is not one of the neighbours.
    expect(dropMove(board, find("NEX-4"), "todo", 1)).toEqual({ status: "todo", above: "NEX-3", below: "NEX-2" });
    expect(isCurrentPlace(board, find("NEX-3"), { status: "todo", above: "NEX-4", below: "NEX-2" })).toBe(true);
    expect(isCurrentPlace(board, find("NEX-3"), { status: "todo", above: "NEX-2", below: null })).toBe(false);
    expect(isCurrentPlace(board, find("NEX-3"), { status: "done", above: "NEX-5", below: null })).toBe(false);
  });

  it("announces moves plainly, keeping the wording of a move to another column", () => {
    expect(moveSentence("NEX-2", "todo", "in_progress", { above: "NEX-1", below: null, asked: true })).toBe("NEX-2 moved to In progress.");
    expect(moveSentence("NEX-2", "todo", "todo", { above: null, below: "NEX-4", asked: true })).toBe("NEX-2 moved above NEX-4 in To do.");
    expect(moveSentence("NEX-2", "todo", "todo", { above: "NEX-3", below: null, asked: true })).toBe("NEX-2 moved below NEX-3, at the end of To do.");
    expect(moveSentence("NEX-2", "todo", "done", { above: "NEX-5", below: null, asked: false }))
      .toBe("NEX-2 moved to Done. The cards there had changed, so it is now below NEX-5, at the end of Done.");
  });
});
