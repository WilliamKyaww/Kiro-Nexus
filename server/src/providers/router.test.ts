// The fallback router (DEC-046), against the deterministic test double (a fixture, not AI).
// Keys here are fake.
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startProviderDouble, type ProviderDouble } from "../../../tools/provider-double/server.mjs";
import { providerForEnvName } from "./catalogue";
import { exportEnv, importKeys, parseImport } from "./importKeys";
import { ProviderError } from "./openai";
import { UsageLog, checkKey, listModels, routeChat } from "./router";
import { ProviderStore, keyHint, resolveCall, type ModelEntry } from "./store";
import { KeyVault } from "./vault";

const KEY = "nexus-fake-router-key-0a1b2c";
const KEY2 = "nexus-fake-router-key-9z8y7x";
let double: ProviderDouble;
let base: string;
let n = 0;
beforeAll(async () => { double = await startProviderDouble(); base = await mkdtemp(join(tmpdir(), "nexus-router-")); });
afterAll(async () => { await double.close(); await rm(base, { recursive: true, force: true }); });

const model = (id: string, tools: ModelEntry["toolCalling"] = "yes"): ModelEntry => ({ id, enabled: true, toolCalling: tools, structuredOutput: "yes", testedAt: null, detail: null, fixture: false, source: "manual" });
const hello = { messages: [{ role: "user" as const, content: "hello" }] };

async function fresh() {
  const dir = join(base, `p${n++}`);
  const vault = await KeyVault.open(dir, { protection: "file" });
  const store = await ProviderStore.load(dir, vault);
  return { dir, store, deps: { store, usage: UsageLog.for(dir) } };
}

