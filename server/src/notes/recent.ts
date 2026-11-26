// The most recently modified notes, for the shell's Recent notes (wireframe features,
// Requirement 2.3). Read from the files each time: the list must follow outside edits too.
import { parseHeadings } from "@nexus/markdown";
import type { RecentNote } from "@nexus/schema";
import type { WorkspaceService } from "../workspace/service";

const fileTitle = (path: string) => (path.split("/").pop() ?? path).replace(/\.md$/i, "");

/** A note's title: its first level-one heading, otherwise its file name without `.md`. */
export function noteTitle(path: string, content: string): string {
  const h1 = parseHeadings(content).find((h) => h.depth === 1 && h.text.trim());
  return h1 ? h1.text.trim() : fileTitle(path);
}

/** Newest first; notes modified at the same instant are ordered by path, so the list is stable. */
export async function recentNotes(service: WorkspaceService, limit: number): Promise<RecentNote[]> {
  const times = await service.listNoteTimes();
  times.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt) || a.path.localeCompare(b.path, "en-GB"));
  const out: RecentNote[] = [];
  for (const t of times) {
    if (out.length >= limit) break;
    // A note removed since the listing is skipped; its place goes to the next one.
    const raw = await service.readNoteRaw(t.path).catch(() => null);
    if (!raw) continue;
    out.push({ path: t.path, title: noteTitle(t.path, raw.content), modifiedAt: t.modifiedAt });
  }
  return out;
}
