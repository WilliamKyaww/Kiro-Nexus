// The calendar (PRD-032, PRD-033): events and dated issues in a month grid or an agenda.
// Dates are local dates in the workspace time zone; a timed entry shows its time in that zone
// (DEC-023). Events are kept in .nexus/calendar.json (wireframe features, Requirements 4 to 6).
// Laid out as the wireframe's calendar (UI port): the month's navigation and title on the left,
// the legend, the view switch and New event on the right, then the month grid or the agenda.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MutableRefObject, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router";
import { dueLocalDate, localDateOf, localTimeOf, type ChangeView, type EventView, type Issue, type ReminderProblem, type WorkspaceView } from "@nexus/schema";
import { api } from "../api";
import { ErrorNote } from "../components/ErrorNote";
import { Icon, StatusIcon } from "../components/Icon";
import { statusLabel } from "../format";
import { addMonths, dayTitle, monthOf, monthTitle, monthWeeks } from "../calendar/month";
import { agendaDays, eventDays, firstDay, lastDay, type IssueEntry } from "../calendar/events";
import { EventDialog } from "../calendar/EventDialog";
import { EventEntry } from "../calendar/EventEntry";
import { useEvents } from "../calendar/useEvents";
import "../calendar/calendar.css";
import { DueDateEditor, type DueEditState } from "../issues/DueDateEditor";
import { dueDayLabel, NO_EDIT, type DueEdit } from "../issues/dueEdit";
import { dueView } from "../issues/proposed";
import { useOpenChanges } from "../review/review";
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
/** At this width and below the calendar opens in Agenda, unless the URL asks for a view (Requirement 5.4). */
const NARROW = "(max-width: 640px)";
type Item = IssueEntry<Issue>;
type View = "month" | "agenda";
/** An open date editor, kept by issue ID with its unsaved state (R5-11). */
interface OpenEditor { key: string; edit: DueEdit }
/** What a day cell needs to show an issue's date editor. */
interface Editors {
  isOpen: (id: string) => boolean;
  toggle: (issue: Issue) => void;
  close: (id: string) => void;
  state: (id: string) => DueEditState;
  /** The issue whose editor had focus when it left one day cell, to refocus in the next. */
  refocus: MutableRefObject<string | null>;
}
/** What an event entry needs from the page. An event over several days has an entry on each. */
interface EventControls {
  /** The entry whose details are open: `<event id>@<day>`. */
  openKey: string | null;
  currentId: string | null;
  writable: boolean;
  notes: string[] | null;
  toggle: (id: string, day: string) => void;
  edit: (event: EventView) => void;
}
const entryKey = (id: string, day: string) => `${id}@${day}`;
export function CalendarPage() {
  const workspace = useQuery({ queryKey: ["workspace"], queryFn: () => api.get<WorkspaceView>("/workspace") });
  const issues = useQuery({ queryKey: ["issues", "all"], queryFn: () => api.get<{ issues: Issue[] }>("/issues") });
  const events = useEvents();
  const notes = useQuery({ queryKey: ["notes"], queryFn: () => api.get<{ notes: string[] }>("/notes") });
  const changes = useOpenChanges();
  const [params, setParams] = useSearchParams();
  // Open editors live here, keyed by issue ID, not in the day cell. When another tab's save
  // moves an issue to another day, its editor and unsaved date move with it (R5-11).
  const [open, setOpen] = useState<ReadonlyMap<string, OpenEditor>>(() => new Map());
  const refocus = useRef<string | null>(null);
  const without = (m: ReadonlyMap<string, OpenEditor>, id: string) => { const n = new Map(m); n.delete(id); return n; };
  const editors: Editors = {
    isOpen: (id) => open.has(id),
    toggle: (issue) => setOpen((m) => (m.has(issue.id) ? without(m, issue.id) : new Map(m).set(issue.id, { key: issue.key, edit: NO_EDIT }))),
    close: (id) => setOpen((m) => (m.has(id) ? without(m, id) : m)),
    state: (id) => [open.get(id)?.edit ?? NO_EDIT, (update) => setOpen((m) => {
      const entry = m.get(id);
      return entry ? new Map(m).set(id, { ...entry, edit: update(entry.edit) }) : m; // a closed editor ignores late results
    })],
    refocus,
  };
  const tz = workspace.data?.workspace?.timeZone ?? "UTC";
  const today = localDateOf(new Date(), tz);
  const requested = params.get("month");
  const month = requested && /^\d{4}-\d{2}$/.test(requested) ? requested : monthOf(today);
  const eventParam = params.get("event");
  // The view is in the URL. Without one, an event link opens its month; otherwise a narrow screen
  // opens in Agenda and a wide one in Month, decided when the page opens.
  const [narrowAtOpen] = useState(() => typeof window.matchMedia === "function" && window.matchMedia(NARROW).matches);
  const requestedView = params.get("view");
  const view: View = requestedView === "month" || requestedView === "agenda" ? requestedView : eventParam ? "month" : narrowAtOpen ? "agenda" : "month";
  /** The URL with these parameters changed; an event link or a new-event request is not kept. */
  const go = (changes: Record<string, string | null>, replace = false) => {
    const next = new URLSearchParams(params);
    next.delete("event");
    next.delete("new");
    for (const [k, v] of Object.entries(changes)) { if (v === null) next.delete(k); else next.set(k, v); }
    setParams(next, { replace });
  };

  // ---------- Events ----------
  const allEvents = events.data?.events ?? [];
  const writable = events.data?.writable ?? false;
  const [openEvent, setOpenEvent] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ event: EventView | null } | null>(null);
  const newButton = useRef<HTMLButtonElement>(null);
  const handledEvent = useRef<string | null>(null);
  /** Where focus goes once the dialog has closed and the page shows the result. */
  const afterDialog = useRef<{ opener: HTMLElement | null; savedId: string | null } | null>(null);
  useEffect(() => {
    const next = afterDialog.current;
    if (dialog || !next) return;
    afterDialog.current = null;
    // What opened the dialog; or the saved event's entry if that moved; or New event after a delete.
    const saved = next.savedId ? document.querySelector<HTMLElement>(`[data-event-id="${next.savedId}"]`) : null;
    (next.opener?.isConnected ? next.opener : saved ?? newButton.current)?.focus();
  });
  const ready = !!events.data && !!workspace.data;
  const linked = eventParam && ready ? allEvents.find((e) => e.id === eventParam) ?? null : null;
  const missingEvent = !!eventParam && ready && !linked;
  useEffect(() => { if (!eventParam) handledEvent.current = null; }, [eventParam]);
  // `?event=<id>` (a reminder): that event's month, with the event shown and focused (Requirement 6).
  useEffect(() => {
    if (!eventParam || !ready || handledEvent.current === eventParam) return;
    if (!linked) { handledEvent.current = eventParam; return; }
    const on = monthOf(firstDay(linked, tz));
    if (on !== month) { // the event has moved since the reminder: follow it
      const next = new URLSearchParams(params);
      next.set("month", on);
      setParams(next, { replace: true });
      return;
    }
    handledEvent.current = eventParam;
    setOpenEvent(entryKey(linked.id, firstDay(linked, tz)));
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-event-id="${linked.id}"]`)?.focus());
  }, [eventParam, ready, linked, month, tz, params, setParams]);
  // `?new=event` (the shell's New menu): the new-event form, with focus in its first field (Requirement 13.1).
  useEffect(() => {
    if (params.get("new") !== "event" || !events.data) return;
    if (events.data.writable) setDialog({ event: null });
    const next = new URLSearchParams(params);
    next.delete("new");
    setParams(next, { replace: true });
  }, [params, events.data, setParams]);
  const controls: EventControls = {
    openKey: openEvent,
    currentId: linked?.id ?? null,
    writable,
    notes: notes.data?.notes ?? null,
    toggle: (id, day) => setOpenEvent((o) => (o === entryKey(id, day) ? null : entryKey(id, day))),
    edit: (event) => setDialog({ event }),
  };
  // Each event on the days of this month's grid that it covers, however long it is (R7-15).
  const weeks = monthWeeks(month);
  const gridFrom = weeks[0]![0]!.date;
  const gridTo = weeks.at(-1)!.at(-1)!.date;
  const eventsByDate = new Map<string, EventView[]>();
  for (const e of allEvents) for (const d of eventDays(e, tz, gridFrom, gridTo)) eventsByDate.set(d, [...(eventsByDate.get(d) ?? []), e]);

  // ---------- Dated issues ----------
  const byDate = new Map<string, Item[]>();
  const put = (date: string | null, item: Item) => { if (date) byDate.set(date, [...(byDate.get(date) ?? []), item]); };
  for (const issue of issues.data?.issues ?? []) {
    const d = dueView(issue, changes);
    put(dueLocalDate(d.accepted, tz), { issue, kind: "due", changeId: null, due: d.accepted });
    if (d.proposed !== null) put(dueLocalDate(d.proposed, tz), { issue, kind: "proposed", changeId: d.changeId, due: d.proposed });
  }
  const datedThisMonth = weeks.flat().filter((d) => d.inMonth).reduce((n, d) => n + (byDate.get(d.date)?.length ?? 0) + (eventsByDate.get(d.date)?.length ?? 0), 0);
  // An unsaved date whose issue is no longer on a day shown here (another tab moved it to
  // another month or removed its date, or the user changed month) is kept above the grid.
  const shownDays = view === "month" ? weeks.flat().map((d) => d.date) : [...byDate.keys()].filter((d) => d >= today);
  const shown = new Set(shownDays.flatMap((date) => (byDate.get(date) ?? []).filter((i) => i.kind === "due").map((i) => i.issue.id)));
  const issueById = new Map((issues.data?.issues ?? []).map((i) => [i.id, i]));
  const away = issues.data ? [...open].filter(([id, o]) => !shown.has(id) && (o.edit.draft !== null || o.edit.saving)) : [];
  const newDate = view === "month" && month !== monthOf(today) ? `${month}-01` : today;
  // The legend names amber only while a proposed date is on screen (the Amber Lamp Rule).
  const anyProposed = shownDays.some((d) => byDate.get(d)?.some((i) => i.kind === "proposed"));
  return (
    <section className={`page calendar-page is-${view}`} aria-labelledby="calendar-h">
      {/* The page's name for assistive technology; the month (or Agenda) is the visible title. */}
      <h1 id="calendar-h" className="sr-only">Calendar</h1>
      <header className="cal-head">
        {view === "month" ? (
          <div className="cal-nav">
            <button type="button" className="icon-btn icon-btn-line" aria-label="Previous month" onClick={() => go({ month: addMonths(month, -1) })}><Icon name="chevron-left" /></button>
            <button type="button" className="btn" onClick={() => go({ month: null })} disabled={month === monthOf(today)}>Today</button>
            <button type="button" className="icon-btn icon-btn-line" aria-label="Next month" onClick={() => go({ month: addMonths(month, 1) })}><Icon name="chevron-right" /></button>
            <h2 id="month-h" className="cal-title">{monthTitle(month)}</h2>
          </div>
        ) : (
          <div className="cal-nav cal-nav-agenda">
            <h2 id="agenda-h" className="cal-title">Agenda</h2>
            <p className="agenda-from">From today, {dueDayLabel(today)}</p>
          </div>
        )}
        <div className="cal-tools">
          {/* What the colours mean; every entry also says what it is in words. */}
          <div className="cal-legend" aria-hidden="true">
            <span className="lg lg-issue">Issue due</span>
            <span className="lg lg-event">Event</span>
            {anyProposed ? <span className="lg lg-proposed">Proposed date</span> : null}
          </div>
          <div className="segmented" role="group" aria-label="Calendar view">
            <button type="button" aria-pressed={view === "month"} onClick={() => go({ view: "month" })}>Month</button>
            <button type="button" aria-pressed={view === "agenda"} onClick={() => go({ view: "agenda" })}>Agenda</button>
          </div>
          <button type="button" className="btn btn-primary" ref={newButton} onClick={() => setDialog({ event: null })} disabled={!writable}
            aria-describedby={events.data && !writable ? "calendar-problems-h" : undefined}><Icon name="plus" />New event</button>
        </div>
      </header>
      <p className="cal-zone">Events and dated issues are shown on their local date in the workspace time zone ({tz}). {view === "month" && datedThisMonth === 0 ? "Nothing is scheduled this month." : ""}</p>
      {issues.error ? <ErrorNote error={issues.error} /> : null}
      {events.error ? <ErrorNote error={events.error} /> : null}
      {missingEvent ? (
        <p className="notice" role="alert">
          This event no longer exists. It may have been deleted since the link was made.{" "}
          <button type="button" className="link-button" onClick={() => go({})}>Dismiss</button>
        </p>
      ) : null}
      {events.data?.problems.length ? <CalendarProblems problems={events.data.problems} writable={writable} /> : null}
      {away.length ? (
        <section className="calendar-away" aria-label="Unsaved dates outside this month">
          {away.map(([id, o]) => {
            const issue = issueById.get(id);
            if (!issue) {
              return (
                <p key={id} className="notice" role="alert">
                  {o.key} is no longer in this workspace, so your date was not saved.{" "}
                  <button type="button" className="link-button" onClick={() => editors.close(id)}>Dismiss</button>
                </p>
              );
            }
            const on = dueLocalDate(dueView(issue, changes).accepted, tz);
            return (
              <CalendarEditor key={id} issue={issue} changes={changes} editors={editors} className="calendar-away-item"
                note={<>{issue.key} {issue.title} {on ? `is due on ${dueDayLabel(on)}, outside ${view === "month" ? monthTitle(month) : "the agenda"}.` : "no longer has a due date."} Your unsaved date is still here.</>} />
            );
          })}
        </section>
      ) : null}
      {view === "month" ? (
        <div className="month" role="group" aria-labelledby="month-h">
          <div className="weekdays" aria-hidden="true">{WEEKDAYS.map((w) => <span key={w}>{w}</span>)}</div>
          {/* The rows share the height left in the window (DESIGN.md, the Bar Never Covers Rule). */}
          <ol className="days" style={{ "--weeks": weeks.length } as CSSProperties}>
            {weeks.flat().map((day, i) => {
              const items = byDate.get(day.date) ?? [];
              const dayEvents = eventsByDate.get(day.date) ?? [];
              const count = items.length + dayEvents.length;
              return (
                <li key={day.date} className={`day${day.inMonth ? "" : " outside"}${day.date === today ? " today" : ""}${count ? "" : " empty"}`}
                  aria-label={`${dayTitle(day.date)}${day.date === today ? ", today" : ""}${count ? `, ${count} item${count === 1 ? "" : "s"}` : ""}`}
                  data-date={day.date} data-weekday={i % 7}>
                  <span className="day-number" aria-hidden="true">{Number(day.date.slice(8))}</span>
                  <span className="day-title" aria-hidden="true">{dayTitle(day.date)}</span>
                  {count ? (
                    <ul className="day-items">
                      {dayEvents.map((e) => <li key={e.id}><EventItem event={e} day={day.date} tz={tz} controls={controls} /></li>)}
                      {items.map((item) => <li key={`${item.issue.id}-${item.kind}`}><CalendarItem item={item} changes={changes} tz={tz} editors={editors} /></li>)}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </div>
      ) : (
        <Agenda events={allEvents} byDate={byDate} tz={tz} today={today} changes={changes} editors={editors} controls={controls} />
      )}
      <p className="cal-foot">Due dates set here and on the board are the same date on the same issue.</p>
      {dialog ? (
        <EventDialog key={dialog.event?.id ?? "new"} event={dialog.event} defaultDate={newDate} timeZone={tz}
          onClose={(result, opener) => {
            afterDialog.current = { opener, savedId: result.saved?.id ?? null };
            if (result.deleted) setOpenEvent(null);
            setDialog(null);
          }} />
      ) : null}
    </section>
  );
}
/** Rows of calendar.json that Nexus cannot read in full: shown, and no write until they are fixed (Requirement 4.4). */
function CalendarProblems({ problems, writable }: { problems: ReminderProblem[]; writable: boolean }) {
  return (
    <section className="problem-panel calendar-problems" aria-labelledby="calendar-problems-h" data-testid="calendar-problems">
      <h2 id="calendar-problems-h">{writable ? "The calendar file has a problem" : "Nexus will not change the calendar until its file is fixed"}</h2>
      <p>Nexus shows the events it can read. Correct <code>.nexus/calendar.json</code> in a text editor, and the calendar updates by itself.</p>
      <ul>
        {problems.map((p) => <li key={`${p.file}:${p.record ?? ""}:${p.message}`}>{p.record ? <><code>{p.record}</code>: </> : null}{p.message}</li>)}
      </ul>
    </section>
  );
}
/** The agenda (Requirement 5): from today, each day with events or dated issues, in time order; an event on each day it covers. */
function Agenda({ events, byDate, tz, today, changes, editors, controls }: {
  events: EventView[]; byDate: ReadonlyMap<string, Item[]>; tz: string; today: string; changes: ChangeView[]; editors: Editors; controls: EventControls;
}) {
  const days = agendaDays(events, byDate, tz, today);
  if (!days.length) return <p className="agenda-empty">Nothing is scheduled from today. Add an event, or give an issue a due date.</p>;
  return (
    <ol className="agenda" aria-labelledby="agenda-h">
      {days.map((day) => (
        <li key={day.date} className={`agenda-day${day.date === today ? " today" : ""}`} data-date={day.date}>
          <h3 className="agenda-date">{dayTitle(day.date)}{day.date === today ? <span className="agenda-today">, today</span> : null}</h3>
          <ul className="agenda-entries">
            {day.entries.map((entry) => {
              const when = entry.kind === "event" ? entry.event.start : entry.due;
              // The entry itself names a timed entry's time, so the column repeats it for the eye only.
              const time = when && "dateTime" in when ? localTimeOf(when.dateTime, tz) : null;
              return (
                <li key={entry.kind === "event" ? entry.event.id : `${entry.issue.id}-${entry.kind}`} className="agenda-entry">
                  {time ? <span className="agenda-when" aria-hidden="true">{time}</span> : <span className="agenda-when">All day</span>}
                  {entry.kind === "event" ? (
                    <div className="agenda-event">
                      <EventItem event={entry.event} day={day.date} tz={tz} controls={controls} />
                      {/* An event over several days is listed on each of them; the later ones say so (R7-15). */}
                      {entry.day > 1
                        ? <span className="agenda-until">Continues, day {entry.day} of {entry.days}</span>
                        : entry.days > 1 ? <span className="agenda-until">Until {dueDayLabel(lastDay(entry.event, tz))}</span> : null}
                    </div>
                  ) : <CalendarItem item={entry} changes={changes} tz={tz} editors={editors} />}
                </li>
              );
            })}
          </ul>
        </li>
      ))}
    </ol>
  );
}
function EventItem({ event, day, tz, controls }: { event: EventView; day: string; tz: string; controls: EventControls }) {
  return (
    <EventEntry event={event} timeZone={tz} open={controls.openKey === entryKey(event.id, day)} current={controls.currentId === event.id}
      writable={controls.writable} notes={controls.notes} onToggle={() => controls.toggle(event.id, day)} onEdit={controls.edit} />
  );
}
/**
 * A dated issue: its status ring, then its key and title. A due date is iris; a done issue is
 * struck through; a proposed date awaiting review is amber with a dashed edge, and while it waits
 * the accepted date is drawn as the date it would replace. The ring is drawn for the eye and the
 * status is said in words. Spaces between the parts keep the accessible name readable.
 */
function CalendarItem({ item, changes, tz, editors }: { item: Item; changes: ChangeView[]; tz: string; editors: Editors }) {
  const { issue } = item;
  // A timed due date sits on its day in the workspace zone; its time there explains the day (R4-10).
  const due = issue.due && "dateTime" in issue.due ? issue.due : null;
  const time = due ? <span className="cal-time" title={`${localTimeOf(due.dateTime, due.timeZone)} in ${due.timeZone}`}>{localTimeOf(due.dateTime, tz)}</span> : null;
  const ring = <StatusIcon status={issue.status} decorative />;
  const done = issue.status === "done" ? " is-done" : "";
  if (item.kind === "proposed") {
    return (
      <Link className={`cal-item cal-issue proposed${done}`} data-state="pending"
        to={`/issues/${encodeURIComponent(issue.key)}${item.changeId ? `?change=${encodeURIComponent(item.changeId)}` : ""}`}
        data-testid={`proposed-${issue.key}`}>
        {ring}{" "}<span className="cal-label"><span className="key">{issue.key}</span> {issue.title}</span>
        <span className="sr-only">, {statusLabel[issue.status]},</span>{" "}<span className="cal-tag">Proposed</span><span className="sr-only"> date, pending review</span>
      </Link>
    );
  }
  const open = editors.isOpen(issue.id);
  const replaced = dueView(issue, changes).proposed !== null;
  return (
    <div className="cal-entry" data-testid={`due-${issue.key}`}>
      <button type="button" className={`cal-item cal-issue${done}`} data-state={replaced ? "was" : undefined} aria-expanded={open} onClick={() => editors.toggle(issue)}>
        {ring}{" "}<span className="cal-label">{time}{time ? " " : null}<span className="key">{issue.key}</span> {issue.title}</span>
        <span className="sr-only">, {statusLabel[issue.status]}{replaced ? ", due here until the proposed date is reviewed" : ""}</span>
      </button>
      {open ? <CalendarEditor issue={issue} changes={changes} editors={editors} className="cal-popover" /> : null}
    </div>
  );
}
/** The link and date editor for one issue, in its day cell or above the grid. */
function CalendarEditor({ issue, changes, editors, className, note }: { issue: Issue; changes: ChangeView[]; editors: Editors; className: string; note?: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const { refocus } = editors;
  // When the issue moves to another day, this editor is replaced by one in the new cell. Focus
  // goes with it, so that someone typing a date is not left on the page body.
  useLayoutEffect(() => {
    const el = box.current;
    if (refocus.current === issue.id) {
      refocus.current = null;
      if (!document.activeElement || document.activeElement === document.body) el?.querySelector<HTMLInputElement>("input[type=date]")?.focus();
    }
    return () => { if (el?.contains(document.activeElement)) refocus.current = issue.id; };
  }, [issue.id, refocus]);
  return (
    <div className={className} ref={box}>
      {/* The full title: the entry above it may be cut short, or drawn as a dot on a phone. */}
      {note ? <p className="cal-popover-note">{note}</p> : <p className="cal-popover-title"><span className="key">{issue.key}</span> {issue.title}</p>}
      <Link className="link" to={`/issues/${encodeURIComponent(issue.key)}`}>Open {issue.key}</Link>
      <DueDateEditor issue={issue} pendingReview={dueView(issue, changes).proposed !== null}
        edit={editors.state(issue.id)} onDone={() => editors.close(issue.id)} />
    </div>
  );
}
