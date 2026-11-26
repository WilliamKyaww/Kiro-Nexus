// Where a moved card goes in its target column, and its new rank (wireframe features,
// Requirement 8). Pure, so the service and the tests share it.
import { compareRanks, freeRankBetween, isRank, rankBetween, type Issue, type IssueStatus, type MoveLanding } from "@nexus/schema";

export interface MoveIssueInput { baseRevision: number; status: IssueStatus; above: string | null; below: string | null }

/** Board order: rank by code unit, then the issue's ID, so equal ranks still have one order. */
export const boardOrder = (a: Pick<Issue, "rank" | "id">, b: Pick<Issue, "rank" | "id">): number =>
  compareRanks(a.rank, b.rank) || compareRanks(a.id, b.id);

/**
 * `column`: the target column's issues without the moving one. `taken`: every other rank in the
 * project. The card goes directly after `above` if that is still in the column, otherwise
 * directly before `below` if that is, otherwise at the end. It keeps its rank when that already
 * fits there. A neighbour whose rank is not a valid rank (a hand edit) is skipped, so the card is
 * placed by the nearest valid ones.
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
      rank = lo === undefined ? rankBetween() : freeRankBetween(lo, undefined, taken);
    }
  }
  const after = [...sorted, { ...moving, rank }].sort(boardOrder);
  const k = after.findIndex((i) => i.id === moving.id);
  const landed = { above: after[k - 1]?.key ?? null, below: after[k + 1]?.key ?? null };
  return { rank, landed: { ...landed, asked: landed.above === above && landed.below === below } };
}
