// Board order and moves (wireframe features, Requirement 8): which cards a moved card lands
// between, for Alt+Arrow keys and for a drop, and what the live region says. Pure, so it is
// unit tested; the board only renders it.
import { compareRanks, type Issue, type IssueStatus, type MoveLanding } from "@nexus/schema";
import { statusLabel } from "../format";

export const STATUSES: IssueStatus[] = ["todo", "in_progress", "done"];

/** The order of cards in a column: rank by code unit, then ID (the service's order too). */
export const boardOrder = (a: Pick<Issue, "rank" | "id">, b: Pick<Issue, "rank" | "id">): number =>
  compareRanks(a.rank, b.rank) || compareRanks(a.id, b.id);

export const columnOf = <T extends Issue>(issues: T[], status: IssueStatus): T[] =>
  issues.filter((i) => i.status === status).sort(boardOrder);

/** Where a card should go: its column, and the cards above and below it there. */
export interface MoveTarget { status: IssueStatus; above: string | null; below: string | null }
export type KeyMove = { target: MoveTarget } | { edge: string };

/**
 * Alt+Up and Alt+Down move a card past its neighbour in the column; Alt+Left and Alt+Right move
 * it to the end of the previous or next column. At an edge, the sentence says why nothing moved.
 */
export function keyboardMove(issues: Issue[], issue: Issue, key: "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight"): KeyMove {
  const column = columnOf(issues, issue.status);
  const i = column.findIndex((c) => c.id === issue.id);
  const where = statusLabel[issue.status];
  if (key === "ArrowUp") {
    if (i <= 0) return { edge: `${issue.key} is already at the top of ${where}.` };
    return { target: { status: issue.status, above: column[i - 2]?.key ?? null, below: column[i - 1]!.key } };
  }
  if (key === "ArrowDown") {
    if (i < 0 || i >= column.length - 1) return { edge: `${issue.key} is already at the bottom of ${where}.` };
    return { target: { status: issue.status, above: column[i + 1]!.key, below: column[i + 2]?.key ?? null } };
  }
  const next = STATUSES[STATUSES.indexOf(issue.status) + (key === "ArrowRight" ? 1 : -1)];
  if (!next) return { edge: `${issue.key} is already in ${where}.` };
  const target = columnOf(issues, next);
  return { target: { status: next, above: target.at(-1)?.key ?? null, below: null } };
}

/**
 * The slot under the pointer: how many of the column's other cards have their middle above it.
 * `middles` are the cards' vertical middles, top to bottom, without the dragged card.
 */
export const slotAt = (middles: number[], y: number): number => middles.filter((m) => m < y).length;

/** The target for a drop into `status` at `slot`, counting the column's cards without the dragged one. */
export function dropMove(issues: Issue[], dragged: Issue, status: IssueStatus, slot: number): MoveTarget {
  const others = columnOf(issues, status).filter((c) => c.id !== dragged.id);
  return { status, above: others[slot - 1]?.key ?? null, below: others[slot]?.key ?? null };
}

/** Whether a target is where the card already is (nothing to move). */
export function isCurrentPlace(issues: Issue[], issue: Issue, target: MoveTarget): boolean {
  if (target.status !== issue.status) return false;
  const column = columnOf(issues, issue.status);
  const i = column.findIndex((c) => c.id === issue.id);
  return (column[i - 1]?.key ?? null) === target.above && (column[i + 1]?.key ?? null) === target.below;
}

/** Where a move asked to put the card, in the words of the live region. */
function askedPlace(target: MoveTarget): string {
  if (target.above && target.below) return `between ${target.above} and ${target.below}`;
  if (target.below) return `above ${target.below}`;
  if (target.above) return `below ${target.above}`;
  return "where it was asked to go";
}

/**
 * What the live region says after a move. A move to another column keeps the B3 wording. When
 * the card is not where it was asked to go, it says why: the column had changed meanwhile, or
 * (`landed.noRoom`) no rank fits between the cards asked for, whose ranks were written outside
 * Nexus (R7-10); `asked` is the target the board sent, for naming those cards.
 */
export function moveSentence(key: string, from: IssueStatus, to: IssueStatus, landed: MoveLanding, asked?: MoveTarget): string {
  const where = statusLabel[to];
  const position = landed.below ? `above ${landed.below} in ${where}`
    : landed.above ? `below ${landed.above}, at the end of ${where}` : `the only card in ${where}`;
  const base = from !== to ? `${key} moved to ${where}.` : landed.above || landed.below ? `${key} moved ${position}.` : `${key} moved in ${where}.`;
  if (landed.asked) return base;
  if (landed.noRoom) {
    const place = asked ? askedPlace(asked) : "where it was asked to go";
    return `${base} Nexus could not place it ${place}, because the order there was set outside Nexus and leaves no room, so it is now ${position}.`;
  }
  return `${base} The cards there had changed, so it is now ${position}.`;
}

/**
 * What a drag carries: the card's ID, key and revision when the drag started. The drop sends
 * that revision, so an edit made elsewhere while the card is held makes the service refuse the
 * move, rather than the drop moving the newer version (R7-11).
 */
export const dragPayload = (issue: Pick<Issue, "id" | "key" | "revision">): string =>
  JSON.stringify({ id: issue.id, key: issue.key, revision: issue.revision });

/**
 * The card a drop moves, as it was when its drag started: the board's current copy of that issue
 * with the starting revision. Null when the card is no longer on the board, or the data is not
 * a card's.
 */
export function heldIssue(issues: Issue[], payload: string): Issue | null {
  let held: unknown;
  try { held = JSON.parse(payload); } catch { return null; }
  if (!held || typeof held !== "object") return null;
  const { id, revision } = held as { id?: unknown; revision?: unknown };
  if (typeof id !== "string" || typeof revision !== "number" || !Number.isInteger(revision)) return null;
  const issue = issues.find((i) => i.id === id);
  return issue ? { ...issue, revision } : null;
}
