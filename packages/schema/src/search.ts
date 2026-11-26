// Stream C: search across notes and issues, and recent notes (wireframe features,
// Requirements 2 and 3). Response shapes only: these routes take no request body.
import type { IssueStatus } from "./index";

/** One note section found by search (`GET /search` and the `notes` group of `GET /search/all`). */
export interface SectionSearchResult {
  path: string;
  headingSlug: string | null;
  headingText: string | null;
  /** The headings above and including this section's, outermost first; empty before the first heading. */
  headingPath: string[];
  snippet: string;
  score: number;
  /** The index terms that matched. */
  terms: string[];
}

/** One issue found by key, title or description (the `issues` group of `GET /search/all`). */
export interface IssueSearchResult {
  key: string;
  title: string;
  status: IssueStatus;
  projectKey: string;
  /** Text from the description around the first match, or its beginning; empty when it has none. */
  snippet: string;
}

/** `GET /search/all?q=&limit=8`: note sections and issues, each group ranked on its own. */
export interface SearchAllView {
  notes: SectionSearchResult[];
  issues: IssueSearchResult[];
}

/** One note in `GET /notes/recent`: its first level-one heading, otherwise its file name. */
export interface RecentNote {
  path: string;
  title: string;
  /** The file's last modification time, UTC ISO. */
  modifiedAt: string;
}

/** `GET /notes/recent?limit=5` (1 to 20), newest first. */
export interface RecentNotesView {
  notes: RecentNote[];
}

/** The largest `limit` the search and recent-notes routes accept. */
export const SEARCH_LIMIT_MAX = 20;
