// The profile's preferences for dates, times and the planning pages (Will, 4 December 2026,
// DEC-143): Settings' Date and time, Projects, Calendar and Timetable. Like Appearance they belong
// to the person on this computer, so every workspace shows them the same way. Workspace data that
// a timetable needs (term dates, block types) lives in the workspace instead (timetable.ts).
import { z } from "zod";

export const WEEK_STARTS = ["monday", "sunday", "saturday"] as const;
export type WeekStart = (typeof WEEK_STARTS)[number];
export const CLOCK_FORMATS = ["24h", "12h"] as const;
export type ClockFormat = (typeof CLOCK_FORMATS)[number];
/** Grid lines and drag snapping, in minutes. */
export const TIME_INTERVALS = [5, 10, 15, 30, 60] as const;
export const CALENDAR_VIEWS = ["month", "week", "day", "agenda"] as const;
export const BOARD_VIEWS = ["board", "backlog"] as const;
export const COLOUR_BY = ["module", "type"] as const;

const Priority = z.enum(["low", "medium", "high", "urgent"]);
const Hour = z.number().int().min(0).max(24);
const Interval = z.union([z.literal(5), z.literal(10), z.literal(15), z.literal(30), z.literal(60)]);
/** A default length in minutes; 0 for a calendar event means "no end", as before DEC-143. */
const Length = z.number().int().min(0).max(480).multipleOf(5);

const ProjectsPrefs = z.strictObject({ defaultPriority: Priority, defaultView: z.enum(BOARD_VIEWS) });
const CalendarPrefs = z.strictObject({
  defaultView: z.enum(CALENDAR_VIEWS), dayStart: Hour, dayEnd: Hour, interval: Interval, eventLength: Length,
});
const TimetablePrefs = z.strictObject({
  dayStart: Hour, dayEnd: Hour, interval: Interval, blockLength: Length.refine((n) => n >= 15, "At least 15 minutes"),
  weekends: z.boolean(), colourBy: z.enum(COLOUR_BY),
});

const hoursInOrder = (p: { dayStart: number; dayEnd: number }) => p.dayEnd > p.dayStart;

export const Preferences = z.strictObject({
  schemaVersion: z.literal(1),
  weekStart: z.enum(WEEK_STARTS),
  clock: z.enum(CLOCK_FORMATS),
  projects: ProjectsPrefs,
  calendar: CalendarPrefs.refine(hoursInOrder, { message: "The last hour must come after the first", path: ["dayEnd"] }),
  timetable: TimetablePrefs.refine(hoursInOrder, { message: "The last hour must come after the first", path: ["dayEnd"] }),
});
export type Preferences = z.infer<typeof Preferences>;

export const DEFAULT_PREFERENCES: Preferences = {
  schemaVersion: 1,
  weekStart: "monday",
  clock: "24h",
  projects: { defaultPriority: "medium", defaultView: "board" },
  calendar: { defaultView: "month", dayStart: 8, dayEnd: 18, interval: 15, eventLength: 60 },
  timetable: { dayStart: 7, dayEnd: 22, interval: 15, blockLength: 60, weekends: true, colourBy: "module" },
};

/** `PATCH /api/v1/preferences`: only the fields the user changed. */
export const PreferencesPatch = z.strictObject({
  weekStart: z.enum(WEEK_STARTS).optional(),
  clock: z.enum(CLOCK_FORMATS).optional(),
  projects: ProjectsPrefs.partial().optional(),
  calendar: CalendarPrefs.partial().optional(),
  timetable: TimetablePrefs.partial().optional(),
});
export type PreferencesPatch = z.infer<typeof PreferencesPatch>;

type Sections = "projects" | "calendar" | "timetable";

/** The defaults with a patch on top, section by section. Not checked: parse the result. */
export function mergePreferences(base: Preferences, patch: PreferencesPatch): unknown {
  const section = <K extends Sections>(k: K) => ({ ...base[k], ...(patch[k] ?? {}) });
  return {
    schemaVersion: 1, weekStart: patch.weekStart ?? base.weekStart, clock: patch.clock ?? base.clock,
    projects: section("projects"), calendar: section("calendar"), timetable: section("timetable"),
  };
}

/**
 * The stored file read tolerantly: each field that a newer or hand-edited file got wrong falls back
 * to its default, so one bad value never resets the rest.
 */
export function preferencesFromText(text: string, defaults: Preferences = DEFAULT_PREFERENCES): Preferences {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return structuredClone(defaults); }
  if (!raw || typeof raw !== "object") return structuredClone(defaults);
  const r = raw as Record<string, unknown>;
  const pick = <T>(schema: z.ZodType<T>, value: unknown, fallback: T): T => { const p = schema.safeParse(value); return p.success ? p.data : fallback; };
  const section = <K extends Sections>(k: K, shape: { shape: Record<string, z.ZodType> }): Preferences[K] => {
    const given = (r[k] && typeof r[k] === "object" ? r[k] : {}) as Record<string, unknown>;
    const out = { ...defaults[k] } as Record<string, unknown>;
    for (const [field, schema] of Object.entries(shape.shape)) out[field] = pick(schema as z.ZodType, given[field], out[field]);
    return out as Preferences[K];
  };
  const merged = {
    schemaVersion: 1 as const,
    weekStart: pick(z.enum(WEEK_STARTS), r.weekStart, defaults.weekStart),
    clock: pick(z.enum(CLOCK_FORMATS), r.clock, defaults.clock),
    projects: section("projects", ProjectsPrefs),
    calendar: section("calendar", CalendarPrefs),
    timetable: section("timetable", TimetablePrefs),
  };
  // Hours out of order fall back together.
  if (!hoursInOrder(merged.calendar)) { merged.calendar.dayStart = defaults.calendar.dayStart; merged.calendar.dayEnd = defaults.calendar.dayEnd; }
  if (!hoursInOrder(merged.timetable)) { merged.timetable.dayStart = defaults.timetable.dayStart; merged.timetable.dayEnd = defaults.timetable.dayEnd; }
  return merged;
}

/** The first weekday's number, 1 = Monday … 7 = Sunday, as timetable entries count them. */
export const weekStartDay = (start: WeekStart): number => (start === "monday" ? 1 : start === "sunday" ? 7 : 6);

/** The seven weekdays (1 = Monday … 7 = Sunday) in the order a week shows them. */
export function weekdayOrder(start: WeekStart): number[] {
  const first = weekStartDay(start);
  return Array.from({ length: 7 }, (_, i) => ((first - 1 + i) % 7) + 1);
}
