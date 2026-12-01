// The Keys page's data (DEC-045): providers, their keys and models, routing and usage. Keys are
// never kept in renderer storage: a revealed or copied key lives only in component state or the
// clipboard, for the moment the user asked for it.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";

export type Cap = "unknown" | "yes" | "no" | "error";
export type KeyStatus = "unknown" | "healthy" | "rate_limited" | "auth_failed" | "error";

export interface ModelView {
  id: string; enabled: boolean; toolCalling: Cap; structuredOutput: Cap; testedAt: string | null; detail: string | null;
  fixture: boolean; source: "catalogue" | "fetched" | "manual"; inChain: boolean;
}
export interface KeyView {
  id: string; providerId: string; label: string; hint: string; enabled: boolean; flagged: boolean; note: string | null;
  modelScope: string[] | null; health: { status: KeyStatus; checkedAt: string | null; latencyMs: number | null; detail: string | null };
  cooldownUntil: string | null; lastUsedAt: string | null; createdAt: string; readable: boolean;
}
export interface ProviderView {
  id: string; catalogueId: string | null; name: string; baseUrl: string; receivingHost: string; enabled: boolean;
  models: ModelView[]; modelsFetchedAt: string | null; signUpUrl: string | null; docsUrl: string | null; note: string | null;
  needsBaseUrl: boolean; listsModels: boolean; accountKey: boolean; keys: KeyView[];
}
export interface RouteRef { providerId: string; modelId: string }
export interface KeysResponse {
  storage: "os-protected" | "file";
  providers: ProviderView[];
  routing: { mode: "auto" | "pinned"; pinned: RouteRef | null; chain: RouteRef[] };
  inUse: RouteRef | null;
  catalogue: { total: number; configured: number; unconfigured: Array<{ id: string; name: string; signUpUrl: string | null; note: string; accountKey: boolean; keyOptional: boolean }> };
}
export interface UsageRow { provider: string; model: string; requests: number; ok: number; rateLimited: number; failed: number; tokensIn: number; tokensOut: number; avgMs: number | null; last: string }
export interface UsageResponse { days: number; rows: UsageRow[]; total: { requests: number; ok: number; rateLimited: number; tokensIn: number; tokensOut: number } }

export const keysKey = ["keys"] as const;
export const useKeys = () => useQuery({ queryKey: keysKey, queryFn: () => api.get<KeysResponse>("/keys") });

/** Refresh everything that depends on keys: the Keys page, Ask's availability, Settings' list. */
export function useKeysRefresh() {
  const client = useQueryClient();
  return () => Promise.all([
    client.invalidateQueries({ queryKey: keysKey }),
    client.invalidateQueries({ queryKey: ["ask", "status"] }),
    client.invalidateQueries({ queryKey: ["providers"] }),
    client.invalidateQueries({ queryKey: ["usage"] }),
  ]);
}

export const keyApi = {
  patch: (id: string, body: Partial<{ label: string; enabled: boolean; flagged: boolean; note: string | null; modelScope: string[] | null; key: string }>) =>
    api.patch<KeyView>(`/keys/${encodeURIComponent(id)}`, body),
  remove: (id: string) => api.del(`/keys/${encodeURIComponent(id)}`),
  reveal: (id: string) => api.post<{ id: string; key: string }>(`/keys/${encodeURIComponent(id)}/reveal`),
  check: (id: string) => api.post<{ key: KeyView; result: { status: KeyStatus; latencyMs: number | null; detail: string | null; model: string | null } }>(`/keys/${encodeURIComponent(id)}/check`),
  checkAll: (providerId?: string) => api.post<{ checked: number; healthy: number }>("/keys/check-all", providerId ? { providerId } : {}),
  add: (body: { catalogueId?: string; providerId?: string; custom?: { name: string; baseUrl: string; model?: string }; label?: string; key: string }) => api.post<KeyView>("/keys", body),
  import: (text: string) => api.post<{ added: Array<{ name: string; provider: string }>; duplicates: Array<{ name: string; provider: string }>; needsAddress: Array<{ name: string; provider: string }>; skipped: Array<{ name: string; reason: string }> }>("/keys/import", { text }),
  export: (format: "env" | "json") => api.post<{ filename: string; content: string }>("/keys/export", { format }),
  provider: (id: string, body: Partial<{ name: string; baseUrl: string; enabled: boolean }>) => api.patch<ProviderView>(`/key-providers/${encodeURIComponent(id)}`, body),
  removeProvider: (id: string) => api.del(`/key-providers/${encodeURIComponent(id)}`),
  refreshModels: (id: string) => api.post<{ added: number; total: number }>(`/key-providers/${encodeURIComponent(id)}/models/refresh`),
  addModel: (id: string, modelId: string) => api.post(`/key-providers/${encodeURIComponent(id)}/models`, { modelId }),
  patchModel: (id: string, body: { modelId: string; enabled?: boolean; inChain?: boolean }) => api.patch<ProviderView>(`/key-providers/${encodeURIComponent(id)}/models`, body),
  testModel: (id: string, modelId: string) => api.post<ModelView>(`/key-providers/${encodeURIComponent(id)}/models/test`, { modelId }),
  routing: (body: KeysResponse["routing"]) => api.put<KeysResponse["routing"]>("/routing", body),
  use: (body: { mode: "auto" | "pinned"; pinned?: RouteRef | null }) => api.post("/routing/use", body),
};

export const statusText: Record<KeyStatus, string> = { unknown: "not checked", healthy: "healthy", rate_limited: "rate limited", auth_failed: "key rejected", error: "error" };

/** Whether a key counts as an issue for the Issues filter. */
export const keyHasIssue = (k: KeyView) => k.flagged || !k.readable || k.health.status === "auth_failed" || k.health.status === "error" || k.health.status === "rate_limited";

export function providerSummary(p: ProviderView) {
  const healthy = p.keys.filter((k) => k.enabled && k.health.status === "healthy").length;
  const issues = p.keys.filter(keyHasIssue).length;
  const off = p.keys.filter((k) => !k.enabled).length;
  return { healthy, issues, off };
}

/** Save text as a file the user chose to download (exports). */
export function downloadText(filename: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "text/plain" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const clock = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : null);
export const ago = (iso: string | null) => {
  if (!iso) return null;
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86_400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86_400)} d ago`;
};
