// The fallback router (DEC-046): one request tried across the chain of provider models, and
// across each provider's keys. Rate-limited keys cool down, rejected keys are marked, models that
// refuse tools or a response format are marked, and the next route is tried. A pinned route is
// tried alone, with the adapter's own retries, exactly as a single profile was before.
import { appendFile, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { NexusError } from "../errors";
import { catalogueEntry } from "./catalogue";
import { ProviderError, chat, type ChatMessage, type ChatRequest, type ChatResult } from "./openai";
import { sanitiseDiagnostic } from "./sanitise.mjs";
import { receivingHost, resolveCall, usableFor, type Candidate, type KeyEntry, type Need, type ProviderEntry, type ProviderStore } from "./store";

export interface RouteInfo { providerId: string; providerName: string; catalogueId: string | null; modelId: string; keyId: string; keyLabel: string; receivingHost: string }
export interface Attempt { provider: string; model: string; key: string | null; outcome: "ok" | "auth" | "rate_limited" | "unsupported" | "error" | "no_key"; detail: string | null; ms: number }
export interface RoutedResult extends ChatResult { route: RouteInfo; attempts: Attempt[]; latencyMs: number }

export interface RoutedCall {
  messages: ChatMessage[];
  tools?: ChatRequest["tools"];
  toolChoice?: unknown;
  responseFormat?: unknown;
  signal?: AbortSignal;
  timeoutMs?: number;
  maxTokens?: number;
  onRetry?: (why: string) => void;
  /** Stream a plain reply: the text so far. Once text has arrived, a failure is not retried elsewhere. */
  onDelta?: (textSoFar: string) => void;
}

/** Headers OpenRouter asks applications to send; harmless elsewhere. */
export const appHeaders = (provider: Pick<ProviderEntry, "catalogueId">): Record<string, string> =>
  provider.catalogueId === "openrouter" ? { "HTTP-Referer": "https://github.com/WilliamKyaww/Kiro-Nexus", "X-Title": "Nexus" } : {};

const UNSUPPORTED = /tool|function|response_format|json_schema|structured|not support|unsupported/i;

export class UsageLog {
  constructor(private readonly file: string) {}
  static for(profileDir: string) { return new UsageLog(join(profileDir, "usage.jsonl")); }
  async append(entry: { at: string; providerId: string; provider: string; model: string; keyId: string | null; outcome: Attempt["outcome"]; ms: number; tokensIn: number | null; tokensOut: number | null; purpose: string }): Promise<void> {
    try {
      await mkdir(join(this.file, ".."), { recursive: true });
      await appendFile(this.file, JSON.stringify(entry) + "\n");
      // Keep the log bounded: past 2 MB, keep the newer half.
      const s = await stat(this.file);
      if (s.size > 2_000_000) {
        const lines = (await readFile(this.file, "utf8")).trim().split("\n");
        await writeFile(this.file, lines.slice(Math.floor(lines.length / 2)).join("\n") + "\n");
      }
    } catch { /* usage is best effort */ }
  }
  async read(sinceMs: number): Promise<Array<Record<string, unknown>>> {
    try {
      const since = Date.now() - sinceMs;
      return (await readFile(this.file, "utf8")).trim().split("\n").flatMap((l) => {
        try { const e = JSON.parse(l) as Record<string, unknown>; return Date.parse(String(e.at)) >= since ? [e] : []; } catch { return []; }
      });
    } catch { return []; }
  }
}

export interface RouterDeps { store: ProviderStore; usage?: UsageLog; known?: () => string[] }

/** What a run needs from its model, from the request it sends. */
export const needOf = (call: RoutedCall): Need => (call.tools?.length ? "tools" : call.responseFormat ? "structured" : "text");

/**
 * Try the request along the routes. `prefer` keeps a run on the route that answered its last
 * step when that route still works. `route` pins this one call to a model (the chat sidebar's
 * choice); otherwise the profile's routing applies.
 */
export async function routeChat(deps: RouterDeps, call: RoutedCall, opts: { prefer?: { providerId: string; modelId: string } | null; route?: { providerId: string; modelId: string } | null; purpose?: string } = {}): Promise<RoutedResult> {
  const { store } = deps;
  const need = needOf(call);
  let candidates: Candidate[];
  if (opts.route) {
    const provider = store.provider(opts.route.providerId);
    const model = store.model(provider.id, opts.route.modelId);
    candidates = [{ provider, model }];
  } else candidates = store.candidates(need);
  if (opts.prefer) {
    const i = candidates.findIndex((c) => c.provider.id === opts.prefer!.providerId && c.model.id === opts.prefer!.modelId);
    if (i > 0) candidates = [candidates[i]!, ...candidates.slice(0, i), ...candidates.slice(i + 1)];
  }
  if (!candidates.length) {
    throw new NexusError("VALIDATION", need === "tools"
      ? "No switched-on model can use tools. Switch on a key for a tool-capable model on the Keys page."
      : "No switched-on provider has a working key. Add or switch on a key on the Keys page.", { reason: "no-route" });
  }
  const single = candidates.length === 1;
  const attempts: Attempt[] = [];
  const started = Date.now();
  let last: unknown = null;
  for (const { provider, model } of candidates) {
    let keys = store.usableKeys(provider.id, model.id);
    // The only route: try a rejected or cooling key anyway, so the provider's own answer is shown.
    if (!keys.length && single) keys = store.keysFor(provider.id).filter((k) => k.enabled && store.secret(k.id) && (!k.modelScope || k.modelScope.includes(model.id)));
    if (!keys.length) { attempts.push({ provider: provider.name, model: model.id, key: null, outcome: "no_key", detail: "No usable key (switched off, cooling down or rejected).", ms: 0 }); continue; }
    for (const key of single ? keys : keys.slice(0, 3)) {
      const secret = store.secret(key.id);
      if (!secret) continue;
      const t0 = Date.now();
      let streamed = false;
      try {
        const { baseUrl, bearer } = resolveCall(provider, secret);
        if (attempts.length) call.onRetry?.(`Trying ${provider.name} · ${model.id}`);
        const r = await chat({
          baseUrl, model: model.id, key: bearer, messages: call.messages, tools: call.tools, toolChoice: call.toolChoice, responseFormat: call.responseFormat,
          signal: call.signal, timeoutMs: call.timeoutMs, maxTokens: call.maxTokens, headers: appHeaders(provider),
          onDelta: call.onDelta ? (t) => { streamed = true; call.onDelta!(t); } : undefined,
          // A pinned or only route keeps the adapter's retries; a chain retries by moving on.
          maxRetries: single && keys.length === 1 ? undefined : 0, onRetry: call.onRetry,
        });
        const ms = Date.now() - t0;
        attempts.push({ provider: provider.name, model: model.id, key: key.label, outcome: "ok", detail: null, ms });
        await store.setHealth(key.id, { status: "healthy", checkedAt: new Date().toISOString(), latencyMs: ms, detail: null }, null, true);
        if (r.fixture && !model.fixture) await store.updateModel(provider.id, model.id, { fixture: true });
        await deps.usage?.append({ at: new Date().toISOString(), providerId: provider.id, provider: provider.name, model: model.id, keyId: key.id, outcome: "ok", ms, tokensIn: r.usage?.tokensIn ?? null, tokensOut: r.usage?.tokensOut ?? null, purpose: opts.purpose ?? need });
        return { ...r, route: routeInfo(provider, model.id, key), attempts, latencyMs: Date.now() - started };
      } catch (e) {
        const ms = Date.now() - t0;
        if (e instanceof ProviderError && e.kind === "cancelled") throw e;
        if (e instanceof NexusError) throw e;
        last = e;
        const err = e instanceof ProviderError ? e : new ProviderError("network", "Could not reach the provider.");
        const detail = sanitiseDiagnostic(err.message, { keys: [secret, ...(deps.known?.() ?? [])], max: 200 }) || null;
        const outcome = await settle(deps, provider, model.id, key, err, call, detail);
        attempts.push({ provider: provider.name, model: model.id, key: key.label, outcome, detail, ms });
        await deps.usage?.append({ at: new Date().toISOString(), providerId: provider.id, provider: provider.name, model: model.id, keyId: key.id, outcome, ms, tokensIn: null, tokensOut: null, purpose: opts.purpose ?? need });
        if (streamed) throw err; // part of a reply was shown: never splice another model's onto it
        if (outcome === "auth" || outcome === "rate_limited") continue; // next key of this provider
        break; // next route
      }
    }
  }
  if (single && last) throw last;
  const tried = attempts.filter((a) => a.outcome !== "no_key").length;
  if (last instanceof ProviderError) {
    throw new ProviderError(last.kind, `${tried ? `All ${tried} route${tried === 1 ? "" : "s"} failed.` : "No route could be tried."} Last: ${last.message}`, last.status, last.retryAfterMs);
  }
  throw new NexusError("VALIDATION", "Every route was skipped: no key is usable right now (switched off, cooling down after a rate limit, or rejected).", { reason: "no-route" });
}

async function settle(deps: RouterDeps, provider: ProviderEntry, modelId: string, key: KeyEntry, err: ProviderError, call: RoutedCall, detail: string | null): Promise<Attempt["outcome"]> {
  const now = new Date();
  if (err.kind === "auth") {
    await deps.store.setHealth(key.id, { status: "auth_failed", checkedAt: now.toISOString(), latencyMs: null, detail });
    return "auth";
  }
  if (err.kind === "rate_limit") {
    const wait = Math.min(Math.max(err.retryAfterMs ?? 60_000, 5_000), 15 * 60_000);
    await deps.store.setHealth(key.id, { status: "rate_limited", checkedAt: now.toISOString(), latencyMs: null, detail }, new Date(now.getTime() + wait).toISOString());
    return "rate_limited";
  }
  if (err.kind === "http" && err.status !== null && err.status >= 400 && err.status < 500 && UNSUPPORTED.test(err.message)) {
    if (call.tools?.length) await deps.store.updateModel(provider.id, modelId, { toolCalling: "no", detail });
    else if (call.responseFormat) await deps.store.updateModel(provider.id, modelId, { structuredOutput: "no", detail });
    return "unsupported";
  }
  return "error";
}

const routeInfo = (provider: ProviderEntry, modelId: string, key: KeyEntry): RouteInfo => ({
  providerId: provider.id, providerName: provider.name, catalogueId: provider.catalogueId, modelId, keyId: key.id, keyLabel: key.label,
  receivingHost: receivingHost(provider.baseUrl),
});

/** GET {baseUrl}/models with a key: the ids the key can use. */
export async function listModels(provider: ProviderEntry, secret: string, signal?: AbortSignal): Promise<string[]> {
  const { baseUrl, bearer } = resolveCall(provider, secret);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  signal?.addEventListener("abort", () => controller.abort(), { once: true });
  try {
    let res: Response;
    try {
      res = await fetch(`${baseUrl}/models`, { headers: { authorization: `Bearer ${bearer}`, ...appHeaders(provider) }, signal: controller.signal });
    } catch {
      throw new ProviderError("network", "Could not reach the provider.");
    }
    if (res.status === 401 || res.status === 403) throw new ProviderError("auth", "The provider rejected the key.", res.status);
    if (res.status === 429) throw new ProviderError("rate_limit", "The provider is rate limiting requests.", 429);
    if (!res.ok) throw new ProviderError("http", `The provider refused the model list (${res.status}).`, res.status);
    const body = await res.json().catch(() => null) as { data?: Array<{ id?: unknown }> ; models?: Array<{ id?: unknown; name?: unknown }> } | null;
    const list = body?.data ?? body?.models ?? [];
    // Google lists "models/gemini-…"; its OpenAI-compatible chat endpoint takes the bare name.
    const ids = list.map((m) => String(m.id ?? (m as { name?: unknown }).name ?? "").replace(/^models\//, "")).filter((id) => id && id.length <= 200);
    return [...new Set(ids)];
  } finally {
    clearTimeout(timer);
  }
}

export interface CheckResult { status: KeyEntry["health"]["status"]; latencyMs: number | null; detail: string | null; model: string | null }

/**
 * Check one key: a tiny chat request to the first model the key may use (a model list alone
 * proves nothing on providers that list models without a key). Regional alternates are tried
 * when the main address rejects the key or cannot be reached.
 */
export async function checkKey(deps: RouterDeps, keyId: string, signal?: AbortSignal): Promise<CheckResult> {
  const { store } = deps;
  const key = store.key(keyId);
  const provider = store.provider(key.providerId);
  const secret = store.secret(key.id);
  const stamp = new Date().toISOString();
  if (!secret) {
    const r: CheckResult = { status: "error", latencyMs: null, detail: "This key could not be read on this computer. Paste it again.", model: null };
    await store.setHealth(key.id, { status: r.status, checkedAt: stamp, latencyMs: null, detail: r.detail });
    return r;
  }
  if (provider.baseUrl.includes("example.invalid")) {
    const r: CheckResult = { status: "error", latencyMs: null, detail: `Add ${provider.name}'s base URL first.`, model: null };
    await store.setHealth(key.id, { status: r.status, checkedAt: stamp, latencyMs: null, detail: r.detail });
    return r;
  }
  if (!provider.models.length && catalogueEntry(provider.catalogueId)?.listsModels !== false) {
    try { await store.mergeFetchedModels(provider.id, await listModels(provider, secret, signal)); } catch { /* the chat check reports it */ }
  }
  const inChain = store.routing().chain.filter((c) => c.providerId === provider.id).map((c) => c.modelId);
  const pool = provider.models.filter((m) => m.enabled && (!key.modelScope || key.modelScope.includes(m.id)));
  const model = pool.find((m) => inChain.includes(m.id)) ?? pool.find((m) => usableFor(m, "text")) ?? pool[0];
  const bases = [provider.baseUrl, ...(catalogueEntry(provider.catalogueId)?.alternateBaseUrls ?? [])];
  let result: CheckResult = { status: "error", latencyMs: null, detail: "No model is listed for this provider. Refresh its models.", model: null };
  for (const base of bases) {
    const t0 = Date.now();
    try {
      if (!model) {
        await listModels({ ...provider, baseUrl: base }, secret, signal);
        result = { status: "healthy", latencyMs: Date.now() - t0, detail: "The model list answered; no model to test yet.", model: null };
      } else {
        const { baseUrl, bearer } = resolveCall({ baseUrl: base }, secret);
        await chat({ baseUrl, model: model.id, key: bearer, messages: [{ role: "user", content: "Reply with OK." }], maxTokens: 16, timeoutMs: 30_000, maxRetries: 0, signal, headers: appHeaders(provider) });
        result = { status: "healthy", latencyMs: Date.now() - t0, detail: null, model: model.id };
      }
      if (base !== provider.baseUrl) await store.updateProvider(provider.id, { baseUrl: base });
      break;
    } catch (e) {
      if (e instanceof ProviderError && e.kind === "cancelled") throw e;
      const err = e instanceof ProviderError ? e : new ProviderError("network", (e as Error).message);
      const detail = sanitiseDiagnostic(err.message, { keys: [secret, ...(deps.known?.() ?? [])], max: 300 }) || null;
      result = {
        status: err.kind === "auth" ? "auth_failed" : err.kind === "rate_limit" ? "rate_limited" : "error",
        latencyMs: Date.now() - t0, detail, model: model?.id ?? null,
      };
      // Only an address problem is worth another address.
      if (!(err.kind === "auth" || err.kind === "network" || (err.kind === "http" && err.status === 404))) break;
    }
  }
  const cooldown = result.status === "rate_limited" ? new Date(Date.now() + 60_000).toISOString() : null;
  await store.setHealth(key.id, { status: result.status, checkedAt: stamp, latencyMs: result.latencyMs, detail: result.detail }, cooldown);
  await deps.usage?.append({ at: stamp, providerId: provider.id, provider: provider.name, model: result.model ?? "", keyId: key.id, outcome: result.status === "healthy" ? "ok" : result.status === "auth_failed" ? "auth" : result.status === "rate_limited" ? "rate_limited" : "error", ms: result.latencyMs ?? 0, tokensIn: null, tokensOut: null, purpose: "check" });
  return result;
}
