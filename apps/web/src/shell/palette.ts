// What the search dialog lists (wireframe features, Requirement 3.4): pages before any typing,
// then matching pages, issues and note sections, in that order. Pure, so it is unit-tested.
import type { SearchAllView } from "@nexus/schema";
import { notePathParam } from "../api";
import { statusLabel } from "../format";
import { pages } from "./pages";

export type GroupId = "pages" | "issues" | "notes";

export interface PaletteOption {
  /** A DOM id, unique in the dialog, for aria-activedescendant. */
  id: string;
  kind: "page" | "issue" | "note";
  label: string;
  /** Secondary text: "Go to", the issue's status or the note's path. */
  hint: string;
  to: string;
}

export interface PaletteGroup {
  id: GroupId;
  label: "Pages" | "Issues" | "Notes";
  options: PaletteOption[];
}

const fileTitle = (path: string) => (path.split("/").pop() ?? path).replace(/\.md$/i, "");

/** Pages whose name contains the text, or every available page when nothing is typed. */
export function matchingPages(query: string, hasWorkspace: boolean): PaletteOption[] {
  const q = query.trim().toLowerCase();
  return pages
    .filter((p) => hasWorkspace || !p.needsWorkspace)
    .filter((p) => !q || p.label.toLowerCase().includes(q))
    .map((p, i) => ({ id: `palette-page-${i}`, kind: "page" as const, label: p.label, hint: "Go to", to: p.to }));
}

/** The groups to show, without empty ones. Results are left out while nothing is typed. */
export function paletteGroups(query: string, results: SearchAllView | undefined, hasWorkspace: boolean): PaletteGroup[] {
  const typed = query.trim().length > 0;
  const issues: PaletteOption[] = typed ? (results?.issues ?? []).map((r, i) => ({
    id: `palette-issue-${i}`, kind: "issue", label: `${r.key} ${r.title}`, hint: statusLabel[r.status] ?? r.status, to: `/issues/${encodeURIComponent(r.key)}`,
  })) : [];
  const notes: PaletteOption[] = typed ? (results?.notes ?? []).map((r, i) => ({
    id: `palette-note-${i}`, kind: "note",
    label: r.headingPath.length ? r.headingPath.join(" › ") : fileTitle(r.path),
    hint: r.path, to: notePathParam(r.path, r.headingSlug),
  })) : [];
  const groups: PaletteGroup[] = [
    { id: "pages", label: "Pages", options: matchingPages(query, hasWorkspace) },
    { id: "issues", label: "Issues", options: issues },
    { id: "notes", label: "Notes", options: notes },
  ];
  return groups.filter((g) => g.options.length > 0);
}

/**
 * Whether an option belongs to the text now in the field, so Enter or a click may open it
 * (R7-12). Pages follow the text as it is typed. An issue or a note belongs only when the results
 * it came from were fetched for that same text: `resultsFor` is the query the results on screen
 * answer, or null while they are an earlier query's, kept on screen as the new search runs.
 */
export const belongsToText = (option: PaletteOption, text: string, resultsFor: string | null): boolean =>
  option.kind === "page" || (resultsFor !== null && resultsFor === text.trim());

/** The next active index for the arrow keys, wrapping at both ends; -1 when there is nothing. */
export function moveActive(current: number, count: number, step: 1 | -1): number {
  if (count <= 0) return -1;
  if (current < 0) return step === 1 ? 0 : count - 1;
  return (current + step + count) % count;
}

/** Ctrl+K, or Cmd+K on macOS, with no other modifier. */
export const isPaletteShortcut = (e: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">) =>
  (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && typeof e.key === "string" && e.key.toLowerCase() === "k";
