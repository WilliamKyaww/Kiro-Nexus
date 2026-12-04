// Corner cards for issue actions (Will, 4 December 2026, DEC-131). A field change says what
// changed, and Undo sets the field back through the same field merge (DEC-015): it starts from
// the issue's latest revision, so someone else's newer edit to another field is kept, and a
// newer edit to the same field is reported, never overwritten.
import type { QueryClient } from "@tanstack/react-query";
import type { IssuePatch, IssueView } from "@nexus/schema";
import { api } from "../api";
import { priorityLabel, statusLabel } from "../format";
import { notify } from "../shell/actionCards";

export const refreshIssueViews = (client: QueryClient) => Promise.all([
  client.invalidateQueries({ queryKey: ["issues"] }),
  client.invalidateQueries({ queryKey: ["issue"] }),
  client.invalidateQueries({ queryKey: ["activity"] }),
  client.invalidateQueries({ queryKey: ["review"] }),
]);

const FIELD: Record<keyof IssuePatch, string> = {
  title: "title", description: "description", status: "status", priority: "priority", assignee: "assignee",
  due: "due date", labels: "labels", checklist: "checklist", noteLinks: "linked notes",
};

/** What a field change did, in words: "NEX-1 moved to Done". */
export function changeText(key: string, patch: IssuePatch): string {
  const fields = Object.keys(patch) as Array<keyof IssuePatch>;
  if (fields.length === 1) {
    if (patch.status) return `${key} moved to ${statusLabel[patch.status]}`;
    if (patch.priority) return `${key} priority set to ${priorityLabel[patch.priority]}`;
    if ("assignee" in patch) return patch.assignee ? `${key} assigned to ${patch.assignee}` : `${key} unassigned`;
    if ("due" in patch && !patch.due) return `Cleared the due date of ${key}`;
    if (patch.title) return `Renamed ${key} to “${patch.title}”`;
  }
  return `Changed the ${fields.map((f) => FIELD[f] ?? f).join(" and ")} of ${key}`;
}

/** Sets fields on an issue from its latest revision, expecting them to hold `expected` now. */
async function patchLatest(client: QueryClient, key: string, patch: IssuePatch, expected: IssuePatch): Promise<void> {
  const path = `/issues/${encodeURIComponent(key)}`;
  try {
    const now = await api.get<IssueView>(path);
    await api.patch<IssueView>(path, { baseRevision: now.revision, patch, baseValues: expected });
  } finally { await refreshIssueViews(client); }
}

/** Says a field change was saved, with Undo and Redo. `before` holds the fields' old values. */
export function notifyIssueChange(client: QueryClient, key: string, patch: IssuePatch, before: IssuePatch): void {
  notify(changeText(key, patch), {
    undo: () => patchLatest(client, key, before, patch),
    redo: () => patchLatest(client, key, patch, before),
  });
}

/** Says an issue was added. Undo deletes it; its key is not used again, so there is no Redo. */
export function notifyIssueAdded(client: QueryClient, issue: Pick<IssueView, "key" | "title">): void {
  notify(`Added ${issue.key} “${issue.title}”`, {
    undo: async () => {
      const path = `/issues/${encodeURIComponent(issue.key)}`;
      try {
        const now = await api.get<IssueView>(path);
        await api.post(`${path}/delete`, { baseRevision: now.revision });
      } finally { await refreshIssueViews(client); }
    },
  });
}
