// A due date on a board card or a backlog row (UI port, phase 2): the calendar icon and the date,
// in Brick once its day has passed on an issue that is not done (the calendar's day, in the
// workspace's zone). While a change to the date awaits review, the accepted date is struck
// through and the proposed one sits in the pending marker. A screen reader still hears
// "Due 12 Dec 2026 · proposed 3 Dec 2026", as before the port.
import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { dueLocalDate, localDateOf, type Due, type IssueStatus, type WorkspaceView } from "@nexus/schema";
import { api } from "../api";
import { Icon } from "../components/Icon";
import { formatDue } from "../format";
import type { DueView } from "./proposed";
import "./issues.css";

/** Today in the workspace's zone, and the zone, as the calendar counts days. */
export function useWorkspaceDay(): { today: string; zone: string } {
  const workspace = useQuery({ queryKey: ["workspace"], queryFn: () => api.get<WorkspaceView>("/workspace") });
  const zone = workspace.data?.workspace?.timeZone ?? "UTC";
  return { today: localDateOf(new Date(), zone), zone };
}

/** Whether the due date's day is before today, on an issue that is not done. */
export function isOverdue(due: Due, status: IssueStatus, day: { today: string; zone: string }): boolean {
  if (!due || status === "done") return false;
  const on = dueLocalDate(due, day.zone);
  return on !== null && on < day.today;
}

export function DueTag({ due, overdue, prefix = false, empty = null }: {
  due: DueView;
  overdue: boolean;
  /** Say "Due" before the date, for assistive technology, where no column heading does. */
  prefix?: boolean;
  /** What to show when there is no date. */
  empty?: ReactNode;
}) {
  const lead = prefix ? "Due " : "";
  if (due.proposed !== null) {
    return (
      <span className="due-pending">
        {due.accepted
          ? <span className="was">{lead ? <span className="visually-hidden">{lead}</span> : null}{formatDue(due.accepted)}</span>
          : <span className="visually-hidden">{lead}None</span>}
        <span className="visually-hidden"> · proposed </span>
        <span className="due" data-state="pending"><Icon name="calendar" />{formatDue(due.proposed)}</span>
      </span>
    );
  }
  if (!due.accepted) return <>{empty}</>;
  return (
    <span className={`due${overdue ? " late" : ""}`} title={overdue ? "Overdue" : undefined}>
      <Icon name="calendar" />
      {lead ? <span className="visually-hidden">{lead}</span> : null}
      {formatDue(due.accepted)}
      {overdue ? <span className="visually-hidden">, overdue</span> : null}
    </span>
  );
}
