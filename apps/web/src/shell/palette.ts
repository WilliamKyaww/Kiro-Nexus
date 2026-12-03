// What the search dialog lists (wireframe features, Requirement 3.4): pages before any typing,
// then matching pages, issues and note sections, in that order. Pure, so it is unit-tested.
import type { SearchAllView } from "@nexus/schema";
import { notePathParam } from "../api";
import { statusLabel } from "../format";
import { pages } from "./pages";

export type GroupId = "pages" | "actions" | "issues" | "notes";

export interface PaletteOption {
  /** A DOM id, unique in the dialog, for aria-activedescendant. */
  id: string;
  kind: "page" | "action" | "issue" | "note";
  label: string;
  /** Secondary text: "Go to", the issue's status or the note's path. */
  hint: string;
  to: string;
}

export interface PaletteGroup {
  id: GroupId;
  label: "Pages" | "Actions" | "Issues" | "Notes";
  options: PaletteOption[];
}

const fileTitle = (path: string) => (path.split("/").pop() ?? path).replace(/\.md$/i, "");

/** Pages whose name contains the text, or every available page when nothing is typed. */
export function matchingPages(query: string, hasWorkspace: boolean): PaletteOption[] {
  const q = query.trim().toLowerCase();
  return pages
    .filter((p) => hasWorkspace || !p.needsWorkspace)
    .filter((p) => !q || p.label.toLowerCase().includes(q) || p.aliases?.some(alias => alias.toLowerCase().includes(q)))
    .map((p, i) => ({ id: `palette-page-${i}`, kind: "page" as const, label: p.label, hint: "Go to", to: p.to }));
}

/**
 * Commands (nexus-refresh): offered once something is typed. `to` is a path, or "action:…" for
 * one the dialog runs itself.
 */
export const ACTIONS: Array<{ label: string; words: string; to: string; needsWorkspace: boolean }> = [
  { label: "New note", words: "new note create write", to: "/notes?new=note", needsWorkspace: true },
  { label: "New issue", words: "new issue task card create", to: "/projects?new=issue", needsWorkspace: true },
  { label: "New event", words: "new event meeting create", to: "/calendar?new=event", needsWorkspace: true },
  { label: "New chat", words: "new chat conversation ask ai", to: "/chat", needsWorkspace: true },
  { label: "Add a class to the timetable", words: "add class timetable lecture lab new", to: "/timetable?add=1", needsWorkspace: true },
  { label: "Switch between light and dark", words: "theme dark light mode switch toggle", to: "action:theme", needsWorkspace: false },
  { label: "Check all keys", words: "check keys health providers ai test", to: "/keys?check=1", needsWorkspace: false },
  { label: "Open today's note", words: "today daily journal note diary", to: "/notes?daily=1", needsWorkspace: true },
  { label: "Keyboard shortcuts", words: "keyboard shortcuts help", to: "action:shortcuts", needsWorkspace: false },
];

export function matchingActions(query: string, hasWorkspace: boolean): PaletteOption[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return ACTIONS.filter((a) => (hasWorkspace || !a.needsWorkspace) && q.split(/\s+/).every((w) => a.words.includes(w) || a.label.toLowerCase().includes(w)))
    .map((a, i) => ({ id: `palette-action-${i}`, kind: "action" as const, label: a.label, hint: "Run", to: a.to }));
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
    { id: "actions", label: "Actions", options: matchingActions(query, hasWorkspace) },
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
  option.kind === "page" || option.kind === "action" || (resultsFor !== null && resultsFor === text.trim());

/** The next active index for the arrow keys, wrapping at both ends; -1 when there is nothing. */
export function moveActive(current: number, count: number, step: 1 | -1): number {
  if (count <= 0) return -1;
  if (current < 0) return step === 1 ? 0 : count - 1;
  return (current + step + count) % count;
}

/** Ctrl+K, or Cmd+K on macOS, with no other modifier. */
export const isPaletteShortcut = (e: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">) =>
  (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && typeof e.key === "string" && e.key.toLowerCase() === "k";
