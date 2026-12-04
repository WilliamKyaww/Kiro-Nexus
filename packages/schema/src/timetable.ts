// The personal weekly timetable (nexus-refresh, DEC-049): `.nexus/timetable.json` in the
// workspace. Classes and personal blocks repeat every week on a weekday, between optional dates.
// Each entry has an owner, so a team's workspace can hold everyone's week.
//
// Since DEC-144 the file may also hold the workspace's term dates, which number its teaching
// weeks, its own block types, and new names and colours for the built-in kinds. All three are
// optional and left out while empty, so a file that uses none of them reads as it always did.
import { z } from "zod";
import { addDays, weekdayOf } from "./time";

const ulid = "[0-9A-HJKMNP-TV-Z]{26}";
export const TimetableEntryId = z.string().regex(new RegExp(`^tte_${ulid}$`), "Expected a tte_ ID");
export const TimetableModuleId = z.string().regex(new RegExp(`^mod_${ulid}$`), "Expected a mod_ ID");
export const TimetableTypeId = z.string().regex(new RegExp(`^typ_${ulid}$`), "Expected a typ_ ID");
export const TimetableTermId = z.string().regex(new RegExp(`^trm_${ulid}$`), "Expected a trm_ ID");

export const CLASS_KINDS = ["lecture", "lab", "seminar", "tutorial", "workshop", "drop_in"] as const;
export const TIMETABLE_KINDS = [...CLASS_KINDS, "extracurricular", "social", "wellbeing", "life_admin", "work", "other"] as const;
export const TimetableKind = z.enum(TIMETABLE_KINDS);
export type TimetableKind = z.infer<typeof TimetableKind>;

/** The chips the page filters by: one for all classes, one per kind of personal block. */
export const TIMETABLE_CATEGORIES = ["classes", "extracurricular", "social", "wellbeing", "life_admin", "work", "other"] as const;
export const TimetableCategory = z.enum(TIMETABLE_CATEGORIES);
export type TimetableCategory = (typeof TIMETABLE_CATEGORIES)[number];
export const categoryOf = (kind: TimetableKind): TimetableCategory => ((CLASS_KINDS as readonly string[]).includes(kind) ? "classes" : (kind as TimetableCategory));
export const isClass = (kind: TimetableKind) => categoryOf(kind) === "classes";
/**
 * The built-in kind an entry of a block type in this category is stored as, so its category,
 * and what an older Nexus or an agent reads, stay right without knowing the type (DEC-144).
 */
export const kindForCategory = (category: TimetableCategory): TimetableKind => (category === "classes" ? "lecture" : category);

export const KIND_LABELS: Record<TimetableKind, string> = {
  lecture: "Lecture", lab: "Lab", seminar: "Seminar", tutorial: "Tutorial", workshop: "Workshop", drop_in: "Drop-in",
  extracurricular: "Extracurricular", social: "Social", wellbeing: "Wellbeing", life_admin: "Life admin", work: "Work", other: "Other",
};
export const CATEGORY_LABELS: Record<TimetableCategory, string> = {
  classes: "Classes", extracurricular: "Extracurricular", social: "Social", wellbeing: "Wellbeing", life_admin: "Life admin", work: "Work", other: "Other",
};

/** Data hues (DEC-047): they name modules and blocks, never actions. */
export const HUES = ["iris", "sky", "teal", "green", "gold", "rose", "violet", "slate"] as const;
export const Hue = z.enum(HUES);
export type Hue = z.infer<typeof Hue>;
/** Each built-in kind's colour until the workspace gives it another (DEC-144). */
export const KIND_HUES: Record<TimetableKind, Hue> = {
  lecture: "iris", lab: "sky", seminar: "violet", tutorial: "teal", workshop: "rose", drop_in: "green",
  extracurricular: "gold", social: "rose", wellbeing: "green", life_admin: "slate", work: "iris", other: "slate",
};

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

