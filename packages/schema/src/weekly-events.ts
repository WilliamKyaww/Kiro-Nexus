import { z } from "zod";
import type { EventTime } from "./calendar";
import { localDateOf, localTimeOf, zonedTimeToUtcChecked } from "./time";

export const WeeklyCount = z.number().int().min(2).max(52);
export const seriesEventId = (id: string): string => id.split(".", 1)[0]!;

export function shiftEventDate(date: string, days: number): string {
  const shifted = new Date(`${date}T00:00:00.000Z`);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted.toISOString().split("T", 1)[0]!;
}

function shiftTime(value: EventTime, weeks: number): EventTime {
  if ("date" in value) return { date: shiftEventDate(value.date, 7 * weeks) };
  const zone = value.timeZone;
  const date = shiftEventDate(localDateOf(value.dateTime, zone), 7 * weeks);
  const time = localTimeOf(value.dateTime, zone);
  const shifted = zonedTimeToUtcChecked(date, time, zone).instant;
  const original = new Date(value.dateTime);
  shifted.setUTCSeconds(original.getUTCSeconds(), original.getUTCMilliseconds());
  return { dateTime: shifted.toISOString(), timeZone: zone };
}

/** Keep each scheduled wall time in its own zone even when the UTC offset changes. */
export function weeklyEventInstances<T extends { id: string; start: EventTime; end?: EventTime | null; repeatCount?: number }>(event: T): T[] {
  if (!event.repeatCount) return [event];
  const instances: T[] = [event];
  for (let week = 1; week < event.repeatCount; week++) {
    const start = shiftTime(event.start, week);
    let end = event.end ? shiftTime(event.end, week) : event.end;
    // If the spring gap moves the start past the wall-clock end, preserve the original elapsed duration.
    if (end && "dateTime" in end && "dateTime" in start && Date.parse(end.dateTime) <= Date.parse(start.dateTime)
      && event.end && "dateTime" in event.end && "dateTime" in event.start) {
      const duration = Date.parse(event.end.dateTime) - Date.parse(event.start.dateTime);
      end = { ...end, dateTime: new Date(Date.parse(start.dateTime) + duration).toISOString() };
    }
    const valid = (time: EventTime) => "date" in time ? /^\d{4}-/.test(time.date) : /^\d{4}-/.test(time.dateTime);
    if (!valid(start) || (end && !valid(end))) break;
    instances.push({ ...event, id: `${event.id}.${week}`, start, end });
  }
  return instances;
}
