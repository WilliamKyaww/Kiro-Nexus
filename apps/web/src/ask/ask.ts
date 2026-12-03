// Ask state shared by Home and the conversation page.
import { useRef, useSyncExternalStore } from "react";
import { ulid } from "ulid";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AgentAnswerSource, ChangeView, StartAgentRun } from "@nexus/schema";
import { ApiError, api } from "../api";

export interface Citation {
  handle: string;
  label: string;
  target: { kind: "note"; path: string; headingSlug: string | null; headingText: string | null; excerpt?: string | null } | { kind: "issue"; key: string };
}
export interface AnswerItem { text: string; sources: string[]; unsupported?: boolean; qualifier?: string }
export interface TrackingEntry { action: string; source: string; status: "tracked" | "untracked"; issues: string[]; reason: string; confirmed: boolean; problem: string | null }
export interface StoredAnswer {
  facts: AnswerItem[]; discrepancies: AnswerItem[]; suggestions: AnswerItem[]; unconfirmed?: AnswerItem[]; tracking?: TrackingEntry[];
  insufficientEvidence: boolean; insufficientReason: string | null;
  citations: Record<string, Citation>; removedCitations: number; demoted: number;
}
export interface Message {
  id: string; role: "user" | "assistant"; at: string; runId: string | null; text: string | null;
  status: "complete" | "running" | "failed" | "cancelled";
  answer: StoredAnswer | null;
  meta: null | {
    profileName: string; model: string; receivingHost: string; mode: string; fixture: boolean; scopeNote: string; steps: number; rejectedToolCalls: string[]; plainReplyIgnored: boolean;
    /** The route that answered (DEC-046): provider, model, time, tokens and fallbacks. */
    route?: { provider: string; model: string; latencyMs: number; tokensIn: number | null; tokensOut: number | null; fallbacks: string[] } | null;
  };
  error: null | { code: string; message: string };
  /** The run's authority. Absent in older conversations, whose turns were all Ask turns. */
  authority?: "ask" | "edit" | "chat" | "agent";
  agent?: { id: string; name: string; revision: string };
  agentSources?: AgentAnswerSource[];
  agentHasDrafts?: boolean;
  origin?: "telegram" | "discord";
  /** Edit turns only: what the run proposed for review. */
  edit?: EditOutcome | null;
  /** A correction's turns: the rejected change they correct (R6-5). */
  correctionOf?: string;
  /** Chat turns (DEC-055): a request to read the workspace, notes drafted for the user, what was read. */
  chatTools?: ChatTools | null;
}
export interface ChatTools { accessRequest: { reason: string } | null; proposedNotes: Array<{ path: string; content: string; summary: string | null }>; read: string[] }
export interface EditChange { changeId: string; kind: ChangeView["kind"]; summary: string; recordKey: string | null; file: string; state: string; dependsOn: string[] }
export interface EditOutcome { reviewRunId: string | null; phase: string | null; changes: EditChange[]; failedFiles: Array<{ path: string; error: string | null }> }
export interface Conversation { id: string; title: string; createdAt: string; updatedAt: string; messages: Message[]; activeRun: string | null; revision?: string; access?: { workspace: boolean; at: string } }
export interface AskStatus {
  available: boolean; reason: string | null; message: string | null;
  profile: null | { id: string; name: string; model: string; receivingHost: string; fixture: boolean };
  /** Edit needs a model that has shown tool calling. */
  edit?: { available: boolean; message: string | null };
  /** Auto (the fallback chain), one pinned model, or a model chosen for this question. */
  routing?: { mode: "auto" | "pinned" | "chosen"; routes: number };
}
export type AskMode = "ask" | "edit" | "chat";
export type AgentSelection = Pick<StartAgentRun, "agentId" | "agentRevision" | "workspaceRoot">;
export interface RouteChoice { providerId: string; modelId: string }

export const askStatusKey = ["ask", "status"] as const;
export const useAskStatus = () => useQuery({ queryKey: askStatusKey, queryFn: () => api.get<AskStatus>("/ask/status") });
export const useConversations = () => useQuery({ queryKey: ["conversations"], queryFn: () => api.get<{ conversations: Array<{ id: string; title: string; updatedAt: string; messages: number }> }>("/conversations") });
// While an answer is running, poll as well as listening for "ask.done": a run that fails within
// milliseconds can finish before this page's first read registers for the event (nexus-refresh).
export const useConversation = (id: string) => useQuery({
  queryKey: ["conversation", id],
  queryFn: () => api.get<Conversation>(`/conversations/${encodeURIComponent(id)}`),
  refetchInterval: (q) => (q.state.data?.messages.some((m) => m.status === "running") ? 1500 : false),
});

