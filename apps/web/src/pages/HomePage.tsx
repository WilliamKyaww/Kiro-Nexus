import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { dueLocalDate, localDateOf, type Due, type Issue, type WorkspaceView } from "@nexus/schema";
import { api, notePathParam } from "../api";
import { extraHome } from "../homeSlots";
import { Composer } from "../ask/Composer";
import { useConversations } from "../ask/ask";
import { Icon, StatusIcon } from "../components/Icon";
import { statusLabel } from "../format";
import { dueView } from "../issues/proposed";
import { useOpenChanges } from "../review/review";
import { exactTime, relativeTime, useNow } from "../shell/time";

const SAMPLE_NOTE = "meetings/2026-11-24 kickoff.md";
/** The lede counts open issues due within this many days of today (UI port, stream E). */
const HORIZON_DAYS = 14;
const DUE_SOON_LIMIT = 5;

// Local dates (YYYY-MM-DD) in the workspace zone, formatted as calendar dates, so UTC is right here.
const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
function longDate(date: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).formatToParts(new Date(`${date}T00:00:00Z`));
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("weekday")} ${get("day")} ${get("month")} ${get("year")}`; // built from parts: ICU differs on the comma
}
// The day and month stay together on one line ("10 December").
const dayMonth = (date: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`)).replace(" ", "\u00a0");
const shortDate = (date: string, thisYear: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", ...(date.startsWith(thisYear) ? {} : { year: "numeric" }), timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

interface DueRow { issue: Issue; date: string; proposed: string | null; was: string | null }

/**
 * Open issues with their accepted due dates, and any date awaiting review (architecture 7.7). An
 * issue whose creation still awaits review is not counted yet; in Due soon its date is pending.
 */
function useHomeIssues() {
  const workspace = useQuery({ queryKey: ["workspace"], queryFn: () => api.get<WorkspaceView>("/workspace") });
  const issues = useQuery({ queryKey: ["issues", "all"], queryFn: () => api.get<{ issues: Issue[] }>("/issues") });
  const changes = useOpenChanges();
  const now = useNow(60_000);
  const tz = workspace.data?.workspace?.timeZone ?? null;
  const today = tz ? localDateOf(now, tz) : null;
  if (!tz || !today || !issues.data) return { today, tz, open: null, due: [] as DueRow[], horizon: today ? addDays(today, HORIZON_DAYS) : null, dueByHorizon: 0 };
  const local = (due: Due) => dueLocalDate(due, tz);
  const proposedNew = new Set(changes.filter((c) => c.kind === "record.create" && (c.state === "pending" || c.state === "conflicted")).map((c) => c.recordKey));
  const open = issues.data.issues.filter((i) => i.status !== "done");
  const horizon = addDays(today, HORIZON_DAYS);
  const rows: DueRow[] = [];
  let dueByHorizon = 0;
  for (const issue of open) {
    const tentative = proposedNew.has(issue.key);
    const view = dueView(issue, changes);
    const accepted = tentative ? null : local(view.accepted);
    const proposed = tentative ? local(issue.due) : view.proposed !== null ? local(view.proposed) : null;
    if (accepted !== null && accepted <= horizon) dueByHorizon++;
    const date = accepted ?? proposed;
    if (date !== null) rows.push({ issue, date, proposed, was: proposed !== null ? accepted : null });
  }
  rows.sort((a, b) => a.date.localeCompare(b.date) || a.issue.key.localeCompare(b.issue.key, "en", { numeric: true }));
  return { today, tz, open: open.filter((i) => !proposedNew.has(i.key)), due: rows.slice(0, DUE_SOON_LIMIT), horizon, dueByHorizon };
}

/** Today in the workspace zone, and how much is open and due in the next two weeks. */
function Lede({ today, open, horizon, dueByHorizon }: { today: string | null; open: Issue[] | null; horizon: string | null; dueByHorizon: number }) {
  if (!today) return <p className="lede">&nbsp;</p>;
  const counts = open === null || !horizon ? null
    : open.length === 0 ? "no open issues"
      : `${plural(open.length, "open issue", "open issues")}, ${dueByHorizon === 0 ? "none" : dueByHorizon} due by ${dayMonth(horizon)}`;
  return <p className="lede">{longDate(today)}{counts ? ` · ${counts}` : ""}</p>;
}

/** With AI off, Home still offers a real next step. */
function StartActions() {
  const notes = useQuery({ queryKey: ["notes"], queryFn: () => api.get<{ notes: string[] }>("/notes") });
  const list = notes.data?.notes ?? [];
  const first = list.includes(SAMPLE_NOTE) ? SAMPLE_NOTE : list[0];
  return (
    <div className="start-actions" role="group" aria-label="Get started">
      {first ? (
        <Link className="btn" to={notePathParam(first)}>
          <Icon name="note" />{first === SAMPLE_NOTE ? "Open the kickoff meeting note" : `Open ${first.replace(/\.md$/i, "")}`}
        </Link>
      ) : (
        <Link className="btn" to="/notes"><Icon name="note" />Create your first note</Link>
      )}
      <Link className="btn" to="/projects"><Icon name="board" />Open projects</Link>
    </div>
  );
}

function RecentConversations() {
  const conversations = useConversations();
  const now = useNow();
  const list = conversations.data?.conversations ?? [];
  return (
    <section aria-labelledby="recent-h">
      <h2 id="recent-h">Recent conversations</h2>
      {conversations.isSuccess && list.length === 0 ? <p className="home-empty">None yet.</p> : (
        <ul className="rows">
          {list.slice(0, 8).map((c) => (
            <li key={c.id}>
              <Link className="row" to={`/c/${c.id}`}>
                <Icon name="message" className="row-icon" />
                <span className="row-main">
                  <strong>{c.title}</strong>
                  <small>{plural(c.messages, "message", "messages")} · <time dateTime={c.updatedAt} title={exactTime(c.updatedAt)}>{relativeTime(c.updatedAt, now)}</time></small>
                </span>
                <Icon name="chevron-right" className="row-go" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Open issues by due date, soonest first: a late date is in Brick, a date awaiting review in amber. */
function DueSoon({ rows, today, ready }: { rows: DueRow[]; today: string | null; ready: boolean }) {
  const year = today?.slice(0, 4) ?? "";
  return (
    <section aria-labelledby="due-h">
      <h2 id="due-h">Due soon</h2>
      {ready && rows.length === 0 ? <p className="home-empty">No open issue has a due date.</p> : (
        <ul className="rows">
          {rows.map(({ issue, date, proposed, was }) => {
            const shown = proposed ?? date;
            const late = !!today && shown < today;
            return (
              <li key={issue.id}>
                <Link className="row" to={`/issues/${encodeURIComponent(issue.key)}`}>
                  <StatusIcon status={issue.status} decorative />
                  <span className="row-main">
                    <strong><span className="key">{issue.key}</span> {issue.title}</strong>
                    <small>{statusLabel[issue.status]}{issue.assignee ? ` · ${issue.assignee}` : ""}</small>
                  </span>
                  <span className="home-due">
                    <span className={`due${late ? " late" : ""}`} data-state={proposed !== null ? "pending" : undefined}>
                      <Icon name="calendar" />{shortDate(shown, year)}
                      {late ? <span className="sr-only">, late</span> : null}
                      {proposed !== null ? <span className="sr-only"> (pending review)</span> : null}
                    </span>
                    {was ? <span className="was"><span className="sr-only">was </span>{shortDate(was, year)}</span> : null}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function HomePage() {
  const home = useHomeIssues();
  return (
    <section className="page home" aria-labelledby="home-h">
      <h1 id="home-h">What do you need?</h1>
      <Lede today={home.today} open={home.open} horizon={home.horizon} dueByHorizon={home.dueByHorizon} />
      <Composer />
      <StartActions />
      <div className="home-grid">
        <RecentConversations />
        <DueSoon rows={home.due} today={home.today} ready={home.open !== null} />
      </div>
      {extraHome.sections.map((Section, i) => <Section key={i} />)}
    </section>
  );
}
