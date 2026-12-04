// Shared data model and API contracts (B1). See docs/data-format.md.
import { z } from "zod";

export const SCHEMA_VERSION = 1 as const;

const ulidBody = "[0-9A-HJKMNP-TV-Z]{26}";
export const prefixedId = (prefix: string) =>
  z.string().regex(new RegExp(`^${prefix}_${ulidBody}$`), `Expected a ${prefix}_ ID`);

export const ProjectKey = z.string().regex(/^[A-Z][A-Z0-9]{1,9}$/, "Use 2-10 capital letters or digits, starting with a letter");
export const IssueKey = z.string().regex(/^[A-Z][A-Z0-9]{1,9}-[1-9][0-9]*$/);
export const IssueStatus = z.enum(["todo", "in_progress", "done"]);
export const IssuePriority = z.enum(["low", "medium", "high", "urgent"]);
export const ISSUE_LABEL_LIMIT = 12;
export const ISSUE_CHECKLIST_LIMIT = 50;
const label = z.string().trim().min(1).max(32);
const IssueLabels = z.array(label).max(ISSUE_LABEL_LIMIT).refine(
  (labels) => new Set(labels.map((value) => value.toLowerCase())).size === labels.length, "Labels must be distinct",
);
const IssueCheck = z.strictObject({ id: z.uuid(), text: z.string().trim().min(1).max(200), done: z.boolean() });
const IssueChecklist = z.array(IssueCheck).max(ISSUE_CHECKLIST_LIMIT).refine(
  (checks) => new Set(checks.map(({ id }) => id)).size === checks.length, "Checklist item IDs must be distinct",
);
export type IssueCheck = z.infer<typeof IssueCheck>;
export const IsoInstant = z.iso.datetime({ offset: false });
export const LocalDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD");

export const Due = z.union([
  z.null(),
  z.strictObject({ date: LocalDate }),
  z.strictObject({ dateTime: IsoInstant, timeZone: z.string().min(1) }),
]);

export const NoteLink = z.strictObject({
  notePath: z.string().min(1).max(512),
  headingSlug: z.string().max(200).nullable(),
  headingText: z.string().max(300).nullable(),
});

export const WorkspaceManifest = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  workspaceId: prefixedId("wsp"),
  name: z.string().min(1).max(120),
  timeZone: z.string().min(1),
  createdAt: IsoInstant,
});

export const Project = z.strictObject({
  id: prefixedId("prj"),
  key: ProjectKey,
  name: z.string().min(1).max(120),
  nextIssueNumber: z.number().int().positive(),
  createdAt: IsoInstant,
  updatedAt: IsoInstant,
  revision: z.number().int().positive(),
  /** When the board was archived (DEC-052); absent while it is active. */
  archivedAt: IsoInstant.optional(),
});

export const ProjectsFile = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  projects: z.array(Project),
});

export const Issue = z.strictObject({
  id: prefixedId("iss"),
  key: IssueKey,
  projectId: prefixedId("prj"),
  title: z.string().min(1).max(200),
  description: z.string().max(20_000),
  status: IssueStatus,
  priority: IssuePriority,
  /**
   * Who is doing it: a person's name, or null. Absent and null both mean unassigned, so files
   * from before the wireframe features run load unchanged (Requirement 10.4).
   */
  assignee: z.string().min(1).max(80).nullable().optional(),
  due: Due,
  labels: IssueLabels.optional(),
  checklist: IssueChecklist.optional(),
  rank: z.string().min(1),
  noteLinks: z.array(NoteLink).max(50),
  createdAt: IsoInstant,
  updatedAt: IsoInstant,
  revision: z.number().int().positive(),
});

export const IssuesFile = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  issues: z.array(Issue),
});

export type Due = z.infer<typeof Due>;
export type NoteLink = z.infer<typeof NoteLink>;
export type WorkspaceManifest = z.infer<typeof WorkspaceManifest>;
export type Project = z.infer<typeof Project>;
export type ProjectsFile = z.infer<typeof ProjectsFile>;
export type Issue = z.infer<typeof Issue>;
export type IssuesFile = z.infer<typeof IssuesFile>;
export type IssueStatus = z.infer<typeof IssueStatus>;
export type IssuePriority = z.infer<typeof IssuePriority>;

/**
 * Deterministic JSON: parsing through the schema fixes key order, then
 * two-space indentation and a trailing LF. DEC-012 relies on this being
 * byte-stable so that recomputed results hash identically.
 */
export function serialise<T>(schema: z.ZodType<T>, value: unknown): string {
  return JSON.stringify(schema.parse(value), null, 2) + "\n";
}

// ---------- API request bodies ----------

