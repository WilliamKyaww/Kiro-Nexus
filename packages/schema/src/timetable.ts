// The personal weekly timetable (nexus-refresh, DEC-049): `.nexus/timetable.json` in the
// workspace. Classes and personal blocks repeat every week on a weekday, between optional dates.
// Each entry has an owner, so a team's workspace can hold everyone's week.
import { z } from "zod";
import { weekdayOf } from "./time";

const ulid = "[0-9A-HJKMNP-TV-Z]{26}";
export const TimetableEntryId = z.string().regex(new RegExp(`^tte_${ulid}$`), "Expected a tte_ ID");
export const TimetableModuleId = z.string().regex(new RegExp(`^mod_${ulid}$`), "Expected a mod_ ID");

export const CLASS_KINDS = ["lecture", "lab", "seminar", "tutorial", "workshop", "drop_in"] as const;
export const TIMETABLE_KINDS = [...CLASS_KINDS, "extracurricular", "social", "wellbeing", "life_admin", "work", "other"] as const;
export const TimetableKind = z.enum(TIMETABLE_KINDS);
export type TimetableKind = z.infer<typeof TimetableKind>;

/** The chips the page filters by: one for all classes, one per kind of personal block. */
export const TIMETABLE_CATEGORIES = ["classes", "extracurricular", "social", "wellbeing", "life_admin", "work", "other"] as const;
export type TimetableCategory = (typeof TIMETABLE_CATEGORIES)[number];
export const categoryOf = (kind: TimetableKind): TimetableCategory => ((CLASS_KINDS as readonly string[]).includes(kind) ? "classes" : (kind as TimetableCategory));
export const isClass = (kind: TimetableKind) => categoryOf(kind) === "classes";

/** Data hues (DEC-047): they name modules and blocks, never actions. */
export const HUES = ["iris", "sky", "teal", "green", "gold", "rose", "violet", "slate"] as const;
export const Hue = z.enum(HUES);
export type Hue = z.infer<typeof Hue>;

const Clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Expected HH:MM");
const LocalDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD");
const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
export const clockMinutes = minutes;

export const TimetableModule = z.strictObject({
  id: TimetableModuleId,
  code: z.string().trim().min(1).max(16),
  name: z.string().trim().min(1).max(80),
  hue: Hue,
});
export type TimetableModule = z.infer<typeof TimetableModule>;

const entryFields = {
  title: z.string().trim().min(1).max(120),
  kind: TimetableKind,
  moduleId: TimetableModuleId.nullable(),
  /** "me" for the workspace's own user, or a person's name as on issues. */
  owner: z.string().trim().min(1).max(60),
  /** 1 = Monday … 7 = Sunday. */
  weekday: z.number().int().min(1).max(7),
  start: Clock,
  end: Clock,
  location: z.string().trim().max(120).nullable(),
  notes: z.string().max(1000).nullable(),
  /** The first and last dates the entry applies to (a term), or null for every week. */
  from: LocalDate.nullable(),
  until: LocalDate.nullable(),
  /** Overrides the module's hue, or colours a personal block. */
  hue: Hue.nullable(),
};

export const TimetableEntry = z.strictObject({
  id: TimetableEntryId,
  ...entryFields,
  revision: z.number().int().min(0),
  createdAt: z.string(),
  updatedAt: z.string(),
}).refine((e) => minutes(e.end) > minutes(e.start), { message: "The end must be after the start", path: ["end"] });
export type TimetableEntry = z.infer<typeof TimetableEntry>;

export const appliesOn = (entry: Pick<TimetableEntry, "weekday" | "from" | "until">, date: string) =>
  entry.weekday === weekdayOf(date) && (!entry.from || entry.from <= date) && (!entry.until || entry.until >= date);

export const TimetableFile = z.strictObject({
  schemaVersion: z.literal(1),
  modules: z.array(TimetableModule).max(200),
  entries: z.array(TimetableEntry).max(2000),
});
export type TimetableFile = z.infer<typeof TimetableFile>;

export const CreateTimetableEntry = z.strictObject({
  title: entryFields.title, kind: entryFields.kind, moduleId: entryFields.moduleId.default(null), owner: entryFields.owner.default("me"),
  weekday: entryFields.weekday, start: Clock, end: Clock, location: entryFields.location.default(null), notes: entryFields.notes.default(null),
  from: entryFields.from.default(null), until: entryFields.until.default(null), hue: entryFields.hue.default(null),
}).refine((e) => minutes(e.end) > minutes(e.start), { message: "The end must be after the start", path: ["end"] });
export type CreateTimetableEntry = z.infer<typeof CreateTimetableEntry>;

export const UpdateTimetableEntry = z.strictObject({
  baseRevision: z.number().int().min(0),
  patch: z.strictObject({
    title: entryFields.title.optional(), kind: entryFields.kind.optional(), moduleId: entryFields.moduleId.optional(), owner: entryFields.owner.optional(),
    weekday: entryFields.weekday.optional(), start: Clock.optional(), end: Clock.optional(), location: entryFields.location.optional(),
    notes: entryFields.notes.optional(), from: entryFields.from.optional(), until: entryFields.until.optional(), hue: entryFields.hue.optional(),
  }),
});
export type UpdateTimetableEntry = z.infer<typeof UpdateTimetableEntry>;

export const CreateTimetableModule = z.strictObject({ code: TimetableModule.shape.code, name: TimetableModule.shape.name, hue: Hue });
export const UpdateTimetableModule = z.strictObject({ code: TimetableModule.shape.code.optional(), name: TimetableModule.shape.name.optional(), hue: Hue.optional() });

export interface TimetableView {
  modules: TimetableModule[];
  entries: TimetableEntry[];
  /** Set when the file could not be read in full: nothing is written until it is fixed. */
  problem: string | null;
}
