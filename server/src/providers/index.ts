// Providers, keys and routing (PRD-074 to PRD-076, DEC-045, DEC-046). The /providers routes are
// the Settings form's single-key view, kept for compatibility; the /keys routes are the Keys page.
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { RouteContext } from "../app";
import { NexusError } from "../errors";
import type { AppState } from "../state";
import { ProviderError } from "./openai";
import { NewProfileRequest, PROVIDER_TEMPLATES } from "./profiles";
import { probeProfile } from "./probe";
import { UsageLog, type RouterDeps } from "./router";
import { redactSecrets, sanitiseDiagnostic } from "./sanitise.mjs";
import { ProviderStore, receivingHost, resolveCall, type ProviderEntry } from "./store";
import { KeyVault } from "./vault";
import { keysRoutes } from "./keysRoutes";

export interface Redactor { redact(text: string): string; sanitise(text: string | null, max?: number): string | null; known(): string[] }
export interface AiContext { store: ProviderStore; vault: KeyVault; usage: UsageLog; keys: Redactor; deps: RouterDeps; desktop: boolean }
const contexts = new WeakMap<AppState, AiContext>();

export async function installProviders(state: AppState): Promise<AiContext> {
  const vault = await KeyVault.open(state.profileDir, { log: state.log });
  const store = await ProviderStore.load(state.profileDir, vault, state.log);
  const keys: Redactor = {
    known: () => vault.known(),
    redact: (text) => redactSecrets(text, vault.known()),
    sanitise: (text, max = 400) => (text === null ? null : sanitiseDiagnostic(text, { keys: vault.known(), max }) || null),
  };
  const usage = UsageLog.for(state.profileDir);
  const ctx: AiContext = { store, vault, usage, keys, deps: { store, usage, known: keys.known }, desktop: process.env.NEXUS_DESKTOP === "1" };
  contexts.set(state, ctx);
  state.addLogRedactor((line) => keys.redact(line));
  return ctx;
}

export function aiContext(state: AppState): AiContext {
  const ctx = contexts.get(state);
  if (!ctx) throw new NexusError("INTERNAL", "Providers are not initialised.");
  return ctx;
}

/**
 * Messages from Electron main over the private utilityProcess port. Since DEC-045 the service's
 * vault holds every key; main only forwards keys it kept in secrets.bin before, once, so they
 * move into the vault.
 */
export function handleParentMessage(state: AppState, data: unknown): void {
  const ctx = contexts.get(state);
  const m = data as { type?: string; profileId?: string; key?: string };
  if (!ctx || typeof m?.profileId !== "string" || m.type !== "provider-key" || typeof m.key !== "string") return;
  const providerId = m.profileId;
  const key = m.key;
  void (async () => {
    try {
      if (!ctx.store.providers().some((p) => p.id === providerId) || ctx.store.keysFor(providerId).length) return;
      await ctx.store.setPrimaryKey(providerId, key);
      state.log("providers: moved a desktop key into the key vault");
      state.publish({ type: "keys.changed" });
    } catch { state.log("providers: ignored an invalid key from the desktop app"); }
  })();
}

export const storageLabel = (ctx: AiContext) => (ctx.vault.protection() === "windows" ? "os-protected" : "file");

/** The Settings list's view of a provider: its first model and first key, as one "profile". */
export function profileView(ctx: AiContext, p: ProviderEntry) {
  const model = p.models[0];
  const hasKey = !!ctx.store.primaryKey(p.id);
  const capabilities = {
    toolCalling: model?.toolCalling ?? "unknown", structuredOutput: model?.structuredOutput ?? "unknown",
    testedAt: model?.testedAt ?? null, detail: ctx.keys.sanitise(model?.detail ?? null), fixture: model?.fixture ?? false,
  };
  return {
    id: p.id, name: p.name, baseUrl: p.baseUrl, model: model?.id ?? "", createdAt: p.createdAt, catalogueId: p.catalogueId, enabled: p.enabled,
    capabilities, hasKey, keyStorage: hasKey ? storageLabel(ctx) : null, keyCount: ctx.store.keysFor(p.id).length, receivingHost: receivingHost(p.baseUrl),
  };
}

export function describeProviderError(e: unknown, ctx: AiContext): { code: string; message: string } {
  if (e instanceof ProviderError) {
    const message = ctx.keys.sanitise(e.message, 400) ?? "The provider returned an error.";
    const code = { auth: "PROVIDER_AUTH", rate_limit: "PROVIDER_RATE_LIMITED", timeout: "PROVIDER_TIMEOUT", cancelled: "CANCELLED", network: "PROVIDER_UNREACHABLE", http: "PROVIDER_ERROR", bad_response: "PROVIDER_BAD_RESPONSE" }[e.kind];
    return { code, message };
  }
  return { code: "INTERNAL", message: "Something went wrong while talking to the provider." };
}

