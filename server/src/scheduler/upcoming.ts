// The reminders that will fire in the next few days (wireframe features, Requirement 7), read
// only. They come from the same `occurrences()` as delivery, from accepted values only, minus
// the occurrences the delivery log already holds. Nothing here writes or delivers anything.
import type { ChangeRecord, Issue, UpcomingReminder } from "@nexus/schema";
import { sameValue } from "../review/records";
import type { Scheduler } from "./scheduler";
import { effectiveAcceptedIssues, occurrences } from "./reminders";

/** Issues whose due date on disk is a change awaiting review: their reminder stays on the accepted date. */
export function pendingDueIssues(issues: Issue[], unsettled: ChangeRecord[]): Set<string> {
  const out = new Set<string>();
  for (const c of unsettled) {
    if (c.kind !== "record.updateField" || c.target.field !== "due" || !c.target.recordId) continue;
    const issue = issues.find((i) => i.id === c.target.recordId);
    // Only while the field still holds the proposed value; a newer manual edit stands (as for delivery).
    if (issue && sameValue(issue.due, c.after)) out.add(issue.id);
  }
  return out;
}

/**
 * Occurrences in [now, now + days] on the scheduler's clock, soonest first. Off when reminders are
 * turned off in Settings. A damaged delivery log is reported by the caller's error, as for
 * GET /notifications.
 */
export async function upcomingReminders(scheduler: Scheduler, unsettled: ChangeRecord[], days: number): Promise<UpcomingReminder[]> {
  const settings = await scheduler.settings();
  if (!settings.enabled) return [];
  const log = await scheduler.readLog();
  const now = scheduler.clock.now().getTime();
  const until = now + days * 86_400_000;
  // Nothing at or before the log's boundary is ever delivered (R5-6), so it is not listed either.
  const boundary = log.prunedUpTo ? new Date(log.prunedUpTo).getTime() : Number.NEGATIVE_INFINITY;
  const all = scheduler.service.listIssues();
  const issues = effectiveAcceptedIssues(all, unsettled);
  const pending = pendingDueIssues(all, unsettled);
  const { events } = await scheduler.events();
  const known = new Set(log.deliveries.map((d) => d.key));
  const dueOf = new Map<string, UpcomingReminder["due"]>();
  for (const i of issues) if (i.due) dueOf.set(`issue:${i.id}`, i.due);
  for (const e of events) if (e.start) dueOf.set(`event:${e.id}`, e.start);
  return occurrences(issues, events, settings, scheduler.service.manifest.timeZone)
    .filter((o) => o.at.getTime() >= now && o.at.getTime() > boundary && o.at.getTime() <= until && !known.has(o.key))
    .map((o) => ({
      kind: o.kind, targetId: o.targetId, targetKey: o.targetKey, title: o.title, detail: o.detail, at: o.at.toISOString(),
      due: dueOf.get(`${o.kind}:${o.targetId}`)!, pendingChange: o.kind === "issue" && pending.has(o.targetId),
    }));
}
