// Stream B: the issue activity log (wireframe features, Requirement 11).
//
// `.nexus/activity.json` records manual issue changes as they are saved. It is a log, not a
// source of truth: losing it loses no workspace data. Agent changes are not stored in it; they
// are read from the review journal when an issue's activity is asked for, so the review engine
// is unchanged.
import { z } from "zod";

// Defined locally (not imported from ./index) to avoid an import cycle, because index re-exports this module.
const IsoInstant = z.iso.datetime({ offset: false });

export const ACTIVITY_LIMIT = 5_000;

export const ActivityAction = z.enum(["created", "changed", "linked", "unlinked", "moved"]);
/** The issue fields a manual change can record. */
export const ActivityField = z.enum(["title", "description", "status", "priority", "assignee", "due", "noteLinks", "labels", "checklist"]);

/** At most this many lines, and this many characters, on each side of a description's diff. */
export const DIFF_LINES = 20;
export const DIFF_CHARS = 1_000;

/**
 * What a description edit changed (R7-17): the lines it removed and the lines it added, in
 * order, without the lines both texts share. Each side holds at most DIFF_LINES lines and
 * DIFF_CHARS characters; `truncated` says that more changed than is kept.
 */
export const DescriptionDiff = z.strictObject({
  removed: z.array(z.string().max(DIFF_CHARS)).max(DIFF_LINES),
  added: z.array(z.string().max(DIFF_CHARS)).max(DIFF_LINES),
  truncated: z.boolean(),
});

/**
 * One manual change, as stored. `from` and `to` are the field's values; a description change
 * has neither, and records `diff` instead (entries saved before R7-17 have no `diff`).
 */
export const StoredActivityEntry = z.strictObject({
  id: z.string().regex(/^act_[0-9A-HJKMNP-TV-Z]{26}$/),
  at: IsoInstant,
  issueId: z.string().min(1).max(60),
  issueKey: z.string().min(1).max(30),
  actor: z.strictObject({ kind: z.literal("you") }),
  action: ActivityAction,
  field: ActivityField.optional(),
  from: z.unknown().optional(),
  to: z.unknown().optional(),
  diff: DescriptionDiff.optional(),
});

/** Newest last, at most ACTIVITY_LIMIT entries across all issues. */
export const ActivityFile = z.strictObject({
  schemaVersion: z.literal(1),
  entries: z.array(StoredActivityEntry),
});

/**
 * Who made a change: you (the manual routes), an agent or the fixed demo (from the review
 * journal, with the run's label), or nobody recorded (an issue's creation before this log).
 */
export const ActivityActor = z.union([
  z.strictObject({ kind: z.literal("you") }),
  z.strictObject({ kind: z.enum(["agent", "demo"]), label: z.string().min(1).max(120) }),
  z.strictObject({ kind: z.literal("unrecorded") }),
]);

/** The review state of an agent's change, from its journal (architecture 7.2). */
export const ActivityOutcome = z.enum(["prepared", "pending", "accepted", "rejecting", "rejected", "conflicted", "superseded"]);

/**
 * One entry of `GET /issues/:key/activity`. Stored entries come back as they are; an agent's
 * change adds its review `outcome`, when that was decided (`decidedAt`) and its `changeId`.
 */
export const ActivityEntry = z.strictObject({
  id: z.string().min(1).max(80),
  at: IsoInstant,
  issueId: z.string().min(1).max(60),
  issueKey: z.string().min(1).max(30),
  actor: ActivityActor,
  action: ActivityAction,
  field: ActivityField.optional(),
  from: z.unknown().optional(),
  to: z.unknown().optional(),
  diff: DescriptionDiff.optional(),
  outcome: ActivityOutcome.optional(),
  decidedAt: IsoInstant.optional(),
  changeId: z.string().optional(),
});

export type DescriptionDiff = z.infer<typeof DescriptionDiff>;
export type ActivityAction = z.infer<typeof ActivityAction>;
export type ActivityField = z.infer<typeof ActivityField>;
export type StoredActivityEntry = z.infer<typeof StoredActivityEntry>;
export type ActivityFile = z.infer<typeof ActivityFile>;
export type ActivityActor = z.infer<typeof ActivityActor>;
export type ActivityOutcome = z.infer<typeof ActivityOutcome>;
export type ActivityEntry = z.infer<typeof ActivityEntry>;

/** `GET /issues/:key/activity`. `problem` says why stored entries could not be read, if so. */
export interface ActivityView { entries: ActivityEntry[]; problem: string | null }
/** `GET /people`: the distinct assignees in the workspace, sorted. */
export interface PeopleView { names: string[] }
