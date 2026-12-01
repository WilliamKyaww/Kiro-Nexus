// Providers, keys and routing (DEC-045, schema version 2 of providers.json). The file lives in
// the user profile folder and never holds a key: secrets are in the vault, addressed by key id.
// A version 1 file (one profile = one URL, model and key) is migrated on first load.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { NexusError } from "../errors";
import { atomicWrite } from "../workspace/atomic";
import { newId } from "../workspace/service";
import { CATALOGUE, catalogueEntry, catalogueForBaseUrl, type CatalogueEntry } from "./catalogue";
import type { KeyVault } from "./vault";

const ULID = "[0-9A-HJKMNP-TV-Z]{26}";
export const Capability = z.enum(["unknown", "yes", "no", "error"]);
export type Capability = z.infer<typeof Capability>;

export const ModelEntry = z.strictObject({
  id: z.string().min(1).max(200),
  enabled: z.boolean(),
  toolCalling: Capability,
  structuredOutput: Capability,
  testedAt: z.string().nullable(),
  detail: z.string().max(400).nullable(),
  fixture: z.boolean(),
  source: z.enum(["catalogue", "fetched", "manual"]),
});
export type ModelEntry = z.infer<typeof ModelEntry>;

export const ProviderEntry = z.strictObject({
  id: z.string().regex(new RegExp(`^prf_${ULID}$`)),
  catalogueId: z.string().max(40).nullable(),
  name: z.string().min(1).max(80),
  baseUrl: z.string().min(1).max(300),
  enabled: z.boolean(),
  models: z.array(ModelEntry).max(1000),
  modelsFetchedAt: z.string().nullable(),
  createdAt: z.string(),
});
export type ProviderEntry = z.infer<typeof ProviderEntry>;

export const KeyStatus = z.enum(["unknown", "healthy", "rate_limited", "auth_failed", "error"]);
export type KeyStatus = z.infer<typeof KeyStatus>;
export const KeyEntry = z.strictObject({
  id: z.string().regex(new RegExp(`^key_${ULID}$`)),
  providerId: z.string(),
  label: z.string().min(1).max(80),
  hint: z.string().max(24),
  enabled: z.boolean(),
  flagged: z.boolean(),
  note: z.string().max(300).nullable(),
  modelScope: z.array(z.string().max(200)).max(200).nullable(),
  health: z.strictObject({ status: KeyStatus, checkedAt: z.string().nullable(), latencyMs: z.number().nullable(), detail: z.string().max(400).nullable() }),
  cooldownUntil: z.string().nullable(),
  lastUsedAt: z.string().nullable(),
  createdAt: z.string(),
});
export type KeyEntry = z.infer<typeof KeyEntry>;

export const RouteRef = z.strictObject({ providerId: z.string(), modelId: z.string() });
export type RouteRef = z.infer<typeof RouteRef>;
export const Routing = z.strictObject({ mode: z.enum(["auto", "pinned"]), pinned: RouteRef.nullable(), chain: z.array(RouteRef).max(500) });
export type Routing = z.infer<typeof Routing>;

export const ProvidersFileV2 = z.strictObject({
  schemaVersion: z.literal(2),
  providers: z.array(ProviderEntry),
  keys: z.array(KeyEntry),
  routing: Routing,
});
export type ProvidersFileV2 = z.infer<typeof ProvidersFileV2>;

// Version 1, read only for migration.
const V1 = z.object({
  schemaVersion: z.literal(1),
  selectedId: z.string().nullable(),
  profiles: z.array(z.object({
    id: z.string(), name: z.string(), baseUrl: z.string(), model: z.string(), createdAt: z.string(),
    capabilities: z.object({ toolCalling: Capability, structuredOutput: Capability, testedAt: z.string().nullable(), detail: z.string().nullable(), fixture: z.boolean() }),
  })),
});

/** https anywhere; plain http only for a model on this computer (Ollama, the test double). */
export function normaliseBaseUrl(input: string): string {
  let url: URL;
  const raw = input.trim();
  try {
    url = new URL(raw.replace("{account}", "account"));
  } catch {
    throw new NexusError("VALIDATION", "Enter a full base URL, for example https://api.groq.com/openai/v1.");
  }
  const local = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) {
    throw new NexusError("VALIDATION", "Use an https:// address. Plain http:// is only allowed for a model on this computer.");
  }
  if (url.username || url.password || url.search || url.hash) throw new NexusError("VALIDATION", "The base URL must not contain a user name, password, query or fragment.");
  const out = url.toString().replace(/\/+$/, "");
  return raw.includes("{account}") ? out.replace("/accounts/account/", "/accounts/{account}/") : out;
}

