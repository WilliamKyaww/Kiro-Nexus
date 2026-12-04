// Home, as Temporal's dashboard (Will, 2 December): a time-of-day greeting with a summary of the
// day, the next class, today's tasks, what is coming up, this week's progress and the week at a
// glance. Everything comes from the workspace's own files: the timetable, issues and calendar.
import { useState, type CSSProperties } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { CLASS_KINDS, blockHue, blockLabel, dueLocalDate, localDateOf, localTimeOf, weekdayOf, type EventsView, type Issue, type Project, type TimetableEntry, type TimetableTerm, type TimetableView } from "@nexus/schema";
import { api } from "../api";
import { Icon, StatusIcon } from "../components/Icon";
import { addDays, appliesOn, lanes, WEEKDAYS } from "../timetable/layout";
import { clockText, usePreferences, weekDates } from "../prefs/preferences";
import { useIssueField } from "../issues/useIssueField";
import { NewIssueDialog } from "../issues/NewIssueDialog";

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const isClass = (e: TimetableEntry) => (CLASS_KINDS as readonly string[]).includes(e.kind);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const weekdayName = (date: string) => WEEKDAYS[weekdayOf(date) - 1]!;
const noLook = { types: [], kinds: {} };

/** A greeting for the time of day, in the user's own clock. */
export function greeting(now: Date): string {
  const h = now.getHours();
  if (h < 5) return "Working late";
  if (h < 8) return "Early start";
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  if (h < 22) return "Good evening";
  return "Winding down";
}

export function useTimetable() {
  return useQuery({ queryKey: ["timetable"], queryFn: () => api.get<TimetableView>("/timetable"), retry: false });
}

interface NextClass { entry: TimetableEntry; date: string; inMinutes: number }

/** The next class that has not started, today or later this week. */
export function nextClass(entries: TimetableEntry[], today: string, nowClock: string, terms?: readonly TimetableTerm[]): NextClass | null {
  const nowMin = toMin(nowClock);
  for (let d = 0; d < 7; d++) {
    const date = addDays(today, d);
    const due = entries.filter((e) => e.owner === "me" && isClass(e) && appliesOn(e, date, terms) && (d > 0 || toMin(e.start) > nowMin))
      .sort((a, b) => a.start.localeCompare(b.start));
    if (due[0]) return { entry: due[0], date, inMinutes: d * 1440 + toMin(due[0].start) - nowMin };
  }
  return null;
}

const countdown = (min: number) => min < 60 ? `in ${min}m` : min < 24 * 60 ? `in ${Math.floor(min / 60)}h ${min % 60}m` : `in ${Math.round(min / 1440)} ${Math.round(min / 1440) === 1 ? "day" : "days"}`;

/** Open issues due today or earlier, by date. */
export function todaysTasks(issues: Issue[], tz: string, today: string): Issue[] {
  return issues.filter((i) => i.status !== "done").map((i) => ({ i, d: dueLocalDate(i.due, tz) }))
    .filter((x): x is { i: Issue; d: string } => x.d !== null && x.d <= today)
    .sort((a, b) => a.d.localeCompare(b.d)).map((x) => x.i);
}

