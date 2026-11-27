// R7-10: a rank Nexus gives a card is never one another card already has. Reproduces Astra
// 6.2's two cases with the production allocator and placement, then checks the postcondition of
// `freeRankBetween` with fast-check over taken sets built to defeat a bounded search.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { RANK_DIGITS, compareRanks, freeRankBetween, isRank, rankBetween, type Issue } from "@nexus/schema";
import { placeInColumn } from "./placement";

/** The first `n` ranks of an empty column filled one after another: V, W, X, …, z, zV, …. */
function successive(n: number, a?: string, b?: string): string[] {
  const out = [rankBetween(a, b)];
  while (out.length < n) out.push(rankBetween(out.at(-1), b));
  return out;
}

/** What `freeRankBetween` promises for any taken set, whenever a rank fits between a and b. */
function expectFree(r: string, a: string | undefined, b: string | undefined, taken: string[]) {
  expect(isRank(r)).toBe(true);
  if (a !== undefined) expect(compareRanks(a, r)).toBe(-1);
  if (b !== undefined) expect(compareRanks(r, b)).toBe(-1);
  expect(taken).not.toContain(r);
  expect(taken.filter((t) => t.startsWith(r))).toEqual([]);
  expect(r).not.toMatch(/^\d{1,8}$/);
  expect(r.endsWith("0")).toBe(false);
}

const rankArb = fc.string({ unit: fc.constantFrom(...RANK_DIGITS.split("")), minLength: 1, maxLength: 6 });
/** Hand edits can leave strings that are not ranks in the file; they still count as taken. */
const anyText = fc.string({ unit: fc.constantFrom(..."0VWzA-_ ~é".split("")), maxLength: 6 });
const noRoom = (a: string, b: string) => b.startsWith(a) && /^0+$/.test(b.slice(a.length));

describe("R7-10: freeRankBetween never returns a taken rank", () => {
  it("the reviewer's case: 65 ranks made one after another, then a rank for an empty column", () => {
    const taken = successive(65);
    expect(taken.at(-1)).toBe("zzX"); // the rank the old 64-try limit gave back
    const r = freeRankBetween(undefined, undefined, taken);
    expectFree(r, undefined, undefined, taken);
  });

  it("finds a free rank past long runs at an end, between two cards and before the first", () => {
    for (const [a, b] of [[undefined, undefined], ["V", undefined], ["B", "C"], [undefined, "V"], ["00000003", "00000004"]] as const) {
      const run = successive(400, a, b);
      const r = freeRankBetween(a, b, run);
      expectFree(r, a, b, run);
    }
  });

  it("finds one whatever else is taken, including strings that are not ranks", () => {
    fc.assert(fc.property(rankArb, rankArb, fc.nat({ max: 120 }), fc.array(fc.oneof(rankArb, anyText), { maxLength: 40 }), (x, y, run, extra) => {
      fc.pre(x !== y);
      const [a, b] = compareRanks(x, y) < 0 ? [x, y] : [y, x];
      fc.pre(!noRoom(a, b));
      for (const [lo, hi] of [[a, b], [a, undefined], [undefined, b], [undefined, undefined]] as const) {
        if (lo === undefined && hi !== undefined && /^0+$/.test(hi)) continue; // nothing sorts before "0…0"
        // The candidates a bounded search would try first, every prefix of them, and the extras.
        const steps = run ? successive(run, lo, hi) : [];
        const taken = [...steps, ...steps.flatMap((s) => [...s].map((_, i) => s.slice(0, i + 1))), ...extra];
        expectFree(freeRankBetween(lo, hi, taken), lo, hi, taken);
      }
    }), { numRuns: 400 });
  });

  it("still refuses bounds with no room or that are not ranks, as rankBetween does", () => {
    expect(() => freeRankBetween("A", "A0", [])).toThrow(RangeError);
    expect(() => freeRankBetween("a-1", undefined, [])).toThrow(RangeError);
    expect(() => freeRankBetween("b", "a", [])).toThrow(RangeError);
  });
});

let n = 0;
const card = (key: string, rank: string, status: Issue["status"] = "todo"): Issue => ({
  id: `iss_01KAR5Y3S2M8Q4K7Y2C9X5V${String(++n).padStart(3, "0")}`, key, projectId: "prj_01KAR5Y3S1M8Q4K7Y2C9X5V6B2",
  title: `Fictional lamps ${key}`, description: "", status, priority: "medium", due: null, rank, noteLinks: [],
  createdAt: "2026-11-24T09:00:00.000Z", updatedAt: "2026-11-24T09:00:00.000Z", revision: 1,
});

describe("R7-10: a move between hand-written ranks with no room says so", () => {
  it("the reviewer's case: between A and A0, with another card at Z", () => {
    const column = [card("NEX-2", "A"), card("NEX-3", "A0"), card("NEX-4", "Z")];
    const moving = card("NEX-5", "00000005", "in_progress");
    const taken = column.map((i) => i.rank);
    const place = placeInColumn(column, moving, "NEX-2", "NEX-3", taken);
    // No string sorts between "A" and "A0", so it keeps the fallback (the end of the column)…
    expect(place.landed).toMatchObject({ above: "NEX-4", below: null, asked: false });
    expect(taken).not.toContain(place.rank);
    // …and tells the board why: the cards are still side by side, but there is no room.
    expect(place.landed.noRoom).toBe(true);
  });

  it("says so for equal hand-written ranks too, and not when the column changed meanwhile", () => {
    const tied = [card("NEX-2", "00000002"), card("NEX-3", "00000002")];
    const moving = card("NEX-4", "00000004");
    const place = placeInColumn(tied, moving, "NEX-2", "NEX-3", tied.map((i) => i.rank));
    expect(place.landed).toEqual({ above: "NEX-3", below: null, asked: false, noRoom: true });
    // NEX-9 has left the column: the card goes directly before NEX-3, and that is not "no room".
    const changed = placeInColumn(tied, moving, "NEX-9", "NEX-3", tied.map((i) => i.rank));
    expect(changed.landed.asked).toBe(false);
    expect(changed.landed.noRoom).toBeUndefined();
    // Where it was asked to go: neither flag.
    const plain = placeInColumn([card("NEX-2", "V")], moving, "NEX-2", null, ["V"]);
    expect(plain.landed).toEqual({ above: "NEX-2", below: null, asked: true });
  });
});
