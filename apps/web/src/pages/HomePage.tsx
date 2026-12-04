import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { blockHue, dueLocalDate, localDateOf, localTimeOf, type Due, type EventsView, type Issue, type Project, type TimetableView, type WorkspaceView } from "@nexus/schema";
import { api, notePathParam } from "../api";
import { extraHome } from "../homeSlots";
import { Composer } from "../ask/Composer";
import { useAskStatus, useConversations } from "../ask/ask";
import { appliesOn } from "../timetable/layout";
import { Icon, StatusIcon } from "../components/Icon";
import { statusLabel } from "../format";
import { dueView } from "../issues/proposed";
import { useOpenChanges } from "../review/review";
import { exactTime, relativeTime, useNow } from "../shell/time";
import { greeting, HeroSummary, NextClassCard, ThisWeekCard, TodayTasksCard, UpcomingCard, WeekOverview } from "./HomeDashboard";
import { SampleWorkspaceForm, countsText, useAddSample, useSampleData } from "../sample/sampleData";
import { MANAGE_WORKSPACES } from "../shell/WorkspaceMenu";
import { focusFirstField } from "../shell/pages";
import { clockText, usePreferences } from "../prefs/preferences";
import "../sample/sample.css";

const SAMPLE_NOTE = "meetings/2026-11-24 kickoff.md";
/** The sample data's first note (DEC-145), which "Open …" offers before any other. */
const SAMPLE_START = /^Sample data( \d+)?\/Start here\.md$/;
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

/** Boards that are archived (DEC-052): Home leaves their issues out. */
function useArchivedProjects(): ReadonlySet<string> {
  const projects = useQuery({ queryKey: ["projects"], queryFn: () => api.get<{ projects: Project[] }>("/projects") });
  return new Set((projects.data?.projects ?? []).filter((p) => p.archivedAt).map((p) => p.id));
}

/**
 * Open issues with their accepted due dates, and any date awaiting review (architecture 7.7). An
 * issue whose creation still awaits review is not counted yet; in Due soon its date is pending.
 */
function useHomeIssues() {
  const workspace = useQuery({ queryKey: ["workspace"], queryFn: () => api.get<WorkspaceView>("/workspace") });
  const issues = useQuery({ queryKey: ["issues", "all"], queryFn: () => api.get<{ issues: Issue[] }>("/issues") });
  const archived = useArchivedProjects();
  const changes = useOpenChanges();
  const now = useNow(60_000);
  const tz = workspace.data?.workspace?.timeZone ?? null;
  const today = tz ? localDateOf(now, tz) : null;
  if (!tz || !today || !issues.data) return { today, tz, open: null, due: [] as DueRow[], horizon: today ? addDays(today, HORIZON_DAYS) : null, dueByHorizon: 0 };
  const local = (due: Due) => dueLocalDate(due, tz);
  const proposedNew = new Set(changes.filter((c) => c.kind === "record.create" && (c.state === "pending" || c.state === "conflicted")).map((c) => c.recordKey));
  const open = issues.data.issues.filter((i) => i.status !== "done" && !archived.has(i.projectId));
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
  return <p className="lede">{counts ? counts[0]!.toUpperCase() + counts.slice(1) : " "}</p>;
}

