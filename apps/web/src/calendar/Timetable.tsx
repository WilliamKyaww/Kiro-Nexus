import { useState, type CSSProperties, type ReactNode } from "react";
import { localTimeOf, type EventView } from "@nexus/schema";
import { Icon } from "../components/Icon";
import { dayTitle } from "./month";
import { clockMinutes, minuteClock, timedBlocks } from "./timeBlocks";

export function Timetable({ dates, selected, today, now, zone, events, onSelectDate, onNew, dayEntries, eventEntry }: {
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
}) {
  const [fullDay, setFullDay] = useState(false);
  const days = dates.map((date) => ({ date, blocks: timedBlocks(events, date, zone) }));
  let first = fullDay ? 0 : 8;
  let last = fullDay ? 24 : 18;
  for (const day of days) for (const { start, end } of day.blocks) {
    first = Math.min(first, Math.floor(start / 60));
    last = Math.max(last, Math.ceil(end / 60));
  }
  const hours = Array.from({ length: last - first }, (_, index) => first + index);
  const offset = (minute: number) => `${(minute - first * 60) / (hours.length * 60) * 100}%`;
  const current = clockMinutes(localTimeOf(now, zone));
  return (
    <section className={`timetable${dates.length > 1 ? " timetable-week" : ""}`} aria-label="Timetable">
      <div className="timetable-toolbar">
        {dates.length > 1 ? <div className="timetable-day-picker" role="group" aria-label="Day of week">
          {dates.map((date) => <button key={date} type="button" className="btn" aria-label={dayTitle(date)}
            aria-pressed={date === selected} onClick={() => onSelectDate(date)}>{dayTitle(date).slice(0, 3)} {Number(date.slice(-2))}</button>)}
        </div> : null}
        <button type="button" className="btn" onClick={() => setFullDay(!fullDay)}>{fullDay ? "Focus hours" : "Show full day"}</button>
      </div>
      <div className="timetable-grid" style={{ "--day-count": dates.length, "--hours": hours.length } as CSSProperties}>
        <div className="timetable-corner">All day<br />and due</div>
        {days.map(({ date }) => (
          <div key={date} className={`timetable-day-head${date === selected ? " selected" : ""}${date === today ? " today" : ""}`}>
            <div className="timetable-date">
              <strong>{dates.length === 1 ? dayTitle(date) : <><span aria-hidden="true">{dayTitle(date).slice(0, 3)} {Number(date.slice(-2))}</span><span className="sr-only">{dayTitle(date)}</span></>}</strong>
              {onNew ? <button type="button" className="icon-btn" aria-label={`New timed event on ${dayTitle(date)}`}
                onClick={() => onNew(date, "09:00")}><Icon name="plus" /></button> : null}
            </div>
            {dayEntries(date)}
          </div>
        ))}
        <ol className="timetable-hours" aria-hidden="true">
          {hours.map((hour) => <li key={hour}>{minuteClock(hour * 60)}</li>)}
        </ol>
        {days.map(({ date, blocks }, index) => (
          <div key={date} className={`timetable-day${date === selected ? " selected" : ""}${date === today ? " today" : ""}${index >= 5 ? " align-end" : ""}`}
            data-timetable-date={date} role="group" aria-label={`Timed events on ${dayTitle(date)}`}>
            {hours.map((hour) => onNew
              ? <button type="button" key={hour} className="timetable-slot" tabIndex={-1}
                  aria-label={`New event at ${minuteClock(hour * 60)} on ${dayTitle(date)}`}
                  onClick={() => onNew(date, minuteClock(hour * 60))} />
              : <div key={hour} className="timetable-slot" />)}
            {date === today && current >= first * 60 && current < last * 60
              ? <div className="timetable-now" role="img" aria-label={`Current time ${minuteClock(current)}`} style={{ top: offset(current) }} /> : null}
            {blocks.map(({ event, start, end, lane, lanes }) => (
              <div key={event.id} className="timetable-block"
                style={{ "--lane": lane, top: offset(start), blockSize: `${(end - start) / (hours.length * 60) * 100}%`, left: `${lane / lanes * 100}%`, width: `${100 / lanes}%` } as CSSProperties}>
                {eventEntry(event, date)}
              </div>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