export const receivingHost = (baseUrl: string) => {
  try { return new URL(baseUrl.replace("{account}", "account")).host; } catch { return baseUrl; }
};

/** A short, non-secret reminder of which key this is: the first and last four characters. */
export function keyHint(key: string): string {
  const k = key.trim();
  if (k.length < 12) return "••••";
  return `${k.slice(0, 4)}…${k.slice(-4)}`;
}

export function validateKey(key: string): string {
  const clean = key.trim();
  if (!clean || clean.length > 500 || /\s/.test(clean)) throw new NexusError("VALIDATION", "That does not look like an API key.");
  return clean;
}

/** The address and bearer token for one call: Cloudflare keys carry their account id. */
export function resolveCall(provider: Pick<ProviderEntry, "baseUrl">, secret: string): { baseUrl: string; bearer: string } {
  if (!provider.baseUrl.includes("{account}")) return { baseUrl: provider.baseUrl, bearer: secret };
  const i = secret.indexOf(":");
  if (i <= 0) throw new NexusError("VALIDATION", "This provider needs the key as accountId:token.");
  return { baseUrl: provider.baseUrl.replace("{account}", encodeURIComponent(secret.slice(0, i))), bearer: secret.slice(i + 1) };
}

const modelFrom = (id: string, source: ModelEntry["source"], tools: Capability = "unknown", structured: Capability = "unknown"): ModelEntry => ({
  id, enabled: true, toolCalling: tools, structuredOutput: structured, testedAt: null, detail: null, fixture: false, source,
});

/**
 * How likely a listed model is to be a free, general chat model worth chaining: well-known open
 * families and ":free" variants score high; image, speech, embedding and safety models score 0.
 */
export function chatModelScore(id: string): number {
  const s = id.toLowerCase();
  if (/(image|vision|-vl\b|vl-|flux|sdxl|diffusion|dall|tts|whisper|transcribe|audio|speech|embed|rerank|guard|safety|moderation|ocr|realistic|reality|anime|video|music|omni|search|coder)/.test(s)) return 0;
  let score = 1;
  if (/:free$|-free$/.test(s)) score += 4;
  if (/gpt-oss|llama-3\.3-70b|llama-4|deepseek-(v3|chat)|qwen-?3|glm-4\.[5-9]|glm-5|kimi-k2|gemma-?[34]|gemini|mistral|command|nemotron-3\.5-(super|lightning)/.test(s)) score += 3;
  if (/\b(1|1\.7|3|4|7|8)b\b|nano|mini|tiny|small/.test(s)) score -= 1;
  return score;
}

export type Need = "tools" | "structured" | "text";

/** Whether a model may be tried for a need. Hand-added models must be tested first (as before). */
export function usableFor(model: ModelEntry, need: Need): boolean {
  if (!model.enabled) return false;
  const cap = need === "tools" ? model.toolCalling : need === "structured" ? model.structuredOutput : null;
  if (cap === null) return model.toolCalling !== "error" || model.structuredOutput !== "error";
  if (cap === "yes") return true;
  return cap === "unknown" && model.source !== "manual";
}

export interface Candidate { provider: ProviderEntry; model: ModelEntry }

export class ProviderStore {
  private data: ProvidersFileV2 = { schemaVersion: 2, providers: [], keys: [], routing: { mode: "auto", pinned: null, chain: [] } };
  private saving: Promise<void> = Promise.resolve();
  private constructor(private readonly file: string, readonly vault: KeyVault) {}

  static async load(profileDir: string, vault: KeyVault, log?: (line: string) => void): Promise<ProviderStore> {
    const store = new ProviderStore(join(profileDir, "providers.json"), vault);
    let raw: unknown = null;
    try { raw = JSON.parse(await readFile(store.file, "utf8")); } catch { raw = null; }
    const v2 = ProvidersFileV2.safeParse(raw);
    if (v2.success) store.data = v2.data;
    else {
      const v1 = V1.safeParse(raw);
      if (v1.success) {
        store.data = migrate(v1.data);
        await store.save();
        log?.(`providers: migrated ${v1.data.profiles.length} profile(s) to version 2`);
      }
    }
    return store;
  }

  private save(): Promise<void> {
    const run = () => atomicWrite(this.file, JSON.stringify(ProvidersFileV2.parse(this.data), null, 2) + "\n");
    this.saving = this.saving.then(run, run);
    return this.saving;
  }

  snapshot(): ProvidersFileV2 { return structuredClone(this.data); }
  providers(): ProviderEntry[] { return this.data.providers; }
  keys(): KeyEntry[] { return this.data.keys; }
  routing(): Routing { return this.data.routing; }

