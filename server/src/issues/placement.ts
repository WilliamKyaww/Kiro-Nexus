// Where a moved card goes in its target column, and its new rank (wireframe features,
// Requirement 8). Pure, so the service and the tests share it.
import { compareRanks, freeRankBetween, isRank, type Issue, type IssueStatus, type MoveLanding } from "@nexus/schema";

export interface MoveIssueInput { baseRevision: number; status: IssueStatus; above: string | null; below: string | null }

/** Board order: rank by code unit, then the issue's ID, so equal ranks still have one order. */
export const boardOrder = (a: Pick<Issue, "rank" | "id">, b: Pick<Issue, "rank" | "id">): number =>
  compareRanks(a.rank, b.rank) || compareRanks(a.id, b.id);

/**
 * `column`: the target column's issues without the moving one. `taken`: every other rank in the
 * project. The card goes directly after `above` if that is still in the column, otherwise
 * directly before `below` if that is, otherwise at the end. It keeps its rank when that already
 * fits there. A neighbour whose rank is not a valid rank (a hand edit) is skipped, so the card is
 * placed by the nearest valid ones. The rank is never one of `taken` (R7-10); when none fits
 * where it was asked to go, `landed.noRoom` says so.
 */
export function placeInColumn(column: Issue[], moving: Issue, above: string | null, below: string | null, taken: string[]): { rank: string; landed: MoveLanding } {
  const sorted = [...column].sort(boardOrder);
  const at = (key: string | null) => (key === null ? -1 : sorted.findIndex((i) => i.key === key));
  const a = at(above);
  const b = at(below);
  const pos = a >= 0 ? a + 1 : b >= 0 ? b : sorted.length;
  let lo = sorted.slice(0, pos).reverse().find((i) => isRank(i.rank))?.rank;
  let hi = sorted.slice(pos).find((i) => isRank(i.rank))?.rank;
  // Equal or crossed ranks (hand edits): place it after the cards that share the lower rank.
  if (lo !== undefined && hi !== undefined && compareRanks(lo, hi) >= 0) {
    const low = lo;
    hi = sorted.find((i) => isRank(i.rank) && compareRanks(i.rank, low) > 0)?.rank;
  }
  const fits = isRank(moving.rank) && !taken.includes(moving.rank)
    && (lo === undefined || compareRanks(lo, moving.rank) < 0) && (hi === undefined || compareRanks(moving.rank, hi) < 0);
  let rank: string;
  if (fits) rank = moving.rank;
  else {
    try {
      rank = freeRankBetween(lo, hi, taken);
    } catch {
      // No room between hand-written ranks (one is the other followed by zeros): the end.
      lo = sorted.filter((i) => isRank(i.rank)).map((i) => i.rank).sort(compareRanks).at(-1);
      rank = freeRankBetween(lo, undefined, taken);
    }
  }
  const after = [...sorted, { ...moving, rank }].sort(boardOrder);
  const k = after.findIndex((i) => i.id === moving.id);
  const landed = { above: after[k - 1]?.key ?? null, below: after[k + 1]?.key ?? null };
  if (landed.above === above && landed.below === below) return { rank, landed: { ...landed, asked: true } };
  // Not where it was asked to go. If the cards asked for are still side by side, the column did
  // not change there: their ranks left no room, and the board says so (R7-10).
  const intact = above === null ? (below === null ? sorted.length === 0 : b === 0)
    : a >= 0 && (below === null ? a === sorted.length - 1 : b === a + 1);
  return { rank, landed: { ...landed, asked: false, ...(intact ? { noRoom: true as const } : {}) } };
}
