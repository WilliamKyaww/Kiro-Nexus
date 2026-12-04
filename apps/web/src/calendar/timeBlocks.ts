import { localDateOf, localTimeOf, type EventView } from "@nexus/schema";

export const clockMinutes = (time: string): number => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export const minuteClock = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

interface Block { event: EventView; start: number; end: number; lane: number; lanes: number }

/** Minutes snapped to the nearest quarter hour, or to another step (Settings' interval, DEC-143). */
export const snapQuarter = (minutes: number, step = 15): number => Math.round(minutes / step) * step;

/**
 * Where a dragged block lands (nexus-refresh D4): a move keeps its length and stays within
 * [from, to); a resize moves only the end, at least 15 minutes (or one step, if shorter) after
 * the start. Minutes are from midnight; `delta` is the pointer's travel in minutes.
 */
export function draggedSpan(mode: "move" | "resize", span: { start: number; end: number }, delta: number, from = 0, to = 1440, step = 15): { start: number; end: number } {
  if (mode === "resize") return { start: span.start, end: Math.min(to, Math.max(span.start + Math.min(15, step), snapQuarter(span.end + delta, step))) };
  const length = span.end - span.start;
  const start = Math.max(from, Math.min(to - length, snapQuarter(span.start + delta, step)));
  return { start, end: start + length };
}

/** Clip ongoing events to a day, then assign the minimum number of lanes in each overlap group. */
export function timedBlocks(events: EventView[], day: string, zone: string): Block[] {
  const intervals = events.flatMap((event) => {
    if (!("dateTime" in event.start)) return [];
    const startDay = localDateOf(event.start.dateTime, zone);
    const endTime = event.end && "dateTime" in event.end ? event.end.dateTime : null;
    const endDay = endTime ? localDateOf(endTime, zone) : startDay;
    if (day < startDay || day > endDay) return [];
    const start = day === startDay ? clockMinutes(localTimeOf(event.start.dateTime, zone)) : 0;
    const end = day < endDay ? 1440 : endTime ? clockMinutes(localTimeOf(endTime, zone)) : start + 20;
    if (day !== startDay && end === 0) return [];
    // Repeated wall times on the autumn clock change can otherwise give an inverted block.
    return [{ event, start, end: Math.min(1440, Math.max(start + 15, end)), lane: 0, lanes: 1 }];
  }).sort((a, b) => a.start - b.start || b.end - a.end || a.event.id.localeCompare(b.event.id));
  let groupStart = 0;
  let groupEnd = 0;
  let ends: number[] = [];
  for (const [index, block] of intervals.entries()) {
    if (block.start >= groupEnd) {
      for (const previous of intervals.slice(groupStart, index)) previous.lanes = ends.length;
      groupStart = index;
      groupEnd = 0;
      ends = [];
    }
    groupEnd = Math.max(block.end, groupEnd);
    const free = ends.findIndex((end) => end <= block.start);
    block.lane = free === -1 ? ends.length : free;
    ends[block.lane] = block.end;
  }
  for (const block of intervals.slice(groupStart)) block.lanes = ends.length;
  return intervals;
}