/** With AI off, Home still offers a real next step. */
function StartActions() {
  const notes = useQuery({ queryKey: ["notes"], queryFn: () => api.get<{ notes: string[] }>("/notes") });
  const list = notes.data?.notes ?? [];
  const first = list.find((n) => SAMPLE_START.test(n)) ?? (list.includes(SAMPLE_NOTE) ? SAMPLE_NOTE : list[0]);
  return (
    <div className="start-actions" role="group" aria-label="Get started">
      {first ? (
        <Link className="btn" to={notePathParam(first)}>
          <Icon name="note" />{first === SAMPLE_NOTE ? "Open the kickoff meeting note" : SAMPLE_START.test(first) ? "Open the sample's Start here" : `Open ${first.replace(/\.md$/i, "")}`}
        </Link>
      ) : (
        <Link className="btn btn-primary" to="/notes?new=note"><Icon name="plus" />Add your first note</Link>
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

// ---------- The dashboard (nexus-refresh, after Temporal's) ----------


function Clock({ now, zone }: { now: Date; zone: string }) {
  const time = clockText(localTimeOf(now, zone));
  const day = new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: zone }).format(now);
  return <div className="home-clock" aria-hidden="true"><span className="home-time">{time}</span><span className="home-day">{day}</span></div>;
}

interface TodayItem { key: string; start: string; end: string; title: string; detail: string; hue: string; href: string }

/** Today's classes, personal blocks and timed events, with what is happening now. */
function TodayCard({ today, zone, now }: { today: string | null; zone: string | null; now: Date }) {
  const timetable = useQuery({ queryKey: ["timetable"], queryFn: () => api.get<TimetableView>("/timetable"), retry: false });
  const events = useQuery({ queryKey: ["events", today, today], enabled: !!today, queryFn: () => api.get<EventsView>(`/calendar/events?from=${today}&to=${today}`), retry: false });
  const colourBy = usePreferences().timetable.colourBy;
  if (!today || !zone) return <section className="home-card" aria-labelledby="today-h"><h2 id="today-h">Today's schedule</h2></section>;
  const modules = new Map((timetable.data?.modules ?? []).map((m) => [m.id, m]));
  const items: TodayItem[] = [
    ...(timetable.data?.entries ?? []).filter((e) => e.owner === "me" && appliesOn(e, today, timetable.data?.terms ?? [])).map((e) => {
      const m = e.moduleId ? modules.get(e.moduleId) : undefined;
      return { key: e.id, start: e.start, end: e.end, title: e.title, detail: [m?.code, e.location].filter(Boolean).join(" · "), hue: blockHue(e, m, timetable.data!, colourBy), href: "/timetable" };
    }),
    ...(events.data?.events ?? []).filter((ev) => "dateTime" in ev.start).map((ev) => {
      const s = localTimeOf((ev.start as { dateTime: string }).dateTime, zone);
      const e = ev.end && "dateTime" in ev.end ? localTimeOf(ev.end.dateTime, zone) : s;
      return { key: ev.id, start: s, end: e, title: ev.title, detail: ev.location ?? "Event", hue: "slate", href: `/calendar?view=day&date=${today}` };
    }),
  ].sort((a, b) => a.start.localeCompare(b.start));
  const nowClock = localTimeOf(now, zone);
  return (
    <section className="home-card home-today" aria-labelledby="today-h">
      <div className="home-card-head"><h2 id="today-h">Today's schedule</h2><Link className="link" to="/timetable">Timetable</Link></div>
      {items.length ? (
        <ul className="today-list">
          {items.map((it) => {
            const state = it.end <= nowClock ? "done" : it.start <= nowClock ? "now" : "next";
            return (
              <li key={it.key} className={`today-item hue-${it.hue} is-${state}`}>
                <Link to={it.href}>
                  <span className="today-time">{clockText(it.start)}<small>{clockText(it.end)}</small></span>
                  <span className="today-main"><strong>{it.title}</strong>{it.detail ? <small>{it.detail}</small> : null}</span>
                  {state === "now" ? <span className="today-tag">Now</span> : state === "done" ? <span className="today-done"><Icon name="check" /> Done</span> : null}
                </Link>
              </li>
            );
          })}
        </ul>
      ) : <p className="home-empty">Nothing scheduled today. <Link className="link" to="/timetable">Add a class</Link></p>}
    </section>
  );
}

/** With no working key, Home says how to get a free one (D-E1: judges need a free route). */
function SetUpAi() {
  const status = useAskStatus();
  if (!status.data || status.data.available || (status.data.routing?.routes ?? 0) > 0) return null;
  return (
    <section className="home-setup" aria-labelledby="setup-h">
      <Icon name="key" />
      <div>
        <h2 id="setup-h">Add a free AI key in a minute</h2>
        <p>Nexus works fully without AI. To ask questions, get a free key from <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">Google AI Studio</a> or <a href="https://console.groq.com/keys" target="_blank" rel="noreferrer">Groq</a>, then add it on the Keys page. Add several and Nexus moves to the next when one is rate limited.</p>
      </div>
      <Link className="btn btn-primary" to="/keys">Open Keys</Link>
    </section>
  );
}

/**
 * Home. With no workspace open it welcomes a new user, a hackathon judge say, and offers the
 * sample data first (Will, 4 December 2026, DEC-145); otherwise it is the dashboard.
 */
export function HomePage() {
  const workspace = useQuery({ queryKey: ["workspace"], queryFn: () => api.get<WorkspaceView>("/workspace") });
  if (!workspace.data) return null;
  return workspace.data.workspace ? <HomeDashboardPage /> : <HomeWelcome />;
}

function HomeWelcome() {
  return (
    <section className="page home home-welcome" aria-labelledby="home-h">
      <div className="welcome-card">
        <img className="welcome-logo" src="/logo.png" alt="" aria-hidden="true" />
        <h1 id="home-h">Welcome to Nexus</h1>
        <p className="welcome-lede">Notes, boards, a calendar and a timetable in one place, kept as files on this computer, with an AI that suggests changes for you to accept or reject.</p>
        <div className="welcome-options">
          <div className="welcome-option is-main">
            <h2>Start with sample data</h2>
            <p>A fictional student's term to explore: linked notes, three boards of issues, a calendar of meetings and deadlines, and a timetable of classes. Every date is counted from today, and Settings removes it all in one go.</p>
            <SampleWorkspaceForm />
          </div>
          <div className="welcome-option">
            <h2>Use your own folder</h2>
            <p>Open a folder of Markdown notes, such as an Obsidian vault, or an empty folder to start from nothing. Nexus keeps its own data in a .nexus folder inside it.</p>
            <Link className="btn" to={MANAGE_WORKSPACES} state={focusFirstField}><Icon name="folder" />Open a folder</Link>
          </div>
        </div>
      </div>
    </section>
  );
}

/** An empty workspace offers the sample data prominently; one with the sample says how to remove it. */
function SampleOffer() {
  const sample = useSampleData();
  const addSample = useAddSample();
  const v = sample.data;
  if (!v) return null;
  if (v.state !== "none") {
    return (
      <p className="home-sample-note"><Icon name="star" />This workspace has the sample data in it. <Link className="link" to="/settings#settings-sample">Remove it in Settings</Link> when you are done.</p>
    );
  }
  if (!v.empty) return null;
  return (
    <section className="home-sample" aria-labelledby="home-sample-h">
      <Icon name="star" />
      <div>
        <h2 id="home-sample-h">This workspace is empty</h2>
        <p>Add the sample data to see what Nexus does: a fictional term of {countsText(v.counts)}, all linked, with every date counted from today. It is marked as sample data, and Settings removes it in one go.</p>
      </div>
      <button type="button" className="btn btn-primary" disabled={addSample.isPending} onClick={() => addSample.mutate()}><Icon name="plus" />{addSample.isPending ? "Adding" : "Add sample data"}</button>
    </section>
  );
}

function HomeDashboardPage() {
  const home = useHomeIssues();
  const now = useNow(30_000);
  const issues = useQuery({ queryKey: ["issues", "all"], queryFn: () => api.get<{ issues: Issue[] }>("/issues") });
  const archived = useArchivedProjects();
  const all = (issues.data?.issues ?? []).filter((i) => !archived.has(i.projectId));
  const ready = !!home.today && !!home.tz;
  return (
    <section className="page home" aria-labelledby="home-h">
      {/* Temporal's hero (Will, 2 December): the date, a greeting for the hour and the day so far. */}
      <header className="home-hero">
        <div>
          {home.today ? <p className="home-date">{longDate(home.today)}</p> : null}
          <p className="home-greeting">{greeting(now)}</p>
          {ready ? <HeroSummary today={home.today!} tz={home.tz!} now={now} issues={all} /> : null}
        </div>
        <div className="home-hero-side">
          {home.tz ? <Clock now={now} zone={home.tz} /> : null}
        </div>
      </header>
      <div className="home-ask-head">
        <h1 id="home-h">What do you need?</h1>
        <Lede today={home.today} open={home.open} horizon={home.horizon} dueByHorizon={home.dueByHorizon} />
      </div>
      <Composer />
      <SampleOffer />
      <StartActions />
      <SetUpAi />
      {ready ? (
        <div className="home-grid">
          <NextClassCard today={home.today!} tz={home.tz!} now={now} />
          <TodayCard today={home.today} zone={home.tz} now={now} />
          <TodayTasksCard today={home.today!} tz={home.tz!} issues={all} />
          <UpcomingCard today={home.today!} tz={home.tz!} now={now} issues={all} />
          <ThisWeekCard today={home.today!} tz={home.tz!} issues={all} />
          <WeekOverview today={home.today!} />
          <div className="home-card home-recent"><RecentConversations /></div>
          <div className="home-card home-due"><DueSoon rows={home.due} today={home.today} ready={home.open !== null} /></div>
        </div>
      ) : null}
      {extraHome.sections.map((Section, i) => <Section key={i} />)}
    </section>
  );
}
