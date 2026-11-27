// Ranks within a board column (wireframe features, Requirement 8.4): property tests with
// fast-check. A rank is a string over 0-9, A-Z and a-z, compared by code unit.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { RANK_DIGITS, compareRanks, freeRankBetween, isRank, rankBetween } from "@nexus/schema";

const rankArb = fc.string({ unit: fc.constantFrom(...RANK_DIGITS.split("")), minLength: 1, maxLength: 12 });
/** The one pair with no room: `b` is `a` followed only by zeros (hand-written ranks only). */
const noRoom = (a: string, b: string) => b.startsWith(a) && /^0+$/.test(b.slice(a.length));
const numbered = (n: number) => String(n).padStart(8, "0");

describe("rankBetween", () => {
  it("returns a valid rank strictly between any two, never ending in 0", () => {
    fc.assert(fc.property(rankArb, rankArb, (x, y) => {
      fc.pre(x !== y);
      const [a, b] = compareRanks(x, y) < 0 ? [x, y] : [y, x];
      if (noRoom(a, b)) { expect(() => rankBetween(a, b)).toThrow(RangeError); return; }
      const r = rankBetween(a, b);
      expect(isRank(r)).toBe(true);
      expect(compareRanks(a, r)).toBe(-1);
      expect(compareRanks(r, b)).toBe(-1);
      expect(r.endsWith("0")).toBe(false);
    }), { numRuns: 2000 });
  });

  it("places before or after any rank, and in an empty column", () => {
    fc.assert(fc.property(rankArb, (a) => {
      const later = rankBetween(a, undefined);
      expect(compareRanks(a, later)).toBe(-1);
      expect(later.endsWith("0")).toBe(false);
      if (/^0+$/.test(a)) { expect(() => rankBetween(undefined, a)).toThrow(RangeError); return; }
      const earlier = rankBetween(undefined, a);
      expect(compareRanks(earlier, a)).toBe(-1);
      expect(earlier.endsWith("0")).toBe(false);
    }), { numRuns: 1000 });
    expect(isRank(rankBetween())).toBe(true);
  });

  it("orders by code unit: digits, then capitals, then small letters", () => {
    expect(["a", "B", "00000002", "Z", "0"].sort(compareRanks)).toEqual(["0", "00000002", "B", "Z", "a"]);
  });

  it("keeps the numbered ranks of older workspaces in their order, with room between them", () => {
    fc.assert(fc.property(fc.integer({ min: 1, max: 99_999_998 }), fc.integer({ min: 1, max: 1000 }), (n, gap) => {
      const a = numbered(n);
      const b = numbered(Math.min(n + gap, 99_999_999));
      fc.pre(a !== b);
      expect(compareRanks(a, b)).toBe(-1);
      const r = rankBetween(a, b);
      expect(compareRanks(a, r)).toBe(-1);
      expect(compareRanks(r, b)).toBe(-1);
    }));
    // A numbered rank that ends in 0 is valid too: something always fits before and after it.
    expect(compareRanks(rankBetween("00000009", "00000010"), "00000010")).toBe(-1);
    expect(compareRanks("00000010", rankBetween("00000010", "00000011"))).toBe(-1);
  });

  it("always fits many repeated insertions at the same place, at either side and in the middle", () => {
    for (const where of ["first", "last", "middle"] as const) {
      const ranks = [rankBetween()];
      ranks.push(rankBetween(ranks[0], undefined));
      for (let i = 0; i < 500; i++) {
        const k = where === "first" ? 1 : where === "last" ? ranks.length - 1 : Math.floor(ranks.length / 2);
        const r = rankBetween(ranks[k - 1], ranks[k]);
        ranks.splice(k, 0, r);
      }
      const sorted = [...ranks].sort(compareRanks);
      expect(ranks, where).toEqual(sorted);
      expect(new Set(ranks).size, where).toBe(ranks.length);
      expect(ranks.every((r) => !r.endsWith("0")), where).toBe(true);
      expect(Math.max(...ranks.map((r) => r.length)), where).toBeLessThan(120);
    }
  });

  it("always fits insertions at random places, including the ends", () => {
    fc.assert(fc.property(fc.array(fc.nat(), { minLength: 1, maxLength: 300 }), (picks) => {
      const ranks: string[] = [];
      for (const p of picks) {
        const k = p % (ranks.length + 1);
        ranks.splice(k, 0, rankBetween(ranks[k - 1], ranks[k]));
      }
      expect(ranks).toEqual([...ranks].sort(compareRanks));
      expect(new Set(ranks).size).toBe(ranks.length);
    }), { numRuns: 200 });
  });

  it("refuses ranks out of order or outside the alphabet", () => {
    expect(() => rankBetween("b", "a")).toThrow(RangeError);
    expect(() => rankBetween("a", "a")).toThrow(RangeError);
    expect(() => rankBetween("a-1", undefined)).toThrow(RangeError);
    expect(() => rankBetween("", "a")).toThrow(RangeError);
  });

  it("appends at a column's end in short steps", () => {
    let r = "00000003";
    for (let i = 0; i < 200; i++) r = rankBetween(r, undefined);
    expect(r.length).toBeLessThan(20);
  });
});

describe("freeRankBetween", () => {
  it("never gives a rank another card has, starts one, or looks like a numbered rank", () => {
    fc.assert(fc.property(fc.array(rankArb, { maxLength: 30 }), rankArb, rankArb, (taken, x, y) => {
      fc.pre(x !== y);
      const [a, b] = compareRanks(x, y) < 0 ? [x, y] : [y, x];
      fc.pre(!noRoom(a, b));
      const r = freeRankBetween(a, b, taken);
      expect(compareRanks(a, r)).toBe(-1);
      expect(compareRanks(r, b)).toBe(-1);
      // A postcondition for any taken set, with no try limit (R7-10; rank-r7.test.ts builds
      // taken sets that defeated the old 64-try search).
      expect(taken.some((t) => t.startsWith(r))).toBe(false);
      expect(/^\d{1,8}$/.test(r)).toBe(false);
    }), { numRuns: 1000 });
  });

  it("steps past the numbered rank of a later issue", () => {
    const r = freeRankBetween("00000001", "00000005", ["00000001", "00000005"]);
    expect(compareRanks("00000001", r)).toBe(-1);
    expect(compareRanks(r, "00000005")).toBe(-1);
    expect(r).not.toMatch(/^\d{1,8}$/);
  });
});
