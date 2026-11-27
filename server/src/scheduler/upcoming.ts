// The reminders that will fire in the next few days (wireframe features, Requirement 7), read
// only. They come from the same `occurrences()` as delivery, from accepted values only, and pass
// the same rule as delivery (R7-9): after the instant a tick at this moment delivers from, and not
// already in the delivery log. Nothing here writes or delivers anything.
import type { ChangeRecord, Issue, UpcomingReminder } from "@nexus/schema";
import { sameValue } from "../review/records";
import { undelivered, type Scheduler } from "./scheduler";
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
 * Occurrences in [now, now + days] on the scheduler's clock, soonest first, that a tick will
 * deliver as the clock reaches them. Off when reminders are turned off in Settings. A damaged
 * delivery log is reported by the caller's error, as for GET /notifications.
 *
 * After the clock has gone back, an occurrence that the log does not hold is listed and then
 * delivered when the clock reaches it (R7-9). One at or before the log's boundary is neither
 * listed nor delivered; Notifications reports it with the scheduler's problems.
 */
export async function upcomingReminders(scheduler: Scheduler, unsettled: ChangeRecord[], days: number): Promise<UpcomingReminder[]> {
  const settings = await scheduler.settings();
  if (!settings.enabled) return [];
  const { now: clockNow, floor, log } = await scheduler.deliveryWindow();
  const now = clockNow.getTime();
  const until = now + days * 86_400_000;
  const all = scheduler.service.listIssues();
  const issues = effectiveAcceptedIssues(all, unsettled);
  const pending = pendingDueIssues(all, unsettled);
  const { events } = await scheduler.events();
  const dueOf = new Map<string, UpcomingReminder["due"]>();
  for (const i of issues) if (i.due) dueOf.set(`issue:${i.id}`, i.due);
  for (const e of events) if (e.start) dueOf.set(`event:${e.id}`, e.start);
  return undelivered(occurrences(issues, events, settings, scheduler.service.manifest.timeZone), floor, log)
    .filter((o) => o.at.getTime() >= now && o.at.getTime() <= until)
    .map((o) => ({
      kind: o.kind, targetId: o.targetId, targetKey: o.targetKey, title: o.title, detail: o.detail, at: o.at.toISOString(),
      due: dueOf.get(`${o.kind}:${o.targetId}`)!, pendingChange: o.kind === "issue" && pending.has(o.targetId),
    }));
}
