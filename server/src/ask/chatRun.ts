// General chat (DEC-046), like FreeLLMAPI's Playground: the user's question and the conversation
// so far go straight to the router, with no workspace tools and no access to notes or issues.
// Ask stays the grounded, read-only mode; Edit the proposing one.
import { aiContext } from "../providers";
import type { ChatMessage } from "../providers/openai";
import { routeChat } from "../providers/router";
import type { RouteRef } from "../providers/store";
import type { AppState } from "../state";
import type { Message } from "./conversations";

const SYSTEM = [
  "You are the assistant inside Nexus, a local notebook and project board.",
  "This is general chat: you cannot see the user's notes, issues or files, so do not claim to. If a question needs them, suggest Ask mode.",
  "Answer clearly and concisely in British English unless the user writes in another language. Use Markdown for lists, tables and code.",
].join(" ");
const HISTORY_TURNS = 8;
const HISTORY_CHARS = 12_000;

export function chatAvailability(state: AppState, route: RouteRef | null | undefined) {
  const ctx = aiContext(state);
  if (route) {
    const p = ctx.store.providers().find((x) => x.id === route.providerId);
    const m = p?.models.find((x) => x.id === route.modelId);
    const ok = !!p && !!m && p.enabled && m.enabled && ctx.store.keysFor(p.id).some((k) => k.enabled && ctx.store.secret(k.id));
    return ok ? { available: true as const, message: null } : { available: false as const, message: "That model has no switched-on key. Choose another, or use Auto." };
  }
  return ctx.store.candidates(null).length
    ? { available: true as const, message: null }
    : { available: false as const, message: "AI is off: add or switch on a key on the Keys page." };
}

/** Earlier turns as chat messages, oldest first, bounded. Ask answers are given as their text. */
export function chatHistory(messages: Message[]): ChatMessage[] {
  const turns: ChatMessage[][] = [];
  for (const m of messages) {
    if (m.role !== "assistant" || m.status !== "complete" || !m.runId) continue;
    const q = messages.find((x) => x.role === "user" && x.runId === m.runId);
    if (!q?.text) continue;
    const reply = m.text ?? (m.answer ? [...m.answer.facts, ...m.answer.suggestions].map((f) => f.text).join(" ") : "");
    if (!reply) continue;
    turns.push([{ role: "user", content: q.text }, { role: "assistant", content: reply }]);
  }
  const recent = turns.slice(-HISTORY_TURNS);
  let size = 0;
  const kept: ChatMessage[][] = [];
  for (const t of recent.reverse()) {
    size += t.reduce((n, x) => n + (x.content?.length ?? 0), 0);
    if (size > HISTORY_CHARS) break;
    kept.unshift(t);
  }
  return kept.flat();
}

export async function runChat(state: AppState, opts: { question: string; history: ChatMessage[]; route: RouteRef | null | undefined; signal: AbortSignal; onProgress: (activity: string) => void; onDelta?: (text: string) => void }) {
  const ctx = aiContext(state);
  opts.onProgress("Asking the model");
  const r = await routeChat(ctx.deps, {
    messages: [{ role: "system", content: SYSTEM }, ...opts.history, { role: "user", content: opts.question }],
    signal: opts.signal, timeoutMs: 120_000, onRetry: (w) => opts.onProgress(w), onDelta: opts.onDelta,
  }, { route: opts.route ?? null, purpose: "chat" });
  const fallbacks = r.attempts.filter((a) => a.outcome !== "ok" && a.outcome !== "no_key").map((a) => `${a.provider} · ${a.model}: ${a.outcome.replace("_", " ")}`);
  return {
    text: (r.message.content ?? "").trim() || "(The model returned an empty reply.)",
    meta: {
      profileName: r.route.providerName, model: r.route.modelId, receivingHost: r.route.receivingHost, mode: "chat", fixture: r.fixture,
      scopeNote: "General chat: Nexus did not read your workspace for this answer.", steps: 1, rejectedToolCalls: [], plainReplyIgnored: false,
      contextTurns: opts.history.length / 2,
      route: { provider: r.route.providerName, model: r.route.modelId, latencyMs: r.latencyMs, tokensIn: r.usage?.tokensIn ?? null, tokensOut: r.usage?.tokensOut ?? null, fallbacks },
    },
  };
}
