// One-click agent checks (Will, 3 December; DEC-067). Pressing Check runs at once; there is no
// separate "Run check" step. The run lives here rather than in the Agents page, so it carries on
// when the user moves to another page, and the activity card in the corner (AgentActivity) can
// say what is being sent while it runs and offer the result when it ends.
import { useSyncExternalStore } from "react";
import type { AgentCheck, AgentProfile } from "@nexus/schema";
import { api, ApiError } from "../api";

export type CheckRun = {
  key: string;
  agentId: string;
  agentName: string;
  /** What the check sends, for the activity card: "Notes, Issues and Calendar". */
  sources: string;
  model: string;
  /** Set once the Agents page has shown the outcome, so the corner card can go. */
  seen: boolean;
} & ({ status: "running" } | { status: "failed"; message: string } | { status: "done"; result: AgentCheck });

let runs: ReadonlyMap<string, CheckRun> = new Map();
const listeners = new Set<() => void>();

function update(change: (next: Map<string, CheckRun>) => void) {
  const next = new Map(runs);
  change(next);
  runs = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useCheckRuns(): ReadonlyMap<string, CheckRun> {
  return useSyncExternalStore(subscribe, () => runs, () => runs);
}

export const checkKey = (workspaceId: string, agentId: string) => workspaceId + "\u0000" + agentId;

/** Start a check for `agent`, unless one is already running for it. */
export function startCheck(workspaceId: string, query: string, agent: AgentProfile, sources: string, model: string) {
  const key = checkKey(workspaceId, agent.id);
  if (runs.get(key)?.status === "running") return;
  const base = { key, agentId: agent.id, agentName: agent.name, sources, model, seen: false };
  update((next) => next.set(key, { ...base, status: "running" }));
  const path = "/agents/" + encodeURIComponent(agent.id) + "/check?" + query;
  api.post<AgentCheck>(path, { baseRevision: agent.revision }).then(
    (result) => update((next) => { if (next.has(key)) next.set(key, { ...base, seen: next.get(key)?.seen ?? false, status: "done", result }); }),
    (error: unknown) => update((next) => {
      const message = error instanceof ApiError ? error.message : "Could not reach Nexus. Try again.";
      if (next.has(key)) next.set(key, { ...base, seen: next.get(key)?.seen ?? false, status: "failed", message });
    }),
  );
}

/** The Agents page shows the outcome: the corner card is no longer needed. */
export function markSeen(key: string) {
  const run = runs.get(key);
  if (run && run.status !== "running" && !run.seen) update((next) => next.set(key, { ...run, seen: true }));
}

/** Close a finished check's results. A running check cannot be dismissed. */
export function dismissCheck(key: string) {
  if (runs.get(key)?.status === "running") return;
  update((next) => { next.delete(key); });
}

/** One line for the corner card and screen readers: "2 findings and 1 suggestion". */
export function outcomeSummary(run: CheckRun): string {
  if (run.status === "running") return "Running";
  if (run.status === "failed") return run.message;
  const result = run.result;
  if (result.status === "empty") return result.reason === "no-sources" ? "No workspace sources are selected." : "Nothing in its scope to check.";
  const parts: string[] = [];
  if (result.findings.length) parts.push(`${result.findings.length} ${result.findings.length === 1 ? "finding" : "findings"}`);
  if (result.suggestions.length) parts.push(`${result.suggestions.length} ${result.suggestions.length === 1 ? "suggestion" : "suggestions"}`);
  return parts.length ? parts.join(" and ") : "Nothing needs your attention.";
}