  provider(id: string): ProviderEntry {
    const p = this.data.providers.find((x) => x.id === id);
    if (!p) throw new NexusError("NOT_FOUND", "That provider does not exist.");
    return p;
  }
  key(id: string): KeyEntry {
    const k = this.data.keys.find((x) => x.id === id);
    if (!k) throw new NexusError("NOT_FOUND", "That key does not exist.");
    return k;
  }
  keysFor(providerId: string): KeyEntry[] { return this.data.keys.filter((k) => k.providerId === providerId); }
  /** The first key with a readable secret (the "profile key" of the Settings list). */
  primaryKey(providerId: string): KeyEntry | null { return this.keysFor(providerId).find((k) => this.vault.has(k.id)) ?? null; }
  secret(keyId: string): string | null { return this.vault.get(keyId); }

  // ---------- providers ----------
  async addProvider(input: { name: string; baseUrl: string; catalogueId?: string | null; models?: ModelEntry[]; enabled?: boolean; chainModels?: string[] }): Promise<ProviderEntry> {
    const cat = input.catalogueId ? catalogueEntry(input.catalogueId) : catalogueForBaseUrl(input.baseUrl);
    const provider: ProviderEntry = {
      id: newId("prf"), catalogueId: input.catalogueId ?? null, name: input.name.trim().slice(0, 80),
      baseUrl: cat?.needsBaseUrl && input.baseUrl === cat.baseUrl ? input.baseUrl : normaliseBaseUrl(input.baseUrl),
      enabled: input.enabled ?? true, models: input.models ?? [], modelsFetchedAt: null, createdAt: new Date().toISOString(),
    };
    this.data.providers.push(provider);
    for (const modelId of input.chainModels ?? provider.models.map((m) => m.id)) this.addToChain(provider.id, modelId);
    await this.save();
    return provider;
  }

  /** One provider per catalogue entry; created switched on (off when its address is unknown). */
  async ensureCatalogueProvider(entry: CatalogueEntry): Promise<ProviderEntry> {
    const existing = this.data.providers.find((p) => p.catalogueId === entry.id);
    if (existing) return existing;
    return this.addProvider({
      name: entry.name, baseUrl: entry.baseUrl, catalogueId: entry.id, enabled: !entry.needsBaseUrl,
      models: entry.models.map((m) => modelFrom(m.id, "catalogue", m.tools, m.structured)),
      chainModels: entry.models.filter((m) => m.inChain).map((m) => m.id),
    });
  }

  private addToChain(providerId: string, modelId: string): void {
    const chain = this.data.routing.chain;
    if (chain.some((c) => c.providerId === providerId && c.modelId === modelId)) return;
    // Insert by catalogue priority so a new profile's chain starts with the strongest free routes.
    const prio = (pid: string) => catalogueEntry(this.data.providers.find((p) => p.id === pid)?.catalogueId)?.priority ?? 1000;
    const mine = prio(providerId);
    const at = chain.findIndex((c) => prio(c.providerId) > mine);
    const ref = { providerId, modelId };
    if (at < 0) chain.push(ref); else chain.splice(at, 0, ref);
  }

  async updateProvider(id: string, patch: { name?: string; baseUrl?: string; enabled?: boolean }): Promise<ProviderEntry> {
    const p = this.provider(id);
    if (patch.name !== undefined) p.name = patch.name.trim().slice(0, 80) || p.name;
    if (patch.baseUrl !== undefined) p.baseUrl = normaliseBaseUrl(patch.baseUrl);
    if (patch.enabled !== undefined) {
      if (patch.enabled && catalogueEntry(p.catalogueId)?.needsBaseUrl && p.baseUrl.includes("example.invalid")) {
        throw new NexusError("VALIDATION", `Add ${p.name}'s base URL before switching it on.`);
      }
      p.enabled = patch.enabled;
    }
    await this.save();
    return p;
  }

  async removeProvider(id: string): Promise<void> {
    this.provider(id);
    for (const k of this.keysFor(id)) await this.vault.delete(k.id);
    this.data.keys = this.data.keys.filter((k) => k.providerId !== id);
    this.data.providers = this.data.providers.filter((p) => p.id !== id);
    const r = this.data.routing;
    r.chain = r.chain.filter((c) => c.providerId !== id);
    if (r.pinned?.providerId === id) { r.pinned = null; r.mode = "auto"; }
    await this.save();
  }