const TypeLabel = z.string().trim().min(1, "Give the type a name").max(40, "Use at most 40 characters");

/** A block type of the workspace's own, such as Exam or Revision (DEC-144). */
export const TimetableType = z.strictObject({
  id: TimetableTypeId,
  label: TypeLabel,
  hue: Hue,
  category: TimetableCategory,
});
export type TimetableType = z.infer<typeof TimetableType>;

/** A built-in kind renamed or recoloured; an absent field keeps the built-in value. */
export const KindStyle = z.strictObject({ label: TypeLabel.optional(), hue: Hue.optional() });
export type KindStyle = z.infer<typeof KindStyle>;

/**
 * A term: week 1 starts on `start`, and each seven days after is the next teaching week. Weeks in
 * the break are not counted, so the first week back continues the numbering (as Temporal's).
 */
export const TimetableTerm = z.strictObject({
  id: TimetableTermId,
  name: z.string().trim().min(1, "Give the term a name").max(60),
  start: LocalDate,
  end: LocalDate.nullable(),
  breakStart: LocalDate.nullable(),
  breakEnd: LocalDate.nullable(),
}).superRefine((t, ctx) => {
  if (t.end && t.end < t.start) ctx.addIssue({ code: "custom", path: ["end"], message: "The last day comes before week 1" });
  if (!!t.breakStart !== !!t.breakEnd) ctx.addIssue({ code: "custom", path: [t.breakStart ? "breakEnd" : "breakStart"], message: "Give the break both a start and an end" });
  if (t.breakStart && t.breakEnd) {
    if (t.breakEnd < t.breakStart) ctx.addIssue({ code: "custom", path: ["breakEnd"], message: "The break ends before it starts" });
    if (t.breakStart <= t.start) ctx.addIssue({ code: "custom", path: ["breakStart"], message: "The break starts after week 1 begins" });
    if (t.end && t.breakEnd >= t.end) ctx.addIssue({ code: "custom", path: ["breakEnd"], message: "The break ends before the term's last day" });
  }
});
export type TimetableTerm = z.infer<typeof TimetableTerm>;

/** Teaching weeks an entry runs in, such as 1–6, 8–11 and 13: distinct, in order. */
export const TeachingWeeks = z.array(z.number().int().min(1).max(60)).min(1).max(60)
  .refine((w) => w.every((n, i) => i === 0 || n > w[i - 1]!), "List each week once, in order");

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
/** Since DEC-144, absent unless set: the workspace's own type, and the teaching weeks it runs in. */
const laterFields = {
  typeId: TimetableTypeId.nullable().optional(),
  weeks: TeachingWeeks.nullable().optional(),
};

export const TimetableEntry = z.strictObject({
  id: TimetableEntryId,
  ...entryFields,
  ...laterFields,
  revision: z.number().int().min(0),
  createdAt: z.string(),
  updatedAt: z.string(),
}).refine((e) => minutes(e.end) > minutes(e.start), { message: "The end must be after the start", path: ["end"] });
export type TimetableEntry = z.infer<typeof TimetableEntry>;

const dayNumber = (date: string) => Date.parse(`${date}T12:00:00Z`) / 86_400_000;

/** Which teaching week a date is in: the term that covers it, and its week, or null in the break. */
export interface TeachingWeek { term: TimetableTerm; week: number | null }

export function teachingWeek(date: string, terms: readonly TimetableTerm[]): TeachingWeek | null {
  const term = terms.filter((t) => t.start <= date && (!t.end || date <= t.end)).sort((a, b) => b.start.localeCompare(a.start))[0];
  if (!term) return null;
  if (term.breakStart && term.breakEnd && date >= term.breakStart && date <= term.breakEnd) return { term, week: null };
  let days = dayNumber(date) - dayNumber(term.start);
  if (term.breakStart && term.breakEnd && date > term.breakEnd) days -= dayNumber(term.breakEnd) - dayNumber(term.breakStart) + 1;
  return { term, week: Math.floor(days / 7) + 1 };
}