export const SessionRequest = z.strictObject({ launchCode: z.string().min(16).max(64) });
export const OpenWorkspaceRequest = z.strictObject({ path: z.string().min(1).max(1024) });
/** Undo for Remove from the list (DEC-122, DEC-131): the entry goes back with its time. */
export const RememberWorkspaceRequest = z.strictObject({ path: z.string().min(1).max(1024), openedAt: z.iso.datetime() });
export const SampleWorkspaceRequest = z.strictObject({ targetPath: z.string().min(1).max(1024) });
export const CreateNoteRequest = z.strictObject({ path: z.string().min(1).max(512), content: z.string().max(2_000_000) });
export const CreateFolderRequest = z.strictObject({
  workspaceId: z.string().min(1), parent: z.string().max(512),
  name: z.string().min(1).max(255).regex(/^[^/\\]+$/),
});
export const SaveNoteRequest = z.strictObject({
  path: z.string().min(1).max(512),
  content: z.string().max(2_000_000),
  baseRevision: z.string().min(1),
  /** An automatic save (nexus-refresh, DEC-048): history keeps at most one per five minutes. */
  autosave: z.boolean().optional(),
});
export const CreateProjectRequest = z.strictObject({ key: ProjectKey, name: z.string().min(1).max(120) });
export const RenameProjectRequest = z.strictObject({ name: z.string().trim().min(1).max(120), baseName: z.string().min(1).max(120) });
/** Archive or restore a board (DEC-052), against the revision the user saw. */
export const ArchiveProjectRequest = z.strictObject({ archived: z.boolean(), baseRevision: z.number().int().positive() });
/** Delete a board and its issues (DEC-052): the user types the board's key to confirm. */
export const DeleteProjectRequest = z.strictObject({ baseRevision: z.number().int().positive(), confirmKey: z.string().max(10) });
export const CreateIssueRequest = z.strictObject({
  projectId: prefixedId("prj"),
  title: z.string().trim().min(1).max(200),
  description: z.string().max(20_000).optional(),
  status: IssueStatus.optional(),
  priority: IssuePriority.optional(),
  assignee: z.string().trim().min(1).max(80).nullable().optional(),
  due: Due.optional(),
  labels: IssueLabels.optional(),
  checklist: IssueChecklist.optional(),
  noteLinks: z.array(NoteLink).max(50).optional(),
});
/** Delete an issue (Will, 2 December): against the revision the user saw. */
export const DeleteIssueRequest = z.strictObject({ baseRevision: z.number().int().positive() });
export const IssuePatch = z.strictObject({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().max(20_000).optional(),
  status: IssueStatus.optional(),
  priority: IssuePriority.optional(),
  assignee: z.string().trim().min(1).max(80).nullable().optional(),
  due: Due.optional(),
  labels: IssueLabels.optional(),
  checklist: IssueChecklist.optional(),
  noteLinks: z.array(NoteLink).max(50).optional(),
});
/**
 * `baseValues` are the patched fields' values when the edit began. With them, a
 * stale `baseRevision` is merged field by field: fields nobody else changed are
 * applied on top of newer edits; a field changed by someone else is a conflict.
 */
export const UpdateIssueRequest = z.strictObject({ baseRevision: z.number().int().positive(), patch: IssuePatch, baseValues: IssuePatch.optional() });

export type IssuePatch = z.infer<typeof IssuePatch>;

// ---------- API response shapes ----------

export interface HeadingInfo { depth: number; text: string; slug: string; line: number }
export type LinkStatus = "ok" | "heading-missing" | "note-missing";
export interface ResolvedNoteLink extends NoteLink { status: LinkStatus; resolvedSlug: string | null }
export interface IssueView extends Issue { projectKey: string; links: ResolvedNoteLink[] }
export interface NoteView {
  path: string;
  content: string;
  revision: string;
  /** The file's last modification time, UTC ISO (wireframe features, Requirement 2). */
  modifiedAt: string;
  headings: HeadingInfo[];
  linkedIssues: Array<{ key: string; title: string; status: IssueStatus; headingSlug: string | null; headingText: string | null; linkStatus: LinkStatus }>;
}
/** A [[link]] in some note that resolves to the note asked about (B2, PRD-021). */
export interface BacklinkView {
  /** The linking note, and the zero-based line of the link in it. */
  source: string;
  line: number;
  /** That line as the preview shows it, as plain text. */
  context: string;
  /** The section of the linking note the link is in (null: before the first heading). */
  sectionSlug: string | null;
  sectionText: string | null;
  /** The heading the link asks for in this note, if any, and whether it exists. */
  heading: string | null;
  headingStatus: "none" | "ok" | "missing";
  headingSlug: string | null;
  alias: string | null;
  /** For an ambiguous name: every note the link could mean (this one included); otherwise empty. */
  candidates: string[];
  /** The link as written, so the passage can be found again in an unsaved draft (R6-13). */
  raw: string;
}

export interface WorkspaceView {
  workspace: null | { root: string; name: string; workspaceId: string; timeZone: string };
  recent: Array<{ path: string; openedAt: string }>;
  openError: null | { code: string; message: string };
  /** A folder that does not exist yet, offered for "Try the sample" (Requirement 1.4). */
  suggestedSamplePath: string | null;
}
export interface ApiErrorBody { error: { code: string; message: string; details?: unknown } }

export * from "./review";
export * from "./time";
export * from "./reminders";
export * from "./appearance";
// Wireframe features run (.kiro/specs/wireframe-features/): one module per stream.
export * from "./calendar";
export * from "./board";
export * from "./activity";
export * from "./search";
export * from "./graph";
export * from "./files";
export * from "./timetable";
export * from "./agents";
export * from "./agent-runtime";
export * from "./capabilities";
export * from "./skill-installs";
export * from "./agent-jobs";
export * from "./agent-notifications";
export * from "./artifacts";
export * from "./connections";
// Will, 4 December 2026: preferences for dates, times and the planning pages, and sample data.
export * from "./preferences";
export * from "./sample-data";
