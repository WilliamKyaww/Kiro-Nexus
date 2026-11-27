// The issue's activity, newest first (wireframe features, Requirement 11): manual changes and
// each agent or demo proposal with its review outcome, drawn as the wireframe's timeline.
import { useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ActivityEntry, ActivityView } from "@nexus/schema";
import { api } from "../api";
import { ErrorNote } from "../components/ErrorNote";
import { Icon } from "../components/Icon";
import { useOpenChanges } from "../review/review";
import { activityTime, describeActivity, descriptionChange, DIFF_BLANK, DIFF_SUMMARY, DIFF_TRUNCATED, outcomeText } from "./activityText";
import "./issues.css";

export const activityKey = (issueKey: string) => ["activity", issueKey];

/**
 * Who made the change, on the timeline: you, an agent or the demo (both propose, from a
 * conversation or the fixed operations), or a creation from before the log. Decorative: the
 * sentence beside it names the actor.
 */
function ActorMark({ kind }: { kind: ActivityEntry["actor"]["kind"] }) {
  return (
    <span className={`act-mark act-${kind}`} aria-hidden="true">
      {kind === "you" ? <Icon name="person" /> : kind === "unrecorded" ? <Icon name="plus" /> : <Icon name="message" />}
    </span>
  );
}

/**
 * The lines a description change removed and added (R7-17), closed until asked for, so the
 * timeline stays one sentence an entry. The labels, not the colours, say which side is which.
 */
function DescriptionChange({ change }: { change: NonNullable<ReturnType<typeof descriptionChange>> }) {
  return (
    <details className="activity-diff">
      <summary>{DIFF_SUMMARY}</summary>
      {change.sides.map((s) => (
        <div key={s.label} className={`activity-diff-side ${s.label === "Removed" ? "removed" : "added"}`}>
          <p className="activity-diff-label">{s.label}</p>
          {s.blank ? <p className="activity-diff-note">{DIFF_BLANK}</p> : <pre>{s.text}</pre>}
        </div>
      ))}
      {change.truncated ? <p className="activity-diff-note">{DIFF_TRUNCATED}</p> : null}
    </details>
  );
}

export function IssueActivity({ issueKey }: { issueKey: string }) {
  const client = useQueryClient();
  const activity = useQuery({ queryKey: activityKey(issueKey), queryFn: () => api.get<ActivityView>(`/issues/${encodeURIComponent(issueKey)}/activity`) });
  // A review decision writes only the journal, so follow this issue's open changes too.
  const open = useOpenChanges().filter((c) => c.recordKey === issueKey).map((c) => `${c.changeId}:${c.state}`).join(",");
  const seen = useRef<string | null>(null);
  useEffect(() => {
    if (seen.current !== null && seen.current !== open) void client.invalidateQueries({ queryKey: activityKey(issueKey) });
    seen.current = open;
  }, [open, issueKey, client]);

  const entries = activity.data?.entries ?? [];
  return (
    <section className="activity" aria-labelledby="activity-h">
      <h2 id="activity-h">Activity</h2>
      {activity.error ? <ErrorNote error={activity.error} /> : null}
      {activity.data?.problem ? <p className="notice" role="status">{activity.data.problem}</p> : null}
      {activity.isPending ? <p className="muted">Loading activity…</p> : entries.length === 0 ? <p className="muted">No activity yet.</p> : (
        <ol className="activity-list">
          {entries.map((e) => {
            const { lead, outcome } = describeActivity(e);
            const when = activityTime(e.at);
            const decided = e.decidedAt ? `Decided ${activityTime(e.decidedAt).long}` : undefined;
            const change = descriptionChange(e);
            return (
              <li key={e.id} data-testid="activity-entry">
                <ActorMark kind={e.actor.kind} />
                <div className="activity-body">
                  <p className="activity-text">
                    {lead}{outcome ? <>, <span className={`activity-outcome ${outcome}`} title={decided}>{outcomeText[outcome]}</span></> : null}.
                    <span className="activity-sep" aria-hidden="true"> · </span>
                    <time dateTime={e.at} title={when.long}>{when.short}</time>
                  </p>
                  {change ? <DescriptionChange change={change} /> : null}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