/** "You have 1 class and 1 task remaining today. Your next class is … at 12:00." */
export function HeroSummary({ today, tz, now, issues }: { today: string; tz: string; now: Date; issues: Issue[] }) {
  const timetable = useTimetable();
  const entries = timetable.data?.entries ?? [];
  const nowClock = localTimeOf(now, tz);
  const terms = timetable.data?.terms ?? [];
  const classesLeft = entries.filter((e) => e.owner === "me" && isClass(e) && appliesOn(e, today, terms) && e.end > nowClock).length;
  const tasksLeft = todaysTasks(issues, tz, today).length;
  const next = nextClass(entries, today, nowClock, terms);
  return (
    <p className="home-summary">
      {classesLeft || tasksLeft ? <>You have {plural(classesLeft, "class", "classes")} and {plural(tasksLeft, "task", "tasks")} remaining today.</> : <>Nothing left on today's list.</>}
      {next ? <><br />Your next class is <strong>{next.entry.title}</strong>{next.entry.location ? <> at {next.entry.location}</> : null}
        {next.date === today ? <> at <strong>{clockText(next.entry.start)}</strong>.</> : <> on {weekdayName(next.date)} at <strong>{clockText(next.entry.start)}</strong>.</>}</> : null}
    </p>
  );
}

export function NextClassCard({ today, tz, now }: { today: string; tz: string; now: Date }) {
  const timetable = useTimetable();
  const modules = new Map((timetable.data?.modules ?? []).map((m) => [m.id, m]));
  const next = nextClass(timetable.data?.entries ?? [], today, localTimeOf(now, tz), timetable.data?.terms ?? []);
  const m = next?.entry.moduleId ? modules.get(next.entry.moduleId) : undefined;
  const colourBy = usePreferences().timetable.colourBy;
  return (
    <section className="home-card home-next" aria-labelledby="next-h">
      <div className="home-card-head"><h2 id="next-h"><Icon name="chevron-right" />Next class</h2></div>
      {next ? (
        <Link to="/timetable" className={`next-class hue-${blockHue(next.entry, m, timetable.data ?? noLook, colourBy)}`}>
          <span className="next-when"><span className="next-in"><Icon name="clock" />{countdown(next.inMinutes)}</span>
            {next.date !== today ? `${weekdayName(next.date)} · ` : ""}{clockText(next.entry.start)} – {clockText(next.entry.end)}</span>
          <strong className="next-title">{next.entry.title}</strong>
          <span className="next-meta">{blockLabel(next.entry, timetable.data ?? noLook)}{next.entry.location ? <> · <Icon name="target" />{next.entry.location}</> : null}{m ? ` · ${m.code}` : ""}</span>
        </Link>
      ) : <p className="home-empty">No more classes this week. <Link className="link" to="/timetable">Open the timetable</Link></p>}
    </section>
  );
}

export function TodayTasksCard({ today, tz, issues }: { today: string; tz: string; issues: Issue[] }) {
  const tasks = todaysTasks(issues, tz, today);
  const field = useIssueField();
  const projects = useQuery({ queryKey: ["projects"], queryFn: () => api.get<{ projects: Project[] }>("/projects") });
  const project = projects.data?.projects.find((p) => !p.archivedAt);
  // Add a task asks in the Add issue popup, due today, like every Add (DEC-139).
  const [adding, setAdding] = useState(false);
  return (
    <section className="home-card home-tasks" aria-labelledby="tasks-h">
      <div className="home-card-head"><h2 id="tasks-h"><Icon name="check" />Today's tasks</h2>
        <span className="home-card-tools"><span className="home-count">{tasks.length} to do</span>
          {project ? <button type="button" className="icon-btn is-add" aria-label="Add a task for today" title="Add a task for today" onClick={() => setAdding(true)}><Icon name="plus" /></button> : null}
        </span></div>
      {tasks.length ? (
        <ul className="task-list">
          {tasks.map((i) => {
            const date = dueLocalDate(i.due, tz)!;
            return (
              <li key={i.id}>
                <button type="button" className="task-done" aria-label={`Mark ${i.key} done`} disabled={field.isPending}
                  onClick={() => field.mutate({ issue: i, patch: { status: "done" } })}><StatusIcon status={i.status} decorative /></button>
                <Link to={`/issues/${encodeURIComponent(i.key)}`} className="task-main">
                  <strong><span className="key">{i.key}</span> {i.title}</strong>
                  <small className={date < today ? "late" : "today"}><Icon name="calendar" />{date < today ? `Overdue since ${date.slice(8)}/${date.slice(5, 7)}` : "Due today"}</small>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : <p className="home-empty">Nothing due today.</p>}
      <NewIssueDialog open={adding} onClose={() => setAdding(false)} projectId={project?.id} due={today} onCreated={() => undefined} />
    </section>
  );
}

type UpTab = "deadlines" | "classes" | "events";

export function UpcomingCard({ today, tz, now, issues }: { today: string; tz: string; now: Date; issues: Issue[] }) {
  const [tab, setTab] = useState<UpTab>("deadlines");
  const timetable = useTimetable();
  const modules = new Map((timetable.data?.modules ?? []).map((m) => [m.id, m]));
  const colourBy = usePreferences().timetable.colourBy;
  const until = addDays(today, 14);
  const events = useQuery({ queryKey: ["events", today, until], queryFn: () => api.get<EventsView>(`/calendar/events?from=${today}&to=${until}`), retry: false });
  const nowClock = localTimeOf(now, tz);
  const deadlines = issues.filter((i) => i.status !== "done").map((i) => ({ i, d: dueLocalDate(i.due, tz) }))
    .filter((x): x is { i: Issue; d: string } => x.d !== null && x.d >= today && x.d <= until).sort((a, b) => a.d.localeCompare(b.d));
  const classes: Array<{ e: TimetableEntry; date: string }> = [];
  for (let d = 0; d < 7 && classes.length < 8; d++) {
    const date = addDays(today, d);
    for (const e of (timetable.data?.entries ?? []).filter((x) => x.owner === "me" && isClass(x) && appliesOn(x, date, timetable.data?.terms ?? []) && (d > 0 || x.start > nowClock)).sort((a, b) => a.start.localeCompare(b.start))) classes.push({ e, date });
  }
  const upcomingEvents = (events.data?.events ?? []).map((ev) => {
    const date = "date" in ev.start ? ev.start.date : localDateOf(ev.start.dateTime, tz);
    const time = "dateTime" in ev.start ? localTimeOf(ev.start.dateTime, tz) : "All day";
    return { ev, date, time };
  }).filter((x) => x.date > today || (x.date === today && (x.time === "All day" || x.time >= nowClock))).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).slice(0, 8);
  const counts: Record<UpTab, number> = { deadlines: deadlines.length, classes: classes.length, events: upcomingEvents.length };
  const label: Record<UpTab, string> = { deadlines: "Deadlines", classes: "Classes", events: "Events" };
  const when = (date: string) => date === today ? "Today" : date === addDays(today, 1) ? "Tomorrow" : `${weekdayName(date).slice(0, 3)} ${Number(date.slice(8))}`;
  return (
    <section className="home-card home-upcoming" aria-labelledby="up-h">
      <div className="home-card-head"><h2 id="up-h"><Icon name="calendar" />Upcoming</h2></div>
      <div className="up-tabs" role="tablist" aria-label="Upcoming">
        {(Object.keys(label) as UpTab[]).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? "is-on" : undefined} onClick={() => setTab(t)}>
            {label[t]} <span className="up-count">{counts[t]}</span>
          </button>
        ))}
      </div>
      <ul className="up-list" role="tabpanel" aria-label={label[tab]}>
        {tab === "deadlines" ? deadlines.slice(0, 8).map(({ i, d }) => (
          <li key={i.id}><Link to={`/issues/${encodeURIComponent(i.key)}`}><Icon name="flag" /><span className="up-main"><strong>{i.title}</strong><small>{i.key}</small></span><span className="up-when">{when(d)}</span></Link></li>
        )) : tab === "classes" ? classes.map(({ e, date }) => (
          <li key={`${e.id}-${date}`}><Link to="/timetable" className={`hue-${blockHue(e, modules.get(e.moduleId ?? ""), timetable.data ?? noLook, colourBy)}`}><span className="up-dot" /><span className="up-main"><strong>{e.title}</strong><small>{blockLabel(e, timetable.data ?? noLook)}{e.location ? ` · ${e.location}` : ""}</small></span><span className="up-when">{when(date)} · {clockText(e.start)}</span></Link></li>
        )) : upcomingEvents.map(({ ev, date, time }) => (
          <li key={`${ev.id}-${date}`}><Link to={`/calendar?view=day&date=${date}`}><Icon name="calendar" /><span className="up-main"><strong>{ev.title}</strong>{ev.location ? <small>{ev.location}</small> : null}</span><span className="up-when">{when(date)}{time === "All day" ? "" : ` · ${clockText(time)}`}</span></Link></li>
        ))}
        {counts[tab] === 0 ? <li className="home-empty">Nothing in the next two weeks.</li> : null}
      </ul>
    </section>
  );
}

/** Issues due this week (from Settings' first day of the week): how many are done. */
export function ThisWeekCard({ today, tz, issues }: { today: string; tz: string; issues: Issue[] }) {
  const week = weekDates(today, usePreferences().weekStart);
  const due = issues.filter((i) => { const d = dueLocalDate(i.due, tz); return d !== null && d >= week[0]! && d <= week[6]!; });
  const done = due.filter((i) => i.status === "done").length;
  const pct = due.length ? Math.round((done / due.length) * 100) : 0;
  return (
    <section className="home-card home-week" aria-labelledby="week-h">
      <div className="home-card-head"><h2 id="week-h"><Icon name="target" />This week</h2><Link className="link" to="/projects">Projects</Link></div>
      <p className="week-pct"><strong>{pct}%</strong> <span>complete</span></p>
      <div className="week-bar" role="img" aria-label={`${pct}% of this week's issues done`}><span style={{ width: `${pct}%` }} /></div>
      <dl className="week-stats">
        <div><dt>Completed</dt><dd>{done}</dd></div>
        <div><dt>Remaining</dt><dd>{due.length - done}</dd></div>
      </dl>
    </section>
  );
}

/** The week's timetable in miniature, in Settings' hours (07:00 to 22:00 unless changed) and week. */
export function WeekOverview({ today }: { today: string }) {
  const timetable = useTimetable();
  const prefs = usePreferences();
  const modules = new Map((timetable.data?.modules ?? []).map((m) => [m.id, m]));
  const days = weekDates(today, prefs.weekStart).filter((d) => prefs.timetable.weekends || weekdayOf(d) <= 5);
  const FIRST = prefs.timetable.dayStart * 60, LAST = prefs.timetable.dayEnd * 60;
  const hourMarks = Array.from({ length: prefs.timetable.dayEnd - prefs.timetable.dayStart + 1 }, (_, i) => prefs.timetable.dayStart + i);
  const pct = (m: number) => `${((Math.min(Math.max(m, FIRST), LAST) - FIRST) / (LAST - FIRST)) * 100}%`;
  return (
    <section className="home-card home-overview" aria-labelledby="overview-h">
      <div className="home-card-head"><h2 id="overview-h"><Icon name="timetable" />Week overview</h2><Link className="link" to="/timetable">Open timetable</Link></div>
      <div className="overview-grid" style={{ "--days": days.length } as CSSProperties}>
        <ol className="overview-hours" aria-hidden="true">{hourMarks.map((h) => <li key={h} style={{ top: pct(h * 60) }}>{clockText(h * 60)}</li>)}</ol>
        {days.map((date) => {
          const entries = (timetable.data?.entries ?? []).filter((e) => e.owner === "me" && appliesOn(e, date, timetable.data?.terms ?? []));
          const laid = lanes(entries, (e) => [toMin(e.start), toMin(e.end)], (e) => e.id);
          return (
            <div key={date} className={`overview-day${date === today ? " is-today" : ""}`}>
              <p className="overview-head"><span>{weekdayName(date).slice(0, 3)}</span> <strong>{Number(date.slice(8))}</strong></p>
              <div className="overview-col">
                {laid.map(({ item: e, lane, lanes: n }) => {
                  const hue = blockHue(e, e.moduleId ? modules.get(e.moduleId) : undefined, timetable.data ?? noLook, prefs.timetable.colourBy);
                  return (
                    <Link key={e.id} to="/timetable" className={`overview-block hue-${hue}${isClass(e) ? "" : " is-personal"}`} title={`${e.title}, ${clockText(e.start)} – ${clockText(e.end)}`}
                      style={{ top: pct(toMin(e.start)), height: `calc(${pct(toMin(e.end))} - ${pct(toMin(e.start))})`, left: `${(lane / n) * 100}%`, width: `${100 / n}%` } as CSSProperties}>
                      <span>{e.title}</span>
                      <small>{clockText(e.start)} – {clockText(e.end)}</small>
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
