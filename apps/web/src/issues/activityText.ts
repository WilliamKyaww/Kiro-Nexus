// Plain sentences for an issue's activity (wireframe features, Requirement 11.1), for example
// "You changed the due date from 5 Dec 2026 to 8 Dec 2026." or "Edit by nexus-test-double (test
// double, not AI) proposed the due date 3 Dec 2026, accepted."
import type { ActivityEntry, ActivityOutcome, Due, IssuePriority, IssueStatus, NoteLink } from "@nexus/schema";
import { formatDue, priorityLabel, statusLabel } from "../format";

const fieldName: Record<string, string> = {
  title: "title", description: "description", status: "status", priority: "priority", assignee: "assignee", due: "due date", noteLinks: "linked notes",
};

export const outcomeText: Record<ActivityOutcome, string> = {
  prepared: "not written yet", pending: "awaiting review", accepted: "accepted", rejecting: "being undone",
  rejected: "rejected", conflicted: "in conflict", superseded: "rejected and corrected",
};

const linkText = (value: unknown): string => {
  const l = value as Partial<NoteLink> | null;
  if (!l?.notePath) return "a note";
  return `${l.notePath.replace(/\.md$/i, "")}${l.headingText ? ` › ${l.headingText}` : ""}`;
};

function valueText(field: string | undefined, value: unknown): string {
  if (field === "due") return value ? formatDue(value as Due) : "no date";
  if (field === "status") return statusLabel[value as IssueStatus] ?? String(value);
  if (field === "priority") return priorityLabel[value as IssuePriority] ?? String(value);
  if (field === "assignee") return value ? String(value) : "nobody";
  if (field === "title") return `“${String(value ?? "")}”`;
  return value === null || value === undefined ? "none" : String(value);
}

/** What a manual change did, as a sentence without its final full stop. */
function yourChange(e: ActivityEntry): string {
  const what = fieldName[e.field ?? ""] ?? "issue";
  const from = e.from ?? null;
  const to = e.to ?? null;
  switch (e.action) {
    case "created": return "You created this issue";
    case "linked": return `You linked the note ${linkText(to)}`;
    case "unlinked": return `You removed the link to ${linkText(from)}`;
    case "moved": return from === to ? `You reordered it in ${valueText("status", to)}` : `You moved it from ${valueText("status", from)} to ${valueText("status", to)}`;
    default: break;
  }
  if (e.field === "description") return "You edited the description";
  if (e.field === "labels") return "You updated the labels";
  if (e.field === "checklist") return "You updated the checklist";
  if (e.field === "assignee" && from === null) return `You assigned it to ${valueText("assignee", to)}`;
  if (e.field === "assignee" && to === null) return `You unassigned ${valueText("assignee", from)}`;
  if (e.field === "due" && from === null) return `You set the due date to ${valueText("due", to)}`;
  if (e.field === "due" && to === null) return `You removed the due date (it was ${valueText("due", from)})`;
  return `You changed the ${what} from ${valueText(e.field, from)} to ${valueText(e.field, to)}`;
}

/** What an agent or the demo proposed, as a sentence without its outcome. */
function proposal(e: ActivityEntry & { actor: { kind: "agent" | "demo"; label: string } }): string {
  const who = e.actor.label;
  if (e.action === "created") return `${who} proposed this issue`;
  if (e.action === "linked") return `${who} proposed a link to ${linkText(e.to)}`;
  if (e.field === "description") return `${who} proposed a new description`;
  if (e.field === "due" && !e.to) return `${who} proposed removing the due date`;
  return `${who} proposed the ${fieldName[e.field ?? ""] ?? "value"} ${valueText(e.field, e.to)}`;
}

/** The sentence's parts: the change, and the review outcome of an agent's change. */
export function describeActivity(e: ActivityEntry): { lead: string; outcome: ActivityOutcome | null } {
  if (e.actor.kind === "you") return { lead: yourChange(e), outcome: null };
  if (e.actor.kind === "unrecorded") return { lead: "This issue was created", outcome: null };
  return { lead: proposal(e as ActivityEntry & { actor: { kind: "agent" | "demo"; label: string } }), outcome: e.outcome ?? null };
}

/** One side of a description change: the lines it removed or added. */
export interface DiffSide { label: "Removed" | "Added"; text: string; blank: boolean }

export const DIFF_SUMMARY = "Show what changed";
export const DIFF_TRUNCATED = "More changed than is shown here.";
export const DIFF_BLANK = "Blank lines only.";

/**
 * The lines a description change removed and added (R7-17), for the disclosure under its
 * sentence, or null when the entry has none: another field, or an entry saved before R7-17.
 */
export function descriptionChange(e: ActivityEntry): { sides: DiffSide[]; truncated: boolean } | null {
  if (e.field !== "description" || !e.diff) return null;
  const side = (label: DiffSide["label"], lines: string[]): DiffSide[] =>
    lines.length ? [{ label, text: lines.join("\n"), blank: lines.every((l) => l.trim() === "") }] : [];
  const sides = [...side("Removed", e.diff.removed), ...side("Added", e.diff.added)];
  return sides.length ? { sides, truncated: e.diff.truncated } : null;
}

/** The whole sentence, as a screen reader hears it. */
export function activitySentence(e: ActivityEntry): string {
  const { lead, outcome } = describeActivity(e);
  return outcome ? `${lead}, ${outcomeText[outcome]}.` : `${lead}.`;
}

const shortTime = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const longTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "full", timeStyle: "long" });
/** "25 Nov 2026, 14:03" in the browser's zone, and the exact time for the title. */
export const activityTime = (iso: string) => ({ short: shortTime.format(new Date(iso)), long: longTime.format(new Date(iso)) });
