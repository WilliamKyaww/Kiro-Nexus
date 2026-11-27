// Stream B: card moves and ranks (wireframe features, Requirement 8).
//
// A rank is a string over 0-9, A-Z and a-z, compared by code unit. That alphabet is in ASCII
// order, so comparing ranks as plain strings orders them. `rankBetween` never returns a rank
// that ends in "0", so another rank always fits between any two it made. The zero-padded
// numbers of older workspaces ("00000001") are valid ranks and keep their order.
import { z } from "zod";

// Defined locally (not imported from ./index) to avoid an import cycle, because index re-exports this module.
const IssueKeyLocal = z.string().regex(/^[A-Z][A-Z0-9]{1,9}-[1-9][0-9]*$/);
const IssueStatusLocal = z.enum(["todo", "in_progress", "done"]);

export const RANK_DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const BASE = RANK_DIGITS.length; // 62
const MID = RANK_DIGITS[BASE >> 1]!; // "V"

/** Whether a string is a rank Nexus can place cards around. */
export const isRank = (value: string): boolean => /^[0-9A-Za-z]+$/.test(value);

/** Ranks compared by code unit (not by locale), the order used everywhere. */
export const compareRanks = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const digit = (c: string): number => RANK_DIGITS.indexOf(c);

/**
 * A rank just after `a`: its last digit is stepped up, so repeated appends stay short. After a
 * numbered rank ("00000004") a letter is added instead ("00000004V"), so the card stays before
 * the next number, which a new issue may still get.
 */
function after(a: string): string {
  if (/^\d+$/.test(a)) return a + MID;
  const last = digit(a[a.length - 1]!);
  return last < BASE - 1 ? a.slice(0, -1) + RANK_DIGITS[last + 1] : a + MID;
}

/** A rank before `b`: the last non-zero digit is stepped down. */
function before(b: string): string {
  let j = b.length - 1;
  while (j >= 0 && b[j] === "0") j--;
  if (j < 0) throw new RangeError(`No rank sorts before "${b}".`);
  const d = digit(b[j]!) - 1;
  return b.slice(0, j) + (d > 0 ? RANK_DIGITS[d] : "0" + MID);
}

/** A non-empty suffix that sorts below `rest`, halving the space. */
function below(rest: string): string {
  let prefix = "";
  for (const c of rest) {
    const h = digit(c);
    if (h >= 2) return prefix + RANK_DIGITS[h >> 1];
    if (h === 1) return prefix + "0" + MID;
    prefix += "0";
  }
  throw new RangeError("No rank fits there.");
}

/** A suffix that sorts above `rest` (any suffix, when it is empty), halving the space. */
function above(rest: string): string {
  let prefix = "";
  for (const c of rest) {
    const l = digit(c);
    if (l < BASE - 1) return prefix + RANK_DIGITS[(l + BASE) >> 1];
    prefix += c;
  }
  return prefix + MID;
}

/**
 * A rank strictly between `a` and `b`; either may be absent (the start or the end of a column).
 * It never ends in "0". Throws a RangeError when `a` does not sort before `b`, when either is not
 * a rank, or in the one case with no room: `b` is `a` followed only by zeros (only possible with
 * hand-written ranks).
 */
export function rankBetween(a?: string, b?: string): string {
  if (a !== undefined && !isRank(a)) throw new RangeError(`Not a rank: "${a}".`);
  if (b !== undefined && !isRank(b)) throw new RangeError(`Not a rank: "${b}".`);
  if (a === undefined && b === undefined) return MID;
  if (b === undefined) return after(a!);
  if (a === undefined) return before(b);
  if (!(a < b)) throw new RangeError(`"${a}" does not sort before "${b}".`);
  let n = 0;
  while (n < a.length && n < b.length && a[n] === b[n]) n++;
  if (n === a.length) return a + below(b.slice(n)); // a is a prefix of b
  const lo = digit(a[n]!);
  const hi = digit(b[n]!);
  if (hi - lo > 1) return b.slice(0, n) + RANK_DIGITS[(lo + hi) >> 1];
  return a.slice(0, n + 1) + above(a.slice(n + 1));
}

const NUMBERED = /^\d{1,8}$/;

/**
 * A rank between `a` and `b` that no other card is given and that cannot get in the way of the
 * older numbered ranks: it is not one of `taken`, not the start of one, and not all digits up to
 * eight long (the shape of a numbered rank, which a new issue keeps when it is free and sorts
 * last in its column, whether it is made by hand or proposed by an edit).
 * That holds for any `taken`, strings that are not ranks included (R7-10). Throws a RangeError
 * only when `rankBetween(a, b)` does: bounds out of order, not ranks, or with no room.
 *
 * Why it always ends: `rankBetween` never returns the start of `b`, so every string that starts
 * with a candidate also sorts before `b`. A candidate that starts a taken rank is passed by
 * moving the lower bound up to the last taken rank that starts with it, which can happen at most
 * once per taken rank. When that rank is not a rank (a hand edit) or the candidate only has the
 * numbered shape, the candidate is lengthened instead, which stays between the bounds and stops
 * once it is longer than every taken rank.
 */
export function freeRankBetween(a: string | undefined, b: string | undefined, taken: Iterable<string>): string {
  const ranks = [...new Set(taken)];
  let lo = a;
  let rank = rankBetween(lo, b);
  for (;;) {
    const r = rank;
    let last: string | undefined;
    for (const t of ranks) if (t.startsWith(r) && (last === undefined || compareRanks(t, last) > 0)) last = t;
    if (last === undefined && !NUMBERED.test(rank)) return rank;
    if (last !== undefined && isRank(last)) {
      lo = last;
      rank = rankBetween(lo, b);
    } else {
      rank += MID;
    }
  }
}

/** `POST /issues/:key/move`: the cards the issue lands between in the target column. */
export const MoveIssueRequest = z.strictObject({
  baseRevision: z.number().int().positive(),
  status: IssueStatusLocal,
  above: IssueKeyLocal.nullable(),
  below: IssueKeyLocal.nullable(),
});
export type MoveIssueRequest = z.infer<typeof MoveIssueRequest>;

/**
 * Where a move actually put the card: its neighbours in the column afterwards. They differ from
 * the request when the column changed meanwhile (a neighbour moved away or was deleted), or when
 * no rank fits where it was asked to go. `noRoom` is set (only) in the second case: the cards
 * asked for are still side by side, but their hand-written ranks leave no room between them
 * ("A" and "A0", equal ranks, or one that is not a rank), so the card went to the nearest place
 * that has room (R7-10).
 */
export interface MoveLanding { above: string | null; below: string | null; asked: boolean; noRoom?: true }
