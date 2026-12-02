// Notifications (B4), laid out as the wireframe's list view (UI port): centred at 860 px, the
// test reminder in the head, then groups of boxed rows. Missed reminders are not amber: amber
// means only a change awaiting review.
import { useEffect, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Navigate, useSearchParams } from "react-router";
import type { DamagedLogDetails, Delivery, ReminderProblem, WorkspaceView } from "@nexus/schema";
import { ApiError, api } from "../api";
import { ErrorNote } from "../components/ErrorNote";
import { Icon, type IconName } from "../components/Icon";
import { notificationsKey, openPath, targetPath, upcomingPath, useNotifications, useUpcoming, when } from "../notifications/notifications";
import { describeDue } from "../issues/dueEdit";
import { AgentNotifications, OpenAgentNotification } from "../notifications/AgentNotifications";
import "../notifications/notifications.css";

/** The delivery log is damaged (R5-5): say which file, what Nexus did not do, and the two ways out. */
function DamagedLog({ details }: { details: DamagedLogDetails }) {
  const client = useQueryClient();
  const replace = useMutation({
    mutationFn: () => api.post<{ keptAs: string }>("/reminders/delivery-log/replace"),
    onSuccess: () => void client.invalidateQueries({ queryKey: notificationsKey }),
  });
  return (
    <section className="problem-panel" role="alert" aria-labelledby="damaged-h" data-testid="damaged-log">
      <h2 id="damaged-h">Reminders are paused</h2>
      <p>
        Nexus cannot read its reminder delivery log, <code>{details.file}</code>, so it is not delivering reminders.
        Nexus has not changed the file.
      </p>
      <p>
        Repair the file and reload this page, or start a new delivery log. Nexus keeps a copy of the damaged file
        beside it. Reminders that came due before now are not delivered or listed again.
      </p>
      <div className="row">
        <button type="button" className="btn" onClick={() => replace.mutate()} disabled={replace.isPending}>Start a new delivery log</button>
      </div>
      {replace.error ? <ErrorNote error={replace.error} /> : null}
    </section>
  );
}

/** Records the scheduler skipped (R5-4), each named with its file. The other reminders still work. */
function Problems({ problems }: { problems: ReminderProblem[] }) {
  return (
    <section className="problem-panel" aria-labelledby="problems-h" data-testid="reminder-problems">
      <h2 id="problems-h">Some items have no reminder</h2>
      <p>Nexus skipped these records. Other reminders are not affected. Correct a record, and Nexus picks it up at its next check. A reminder held back after a lost delivery log needs no correction.</p>
      <ul>
        {problems.map((p) => <li key={`${p.file}:${p.record ?? ""}`}><code>{p.file}</code>{p.record ? <>, <code>{p.record}</code></> : null}: {p.message}</li>)}
      </ul>
    </section>
  );
}

const deliveryIcon = (d: Delivery): IconName => (d.status === "missed" ? "clock" : d.kind === "event" ? "calendar" : "bell");

/**
 * One reminder as a boxed row: its icon, the item (a link that the whole row answers to), and
 * what it said and when. A reminder that arrived since the list was last seen is marked New.
 */
function Item({ d, fresh }: { d: Delivery; fresh: boolean }) {
  return (
    <li className={`delivery ${d.status}`} data-testid={`delivery-${d.kind}`}>
      <div className="row notif-row">
        {fresh ? <span className="unread" aria-hidden="true" /> : null}
        <Icon name={deliveryIcon(d)} className="row-icon" />
        <span className="row-main">
          <strong><Link to={openPath(d)}>{d.kind === "test" ? "Test reminder" : `${d.targetKey && d.kind === "issue" ? `${d.targetKey} ` : ""}${d.title}`}</Link></strong>
          <small><span className="sr-only"> · </span>{d.detail} · {d.status === "missed" ? `was due ${when(d.scheduledAt)}, while Nexus was closed` : `delivered ${when(d.deliveredAt ?? d.scheduledAt)}`}</small>
        </span>
        {fresh ? <span className="row-meta">New</span> : null}
      </div>
    </li>
  );
}

/**
 * Reminders due in the next seven days, soonest first, from accepted dates only (wireframe
 * features, Requirement 7). A date awaiting review leaves its reminder on the accepted date.
 */
