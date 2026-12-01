// One event on the month grid or in the agenda (wireframe features, Requirements 4.5 and 6):
// a button that shows the event's details, with its linked note and "Edit event". An event that
// a reminder opened is marked as current and focused.
import { Link } from "react-router";
import { localTimeOf, type EventView, type Issue, type Project } from "@nexus/schema";
import { notePathParam } from "../api";
import { describeWhen, eventCategoryLabel, eventClock, noteName } from "./events";
import "./calendar.css";

export interface EventEntryProps {
  event: EventView;
  timeZone: string;
  open: boolean;
  /** The event a link (`?event=`) asked for. */
  current: boolean;
  writable: boolean;
  /** Paths of the notes in the workspace, once known, to say when a linked note has gone. */
  notes: string[] | null;
  project?: Project;
  issue?: Issue;
  onToggle: () => void;
  onEdit: (event: EventView) => void;
}

export function EventEntry({ event, timeZone, open, current, writable, notes, project, issue, onToggle, onEdit }: EventEntryProps) {
  const time = eventClock(event, timeZone);
  const own = "dateTime" in event.start ? `${localTimeOf(event.start.dateTime, event.start.timeZone)} in ${event.start.timeZone}` : undefined;
  const missing = event.notePath && notes ? !notes.includes(event.notePath) : false;
  return (
    <div className={`cal-entry${current ? " current" : ""}`} data-category={event.category} data-testid={`event-${event.id}`}>
      {/* A Lagoon dot, then the time and the title (DESIGN.md, "Calendar Entries"). */}
      <button type="button" className="cal-item cal-event" aria-expanded={open} aria-current={current ? "true" : undefined}
        data-event-id={event.id} title={event.title} onClick={onToggle}>
        <span className="event-dot" aria-hidden="true" />
        <span className="cal-label">
          {time ? <><span className="cal-time" title={own}>{time}</span> </> : null}
          <span className="cal-event-title">{event.title}</span>
        </span>
        {event.category ? <span className="sr-only">, {eventCategoryLabel[event.category]}</span> : null}
      </button>
      {open ? (
        <div className="cal-popover event-details">
          <p className="event-details-title"><span className="event-dot" aria-hidden="true" />{event.title}</p>
          <p className="event-details-when">{describeWhen(event, timeZone)}</p>
          {event.category ? <p className="muted">{eventCategoryLabel[event.category]}</p> : null}
          {event.repeatCount ? <p className="muted">Repeats weekly · {event.repeatCount} occurrences</p> : null}
          {event.location ? <p>{event.location}</p> : null}
          {event.description ? <p className="event-description">{event.description}</p> : null}
          {project ? <Link className="link" to={`/projects/${project.key}`}>Open {project.name}</Link>
            : event.projectId ? <p className="muted">Linked project unavailable</p> : null}
          {issue ? <Link className="link" to={`/issues/${issue.key}?id=${issue.id}`}>Open {issue.key}</Link>
            : event.issueId ? <p className="muted">Linked issue unavailable</p> : null}
          {event.reminder === false ? <p className="muted">No reminder.</p> : null}
          {event.notePath ? (missing
            ? <p className="muted">The linked note, <code>{event.notePath}</code>, is not in this workspace.</p>
            : <Link className="link" to={notePathParam(event.notePath)}>Open {noteName(event.notePath)}</Link>) : null}
          <div className="row">
            <button type="button" className="btn" onClick={() => onEdit(event)} disabled={!writable}>{event.repeatCount ? "Edit series" : "Edit event"}</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
