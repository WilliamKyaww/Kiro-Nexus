// The issue activity (wireframe features, Requirement 11): manual entries as they are saved, and
// agent entries derived from the review journal when they are read. Pure functions, shared by
// the service (recording) and the activity route (reading).
import {
  ActivityFile, StoredActivityEntry,
  type ActivityEntry, type ActivityField, type ChangeRecord, type Issue, type IssuePatch, type NoteLink, type ReviewRun,
} from "@nexus/schema";
import { sameValue } from "../util/json";

/** One recorded change, before it gets its ID, time and issue. */
export type ActivityChange = Pick<StoredActivityEntry, "action" | "field" | "from" | "to">;

export function activityEntry(issue: Pick<Issue, "id" | "key">, at: string, change: ActivityChange, id: string): StoredActivityEntry {
  return { id, at, issueId: issue.id, issueKey: issue.key, actor: { kind: "you" }, ...change };
}

const linkKey = (l: NoteLink) => `${l.notePath}#${l.headingSlug ?? ""}`;
const plainLink = (l: NoteLink): NoteLink => ({ notePath: l.notePath, headingSlug: l.headingSlug, headingText: l.headingText });

/**
 * What a manual edit changed, field by field: links added and removed, a description edited
 * (without its text, which can be long) and every other field with its old and new value.
 * Fields given the value they already had record nothing.
 */
export function fieldChanges(before: Issue, after: Issue, fields: Array<keyof IssuePatch>): ActivityChange[] {
  const out: ActivityChange[] = [];
  for (const field of fields) {
    if (field === "noteLinks") {
      const was = new Map(before.noteLinks.map((l) => [linkKey(l), l]));
      const now = new Map(after.noteLinks.map((l) => [linkKey(l), l]));
      for (const [k, l] of now) if (!was.has(k)) out.push({ action: "linked", field: "noteLinks", to: plainLink(l) });
      for (const [k, l] of was) if (!now.has(k)) out.push({ action: "unlinked", field: "noteLinks", from: plainLink(l) });
      continue;
    }
    const from = before[field] ?? null;
    const to = after[field] ?? null;
    if (sameValue(from, to)) continue;
    out.push(field === "description" ? { action: "changed", field } : { action: "changed", field, from, to });
  }
  return out;
}

/**
 * Stored entries from the text of `.nexus/activity.json` (null: no file). Rows that do not
 * validate are skipped and reported, so one bad row does not hide the rest.
 */
export function readActivityLog(text: string | null): { entries: StoredActivityEntry[]; problem: string | null } {
  if (text === null) return { entries: [], problem: null };
  const damaged = "The activity log (.nexus/activity.json) could not be read, so manual changes are not listed. The issue itself is not affected.";
  let json: unknown;
  try { json = JSON.parse(text); } catch { return { entries: [], problem: damaged }; }
  const whole = ActivityFile.safeParse(json);
  if (whole.success) return { entries: whole.data.entries, problem: null };
  const rows = (json as { entries?: unknown })?.entries;
  if (!Array.isArray(rows)) return { entries: [], problem: damaged };
  const entries = rows.flatMap((r) => { const p = StoredActivityEntry.safeParse(r); return p.success ? [p.data] : []; });
  return { entries, problem: "Some rows of the activity log (.nexus/activity.json) are not valid and are not listed." };
}

const DECIDED = new Set<ChangeRecord["state"]>(["accepted", "rejected", "superseded", "conflicted"]);

/** One agent or demo change to the issue, from its journal, with its review outcome. */
function journalEntry(run: ReviewRun, change: ChangeRecord, issue: Pick<Issue, "id" | "key">): ActivityEntry | null {
  const actor = { kind: run.source.kind === "agent" ? "agent" as const : "demo" as const, label: run.source.label };
  const at = change.history[0]?.at ?? run.createdAt;
  const decided = [...change.history].reverse().find((h) => DECIDED.has(h.state));
  const base = {
    id: change.changeId, at, issueId: issue.id, issueKey: change.target.recordKey ?? issue.key, actor,
    outcome: change.state, changeId: change.changeId, ...(DECIDED.has(change.state) && decided ? { decidedAt: decided.at } : {}),
  };
  if (change.kind === "record.create") return { ...base, action: "created" };
  if (change.kind === "record.addLink") return { ...base, action: "linked", field: "noteLinks", to: change.after };
  if (change.kind === "record.updateField" && change.target.field) {
    const field = change.target.field as ActivityField;
    return field === "description" ? { ...base, action: "changed", field } : { ...base, action: "changed", field, from: change.before, to: change.after };
  }
  return null;
}

/**
 * The issue's activity, newest first: its stored manual entries, every journal change that
 * targets it (by record ID, which a created issue's change also carries), and, when neither
 * records its creation, a creation entry from `createdAt` with no actor recorded.
 */
export function issueActivity(issue: Issue, stored: StoredActivityEntry[], journal: Array<{ run: ReviewRun; change: ChangeRecord }>): ActivityEntry[] {
  const mine: ActivityEntry[] = stored.filter((e) => e.issueId === issue.id);
  const agent = journal.filter(({ change }) => change.target.recordId === issue.id)
    .map(({ run, change }) => journalEntry(run, change, issue)).filter((e): e is ActivityEntry => e !== null);
  const all = [...mine, ...agent];
  if (!all.some((e) => e.action === "created")) {
    all.unshift({ id: `created:${issue.id}`, at: issue.createdAt, issueId: issue.id, issueKey: issue.key, actor: { kind: "unrecorded" }, action: "created" });
  }
  // Newest first; entries at the same instant keep the reverse of their recorded order.
  return all.map((e, i) => ({ e, i })).sort((x, y) => (x.e.at < y.e.at ? 1 : x.e.at > y.e.at ? -1 : y.i - x.i)).map((x) => x.e);
}

/** The distinct assignees, sorted for people (`GET /people`). */
export function peopleOf(issues: Issue[]): string[] {
  const names = new Set(issues.map((i) => i.assignee).filter((n): n is string => typeof n === "string" && n.length > 0));
  return [...names].sort((a, b) => a.localeCompare(b, "en-GB") || (a < b ? -1 : a > b ? 1 : 0));
}