// Live progress per run, fed by "ask.progress" events.
let progress: Record<string, string> = {};
const listeners = new Set<() => void>();
export function setProgress(runId: string, activity: string | null) {
  progress = { ...progress };
  if (activity === null) delete progress[runId]; else progress[runId] = activity;
  for (const l of listeners) l();
}
export const useProgress = (runId: string | null) =>
  useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => (runId ? progress[runId] ?? null : null));

// Streamed text of a Chat run, fed by "ask.delta" events (nexus-refresh); the saved reply replaces it.
let streams: Record<string, string> = {};
const streamListeners = new Set<() => void>();
export function setStream(runId: string, text: string | null) {
  streams = { ...streams };
  if (text === null) delete streams[runId]; else streams[runId] = text;
  for (const l of streamListeners) l();
}
export const useStream = (runId: string | null) =>
  useSyncExternalStore((l) => { streamListeners.add(l); return () => streamListeners.delete(l); }, () => (runId ? streams[runId] ?? null : null));

/**
 * Edit runs started from this tab whose first change has not been opened yet. The conversation
 * page opens it once when the answer arrives, however quickly the run finishes.
 */
export const editRunsToOpen = new Set<string>();

/** Ask a question in an existing conversation, or a new one. Resolves to the conversation ID. */
export function useAsk() {
  const client = useQueryClient();
  const submission = useRef<{ fingerprint: string; id: string } | null>(null);
  return useMutation({
    mutationFn: async ({ question, conversationId, workspaceId, mode = "ask", route = null, agent }: {
      question: string; conversationId?: string; workspaceId?: string; mode?: AskMode; route?: RouteChoice | null; agent?: AgentSelection;
    }) => {
      const body = { question, mode, ...(route ? { route } : {}) };
      let started: { runId: string; conversationId: string };
      if (conversationId && !agent) {
        started = await api.post(`/conversations/${encodeURIComponent(conversationId)}/ask`, body);
      } else {
        if (!workspaceId) throw new ApiError(409, "NO_WORKSPACE", "Open a workspace before sending a message.");
        const input = agent ? { ...agent, workspaceId, conversationId, question } : { ...body, workspaceId };
        const fingerprint = JSON.stringify(input);
        const selected = submission.current?.fingerprint === fingerprint ? submission.current : { fingerprint, id: ulid() };
        submission.current = selected;
        try {
          started = agent ? await api.post("/agent-runs", { ...input, requestId: selected.id })
            : await api.post("/conversations/start", { ...input, submitId: selected.id });
        } catch (error) {
          // An uncertain delivery keeps the ID so retry can recover the accepted conversation.
          if (error instanceof ApiError && error.status < 500) submission.current = null;
          throw error;
        }
        submission.current = null;
      }
      if (mode === "edit") editRunsToOpen.add(started.runId);
      return started.conversationId;
    },
    onSuccess: (id) => {
      void client.invalidateQueries({ queryKey: ["conversation", id] });
      void client.invalidateQueries({ queryKey: ["conversations"] });
    },
    // A busy reply (409) means another window's question is running here: show it. The typed
    // question stays in the composer, so it can be sent once that answer arrives.
    onError: (_error, { conversationId }) => {
      if (conversationId) void client.invalidateQueries({ queryKey: ["conversation", conversationId] });
      else void client.invalidateQueries({ queryKey: ["conversations"] });
    },
  });
}

export function cancelRun(runId: string, agent = false) {
  return api.post(`/${agent ? "agent-runs" : "ask-runs"}/${encodeURIComponent(runId)}/cancel`);
}

/**
 * Where a citation leads. A note citation names a heading of the accepted text as it was when
 * the answer was given (`answeredAt`), so the link says so: the note page then follows any
 * heading moves since (R4-8).
 */
export function citationHref(c: Citation, conversationId: string, answeredAt?: string): string {
  const from = `&from=${encodeURIComponent(`/c/${conversationId}`)}`;
  if (c.target.kind === "issue") return `/issues/${encodeURIComponent(c.target.key)}?from=${encodeURIComponent(`/c/${conversationId}`)}`;
  const heading = c.target.headingSlug
    ? `&heading=${encodeURIComponent(c.target.headingSlug)}&ref=accepted${answeredAt ? `&at=${encodeURIComponent(answeredAt)}` : ""}${c.target.excerpt ? `&excerpt=${encodeURIComponent(c.target.excerpt)}` : ""}`
    : "";
  return `/notes?path=${encodeURIComponent(c.target.path)}${heading}${from}`;
}
