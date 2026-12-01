// The Keys page API (DEC-045). Only reveal and export return a key, and only on the user's
// explicit action; neither response is cached or logged.
import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import type { RouteContext } from "../app";
import { NexusError } from "../errors";
import type { AppState } from "../state";
import { CATALOGUE, catalogueEntry } from "./catalogue";
import { exportEnv, exportJson, importKeys, parseImport } from "./importKeys";
import { aiContext, storageLabel, testModel, type AiContext } from "./index";
import { checkKey, listModels } from "./router";
import { ProviderError } from "./openai";
import { RouteRef, Routing, receivingHost, type KeyEntry, type ProviderEntry } from "./store";

const AddKey = z.strictObject({
  catalogueId: z.string().max(40).optional(),
  providerId: z.string().max(40).optional(),
  custom: z.strictObject({ name: z.string().trim().min(1).max(80), baseUrl: z.string().trim().min(1).max(300), model: z.string().trim().max(200).optional() }).optional(),
  label: z.string().trim().max(80).optional(),
  key: z.string().min(1).max(500),
});
const PatchKey = z.strictObject({
  label: z.string().trim().min(1).max(80).optional(),
  enabled: z.boolean().optional(),
  flagged: z.boolean().optional(),
  note: z.string().max(300).nullable().optional(),
  modelScope: z.array(z.string().max(200)).max(200).nullable().optional(),
  key: z.string().min(1).max(500).optional(),
});
const PatchProvider = z.strictObject({ name: z.string().trim().min(1).max(80).optional(), baseUrl: z.string().trim().min(1).max(300).optional(), enabled: z.boolean().optional() });
const ModelRef = z.strictObject({ modelId: z.string().trim().min(1).max(200) });
const PatchModel = z.strictObject({ modelId: z.string().min(1).max(200), enabled: z.boolean().optional(), inChain: z.boolean().optional() });
const ImportBody = z.strictObject({ text: z.string().min(1).max(200_000) });
const ExportBody = z.strictObject({ format: z.enum(["env", "json"]) });
const CheckAll = z.strictObject({ providerId: z.string().optional(), includeDisabled: z.boolean().optional() }).optional();
const UseRoute = z.strictObject({ mode: z.enum(["auto", "pinned"]), pinned: RouteRef.nullable().optional() });

export function keyView(ctx: AiContext, k: KeyEntry) {
  return {
    id: k.id, providerId: k.providerId, label: k.label, hint: k.hint, enabled: k.enabled, flagged: k.flagged, note: k.note, modelScope: k.modelScope,
    health: { ...k.health, detail: ctx.keys.sanitise(k.health.detail) }, cooldownUntil: k.cooldownUntil, lastUsedAt: k.lastUsedAt, createdAt: k.createdAt,
    readable: ctx.store.secret(k.id) !== null,
  };
}

export function providerFullView(ctx: AiContext, p: ProviderEntry) {
  const cat = catalogueEntry(p.catalogueId);
  const chain = ctx.store.routing().chain;
  return {
    id: p.id, catalogueId: p.catalogueId, name: p.name, baseUrl: p.baseUrl, receivingHost: receivingHost(p.baseUrl), enabled: p.enabled,
    models: p.models.map((m) => ({ ...m, detail: ctx.keys.sanitise(m.detail), inChain: chain.some((c) => c.providerId === p.id && c.modelId === m.id) })),
    modelsFetchedAt: p.modelsFetchedAt, signUpUrl: cat?.signUpUrl ?? null, docsUrl: cat?.docsUrl ?? null, note: cat?.note ?? null,
    needsBaseUrl: p.baseUrl.includes("example.invalid"), listsModels: cat?.listsModels ?? true, accountKey: p.baseUrl.includes("{account}"),
    keys: ctx.store.keysFor(p.id).map((k) => keyView(ctx, k)),
  };
}

export function keysView(ctx: AiContext) {
  const providers = ctx.store.providers();
  const inUse = ctx.store.inUse();
  return {
    storage: storageLabel(ctx),
    providers: providers.map((p) => providerFullView(ctx, p)),
    routing: ctx.store.routing(),
    inUse: inUse ? { providerId: inUse.provider.id, modelId: inUse.model.id } : null,
    catalogue: {
      total: CATALOGUE.length,
      configured: CATALOGUE.length - ctx.store.unconfigured().length,
      unconfigured: ctx.store.unconfigured().map((c) => ({ id: c.id, name: c.name, signUpUrl: c.signUpUrl, note: c.note, accountKey: c.baseUrl.includes("{account}"), keyOptional: !!c.keyOptional })),
    },
  };
}

const noStore = (reply: FastifyReply) => reply.header("cache-control", "no-store").header("pragma", "no-cache");

