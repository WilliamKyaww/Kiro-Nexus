import { addDays, localDateOf, weekdayOf, zonedTimeToUtcChecked, type JobOccurrence, type JobTiming } from "@nexus/schema";

function occurrence(date: string, job: JobTiming): JobOccurrence {
  const { instant, adjustedTo } = zonedTimeToUtcChecked(date, job.time, job.timeZone);
  return { instant: instant.toISOString(), date, time: job.time, timeZone: job.timeZone, adjustedTo };
}

export function nextOccurrences(job: JobTiming, after: Date, count = 3): JobOccurrence[] {
  const rule = job.recurrence;
  const lower = after.toISOString();
  if (rule.type === "once") {
    const next = occurrence(rule.date, job);
    return next.instant > lower ? [next] : [];
  }
  const local = localDateOf(after, job.timeZone);
  const step = rule.type === "weekly" ? 7 : 1;
  const first = rule.type === "weekly" ? (rule.weekday - weekdayOf(local) + 7) % 7 : 0;
  const out: JobOccurrence[] = [];
  for (let offset = first; out.length < count; offset += step) {
    const next = occurrence(addDays(local, offset), job);
    if (next.instant > lower) out.push(next);
  }
  return out;
}
