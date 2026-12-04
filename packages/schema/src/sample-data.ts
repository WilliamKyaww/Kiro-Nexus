// Sample data (Will, 4 December 2026, DEC-145): a fictional term of notes, boards, events and
// classes that a new user adds to a workspace in one click, and removes the same way.
// `.nexus/sample.json` lists every record and note it added, so Remove takes away exactly those
// and nothing of the user's, and a second Add adds nothing. Documented in docs/data-format.md.
import { z } from "zod";

const ulid = "[0-9A-HJKMNP-TV-Z]{26}";
const ids = (prefix: string) => z.array(z.string().regex(new RegExp(`^${prefix}_${ulid}$`))).max(500);

export const SAMPLE_PACK_VERSION = 1;

export const SampleManifest = z.strictObject({
  schemaVersion: z.literal(1),
  /** Which pack was added, so a later Nexus can tell its own sample from an older one. */
  pack: z.literal("term"),
  version: z.number().int().positive(),
  /** "adding" until every file is written: an import that stopped part-way is removed, not resumed. */
  state: z.enum(["adding", "added"]),
  addedAt: z.iso.datetime(),
  /** The notes' folder, such as "Sample data". */
  folder: z.string().min(1).max(200),
  projects: ids("prj"),
  issues: ids("iss"),
  events: ids("evt"),
  modules: ids("mod"),
  entries: ids("tte"),
  types: ids("typ"),
  terms: ids("trm"),
  notes: z.array(z.string().min(1).max(512)).max(500),
});
export type SampleManifest = z.infer<typeof SampleManifest>;

export const SampleWorkspaceStart = z.strictObject({ targetPath: z.string().min(1).max(1024) });

export interface SampleCounts { notes: number; projects: number; issues: number; events: number; entries: number }

/** `GET /api/v1/sample-data`. */
export interface SampleDataView {
  /** Whether sample data is in this workspace, and whether its import finished. */
  state: "none" | "adding" | "added";
  addedAt: string | null;
  folder: string | null;
  /** What the sample holds now (what Remove would take away), or what Add would add. */
  counts: SampleCounts;
  /** No notes, issues, events or timetable entries: Home offers the sample prominently. */
  empty: boolean;
}

/** What Remove took away, and what it kept because the user had added to it. */
export interface SampleRemoval {
  removed: SampleCounts;
  /** Boards kept because they hold issues the user added. */
  keptProjects: string[];
  /** The folder kept because it holds notes the user added. */
  keptFolder: string | null;
}