  // ---------- models ----------
  model(providerId: string, modelId: string): ModelEntry {
    const m = this.provider(providerId).models.find((x) => x.id === modelId);
    if (!m) throw new NexusError("NOT_FOUND", "That model is not listed for this provider.");
    return m;
  }

  async addModel(providerId: string, modelId: string, chain = false): Promise<ModelEntry> {
    const p = this.provider(providerId);
    let m = p.models.find((x) => x.id === modelId);
    if (!m) { m = modelFrom(modelId.trim(), "manual"); p.models.push(m); }
    if (chain) this.addToChain(providerId, m.id);
    await this.save();
    return m;
  }

  /** Merge a /models listing: known models keep their capabilities; new ones are listed, not chained. */
  async mergeFetchedModels(providerId: string, ids: string[]): Promise<{ added: number; total: number }> {
    const p = this.provider(providerId);
    let added = 0;
    for (const id of ids.slice(0, 1000)) {
      if (p.models.some((m) => m.id === id)) continue;
      p.models.push({ ...modelFrom(id, "fetched"), enabled: true });
      added++;
    }
    p.modelsFetchedAt = new Date().toISOString();
    // A router with nothing chained yet gets its two likeliest free chat models in the chain.
    if (!this.data.routing.chain.some((c) => c.providerId === providerId)) {
      const best = p.models.map((m) => ({ m, score: chatModelScore(m.id) })).filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 2);
      for (const { m } of best) this.addToChain(providerId, m.id);
    }
    await this.save();
    return { added, total: p.models.length };
  }

  async updateModel(providerId: string, modelId: string, patch: Partial<Pick<ModelEntry, "enabled" | "toolCalling" | "structuredOutput" | "testedAt" | "detail" | "fixture">>): Promise<ModelEntry> {
    const m = this.model(providerId, modelId);
    Object.assign(m, patch);
    await this.save();
    return m;
  }

  // ---------- keys ----------
  async addKey(providerId: string, secret: string, opts: { label?: string; enabled?: boolean } = {}): Promise<KeyEntry> {
    const p = this.provider(providerId);
    const clean = validateKey(secret);
    if (p.baseUrl.includes("{account}")) resolveCall(p, clean);
    const n = this.keysFor(providerId).length;
    const entry: KeyEntry = {
      id: newId("key"), providerId, label: (opts.label?.trim() || (n ? `Key ${n + 1}` : "API key")).slice(0, 80), hint: keyHint(clean),
      enabled: opts.enabled ?? true, flagged: false, note: null, modelScope: null,
      health: { status: "unknown", checkedAt: null, latencyMs: null, detail: null }, cooldownUntil: null, lastUsedAt: null, createdAt: new Date().toISOString(),
    };
    await this.vault.set(entry.id, clean);
    this.data.keys.push(entry);
    await this.save();
    return entry;
  }

  /** Replace or set the provider's first key (the Settings form's single key). */
  async setPrimaryKey(providerId: string, secret: string): Promise<KeyEntry> {
    const existing = this.keysFor(providerId)[0];
    if (!existing) return this.addKey(providerId, secret);
    return this.updateKey(existing.id, { secret });
  }

  async updateKey(id: string, patch: { label?: string; enabled?: boolean; flagged?: boolean; note?: string | null; modelScope?: string[] | null; secret?: string }): Promise<KeyEntry> {
    const k = this.key(id);
    if (patch.label !== undefined) k.label = patch.label.trim().slice(0, 80) || k.label;
    if (patch.enabled !== undefined) k.enabled = patch.enabled;
    if (patch.flagged !== undefined) k.flagged = patch.flagged;
    if (patch.note !== undefined) k.note = patch.note?.trim().slice(0, 300) || null;
    if (patch.modelScope !== undefined) k.modelScope = patch.modelScope && patch.modelScope.length ? [...new Set(patch.modelScope)] : null;
    if (patch.secret !== undefined) {
      const clean = validateKey(patch.secret);
      const p = this.provider(k.providerId);
      if (p.baseUrl.includes("{account}")) resolveCall(p, clean);
      await this.vault.set(k.id, clean);
      k.hint = keyHint(clean);
      k.health = { status: "unknown", checkedAt: null, latencyMs: null, detail: null };
      k.cooldownUntil = null;
    }
    await this.save();
    return k;
  }

  async removeKey(id: string): Promise<void> {
    this.key(id);
    await this.vault.delete(id);
    this.data.keys = this.data.keys.filter((k) => k.id !== id);
    await this.save();
  }

  async setHealth(id: string, health: KeyEntry["health"], cooldownUntil: string | null = null, used = false): Promise<void> {
    const k = this.data.keys.find((x) => x.id === id);
    if (!k) return;
    k.health = health;
    k.cooldownUntil = cooldownUntil;
    if (used) k.lastUsedAt = new Date().toISOString();
    await this.save();
  }

  // ---------- routing ----------
  async setRouting(next: Routing): Promise<Routing> {
    const known = (r: RouteRef) => this.data.providers.some((p) => p.id === r.providerId && p.models.some((m) => m.id === r.modelId));
    const chain = next.chain.filter(known).filter((r, i, all) => all.findIndex((o) => o.providerId === r.providerId && o.modelId === r.modelId) === i);
    const pinned = next.pinned && known(next.pinned) ? next.pinned : null;
    this.data.routing = { mode: next.mode === "pinned" && pinned ? "pinned" : "auto", pinned, chain };
    await this.save();
    return this.data.routing;
  }

  async pin(providerId: string, modelId?: string): Promise<void> {
    const p = this.provider(providerId);
    const model = modelId ?? p.models[0]?.id;
    if (!model) throw new NexusError("VALIDATION", "This provider has no model to use.");
    this.data.routing.mode = "pinned";
    this.data.routing.pinned = { providerId, modelId: model };
    await this.save();
  }

  async useAuto(): Promise<void> {
    this.data.routing.mode = "auto";
    await this.save();
  }

  /** Keys that may serve a model now: switched on, readable, not failing auth or cooling down, in scope. */
  usableKeys(providerId: string, modelId: string, now = Date.now()): KeyEntry[] {
    return this.keysFor(providerId)
      .filter((k) => k.enabled && this.vault.has(k.id) && k.health.status !== "auth_failed")
      .filter((k) => !k.cooldownUntil || Date.parse(k.cooldownUntil) <= now)
      .filter((k) => !k.modelScope || k.modelScope.includes(modelId))
      .sort((a, b) => (a.lastUsedAt ?? "").localeCompare(b.lastUsedAt ?? ""));
  }

  /** Keys that are configured for a provider and model, ignoring health (for availability). */
  private configuredKeys(providerId: string, modelId: string): KeyEntry[] {
    return this.keysFor(providerId).filter((k) => k.enabled && this.vault.has(k.id) && (!k.modelScope || k.modelScope.includes(modelId)));
  }

  /** The routes a run may try, in order. Pinned: only the pinned model. */
  candidates(need: Need | null = null): Candidate[] {
    const r = this.data.routing;
    const refs = r.mode === "pinned" && r.pinned ? [r.pinned] : r.chain;
    const out: Candidate[] = [];
    for (const ref of refs) {
      const provider = this.data.providers.find((p) => p.id === ref.providerId);
      const model = provider?.models.find((m) => m.id === ref.modelId);
      if (!provider || !model || !provider.enabled || !model.enabled) continue;
      if (!this.configuredKeys(provider.id, model.id).length) continue;
      if (need && !usableFor(model, need)) continue;
      out.push({ provider, model });
    }
    return out;
  }

  /** The route the Settings list marks "In use": the pinned one, or the first in the chain. */
  inUse(): Candidate | null {
    return this.candidates(null)[0] ?? null;
  }

  /** Catalogue entries with no configured key, for the "N of M providers configured" list. */
  unconfigured(): CatalogueEntry[] {
    const configured = new Set(this.data.providers.filter((p) => this.keysFor(p.id).length).map((p) => p.catalogueId));
    return CATALOGUE.filter((c) => !configured.has(c.id));
  }
}

function migrate(v1: z.infer<typeof V1>): ProvidersFileV2 {
  const providers: ProviderEntry[] = v1.profiles.map((p) => ({
    id: p.id, catalogueId: catalogueForBaseUrl(p.baseUrl)?.id ?? null, name: p.name.slice(0, 80), baseUrl: p.baseUrl, enabled: true,
    models: [{ id: p.model, enabled: true, toolCalling: p.capabilities.toolCalling, structuredOutput: p.capabilities.structuredOutput, testedAt: p.capabilities.testedAt, detail: p.capabilities.detail?.slice(0, 400) ?? null, fixture: p.capabilities.fixture, source: "manual" }],
    modelsFetchedAt: null, createdAt: p.createdAt,
  }));
  const selected = v1.profiles.find((p) => p.id === v1.selectedId);
  return {
    schemaVersion: 2, providers, keys: [],
    routing: { mode: selected ? "pinned" : "auto", pinned: selected ? { providerId: selected.id, modelId: selected.model } : null, chain: v1.profiles.map((p) => ({ providerId: p.id, modelId: p.model })) },
  };
}