/** The first day of a teaching week in a term, for the Settings page's "this is Week 10". */
export function weekStartsOn(term: TimetableTerm, week: number): string {
  const days = (week - 1) * 7;
  const plain = addDays(term.start, days);
  if (!term.breakStart || !term.breakEnd || plain < term.breakStart) return plain;
  return addDays(plain, dayNumber(term.breakEnd) - dayNumber(term.breakStart) + 1);
}

/**
 * Whether an entry is on the timetable on a date: its weekday, within its dates, and, when it runs
 * in some teaching weeks only, in one of them. Without `terms` the weeks are not checked.
 */
export const appliesOn = (entry: Pick<TimetableEntry, "weekday" | "from" | "until" | "weeks">, date: string, terms?: readonly TimetableTerm[]) => {
  if (entry.weekday !== weekdayOf(date) || (entry.from && entry.from > date) || (entry.until && entry.until < date)) return false;
  if (!terms || !entry.weeks?.length) return true;
  const week = teachingWeek(date, terms)?.week;
  return week !== null && week !== undefined && entry.weeks.includes(week);
};

/** "1-6, 8-11, 13" (or with en dashes) as weeks, or a sentence saying what is wrong. */
export function parseWeeks(text: string): { weeks: number[] | null; error: string | null } {
  const trimmed = text.trim();
  if (!trimmed) return { weeks: null, error: null };
  const out = new Set<number>();
  for (const part of trimmed.split(/[,;]+/).map((p) => p.trim()).filter(Boolean)) {
    const m = /^(\d{1,2})(?:\s*[-–—]\s*(\d{1,2}))?$/.exec(part);
    if (!m) return { weeks: null, error: `“${part}” is not a week or a range of weeks, such as 1-6.` };
    const from = Number(m[1]), to = Number(m[2] ?? m[1]);
    if (from < 1 || to > 60 || to < from) return { weeks: null, error: `“${part}” is not a range of weeks between 1 and 60.` };
    for (let n = from; n <= to; n++) out.add(n);
  }
  return { weeks: [...out].sort((a, b) => a - b), error: null };
}

/** Weeks as short ranges: [1,2,3,5] → "1–3, 5". */
export function formatWeeks(weeks: readonly number[]): string {
  const parts: string[] = [];
  for (let i = 0; i < weeks.length; i++) {
    const from = weeks[i]!;
    while (i + 1 < weeks.length && weeks[i + 1] === weeks[i]! + 1) i++;
    parts.push(from === weeks[i] ? String(from) : `${from}–${weeks[i]}`);
  }
  return parts.join(", ");
}

export const TimetableFile = z.strictObject({
  schemaVersion: z.literal(1),
  modules: z.array(TimetableModule).max(200),
  entries: z.array(TimetableEntry).max(2000),
  types: z.array(TimetableType).max(60).optional(),
  kinds: z.partialRecord(TimetableKind, KindStyle).optional(),
  terms: z.array(TimetableTerm).max(20).optional(),
});
export type TimetableFile = z.infer<typeof TimetableFile>;

/** The parts of a timetable that say what a block is called and how it is coloured. */
export interface TimetableLook {
  types?: readonly TimetableType[];
  kinds?: Partial<Record<TimetableKind, KindStyle>>;
}

/** What a block is called: its own type, else its kind's name in this workspace. */
export function blockLabel(entry: Pick<TimetableEntry, "kind" | "typeId">, look: TimetableLook): string {
  const type = entry.typeId ? look.types?.find((t) => t.id === entry.typeId) : undefined;
  return type?.label ?? look.kinds?.[entry.kind]?.label ?? KIND_LABELS[entry.kind];
}

