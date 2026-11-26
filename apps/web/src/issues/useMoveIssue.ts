// Moving a card (wireframe features, Requirement 8): `POST /issues/:key/move` with the cards it
// lands between. The service writes only the issue's rank and status, and refuses a stale view.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Issue, IssueView, MoveLanding } from "@nexus/schema";
import { ApiError, api } from "../api";
import type { MoveTarget } from "./board";

export type MovedIssue = IssueView & { landed: MoveLanding };

/** A plain message for a move that did not happen. */
export function moveErrorMessage(error: unknown, key: string): string {
  if (error instanceof ApiError && error.code === "REVISION_MISMATCH") {
    return `${key} changed since this board loaded, so it did not move. The board now shows the latest version; try the move again.`;
  }
  return error instanceof Error ? error.message : "The card could not be moved.";
}

export function useMoveIssue() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ issue, target }: { issue: Issue; target: MoveTarget }) =>
      api.post<MovedIssue>(`/issues/${encodeURIComponent(issue.key)}/move`, { baseRevision: issue.revision, ...target }),
    // Show the new order at once; the refetch that follows confirms it.
    onSuccess: (moved) => {
      client.setQueriesData<{ issues: Issue[] }>({ queryKey: ["issues"] }, (old) => old && {
        ...old,
        issues: old.issues.map((i) => (i.id === moved.id ? { ...i, status: moved.status, rank: moved.rank, revision: moved.revision, updatedAt: moved.updatedAt } : i)),
      });
    },
    onSettled: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ["issues"] }),
        client.invalidateQueries({ queryKey: ["issue"] }),
        client.invalidateQueries({ queryKey: ["activity"] }),
      ]);
    },
  });
}
