// Import keys from a .env file or a Nexus JSON export (DEC-045). Values are never logged or
// returned: the summary names variables and providers only.
import { CATALOGUE, catalogueEntry, providerForEnvName } from "./catalogue";
import type { ProviderStore } from "./store";

export interface ImportItem { name: string; value: string; provider?: string; baseUrl?: string; enabled?: boolean; flagged?: boolean; modelScope?: string[] | null; note?: string | null }
export interface ImportSummary {
  added: Array<{ name: string; provider: string }>;
  duplicates: Array<{ name: string; provider: string }>;
  needsAddress: Array<{ name: string; provider: string }>;
  skipped: Array<{ name: string; reason: string }>;
}

/** KEY=value lines (export, quotes and comments allowed), or the JSON array Nexus exports. */
export function parseImport(text: string): ImportItem[] {
  const trimmed = text.trim();
  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    let data: unknown;
    try { data = JSON.parse(trimmed); } catch { return []; }
    const list = Array.isArray(data) ? data : (data as { keys?: unknown }).keys;
    if (!Array.isArray(list)) return [];
    return list.flatMap((raw) => {
      const r = raw as Record<string, unknown>;
      const value = typeof r.key === "string" ? r.key : typeof r.value === "string" ? r.value : null;
      const name = typeof r.label === "string" ? r.label : typeof r.name === "string" ? r.name : "API key";
      if (!value) return [];
      return [{
        name, value, provider: typeof r.provider === "string" ? r.provider : undefined, baseUrl: typeof r.baseUrl === "string" ? r.baseUrl : undefined,
        enabled: typeof r.enabled === "boolean" ? r.enabled : undefined, flagged: typeof r.flagged === "boolean" ? r.flagged : undefined,
        modelScope: Array.isArray(r.modelScope) ? r.modelScope.filter((x): x is string => typeof x === "string") : null,
        note: typeof r.note === "string" ? r.note : null,
      }];
    });
  }
  const items: ImportItem[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m) continue;
    let value = m[2]!;
    if (/^(["']).*\1$/.test(value)) value = value.slice(1, -1);
    else value = value.replace(/\s+#.*$/, "");
    if (!value) continue;
    items.push({ name: m[1]!, value });
  }
  return items;
}

/** Add each key to its provider; a key already stored (same secret) is reported, not repeated. */
export async function importKeys(store: ProviderStore, items: ImportItem[]): Promise<ImportSummary> {
  const summary: ImportSummary = { added: [], duplicates: [], needsAddress: [], skipped: [] };
  const existing = new Set(store.keys().map((k) => store.secret(k.id)).filter(Boolean));
  for (const item of items) {
    const value = item.value.trim();
    if (!value || value.length > 500 || /\s/.test(value)) { summary.skipped.push({ name: item.name, reason: "not a key value" }); continue; }
    const cat = (item.provider ? catalogueEntry(item.provider) ?? CATALOGUE.find((c) => c.name === item.provider) : null) ?? providerForEnvName(item.name);
    let provider;
    if (cat) provider = await store.ensureCatalogueProvider(cat);
    else if (item.provider && item.baseUrl) {
      provider = store.providers().find((p) => p.name === item.provider && p.baseUrl === item.baseUrl)
        ?? await store.addProvider({ name: item.provider, baseUrl: item.baseUrl });
    } else if (/_(API_)?KEY\d*$|_TOKEN$/i.test(item.name)) {
      // A provider Nexus does not know: kept, switched off, until its address is filled in.
      const stem = item.name.replace(/_?\d+$/, "").replace(/_(API_KEY|KEY|TOKEN)$/i, "");
      const name = stem.charAt(0) + stem.slice(1).toLowerCase();
      provider = store.providers().find((p) => p.catalogueId === null && p.name === name)
        ?? await store.addProvider({ name, baseUrl: "https://example.invalid/v1", enabled: false });
    } else { summary.skipped.push({ name: item.name, reason: "not a provider key" }); continue; }
    if (existing.has(value)) { summary.duplicates.push({ name: item.name, provider: provider.name }); continue; }
    try {
      const key = await store.addKey(provider.id, value, { label: item.name, enabled: item.enabled ?? true });
      if (item.flagged || item.modelScope || item.note) await store.updateKey(key.id, { flagged: item.flagged, modelScope: item.modelScope ?? null, note: item.note ?? null });
      existing.add(value);
      const target = provider.baseUrl.includes("example.invalid") ? summary.needsAddress : summary.added;
      target.push({ name: item.name, provider: provider.name });
    } catch (e) {
      summary.skipped.push({ name: item.name, reason: (e as Error).message.slice(0, 120) });
    }
  }
  return summary;
}

/** Plain-text exports, for the user's own explicit download (never logged). */
export function exportEnv(store: ProviderStore): string {
  const used = new Map<string, number>();
  const lines = ["# Nexus key export. Keep this file private: it contains working API keys.", ""];
  for (const k of store.keys()) {
    const secret = store.secret(k.id);
    if (!secret) continue;
    const p = store.provider(k.providerId);
    const cat = catalogueEntry(p.catalogueId);
    let name = /^[A-Za-z_][A-Za-z0-9_]*$/.test(k.label) ? k.label : `${(cat?.envNames[0] ?? p.name.toUpperCase().replace(/[^A-Z0-9]+/g, "_"))}_KEY`;
    const n = (used.get(name) ?? 0) + 1;
    used.set(name, n);
    if (n > 1) name = `${name}_${n}`;
    lines.push(`${name}=${secret}`);
  }
  return lines.join("\n") + "\n";
}

export function exportJson(store: ProviderStore): string {
  const keys = store.keys().flatMap((k) => {
    const secret = store.secret(k.id);
    if (!secret) return [];
    const p = store.provider(k.providerId);
    return [{ provider: p.catalogueId ?? p.name, baseUrl: p.catalogueId ? undefined : p.baseUrl, label: k.label, key: secret, enabled: k.enabled, flagged: k.flagged, note: k.note, modelScope: k.modelScope }];
  });
  return JSON.stringify({ format: "nexus-keys", version: 1, exportedAt: new Date().toISOString(), keys }, null, 2) + "\n";
}