/** The colour of a block's type: its own type's, else its kind's in this workspace. */
export function typeHue(entry: Pick<TimetableEntry, "kind" | "typeId">, look: TimetableLook): Hue {
  const type = entry.typeId ? look.types?.find((t) => t.id === entry.typeId) : undefined;
  return type?.hue ?? look.kinds?.[entry.kind]?.hue ?? KIND_HUES[entry.kind];
}

/**
 * A block's colour: its own, then its module's or its type's, as Settings' "Colour blocks by"
 * says (DEC-144), then the other.
 */
export function blockHue(entry: Pick<TimetableEntry, "kind" | "typeId" | "hue">, module: Pick<TimetableModule, "hue"> | null | undefined, look: TimetableLook, colourBy: "module" | "type" = "module"): Hue {
  if (entry.hue) return entry.hue;
  if (colourBy === "type") return typeHue(entry, look);
  return module?.hue ?? typeHue(entry, look);
}

export const CreateTimetableEntry = z.strictObject({
  title: entryFields.title, kind: entryFields.kind, moduleId: entryFields.moduleId.default(null), owner: entryFields.owner.default("me"),
  weekday: entryFields.weekday, start: Clock, end: Clock, location: entryFields.location.default(null), notes: entryFields.notes.default(null),
  from: entryFields.from.default(null), until: entryFields.until.default(null), hue: entryFields.hue.default(null),
  ...laterFields,
}).refine((e) => minutes(e.end) > minutes(e.start), { message: "The end must be after the start", path: ["end"] });
export type CreateTimetableEntry = z.infer<typeof CreateTimetableEntry>;

export const UpdateTimetableEntry = z.strictObject({
  baseRevision: z.number().int().min(0),
  patch: z.strictObject({
    title: entryFields.title.optional(), kind: entryFields.kind.optional(), moduleId: entryFields.moduleId.optional(), owner: entryFields.owner.optional(),
    weekday: entryFields.weekday.optional(), start: Clock.optional(), end: Clock.optional(), location: entryFields.location.optional(),
    notes: entryFields.notes.optional(), from: entryFields.from.optional(), until: entryFields.until.optional(), hue: entryFields.hue.optional(),
    ...laterFields,
  }),
});
export type UpdateTimetableEntry = z.infer<typeof UpdateTimetableEntry>;

export const CreateTimetableModule = z.strictObject({ code: TimetableModule.shape.code, name: TimetableModule.shape.name, hue: Hue });
export const UpdateTimetableModule = z.strictObject({ code: TimetableModule.shape.code.optional(), name: TimetableModule.shape.name.optional(), hue: Hue.optional() });

export const CreateTimetableType = z.strictObject({ label: TypeLabel, hue: Hue, category: TimetableCategory });
export const UpdateTimetableType = z.strictObject({ label: TypeLabel.optional(), hue: Hue.optional(), category: TimetableCategory.optional() });
/** A built-in kind's name or colour; null puts the built-in one back. */
export const UpdateKindStyle = z.strictObject({ label: TypeLabel.nullable().optional(), hue: Hue.nullable().optional() });
const termFields = { name: z.string().trim().min(1, "Give the term a name").max(60), start: LocalDate, end: LocalDate.nullable(), breakStart: LocalDate.nullable(), breakEnd: LocalDate.nullable() };
export const CreateTimetableTerm = z.strictObject(termFields);
export const UpdateTimetableTerm = z.strictObject({
  name: termFields.name.optional(), start: LocalDate.optional(), end: LocalDate.nullable().optional(),
  breakStart: LocalDate.nullable().optional(), breakEnd: LocalDate.nullable().optional(),
});

export interface TimetableView {
  modules: TimetableModule[];
  entries: TimetableEntry[];
  types: TimetableType[];
  kinds: Partial<Record<TimetableKind, KindStyle>>;
  terms: TimetableTerm[];
  /** Set when the file could not be read in full: nothing is written until it is fixed. */
  problem: string | null;
}
