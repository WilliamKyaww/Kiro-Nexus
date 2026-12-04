import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { localTimeOf, type EventView } from "@nexus/schema";
import { Icon } from "../components/Icon";
import { dayTitle } from "./month";
import { clockMinutes, draggedSpan, minuteClock, timedBlocks } from "./timeBlocks";
import { clockText, usePreferences } from "../prefs/preferences";

/** A drag in progress (nexus-refresh D4): move the whole block, or resize it by its bottom edge. */
interface Drag {
  event: EventView;
  mode: "move" | "resize";
  date: string;
  span: { start: number; end: number };
  x: number;
  y: number;
  /** Minutes per pixel in the day column. */
  scale: number;
  moved: boolean;
}

export function Timetable({ dates, selected, today, now, zone, events, onSelectDate, onNew, dayEntries, eventEntry, canDrag, onReschedule }: {
  dates: string[];
  selected: string;
  today: string;
  now: Date;
  zone: string;
  events: EventView[];
  onSelectDate: (date: string) => void;
  onNew: ((date: string, start: string) => void) | null;
  dayEntries: (date: string) => ReactNode;
  eventEntry: (event: EventView, date: string) => ReactNode;
  /** Whether a block may be dragged; without it nothing is. */
  canDrag?: (event: EventView) => boolean;
  /** A dropped block: its new day and its start and end in minutes from midnight. */
  onReschedule?: (event: EventView, date: string, start: number, end: number, mode: Drag["mode"]) => void;
}) {
  const [fullDay, setFullDay] = useState(false);
  // Settings' Calendar: the hours shown (08:00 to 18:00 unless changed) and the drag step (DEC-143).
  const prefs = usePreferences().calendar;
  const days = dates.map((date) => ({ date, blocks: timedBlocks(events, date, zone) }));
  let first = fullDay ? 0 : prefs.dayStart;
  let last = fullDay ? 24 : prefs.dayEnd;
  for (const day of days) for (const { start, end } of day.blocks) {
    first = Math.min(first, Math.floor(start / 60));
    last = Math.max(last, Math.ceil(end / 60));
  }
  const hours = Array.from({ length: last - first }, (_, index) => first + index);
  const offset = (minute: number) => `${(minute - first * 60) / (hours.length * 60) * 100}%`;
  const current = clockMinutes(localTimeOf(now, zone));

  const grid = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [ghost, setGhost] = useState<{ date: string; start: number; end: number } | null>(null);
  const begin = (e: ReactPointerEvent, event: EventView, date: string, span: { start: number; end: number }, mode: Drag["mode"]) => {
    if (e.button !== 0 || e.pointerType === "touch" || !canDrag?.(event) || !onReschedule) return;
    if ((e.target as Element).closest(".cal-popover")) return; // the details' links and buttons
    const column = (e.currentTarget as HTMLElement).closest<HTMLElement>("[data-timetable-date]");
    if (!column) return;
    if (mode === "resize") e.stopPropagation();
    setDrag({ event, mode, date, span, x: e.clientX, y: e.clientY, scale: (hours.length * 60) / column.getBoundingClientRect().height, moved: false });
  };
  // Window listeners, so a click without movement still reaches the event's own button.
  useEffect(() => {
    if (!drag) return;
    const land = (x: number, y: number) => {
      let date = drag.date;
      if (drag.mode === "move") {
        for (const column of grid.current?.querySelectorAll<HTMLElement>("[data-timetable-date]") ?? []) {
          const r = column.getBoundingClientRect();
          if (x >= r.left && x < r.right) date = column.dataset.timetableDate!;
        }
      }
      return { date, ...draggedSpan(drag.mode, drag.span, (y - drag.y) * drag.scale, first * 60, last * 60, prefs.interval) };
    };
    const move = (e: PointerEvent) => {
      if (!drag.moved && Math.abs(e.clientX - drag.x) < 5 && Math.abs(e.clientY - drag.y) < 5) return;
      if (!drag.moved) setDrag({ ...drag, moved: true });
      setGhost(land(e.clientX, e.clientY));
    };
    const up = (e: PointerEvent) => {
      setDrag(null);
      setGhost(null);
      if (!drag.moved) return;
      // The click that ends a drag must not also open the event's details.
      const swallow = (c: MouseEvent) => { c.stopPropagation(); c.preventDefault(); };
      window.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);
      const to = land(e.clientX, e.clientY);
      if (to.date !== drag.date || to.start !== drag.span.start || to.end !== drag.span.end) onReschedule?.(drag.event, to.date, to.start, to.end, drag.mode);
    };
    const cancel = (e: KeyboardEvent) => { if (e.key === "Escape") { setDrag(null); setGhost(null); } };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("keydown", cancel);
    return () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("keydown", cancel); };
  }, [drag, first, last, onReschedule, prefs.interval]);

  return (
    <section className={`timetable${dates.length > 1 ? " timetable-week" : ""}${drag?.moved ? " is-dragging" : ""}`} aria-label="Timetable">
      <div className="timetable-toolbar">
        {dates.length > 1 ? <div className="timetable-day-picker" role="group" aria-label="Day of week">
          {dates.map((date) => <button key={date} type="button" className="btn" aria-label={dayTitle(date)}
            aria-pressed={date === selected} onClick={() => onSelectDate(date)}>{dayTitle(date).slice(0, 3)} {Number(date.slice(-2))}</button>)}
        </div> : null}
        <button type="button" className="btn" onClick={() => setFullDay(!fullDay)}>{fullDay ? "Focus hours" : "Show full day"}</button>
      </div>
      <div className="timetable-grid" ref={grid} style={{ "--day-count": dates.length, "--hours": hours.length } as CSSProperties}>
        <div className="timetable-corner">All day<br />and due</div>
        {days.map(({ date }) => (
          <div key={date} className={`timetable-day-head${date === selected ? " selected" : ""}${date === today ? " today" : ""}`}>
            <div className="timetable-date">
              <strong>{dates.length === 1 ? dayTitle(date) : <><span aria-hidden="true">{dayTitle(date).slice(0, 3)} {Number(date.slice(-2))}</span><span className="sr-only">{dayTitle(date)}</span></>}</strong>
              {onNew ? <button type="button" className="icon-btn is-add" aria-label={`Add timed event on ${dayTitle(date)}`}
                onClick={() => onNew(date, "09:00")}><Icon name="plus" /></button> : null}
            </div>
            {dayEntries(date)}
          </div>
        ))}
        <ol className="timetable-hours" aria-hidden="true">
          {hours.map((hour) => <li key={hour}>{clockText(hour * 60)}</li>)}
        </ol>
        {days.map(({ date, blocks }, index) => (
          <div key={date} className={`timetable-day${date === selected ? " selected" : ""}${date === today ? " today" : ""}${index >= 5 ? " align-end" : ""}`}
            data-timetable-date={date} role="group" aria-label={`Timed events on ${dayTitle(date)}`}>
            {hours.map((hour) => onNew
              ? <button type="button" key={hour} className="timetable-slot" tabIndex={-1}
                  aria-label={`Add event at ${minuteClock(hour * 60)} on ${dayTitle(date)}`}
                  onClick={() => onNew(date, minuteClock(hour * 60))} />
              : <div key={hour} className="timetable-slot" />)}
            {date === today && current >= first * 60 && current < last * 60
              ? <div className="timetable-now" role="img" aria-label={`Current time ${minuteClock(current)}`} style={{ top: offset(current) }} /> : null}
            {blocks.map(({ event, start, end, lane, lanes }) => {
              const draggable = !!onReschedule && !!canDrag?.(event);
              return (
                <div key={event.id} className={`timetable-block${draggable ? " is-draggable" : ""}${drag?.moved && drag.event.id === event.id ? " is-dragged" : ""}`}
                  data-drag-event={draggable ? event.id : undefined} onPointerDown={draggable ? (e) => begin(e, event, date, { start, end }, "move") : undefined}
                  style={{ "--lane": lane, top: offset(start), blockSize: `${(end - start) / (hours.length * 60) * 100}%`, left: `${lane / lanes * 100}%`, width: `${100 / lanes}%` } as CSSProperties}>
                  {eventEntry(event, date)}
                  {draggable ? <span className="timetable-resize" aria-hidden="true" title="Drag to change the end"
                    onPointerDown={(e) => begin(e, event, date, { start, end }, "resize")} /> : null}
                </div>
              );
            })}
            {ghost?.date === date ? (
              <div className="timetable-ghost" aria-hidden="true" style={{ top: offset(ghost.start), blockSize: `${(ghost.end - ghost.start) / (hours.length * 60) * 100}%` }}>
                {clockText(ghost.start)}–{clockText(ghost.end % 1440)}
              </div>
            ) : null}
          </div>
        ))}
      </div>
    </section>
  );
}