describe("routing along the chain", () => {
  let ctx: Awaited<ReturnType<typeof fresh>>;
  beforeEach(async () => { ctx = await fresh(); });

  it("moves past a rate-limited route and cools its key down", async () => {
    const a = await ctx.store.addProvider({ name: "Busy", baseUrl: double.baseUrl, models: [model("nexus-test-double-429")] });
    const b = await ctx.store.addProvider({ name: "Calm", baseUrl: double.baseUrl, models: [model("nexus-test-double")] });
    const ka = await ctx.store.addKey(a.id, KEY);
    await ctx.store.addKey(b.id, KEY);
    const r = await routeChat(ctx.deps, hello);
    expect(r.route).toMatchObject({ providerName: "Calm", modelId: "nexus-test-double" });
    expect(r.attempts.map((x) => x.outcome)).toEqual(["rate_limited", "ok"]);
    expect(r.usage).toEqual({ tokensIn: 120, tokensOut: 30 });
    expect(ctx.store.key(ka.id).health.status).toBe("rate_limited");
    expect(Date.parse(ctx.store.key(ka.id).cooldownUntil!)).toBeGreaterThan(Date.now());
    // While it cools down, the busy route is skipped without a request.
    const before = double.requests.length;
    await routeChat(ctx.deps, hello);
    expect(double.requests.length - before).toBe(1);
    const usage = await readFile(join(ctx.dir, "usage.jsonl"), "utf8");
    expect(usage).not.toContain(KEY);
    expect(usage.trim().split("\n").length).toBeGreaterThanOrEqual(3);
  });

  it("marks a rejected key and tries the provider's next key", async () => {
    const p = await ctx.store.addProvider({ name: "Two keys", baseUrl: double.baseUrl, models: [model("nexus-test-double")] });
    const other = await ctx.store.addProvider({ name: "Other", baseUrl: double.baseUrl, models: [model("nexus-test-double-structured", "no")] });
    await ctx.store.addKey(other.id, KEY);
    const bad = await ctx.store.addKey(p.id, "invalid-key");
    await ctx.store.addKey(p.id, KEY2);
    const r = await routeChat(ctx.deps, hello);
    expect(r.route).toMatchObject({ providerName: "Two keys" });
    expect(r.attempts.map((x) => x.outcome)).toEqual(["auth", "ok"]);
    expect(ctx.store.key(bad.id).health.status).toBe("auth_failed");
  });

  it("marks a model that refuses tools and falls back to one that has them", async () => {
    const a = await ctx.store.addProvider({ name: "No tools", baseUrl: double.baseUrl, models: [{ ...model("nexus-test-double-none", "unknown"), source: "catalogue" }] });
    const b = await ctx.store.addProvider({ name: "Tools", baseUrl: double.baseUrl, models: [model("nexus-test-double")] });
    await ctx.store.addKey(a.id, KEY);
    await ctx.store.addKey(b.id, KEY);
    const tools = [{ type: "function" as const, function: { name: "ping", description: "x", parameters: { type: "object", properties: {} } } }];
    const r = await routeChat(ctx.deps, { ...hello, tools });
    expect(r.route.providerName).toBe("Tools");
    expect(ctx.store.model(a.id, "nexus-test-double-none").toolCalling).toBe("no");
    // Next time the tool-less model is not even a candidate for a tool call.
    expect(ctx.store.candidates("tools").map((c) => c.provider.name)).toEqual(["Tools"]);
  });

  it("skips switched-off keys and providers, honours model scope, and ignores flags", async () => {
    const a = await ctx.store.addProvider({ name: "A", baseUrl: double.baseUrl, models: [model("nexus-test-double"), model("nexus-test-double-structured", "no")] });
    const off = await ctx.store.addKey(a.id, KEY, { enabled: false });
    const scoped = await ctx.store.addKey(a.id, KEY2);
    await ctx.store.updateKey(scoped.id, { modelScope: ["nexus-test-double-structured"], flagged: true });
    // The only usable key for nexus-test-double is switched off; scope excludes the other.
    expect(ctx.store.usableKeys(a.id, "nexus-test-double")).toEqual([]);
    expect(ctx.store.usableKeys(a.id, "nexus-test-double-structured").map((k) => k.id)).toEqual([scoped.id]);
    await ctx.store.updateKey(off.id, { enabled: true });
    const r = await routeChat(ctx.deps, hello);
    expect(r.route.keyId).toBe(off.id);
    await ctx.store.updateProvider(a.id, { enabled: false });
    await expect(routeChat(ctx.deps, hello)).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("keeps a pinned route alone, with the adapter's own retries and error", async () => {
    const a = await ctx.store.addProvider({ name: "Pinned", baseUrl: double.baseUrl, models: [model("nexus-test-double-429")] });
    const b = await ctx.store.addProvider({ name: "Spare", baseUrl: double.baseUrl, models: [model("nexus-test-double")] });
    await ctx.store.addKey(a.id, KEY);
    await ctx.store.addKey(b.id, KEY);
    await ctx.store.pin(a.id);
    const before = double.requests.length;
    await expect(routeChat(ctx.deps, hello)).rejects.toBeInstanceOf(ProviderError);
    expect(double.requests.length - before).toBe(3); // one try plus two retries, never the spare
  });

  it("checks keys, lists models and reports a rejected key", async () => {
    const p = await ctx.store.addProvider({ name: "Check", baseUrl: double.baseUrl, models: [model("nexus-test-double")] });
    const good = await ctx.store.addKey(p.id, KEY);
    const bad = await ctx.store.addKey(p.id, "invalid-key");
    expect((await checkKey(ctx.deps, good.id)).status).toBe("healthy");
    expect((await checkKey(ctx.deps, bad.id)).status).toBe("auth_failed");
    expect(await listModels(p, KEY)).toContain("nexus-test-double-free");
    expect((await ctx.store.mergeFetchedModels(p.id, await listModels(p, KEY))).added).toBe(5);
  });
});

describe("keys, hints and imports", () => {
  it("shows only the first and last four characters", () => {
    expect(keyHint(["gsk", "abcdefghijklmnop1234"].join("_"))).toBe("gsk_…1234"); // built at run time: the secret scan checks files
    expect(keyHint("short")).toBe("••••");
  });

  it("splits a Cloudflare key into its account and token", () => {
    expect(resolveCall({ baseUrl: "https://api.cloudflare.com/client/v4/accounts/{account}/ai/v1" }, "acc123:tok456"))
      .toEqual({ baseUrl: "https://api.cloudflare.com/client/v4/accounts/acc123/ai/v1", bearer: "tok456" });
    expect(() => resolveCall({ baseUrl: "https://x/{account}/v1" }, "no-account")).toThrow(/accountId:token/);
  });

  it("maps .env names to providers", () => {
    expect(providerForEnvName("GROQ_KEY")?.id).toBe("groq");
    expect(providerForEnvName("GROQ_API_KEY_2")?.id).toBe("groq");
    expect(providerForEnvName("GEMINI_API_KEY")?.id).toBe("google");
    expect(providerForEnvName("HUGGINGFACE_KEY")?.id).toBe("huggingface");
    expect(providerForEnvName("CLOUDFLARE_KEY")?.id).toBe("cloudflare");
    expect(providerForEnvName("PORT")).toBeNull();
  });

  it("imports a .env file once, keeps unknown providers switched off, and exports it back", async () => {
    const { store } = await fresh();
    const text = [
      "# comment", `GROQ_KEY=${KEY}`, `export GOOGLE_KEY="${KEY2}"`, "CLOUDFLARE_KEY=acc123:token-abcdef-123456",
      "MYSTERY_KEY=mystery-value-1234567", "PORT=3000", `GROQ_KEY_2=${KEY}`,
    ].join("\n");
    const items = parseImport(text);
    expect(items.map((i) => i.name)).toEqual(["GROQ_KEY", "GOOGLE_KEY", "CLOUDFLARE_KEY", "MYSTERY_KEY", "PORT", "GROQ_KEY_2"]);
    const summary = await importKeys(store, items);
    expect(summary.added.map((a) => a.provider)).toEqual(["Groq", "Google AI Studio", "Cloudflare Workers AI"]);
    expect(summary.needsAddress).toEqual([{ name: "MYSTERY_KEY", provider: "Mystery" }]);
    expect(summary.duplicates).toEqual([{ name: "GROQ_KEY_2", provider: "Groq" }]);
    expect(summary.skipped.map((s) => s.name)).toEqual(["PORT"]);
    expect(store.providers().find((p) => p.name === "Mystery")?.enabled).toBe(false);
    // Catalogue providers start their fallback chain with the strongest free routes.
    expect(store.routing().chain[0]).toMatchObject({ modelId: "gemini-flash-latest" });
    expect((await importKeys(store, items)).added).toEqual([]);
    const env = exportEnv(store);
    expect(env).toContain(`GROQ_KEY=${KEY}`);
    expect(env).toContain("CLOUDFLARE_KEY=acc123:token-abcdef-123456");
  });
});

describe("choosing models from a provider's list", () => {
  it("prefers free general chat models and never chains image, speech or safety models", async () => {
    const { chatModelScore } = await import("./store");
    expect(chatModelScore("absolutereality:free")).toBe(0);
    expect(chatModelScore("agnes-image-2.0-flash:free")).toBe(0);
    expect(chatModelScore("whisper-large-v3")).toBe(0);
    expect(chatModelScore("nvidia/llama-3.1-nemotron-safety-guard-8b-v3")).toBe(0);
    expect(chatModelScore("openai/gpt-oss-120b:free")).toBeGreaterThan(chatModelScore("openai/gpt-oss-120b"));
    expect(chatModelScore("google/gemma-4-31b-it:free")).toBeGreaterThan(chatModelScore("liquid/lfm-3-1.7b:free"));
  });
});

describe("streaming a plain reply", () => {
  it("passes the text as it arrives and still returns the whole reply with usage", async () => {
    const { store, deps } = await fresh();
    const p = await store.addProvider({ name: "Stream", baseUrl: double.baseUrl, models: [model("nexus-test-double")] });
    await store.addKey(p.id, KEY);
    const seen: string[] = [];
    const r = await routeChat(deps, { ...hello, onDelta: (t) => seen.push(t) });
    expect(r.message.content).toBe("Fixture reply.");
    expect(seen.length).toBeGreaterThanOrEqual(2);
    expect(seen.at(-1)).toBe("Fixture reply.");
    expect(r.usage).toEqual({ tokensIn: 120, tokensOut: 30 });
  });
});
