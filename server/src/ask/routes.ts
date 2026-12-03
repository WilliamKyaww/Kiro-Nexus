// Ask API: availability, conversations, runs and cancellation (slice C).
import { createHash } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { uuidToULID } from "ulid";
import { z } from "zod";
import type { RouteContext } from "../app";
import { NexusError } from "../errors";
import { faultDelay } from "../faults";
import { searchIndexFor } from "../notes";
import { aiContext, describeProviderError, type AiContext } from "../providers";
import { routeChat, type RoutedResult } from "../providers/router";
import { receivingHost, usableFor, type Candidate, type RouteRef } from "../providers/store";
import { requireEngine } from "../review";
import type { AppState } from "../state";
import { newId, type WorkspaceService } from "../workspace/service";
import { priorTurns } from "./context";
import type { ProposedOperation } from "@nexus/schema";
import { editOutcome, runAsk, type EditOutcome, type Llm } from "./coordinator";
import { ConversationStore, type Conversation } from "./conversations";
import { readOnlyWorkspace } from "./workspace";
import { chatAvailability, chatHistory, runChat } from "./chatRun";

// `mode` is the run's authority, chosen by the user with the composer's Ask/Edit switch.
const RouteChoice = z.strictObject({ providerId: z.string().max(40), modelId: z.string().max(200) }).nullable().optional();
const sendFields = {
  question: z.string().trim().min(1, "Enter a message.").max(8000, "Use 8,000 characters or fewer."),
  mode: z.enum(["ask", "edit", "chat"]).default("ask"),
  route: RouteChoice,
};
// Any message with text is valid in every mode (Will, 2 December: "hi" in Ask was refused with
// "The request was not valid."); Ask searches the workspace for whatever it is given.
const AskRequest = z.strictObject(sendFields);
const SubmitId = z.string().regex(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
const FirstSend = z.strictObject({
  ...sendFields,
  workspaceId: z.string().min(1).max(100),
  submitId: SubmitId,
});

type StartedRun = { runId: string; conversationId: string };
type RunOptions = {
  runId?: string;
  correction?: CorrectionRun;
  route?: RouteRef | null;
  first?: () => void;
  replay?: { baseRevision: string; index: number; verifyWorkspace: () => void };
};

const ReplayRequest = z.strictObject({
  sourceQuestionId: z.string().min(1).max(200),
  baseRevision: z.string().regex(/^[a-f\d]{64}$/),
  submitId: SubmitId,
  route: RouteChoice,
  action: z.enum(["regenerate", "edit"]),
  question: sendFields.question.optional(),
}).refine((b) => (b.action === "edit") === (b.question !== undefined), { path: ["question"], message: "Supply revised text only when editing." });

const conversationRevision = (conversation: Conversation) => digest(conversation);
function digest(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}
function requestRunId(fields: unknown[]) {
  const hex = digest(fields).slice(0, 32);
  const uuid = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  return `run_${uuidToULID(uuid)}`;
}
const NewConversation = z.strictObject({ title: z.string().trim().max(120).optional() });
const RenameConversation = z.strictObject({ title: z.string().trim().min(1).max(120) });

interface ActiveRun { controller: AbortController; conversationId: string; activity: string }
const runs = new Map<string, ActiveRun>();
/**
 * Conversations with a question in flight, from admission until its answer is durably saved.
 * The slot is taken synchronously, before the first await, so two simultaneous sends cannot
 * both be admitted.
 */
const busy = new Set<string>();

const busyError = () => new NexusError("CONFLICT", "This conversation is already answering a question. Wait for the answer, or cancel it, then send again.", { reason: "busy" });

/** Take a conversation's one-question slot synchronously, for a run started elsewhere (a correction). */
export function admitConversation(conversationId: string): boolean {
  if (busy.has(conversationId)) return false;
  busy.add(conversationId);
  return true;
}
export function releaseConversation(conversationId: string): void {
  busy.delete(conversationId);
}

/**
 * A correction run (PRD-064, architecture 7.4): the rejected change it corrects, and the prompt
 * the model receives (the conversation shows the shorter question). The engine keeps every
 * proposed operation on the disputed target, under the write lock (R6-4).
 */
export interface CorrectionRun {
  changeId: string;
  modelQuestion: string;
  /** How the run ended without a proposal: recorded on the rejected change. */
  onEnd: (askRunId: string, outcome: { state: "no-change" | "failed"; message: string }) => Promise<void>;
}

const profileOf = (c: Candidate) => ({
  id: c.provider.id, name: c.provider.name, model: c.model.id, receivingHost: receivingHost(c.provider.baseUrl), fixture: c.model.fixture,
  capabilities: { toolCalling: c.model.toolCalling, structuredOutput: c.model.structuredOutput, testedAt: c.model.testedAt, detail: null, fixture: c.model.fixture },
});

/** The candidate a chosen route names, when it is switched on and has a key. */
function chosen(ctx: AiContext, route: RouteRef | null | undefined): Candidate | null {
  if (!route) return null;
  const provider = ctx.store.providers().find((p) => p.id === route.providerId);
  const model = provider?.models.find((m) => m.id === route.modelId);
  if (!provider || !model || !provider.enabled || !model.enabled) return null;
  return ctx.store.keysFor(provider.id).some((k) => k.enabled && ctx.store.secret(k.id)) ? { provider, model } : null;
}

/**
 * Whether Ask can run, and with which model first (DEC-046). Auto: the fallback chain; pinned:
 * the one model. `route` is a per-question choice from the chat sidebar.
 */
export function askAvailability(state: AppState, route?: RouteRef | null) {
  const ctx = aiContext(state);
  const routing = { mode: route ? "chosen" : ctx.store.routing().mode, routes: ctx.store.candidates(null).length };
  if (!ctx.store.providers().length) return { available: false as const, reason: "no-profile", message: "AI is off: no provider is set up.", profile: null, routing };
  const pick = route ? chosen(ctx, route) : null;
  const all = route ? (pick ? [pick] : []) : ctx.store.candidates(null);
  const first = all[0] ?? null;
  if (!first) {
    const p = ctx.store.providers()[0]!;
    const profile = p.models[0] ? profileOf({ provider: p, model: p.models[0] }) : null;
    return { available: false as const, reason: "no-key", message: route ? "AI is off for that model: switch on a key for it on the Keys page." : `AI is off: add a key for ${p.name} on the Keys page or in Settings.`, profile, routing };
  }
  const tools = pick ? (usableFor(pick.model, "tools") ? [pick] : []) : ctx.store.candidates("tools");
  const structured = pick ? (usableFor(pick.model, "structured") ? [pick] : []) : ctx.store.candidates("structured");
  // The route most likely to answer first: one whose keys are not rejected or cooling down.
  const ready = (c: Candidate) => ctx.store.usableKeys(c.provider.id, c.model.id).length > 0;
  const lead = tools.find(ready) ?? structured.find(ready) ?? tools[0] ?? structured[0] ?? first;
  const profile = profileOf(lead);
  if (!tools.length && !structured.length) {
    return { available: false as const, reason: "untested", message: `AI is off: test ${first.provider.name} in Settings first.`, profile, routing };
  }
  // Edit mode requires tool calling (architecture section 9).
  const edit = tools.length
    ? { available: true, message: null }
    : { available: false, message: `Edit needs a model that has shown tool calling. ${lead.provider.name} answers in Ask only.` };
  return { available: true as const, reason: null, message: null, profile, edit, routing };
}

/**
 * The router as a run's model (DEC-046): each step goes along the chain, preferring the route
 * that answered the previous step. `info` names the route that answered last.
 */
export function routerLlm(state: AppState, route: RouteRef | null | undefined): Llm {
  const ctx = aiContext(state);
  const availability = askAvailability(state, route);
  if (!availability.available) throw new NexusError("VALIDATION", availability.message, { reason: availability.reason });
  const p = availability.profile;
  const pinned = route ? chosen(ctx, route) : null;
  const structuredOk = pinned ? usableFor(pinned.model, "structured") : ctx.store.candidates("structured").length > 0;
  const info = {
    model: p.model, profileName: p.name, receivingHost: p.receivingHost, fixture: p.fixture,
    capabilities: { toolCalling: availability.edit.available ? "yes" : "no", structuredOutput: structuredOk ? "yes" : "no" },
  };
  let prefer: RouteRef | null = null;
  let last: RoutedResult | null = null;
  let totalMs = 0;
  let tokensIn: number | null = null;
  let tokensOut: number | null = null;
  const fallbacks: string[] = [];
  return {
    info,
    async chat(call) {
      const r = await routeChat(ctx.deps, call, { prefer, route: pinned ? { providerId: pinned.provider.id, modelId: pinned.model.id } : null, purpose: call.tools?.length ? "ask-tools" : "ask" });
      last = r;
      prefer = { providerId: r.route.providerId, modelId: r.route.modelId };
      info.model = r.route.modelId;
      info.profileName = r.route.providerName;
      info.receivingHost = r.route.receivingHost;
      info.fixture ||= r.fixture;
      totalMs += r.latencyMs;
      if (r.usage?.tokensIn != null) tokensIn = (tokensIn ?? 0) + r.usage.tokensIn;
      if (r.usage?.tokensOut != null) tokensOut = (tokensOut ?? 0) + r.usage.tokensOut;
      for (const a of r.attempts) if (a.outcome !== "ok" && a.outcome !== "no_key") fallbacks.push(`${a.provider} · ${a.model}: ${a.outcome.replace("_", " ")}`);
      return r;
    },
    trace: () => (last ? { provider: last.route.providerName, model: last.route.modelId, latencyMs: totalMs, tokensIn, tokensOut, fallbacks: fallbacks.slice(0, 8) } : null),
  };
}

export function askRoutes(state: AppState) {
  return (app: FastifyInstance, rc: RouteContext) => {
    const store = () => new ConversationStore(state.requireService());
    const id = (r: { params: unknown }) => (r.params as { id: string }).id;

    app.get("/api/v1/ask/status", async () => askAvailability(state));
    app.get("/api/v1/conversations", async () => ({ conversations: await store().list() }));
    app.patch("/api/v1/conversations/:id", async (request) => {
      const { title } = rc.parse(RenameConversation, request.body);
      await store().update(id(request), (c) => { c.title = title; });
      state.publish({ type: "conversations.changed" });
      return { ok: true };
    });
    app.delete("/api/v1/conversations/:id", async (request) => {
      const conversationId = id(request);
      if (busy.has(conversationId)) throw busyError();
      await store().remove(conversationId);
      state.publish({ type: "conversations.changed" });
      return { ok: true };
    });
    app.post("/api/v1/conversations", async (request, reply) => {
      const { title } = rc.parse(NewConversation, request.body);
      return reply.code(201).send(await store().create(title ?? ""));
    });
    const firstSends = new Map<string, { runId: string; started: Promise<StartedRun> }>();
    app.post("/api/v1/conversations/start", async (request, reply) => {
      const { question, mode, route, workspaceId, submitId } = rc.parse(FirstSend, request.body);
      const service = state.requireService();
      const verifyWorkspace = () => {
        if (state.service !== service || service.manifest.workspaceId !== workspaceId) {
          throw new NexusError("CONFLICT", "The workspace changed. Check where you want to send this message.", { reason: "workspace-changed" });
        }
      };
      verifyWorkspace();
      const conversationId = `cnv_${submitId}`;
      const runId = requestRunId([workspaceId, submitId, question, mode, route?.providerId, route?.modelId]);
      const conflict = () => new NexusError("CONFLICT", "That submission ID is already in use.");
      const key = `${workspaceId}/${submitId}`;
      const inFlight = firstSends.get(key);
      if (inFlight) {
        if (inFlight.runId !== runId) throw conflict();
        return reply.code(202).send(await inFlight.started);
      }
      const started = (async () => {
        const old = await new ConversationStore(service).get(conversationId).catch((error: unknown) => {
          if (error instanceof NexusError && error.code === "NOT_FOUND") return null;
          throw error;
        });
        await faultDelay("ask:before-first-admission");
        verifyWorkspace();
        if (old) {
          if (old.messages[0]?.role !== "user" || old.messages[0]?.runId !== runId) throw conflict();
          return { conversationId, runId };
        }
        if (!admitConversation(conversationId)) throw busyError();
        try {
          return await startRun(state, service, conversationId, question, mode, { runId, route, first: verifyWorkspace });
        } catch (error) {
          releaseConversation(conversationId);
          throw error;
        }
      })();
      firstSends.set(key, { runId, started });
      try {
        return reply.code(202).send(await started);
      } finally {
        firstSends.delete(key);
      }
    });

    app.get("/api/v1/conversations/:id", async (request) => {
      const c = await store().get(id(request));
      return { ...c, revision: conversationRevision(c), activeRun: [...runs.entries()].find(([, r]) => r.conversationId === c.id)?.[0]
        ?? c.messages.find((m) => m.authority === "agent" && m.status === "running")?.runId ?? null };
    });
    // Let Chat read this workspace in this conversation, or stop it (DEC-055). Reading only: the
    // read tools cannot write, and a drafted note is created only by the user's own click.
    app.post("/api/v1/conversations/:id/access", async (request) => {
      const body = rc.parse(z.strictObject({ workspace: z.boolean() }), request.body);
      const at = new Date().toISOString();
      await store().update(id(request), (c) => { c.access = { workspace: body.workspace, at }; });
      return { workspace: body.workspace, at };
    });
    app.post("/api/v1/ask-runs/:id/cancel", async (request) => {
      const run = runs.get(id(request));
      if (run) run.controller.abort();
      return { ok: true, wasRunning: !!run };
    });

    app.post("/api/v1/conversations/:id/replies", async (request, reply) => {
      const fields = rc.parse(ReplayRequest, request.body);
      const service = state.requireService();
      const conversationId = id(request);
      const { sourceQuestionId, baseRevision, action, question, submitId, route } = fields;
      const runId = requestRunId(["replay", service.manifest.workspaceId, conversationId, submitId, sourceQuestionId, baseRevision, action, question, route?.providerId, route?.modelId]);
      const verifyWorkspace = () => {
        if (state.service !== service) throw new NexusError("CONFLICT", "The workspace changed. Reopen the conversation.");
      };
      const c = await new ConversationStore(service).get(conversationId);
      verifyWorkspace();
      // A lost response can be retried after the original turn changed the revision.
      if (c.messages.some((m) => m.role === "user" && m.runId === runId)) {
        return reply.code(202).send({ conversationId, runId });
      }
      if (!admitConversation(conversationId)) throw busyError();
      try {
        requireRevision(c, baseRevision);
        const index = c.messages.findIndex((m) => m.id === sourceQuestionId && m.role === "user");
        const source = c.messages[index];
        const answer = source?.runId ? c.messages.slice(index + 1).find((m) => m.role === "assistant" && m.runId === source.runId) : null;
        if (!source?.text || !answer || answer.status === "running" || source.status !== "complete") {
          throw new NexusError("VALIDATION", "Choose a question whose answer has finished.");
        }
        if (source.authority === "edit" || answer.authority === "edit" || source.correctionOf || answer.correctionOf || answer.edit) {
          throw new NexusError("VALIDATION", "Edit requests and corrections use their own retry controls.");
        }
        if (source.authority === "agent" || answer.authority === "agent") {
          throw new NexusError("VALIDATION", "Send a new message with the agent selected to revisit this run.");
        }
        const mode = source.authority ?? "ask";
        const input = rc.parse(AskRequest, { question: question ?? source.text, mode, route });
        const started = await startRun(state, service, conversationId, input.question, mode, {
          runId, route, replay: { baseRevision, index, verifyWorkspace },
        });
        return reply.code(202).send(started);
      } catch (error) {
        releaseConversation(conversationId);
        throw error;
      }
    });

    app.post("/api/v1/conversations/:id/ask", async (request, reply) => {
      const { question, mode, route } = rc.parse(AskRequest, request.body);
      const service = state.requireService();
      const conversationId = id(request);
      // Admission: check and take the slot with no await in between (one run per conversation).
      if (busy.has(conversationId)) throw busyError();
      busy.add(conversationId);
      try {
        return reply.code(202).send(await startRun(state, service, conversationId, question, mode, { route: route ?? null }));
      } catch (e) {
        busy.delete(conversationId); // nothing was started: release the slot
        throw e;
      }
    });
  };
}

/**
 * Store the question and a running answer, then answer in the background. The caller holds
 * the conversation's slot in `busy`; once this returns, the background task owns it and
 * releases it only after the answer has been written.
 */
export async function startRun(state: AppState, service: WorkspaceService, conversationId: string, question: string, authority: "ask" | "edit" | "chat", extra: RunOptions = {}): Promise<StartedRun> {
  if (authority === "chat") return startChat(state, service, conversationId, question, extra);
  const conversations = new ConversationStore(service);
  const availability = askAvailability(state, extra.route);
  if (!availability.available) throw new NexusError("VALIDATION", availability.message, { reason: availability.reason });
  if (authority === "edit" && !availability.edit.available) throw new NexusError("VALIDATION", availability.edit.message!, { reason: "edit-needs-tools" });
  const ctx = aiContext(state);
  // The router answers the run; a chosen route pins it to one model (DEC-046).
  const llm = routerLlm(state, extra.route);
  const runId = extra.runId ?? newId("run");
  const correction = extra.correction;
  const engine = requireEngine(state);
  const workspace = readOnlyWorkspace(service, searchIndexFor(state), engine);
  const { pending, previous } = await recordTurn(conversations, conversationId, question, authority, runId, extra);
  const history = priorTurns(previous);
  const controller = new AbortController();
  runs.set(runId, { controller, conversationId, activity: "Starting" });
  state.publish({ type: "ask.progress", runId, conversationId, activity: "Starting" });

  // Edit runs write through the review engine only; the coordinator gets this callback and no
  // engine, so it cannot accept, reject or write anything else. A proposal made before a run
  // fails is still recorded on the answer, because its changes await review.
  // The engine is the one of the workspace this run started in. If that workspace has been
  // closed or replaced meanwhile, the proposal is refused rather than written elsewhere (R4-6).
  const made: { outcome: EditOutcome | null } = { outcome: null };
  const propose = authority === "edit"
    ? async (operations: ProposedOperation[]) => {
      await faultDelay("ask:before-propose");
      if (state.service !== service) {
        throw new NexusError("CONFLICT", "The workspace this question was asked in was closed or switched, so Nexus wrote nothing. Open it again and ask again.", { reason: "workspace-changed" });
      }
      // A correction may change only the disputed target: the engine refuses anything else, and
      // the refusal goes back to the model.
      const fixtureLabel = llm.info.fixture ? " (test double, not AI)" : "";
      const outcome = await engine.propose(
        { kind: "agent", label: `Edit by ${llm.info.model}${fixtureLabel}`, conversationId, model: llm.info.model }, operations, "agent",
        correction ? { supersedes: correction.changeId, correctionRunId: runId } : {},
      );
      made.outcome = editOutcome(outcome);
      return outcome;
    }
    : undefined;

  void (async () => {
    let update: Partial<Conversation["messages"][number]>;
    try {
      const result = await runAsk({
        workspace, question: correction?.modelQuestion ?? question, llm, signal: controller.signal, history,
        authority, propose, opPrefix: `op-${runId}`,
        onProgress: (p) => { state.publish({ type: "ask.progress", runId, conversationId, activity: p.activity }); },
      });
      update = {
        status: "complete", answer: result.answer, edit: result.edit,
        meta: { profileName: result.profileName, model: result.model, receivingHost: result.receivingHost, mode: result.mode, fixture: result.fixture, scopeNote: result.scopeNote, steps: result.steps, rejectedToolCalls: result.rejectedToolCalls, plainReplyIgnored: result.plainReplyIgnored, contextTurns: result.contextTurns, route: result.route },
      };
    } catch (e) {
      const err = e instanceof NexusError ? { code: e.code, message: e.message } : describeProviderError(e, ctx);
      update = { status: err.code === "CANCELLED" ? "cancelled" : "failed", error: err.code === "CANCELLED" ? { code: "CANCELLED", message: "You cancelled this question." } : err, edit: made.outcome };
      state.log(`ask: run ${update.status} (${err.code})`);
    } finally {
      runs.delete(runId);
    }
    // A correction that ended without a proposal says so on the rejected change; its reason stays.
    if (correction && !made.outcome) {
      const outcome = update.status === "complete"
        ? { state: "no-change" as const, message: update.answer?.insufficientReason ?? "Nexus finished without proposing a corrected change." }
        : { state: "failed" as const, message: update.status === "cancelled" ? "You cancelled the correction." : update.error?.message ?? "The correction run failed." };
      try { await correction.onEnd(runId, outcome); } catch (e) { state.log(`ask: could not record the correction outcome: ${(e as Error).message.slice(0, 120)}`); }
    }
    try {
      await conversations.update(conversationId, async (latest) => {
        const msg = latest.messages.find((m) => m.id === pending.id);
        if (msg) Object.assign(msg, update);
        latest.updatedAt = new Date().toISOString();
        await faultDelay("ask:before-answer-save");
      });
    } catch (e) {
      state.log(`ask: could not save the answer: ${(e as Error).message.slice(0, 120)}`);
    } finally {
      busy.delete(conversationId); // the answer is durable (or could not be saved): admit the next question
    }
    state.publish({ type: "ask.done", runId, conversationId });
  })();
  return { runId, conversationId };
}

function requireRevision(c: Conversation, revision: string) {
  if (conversationRevision(c) !== revision) {
    throw new NexusError("REVISION_MISMATCH", "The conversation changed. Reload the latest messages before sending again.");
  }
}

/** Save both messages as one update, including the initial creation when supplied. */
export async function recordTurn(store: ConversationStore, id: string, question: string, authority: NonNullable<Conversation["messages"][number]["authority"]>, runId: string, options: RunOptions & { agent?: Conversation["messages"][number]["agent"]; verify?: () => void; origin?: Conversation["messages"][number]["origin"] }) {
  const at = new Date().toISOString();
  // Corrections keep their binding so the existing retry still targets the same change.
  const bound = options.correction ? { correctionOf: options.correction.changeId } : {};
  const pending = { id: newId("msg"), role: "assistant" as const, at, runId, text: null, status: "running" as const, answer: null, meta: null, error: null, authority, ...bound, ...(options.agent ? { agent: options.agent } : {}), ...(options.origin ? { origin: options.origin } : {}) };
  let previous: Conversation["messages"] = [];
  const append = (c: Conversation) => {
    options.verify?.();
    const replay = options.replay;
    if (replay) {
      replay.verifyWorkspace();
      requireRevision(c, replay.baseRevision);
    }
    previous = replay ? c.messages.slice(0, replay.index) : c.messages;
    if (!c.messages.some((m) => m.role === "user") && c.title === "New conversation") c.title = question.slice(0, 80);
    const message = { ...pending, id: newId("msg"), role: "user" as const, text: question, status: "complete" as const };
    c.messages = [...c.messages, message, pending];
    c.updatedAt = at;
  };
  if (options.first) await store.createFirst(id, append, options.first);
  else await store.update(id, append);
  return { pending, previous };
}

/** A general chat turn (DEC-046): no workspace access, the reply kept as text. */
async function startChat(state: AppState, service: WorkspaceService, conversationId: string, question: string, options: RunOptions): Promise<StartedRun> {
  const route = options.route ?? null;
  const conversations = new ConversationStore(service);
  const availability = chatAvailability(state, route);
  if (!availability.available) throw new NexusError("VALIDATION", availability.message, { reason: "no-route" });
  const ctx = aiContext(state);
  const runId = options.runId ?? newId("run");
  const { pending, previous } = await recordTurn(conversations, conversationId, question, "chat", runId, options);
  const history = chatHistory(previous);
  // Read access is the user's choice for this conversation (DEC-055); without it, no read tools.
  const allowed = (await conversations.get(conversationId)).access?.workspace === true;
  const workspace = allowed ? readOnlyWorkspace(service, searchIndexFor(state), requireEngine(state)) : null;
  const controller = new AbortController();
  runs.set(runId, { controller, conversationId, activity: "Starting" });
  state.publish({ type: "ask.progress", runId, conversationId, activity: "Starting" });
  void (async () => {
    let update: Partial<Conversation["messages"][number]>;
    try {
      // Streamed text goes out as "ask.delta" at most ten times a second; the saved reply is final.
      let last = 0;
      let pendingText: string | null = null;
      let timer: NodeJS.Timeout | null = null;
      const flush = () => { timer = null; if (pendingText !== null) { state.publish({ type: "ask.delta", runId, conversationId, text: pendingText }); pendingText = null; last = Date.now(); } };
      const onDelta = (text: string) => {
        pendingText = text;
        if (timer) return;
        const wait = Math.max(0, 100 - (Date.now() - last));
        timer = setTimeout(flush, wait);
      };
      const r = await runChat(state, { question, history, route, workspace, service, signal: controller.signal, onDelta, onProgress: (activity) => state.publish({ type: "ask.progress", runId, conversationId, activity }) });
      if (timer) { clearTimeout(timer); flush(); }
      update = { status: "complete", text: r.text, meta: r.meta, chatTools: r.tools };
    } catch (e) {
      const err = e instanceof NexusError ? { code: e.code, message: e.message } : describeProviderError(e, ctx);
      update = { status: err.code === "CANCELLED" ? "cancelled" : "failed", error: err.code === "CANCELLED" ? { code: "CANCELLED", message: "You cancelled this question." } : err };
      state.log(`chat: run ${update.status} (${err.code})`);
    } finally {
      runs.delete(runId);
    }
    try {
      await conversations.update(conversationId, (latest) => {
        const msg = latest.messages.find((m) => m.id === pending.id);
        if (msg) Object.assign(msg, update);
        latest.updatedAt = new Date().toISOString();
      });
    } catch (e) {
      state.log(`chat: could not save the answer: ${(e as Error).message.slice(0, 120)}`);
    } finally {
      busy.delete(conversationId);
    }
    state.publish({ type: "ask.done", runId, conversationId });
  })();
  return { runId, conversationId };
}

/** Mark answers left "running" by a crash or restart as failed, so Retry is offered. */
export async function settleInterruptedRuns(service: WorkspaceService): Promise<void> {
  const store = new ConversationStore(service);
  for (const id of await service.listConversationIds()) {
    try {
      const c = await store.get(id);
      let changed = false;
      for (const m of c.messages) if (m.status === "running") { m.status = "failed"; m.error = { code: "INTERRUPTED", message: "Nexus stopped before this answer finished." }; changed = true; }
      if (changed) await store.save(c);
    } catch { /* skip */ }
  }
}
