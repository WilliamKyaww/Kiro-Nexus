import { describe, expect, it } from "vitest";
import { draggedSpan, snapQuarter } from "./timeBlocks";

describe("dragging a timed block", () => {
  it("snaps to quarter hours", () => {
    expect([snapQuarter(7), snapQuarter(8), snapQuarter(52), snapQuarter(-8)]).toEqual([0, 15, 45, -15]);
  });

  it("moves a block and keeps its length within the shown hours", () => {
    const span = { start: 9 * 60, end: 10 * 60 + 30 };
    expect(draggedSpan("move", span, 38)).toEqual({ start: 9 * 60 + 45, end: 11 * 60 + 15 });
    expect(draggedSpan("move", span, -600, 8 * 60, 18 * 60)).toEqual({ start: 8 * 60, end: 9 * 60 + 30 });
    expect(draggedSpan("move", span, 900, 8 * 60, 18 * 60)).toEqual({ start: 16 * 60 + 30, end: 18 * 60 });
  });

  it("resizes only the end, never shorter than 15 minutes or past the end of the day", () => {
    const span = { start: 9 * 60, end: 10 * 60 };
    expect(draggedSpan("resize", span, 22)).toEqual({ start: 9 * 60, end: 10 * 60 + 15 });
    expect(draggedSpan("resize", span, -300)).toEqual({ start: 9 * 60, end: 9 * 60 + 15 });
    expect(draggedSpan("resize", span, 2000)).toEqual({ start: 9 * 60, end: 1440 });
  });
});