/** Probe a provider's model with its first usable key, and save what was learned. */
export async function testModel(ctx: AiContext, providerId: string, modelId: string) {
  const p = ctx.store.provider(providerId);
  const model = ctx.store.model(p.id, modelId);
  const keyEntry = ctx.store.usableKeys(p.id, modelId)[0] ?? ctx.store.primaryKey(p.id);
  const secret = keyEntry ? ctx.store.secret(keyEntry.id) : null;
  if (!keyEntry || !secret) throw new NexusError("VALIDATION", "Add a key for this provider first.");
  try {
    const { baseUrl, bearer } = resolveCall(p, secret);
    const caps = await probeProfile({ baseUrl, model: model.id }, bearer);
    await ctx.store.updateModel(p.id, model.id, { ...caps, detail: ctx.keys.sanitise(caps.detail) });
    await ctx.store.setHealth(keyEntry.id, { status: "healthy", checkedAt: new Date().toISOString(), latencyMs: null, detail: null });
    return ctx.store.model(p.id, model.id);
  } catch (e) {
    const err = describeProviderError(e, ctx);
    await ctx.store.updateModel(p.id, model.id, { testedAt: new Date().toISOString(), detail: err.message, toolCalling: "error", structuredOutput: "error" });
    if (e instanceof ProviderError && e.kind === "auth") await ctx.store.setHealth(keyEntry.id, { status: "auth_failed", checkedAt: new Date().toISOString(), latencyMs: null, detail: err.message });
    throw new NexusError("VALIDATION", err.message, { providerCode: err.code });
  }
}

const SessionKeyRequest = z.strictObject({ key: z.string().min(1).max(500) });

export function providerRoutes(state: AppState) {
  return (app: FastifyInstance, rc: RouteContext) => {
    const id = (r: { params: unknown }) => (r.params as { id: string }).id;
    const changed = () => state.publish({ type: "keys.changed" });
    app.get("/api/v1/providers", async () => {
      const ctx = aiContext(state);
      return {
        selectedId: ctx.store.inUse()?.provider.id ?? null,
        routingMode: ctx.store.routing().mode,
        profiles: ctx.store.providers().map((p) => profileView(ctx, p)),
        templates: PROVIDER_TEMPLATES,
        keyStorage: storageLabel(ctx),
        desktopKeys: false,
      };
    });
    app.post("/api/v1/providers", async (request, reply) => {
      const ctx = aiContext(state);
      const input = rc.parse(NewProfileRequest, request.body);
      const p = await ctx.store.addProvider({
        name: input.name, baseUrl: input.baseUrl,
        models: [{ id: input.model, enabled: true, toolCalling: "unknown", structuredOutput: "unknown", testedAt: null, detail: null, fixture: false, source: "manual" }],
      });
      changed();
      return reply.code(201).send(profileView(ctx, p));
    });
    app.delete("/api/v1/providers/:id", async (request) => {
      await aiContext(state).store.removeProvider(id(request));
      changed();
      return { ok: true };
    });
    app.post("/api/v1/providers/:id/select", async (request) => {
      const ctx = aiContext(state);
      await ctx.store.pin(id(request));
      changed();
      return profileView(ctx, ctx.store.provider(id(request)));
    });
    // The Settings form's key: stored in the key vault (DEC-045), so it survives a restart.
    app.put("/api/v1/providers/:id/session-key", async (request) => {
      const ctx = aiContext(state);
      ctx.store.provider(id(request));
      const { key } = rc.parse(SessionKeyRequest, request.body);
      await ctx.store.setPrimaryKey(id(request), key);
      changed();
      return profileView(ctx, ctx.store.provider(id(request)));
    });
    app.delete("/api/v1/providers/:id/session-key", async (request) => {
      const ctx = aiContext(state);
      const k = ctx.store.keysFor(id(request))[0];
      if (k) await ctx.store.removeKey(k.id);
      changed();
      return { ok: true };
    });
    app.post("/api/v1/providers/:id/test", async (request) => {
      const ctx = aiContext(state);
      const p = ctx.store.provider(id(request));
      if (!p.models[0]) throw new NexusError("VALIDATION", "This provider has no model to test.");
      if (!ctx.store.primaryKey(p.id)) throw new NexusError("VALIDATION", "Add a key for this profile first.");
      try { await testModel(ctx, p.id, p.models[0].id); } finally { changed(); }
      return { profile: profileView(ctx, ctx.store.provider(p.id)) };
    });
    keysRoutes(state)(app, rc);
  };
}