export function keysRoutes(state: AppState) {
  return (app: FastifyInstance, rc: RouteContext) => {
    const id = (r: { params: unknown }) => (r.params as { id: string }).id;
    const changed = () => state.publish({ type: "keys.changed" });

    app.get("/api/v1/keys", async () => keysView(aiContext(state)));

    app.post("/api/v1/keys", async (request, reply) => {
      const ctx = aiContext(state);
      const body = rc.parse(AddKey, request.body);
      let providerId = body.providerId;
      if (!providerId && body.catalogueId) {
        const cat = catalogueEntry(body.catalogueId);
        if (!cat) throw new NexusError("VALIDATION", "Unknown provider.");
        providerId = (await ctx.store.ensureCatalogueProvider(cat)).id;
      }
      if (!providerId && body.custom) {
        const model = body.custom.model?.trim();
        providerId = (await ctx.store.addProvider({
          name: body.custom.name, baseUrl: body.custom.baseUrl,
          models: model ? [{ id: model, enabled: true, toolCalling: "unknown", structuredOutput: "unknown", testedAt: null, detail: null, fixture: false, source: "manual" }] : [],
        })).id;
      }
      if (!providerId) throw new NexusError("VALIDATION", "Choose a provider for this key.");
      const label = body.label || catalogueEntry(ctx.store.provider(providerId).catalogueId)?.envNames[0]?.concat("_KEY");
      const key = await ctx.store.addKey(providerId, body.key, { label });
      changed();
      // Check the new key straight away, as the Keys page shows its health.
      void checkKey(ctx.deps, key.id).then(changed, changed);
      return reply.code(201).send(keyView(ctx, ctx.store.key(key.id)));
    });

    app.patch("/api/v1/keys/:id", async (request) => {
      const ctx = aiContext(state);
      const body = rc.parse(PatchKey, request.body);
      const { key: secret, ...rest } = body;
      const k = await ctx.store.updateKey(id(request), { ...rest, ...(secret !== undefined ? { secret } : {}) });
      changed();
      return keyView(ctx, k);
    });

    app.delete("/api/v1/keys/:id", async (request) => {
      await aiContext(state).store.removeKey(id(request));
      changed();
      return { ok: true };
    });

    app.post("/api/v1/keys/:id/reveal", async (request, reply) => {
      const ctx = aiContext(state);
      const k = ctx.store.key(id(request));
      const secret = ctx.store.secret(k.id);
      if (!secret) throw new NexusError("VALIDATION", "This key cannot be read on this computer. Paste it again.");
      return noStore(reply).send({ id: k.id, key: secret });
    });

    app.post("/api/v1/keys/:id/check", async (request) => {
      const ctx = aiContext(state);
      try {
        const result = await checkKey(ctx.deps, id(request));
        return { key: keyView(ctx, ctx.store.key(id(request))), result: { ...result, detail: ctx.keys.sanitise(result.detail) } };
      } finally { changed(); }
    });

    app.post("/api/v1/keys/check-all", async (request) => {
      const ctx = aiContext(state);
      const body = rc.parse(CheckAll, request.body ?? {}) ?? {};
      // Switched-off keys and providers are skipped unless asked (test those one at a time).
      const keys = ctx.store.keys().filter((k) => (!body.providerId || k.providerId === body.providerId)
        && (body.includeDisabled || (k.enabled && ctx.store.provider(k.providerId).enabled)));
      let next = 0;
      const results: Array<{ id: string; status: string }> = [];
      const worker = async () => {
        while (next < keys.length) {
          const k = keys[next++]!;
          try { results.push({ id: k.id, status: (await checkKey(ctx.deps, k.id)).status }); }
          catch { results.push({ id: k.id, status: "error" }); }
          changed();
        }
      };
      await Promise.all(Array.from({ length: Math.min(4, keys.length) }, worker));
      return { checked: results.length, healthy: results.filter((r) => r.status === "healthy").length, results };
    });

    app.post("/api/v1/keys/import", async (request) => {
      const ctx = aiContext(state);
      const { text } = rc.parse(ImportBody, request.body);
      const items = parseImport(text);
      if (!items.length) throw new NexusError("VALIDATION", "No keys found. Paste lines such as GROQ_KEY=… or a Nexus key export.");
      const summary = await importKeys(ctx.store, items);
      changed();
      state.log(`keys: imported ${summary.added.length} key(s), ${summary.duplicates.length} already present, ${summary.skipped.length} skipped`);
      return summary;
    });

    app.post("/api/v1/keys/export", async (request, reply) => {
      const ctx = aiContext(state);
      const { format } = rc.parse(ExportBody, request.body);
      const content = format === "env" ? exportEnv(ctx.store) : exportJson(ctx.store);
      return noStore(reply).send({ filename: format === "env" ? "nexus-keys.env" : "nexus-keys.json", content });
    });

    // ---------- providers and models ----------
    app.patch("/api/v1/key-providers/:id", async (request) => {
      const ctx = aiContext(state);
      const p = await ctx.store.updateProvider(id(request), rc.parse(PatchProvider, request.body));
      changed();
      return providerFullView(ctx, p);
    });
    app.delete("/api/v1/key-providers/:id", async (request) => {
      await aiContext(state).store.removeProvider(id(request));
      changed();
      return { ok: true };
    });
    app.post("/api/v1/key-providers/:id/models/refresh", async (request) => {
      const ctx = aiContext(state);
      const p = ctx.store.provider(id(request));
      const key = ctx.store.keysFor(p.id).find((k) => ctx.store.secret(k.id));
      if (!key && !catalogueEntry(p.catalogueId)?.keyOptional) throw new NexusError("VALIDATION", "Add a key for this provider first.");
      try {
        const ids = await listModels(p, key ? ctx.store.secret(key.id)! : "none");
        const r = await ctx.store.mergeFetchedModels(p.id, ids);
        changed();
        return r;
      } catch (e) {
        if (e instanceof ProviderError) throw new NexusError("VALIDATION", ctx.keys.sanitise(e.message) ?? "The provider refused the model list.");
        throw e;
      }
    });
    app.post("/api/v1/key-providers/:id/models", async (request) => {
      const ctx = aiContext(state);
      const { modelId } = rc.parse(ModelRef, request.body);
      const m = await ctx.store.addModel(id(request), modelId, true);
      changed();
      return m;
    });
    app.patch("/api/v1/key-providers/:id/models", async (request) => {
      const ctx = aiContext(state);
      const body = rc.parse(PatchModel, request.body);
      const p = ctx.store.provider(id(request));
      if (body.enabled !== undefined) await ctx.store.updateModel(p.id, body.modelId, { enabled: body.enabled });
      if (body.inChain !== undefined) {
        const r = ctx.store.routing();
        const chain = r.chain.filter((c) => !(c.providerId === p.id && c.modelId === body.modelId));
        if (body.inChain) chain.push({ providerId: p.id, modelId: body.modelId });
        await ctx.store.setRouting({ ...r, chain });
      }
      changed();
      return providerFullView(ctx, ctx.store.provider(p.id));
    });
    app.post("/api/v1/key-providers/:id/models/test", async (request) => {
      const ctx = aiContext(state);
      const { modelId } = rc.parse(ModelRef, request.body);
      try { return await testModel(ctx, id(request), modelId); } finally { changed(); }
    });

    // ---------- routing ----------
    app.put("/api/v1/routing", async (request) => {
      const ctx = aiContext(state);
      const r = await ctx.store.setRouting(rc.parse(Routing, request.body));
      changed();
      return r;
    });
    app.post("/api/v1/routing/use", async (request) => {
      const ctx = aiContext(state);
      const body = rc.parse(UseRoute, request.body);
      if (body.mode === "pinned" && body.pinned) await ctx.store.pin(body.pinned.providerId, body.pinned.modelId);
      else await ctx.store.useAuto();
      changed();
      return ctx.store.routing();
    });

    // ---------- usage ----------
    app.get("/api/v1/usage", async (request) => {
      const ctx = aiContext(state);
      const days = Math.min(Math.max(Number((request.query as { days?: string }).days ?? 7) || 7, 1), 90);
      const entries = await ctx.usage.read(days * 86_400_000);
      const groups = new Map<string, { provider: string; model: string; requests: number; ok: number; rateLimited: number; failed: number; ms: number; tokensIn: number; tokensOut: number; last: string }>();
      for (const e of entries) {
        if (e.purpose === "check") continue;
        const k = `${e.provider}\u0000${e.model}`;
        const g = groups.get(k) ?? { provider: String(e.provider), model: String(e.model), requests: 0, ok: 0, rateLimited: 0, failed: 0, ms: 0, tokensIn: 0, tokensOut: 0, last: "" };
        g.requests++;
        if (e.outcome === "ok") { g.ok++; g.ms += Number(e.ms) || 0; } else if (e.outcome === "rate_limited") g.rateLimited++; else g.failed++;
        g.tokensIn += Number(e.tokensIn) || 0;
        g.tokensOut += Number(e.tokensOut) || 0;
        if (String(e.at) > g.last) g.last = String(e.at);
        groups.set(k, g);
      }
      const rows = [...groups.values()].map((g) => ({ ...g, avgMs: g.ok ? Math.round(g.ms / g.ok) : null })).sort((a, b) => b.requests - a.requests);
      const total = rows.reduce((t, r) => ({ requests: t.requests + r.requests, ok: t.ok + r.ok, rateLimited: t.rateLimited + r.rateLimited, tokensIn: t.tokensIn + r.tokensIn, tokensOut: t.tokensOut + r.tokensOut }), { requests: 0, ok: 0, rateLimited: 0, tokensIn: 0, tokensOut: 0 });
      return { days, rows, total };
    });
  };
}