function Scheduled({ enabled, damaged }: { enabled: boolean | null; damaged: boolean }) {
  const upcoming = useUpcoming();
  const list = enabled === false || damaged ? [] : upcoming.data?.upcoming ?? [];
  let status: ReactNode = null;
  if (enabled === false) status = <p className="empty-state">Reminders are turned off, so none are scheduled.</p>;
  else if (damaged) status = <p className="empty-state">None are delivered until the delivery log is repaired or replaced.</p>;
  else if (upcoming.error) status = <ErrorNote error={upcoming.error} />;
  else if (upcoming.data && list.length === 0) status = <p className="empty-state">Nothing is scheduled in the next seven days.</p>;
  return (
    <section className="notif-group scheduled" aria-labelledby="scheduled-h" data-testid="scheduled">
      <h2 id="scheduled-h" className="group-h">Scheduled</h2>
      <p className="group-note">Reminders due in the next seven days, soonest first. A date still awaiting review never moves a reminder.</p>
      {status}
      {list.length ? (
        <ul className="rows-boxed scheduled-list">
          {list.map((u) => (
            <li key={`${u.kind}:${u.targetId}:${u.at}`} className="scheduled-item" data-testid={`scheduled-${u.kind}`}>
              <div className="row notif-row">
                <Icon name="clock" className="row-icon" />
                <span className="row-main">
                  <strong><Link to={upcomingPath(u)}>{u.kind === "issue" ? `${u.targetKey} ${u.title}` : u.title}</Link></strong>
                  <small><span className="sr-only"> · </span>{u.kind === "issue" ? "Due" : "Starts"} {describeDue(u.due)} · reminds <time className="scheduled-when" dateTime={u.at}>{when(u.at)}</time>{u.pendingChange ? <> <span className="scheduled-pending">stays at {describeDue(u.due)} until the new date is accepted</span></> : null}</small>
                </span>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

/** Notifications (B4): delivered and missed reminders, and the test reminder (PRD-043, PRD-044). */
export function NotificationsPage() {
  const client = useQueryClient();
  const view = useNotifications();
  const test = useMutation({
    mutationFn: () => api.post<{ delivery: Delivery }>("/reminders/test"),
    onSuccess: () => void client.invalidateQueries({ queryKey: notificationsKey }),
  });
  const seen = useMutation({ mutationFn: (upTo: string) => api.post("/notifications/seen", { upTo }) });
  const newest = view.data?.deliveries.find((d) => d.status !== "missed")?.deliveredAt ?? view.data?.deliveries.find((d) => d.status !== "missed")?.scheduledAt ?? null;
  // Opening this list counts as seeing what it shows, in every tab.
  useEffect(() => { if (newest && (view.data?.unseen ?? 0) > 0) seen.mutate(newest); }, [newest, view.data?.unseen]); // eslint-disable-line react-hooks/exhaustive-deps

  // Opening the list marks everything seen at once, so the reminders that were new when they
  // arrived here are remembered for this visit, to keep their New mark. The newest are first.
  const [fresh, setFresh] = useState<ReadonlySet<string>>(() => new Set());
  useEffect(() => {
    const unseen = view.data?.unseen ?? 0;
    if (!unseen) return;
    const ids = (view.data?.deliveries ?? []).filter((d) => d.status !== "missed").slice(0, unseen).map((d) => d.id);
    setFresh((s) => (ids.every((id) => s.has(id)) ? s : new Set([...s, ...ids])));
  }, [view.data]);

  const v = view.data;
  const others = (v?.deliveries ?? []).filter((d) => !v?.away.some((a) => a.id === d.id));
  const details = view.error instanceof ApiError ? (view.error.details as Partial<DamagedLogDetails> | undefined) : undefined;
  const damaged = details?.recovery === "replace-delivery-log" && details.file ? (details as DamagedLogDetails) : null;
  return (
    <section className="page notifications" aria-labelledby="notifications-h">
      <header className="view-head">
        <div className="notif-title">
          <h1 id="notifications-h">Notifications</h1>
          {/* One line; the details are in its tip (2 December: fewer helper sentences). */}
          <p className="sub" data-tip="Reminders that come due while Nexus is closed are listed once, under “While you were away”, the next time it opens. A date still awaiting review never triggers one.">
            Reminders arrive while Nexus is running.
            {/* The tip is decorative (aria-hidden), so the details stay in the page for screen readers. */}
            <span className="visually-hidden"> Reminders that come due while Nexus is closed are listed once, under “While you were away”, the next time it opens. A date still awaiting review never triggers one.</span>
            {" "}<Link className="link" to="/settings#reminders">Reminder settings</Link>
          </p>
        </div>
        <div className="notif-test">
          {test.isSuccess ? <span className="notif-sent" role="status">Sent a test reminder.</span> : null}
          <button type="button" className="btn" onClick={() => test.mutate()} disabled={test.isPending || !!damaged}>Send test reminder</button>
        </div>
      </header>
      {v?.native && !v.native.available ? <p className="notice" role="note">Desktop notifications are off: {v.native.reason ?? "they are not available."} Reminders still appear here and inside Nexus.</p> : null}
      {v && !v.settings.enabled ? <p className="notice" role="note">Reminders are turned off in Settings. The test reminder still works.</p> : null}
      {damaged ? <DamagedLog details={damaged} /> : null}
      {test.error && !damaged ? <ErrorNote error={test.error} /> : null}
      {view.error && !damaged ? <ErrorNote error={view.error} /> : null}
      {v?.problems?.length ? <Problems problems={v.problems} /> : null}
      <AgentNotifications />
      {v?.away.length ? (
        <section className="notif-group away" aria-labelledby="away-h">
          <h2 id="away-h" className="group-h">While you were away</h2>
          <p className="group-note">These came due while Nexus was closed. They are shown here once, for this session.</p>
          <ul className="rows-boxed deliveries">{v.away.map((d) => <Item key={d.id} d={d} fresh={false} />)}</ul>
        </section>
      ) : null}
      <Scheduled enabled={v ? v.settings.enabled : null} damaged={!!damaged} />
      <div className="notif-group history">
        <h2 className="group-h">History</h2>
        {v && others.length === 0 ? <p className="empty-state">No reminders yet.</p> : null}
        {others.length ? <ul className="rows-boxed deliveries">{others.map((d) => <Item key={d.id} d={d} fresh={fresh.has(d.id)} />)}</ul> : null}
      </div>
    </section>
  );
}

/**
 * Where every reminder surface leads (in-app, list, native): it checks that the reminder
 * belongs to the open workspace and still exists, then opens its item (B4 requirement 4.3 to 4.5).
 */
export function OpenNotificationPage() {
  const [params] = useSearchParams();
  return params.has("agent") ? <OpenAgentNotification key={params.toString()} /> : <OpenReminderNotification />;
}

function OpenReminderNotification() {
  const [params] = useSearchParams();
  const id = params.get("id") ?? "";
  const ws = params.get("ws");
  const workspace = useQuery({ queryKey: ["workspace"], queryFn: () => api.get<WorkspaceView>("/workspace") });
  const found = useQuery({
    queryKey: ["notification", id], enabled: !!id && !!workspace.data,
    queryFn: () => api.get<{ delivery: Delivery; workspaceId: string }>(`/notifications/${encodeURIComponent(id)}`), retry: false,
  });
  const openId = workspace.data?.workspace?.workspaceId ?? null;
  if (ws && openId && ws !== openId) {
    return <section className="page"><h1>Reminder from another workspace</h1><p role="alert">This reminder belongs to a workspace that is not open now. Open that workspace from the <Link to="/workspace">Workspace page</Link> to see it.</p></section>;
  }
  if (found.error) {
    const gone = found.error instanceof ApiError && found.error.code === "NOT_FOUND";
    return <section className="page"><h1>Reminder not found</h1>{gone ? <p role="alert">This reminder is no longer in this workspace&apos;s history.</p> : <ErrorNote error={found.error} />}<Link to="/notifications">All notifications</Link></section>;
  }
  if (!found.data) return <section className="page" aria-busy="true"><p className="muted">Opening the reminder…</p></section>;
  return <Navigate to={targetPath(found.data.delivery)} replace />;
}
