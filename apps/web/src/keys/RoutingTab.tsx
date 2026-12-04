// Models & routing (DEC-046): the fallback chain in order, drag or Alt+Arrow to reorder, and
// "Auto" against one pinned model. Usage: what each route has answered, from the local log.
import { useMemo, useState, type DragEvent, type KeyboardEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, ApiError } from "../api";
import { Icon } from "../components/Icon";
import { ago, keyApi, useKeysRefresh, type Cap, type KeysResponse, type RouteRef, type UsageResponse } from "./keys";
import type { Notify } from "./ProviderRows";

const capMark = (c: Cap) => (c === "yes" ? "yes" : c === "no" ? "no" : c === "error" ? "error" : "unknown");
const same = (a: RouteRef, b: RouteRef) => a.providerId === b.providerId && a.modelId === b.modelId;

export function RoutingTab({ data, notify }: { data: KeysResponse; notify: Notify }) {
  const refresh = useKeysRefresh();
  const [drag, setDrag] = useState<number | null>(null);
  const [addProvider, setAddProvider] = useState("");
  const [addModel, setAddModel] = useState("");
  const [testing, setTesting] = useState<string | null>(null);
  const byId = useMemo(() => new Map(data.providers.map((p) => [p.id, p])), [data.providers]);
  const chain = data.routing.chain.filter((r) => byId.get(r.providerId)?.models.some((m) => m.id === r.modelId));
  const save = async (next: RouteRef[]) => {
    try { await keyApi.routing({ ...data.routing, chain: next }); } catch (e) { notify(e instanceof ApiError ? e.message : "Could not save the order.", "bad"); }
    await refresh();
  };
  const move = (from: number, to: number) => {
    if (to < 0 || to >= chain.length || from === to) return;
    const next = [...chain];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item!);
    void save(next);
  };
  const onKey = (e: KeyboardEvent, i: number) => {
    if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
    e.preventDefault();
    move(i, e.key === "ArrowUp" ? i - 1 : i + 1);
  };
  const setMode = async (mode: "auto" | "pinned", pinned?: RouteRef) => {
    try { await keyApi.use({ mode, pinned: pinned ?? data.routing.pinned ?? chain[0] ?? null }); } catch (e) { notify(e instanceof ApiError ? e.message : "Could not change the routing.", "bad"); }
    await refresh();
  };
  const test = async (r: RouteRef) => {
    setTesting(`${r.providerId}/${r.modelId}`);
    try {
      const m = await keyApi.testModel(r.providerId, r.modelId);
      notify(`${r.modelId}: tools ${m.toolCalling}, structured output ${m.structuredOutput}.`, "ok");
    } catch (e) { notify(e instanceof ApiError ? e.message : "The test failed.", "bad"); }
    setTesting(null);
    await refresh();
  };
  const provider = addProvider ? byId.get(addProvider) : null;
  const addable = provider?.models.filter((m) => !chain.some((c) => c.providerId === provider.id && c.modelId === m.id)) ?? [];
  const pinnedValue = data.routing.pinned ? `${data.routing.pinned.providerId}|${data.routing.pinned.modelId}` : "";

  return (
    <div className="routing">
      <section className="routing-mode" aria-label="How Nexus picks a model">
        <div className="seg" role="group" aria-label="Routing">
          <button type="button" aria-pressed={data.routing.mode === "auto"} onClick={() => void setMode("auto")}><Icon name="bolt" /> Auto (fallback chain)</button>
          <button type="button" aria-pressed={data.routing.mode === "pinned"} onClick={() => void setMode("pinned")}>One model</button>
        </div>
        {data.routing.mode === "pinned" ? (
          <select className="input input-sm" aria-label="Pinned model" value={pinnedValue} onChange={(e) => { const [providerId, modelId] = e.target.value.split("|"); void setMode("pinned", { providerId: providerId!, modelId: modelId! }); }}>
            {data.providers.filter((p) => p.enabled && p.keys.length).map((p) => (
              <optgroup key={p.id} label={p.name}>{p.models.filter((m) => m.enabled).map((m) => <option key={m.id} value={`${p.id}|${m.id}`}>{m.id}</option>)}</optgroup>
            ))}
          </select>
        ) : <p className="muted">Each question goes down the chain: a rate-limited or failing route hands over to the next, and a rejected key to the provider's next key.</p>}
      </section>

      <ol className="chain" aria-label="Fallback chain">
        {chain.map((r, i) => {
          const p = byId.get(r.providerId)!;
          const m = p.models.find((x) => x.id === r.modelId)!;
          const usable = p.keys.filter((k) => k.enabled && k.readable && k.health.status !== "auth_failed" && (!k.modelScope || k.modelScope.includes(m.id))).length;
          const off = !p.enabled || !m.enabled || !usable;
          const pinned = data.routing.mode === "pinned" && data.routing.pinned && same(data.routing.pinned, r);
          return (
            <li
              key={`${r.providerId}/${r.modelId}`} className={`chain-row${off ? " is-off" : ""}${drag === i ? " is-dragging" : ""}${pinned ? " is-pinned" : ""}`}
              draggable onDragStart={() => setDrag(i)} onDragEnd={() => setDrag(null)}
              onDragOver={(e: DragEvent) => e.preventDefault()} onDrop={() => { if (drag !== null) move(drag, i); setDrag(null); }}
              tabIndex={0} onKeyDown={(e) => onKey(e, i)} aria-label={`${i + 1}. ${p.name} ${m.id}`}
            >
              <Icon name="grip" className="grip" />
              <span className="chain-n">{i + 1}</span>
              <span className="chain-name"><strong>{p.name}</strong> <span className="mono">{m.id}</span></span>
              <span className={`cap cap-${capMark(m.toolCalling)}`} title="Tool calling (needed for Edit and tool mode)">tools</span>
              <span className={`cap cap-${capMark(m.structuredOutput)}`} title="Structured output">json</span>
              <span className="chain-keys muted">{off ? (!p.enabled ? "provider off" : !m.enabled ? "model off" : "no usable key") : `${usable} key${usable === 1 ? "" : "s"}`}</span>
              <span className="chain-actions">
                <button type="button" className="icon-btn" onClick={() => move(i, i - 1)} disabled={i === 0} aria-label={`Move ${m.id} up`} title="Move up (Alt+↑)"><Icon name="chevron-left" className="rot90" /></button>
                <button type="button" className="icon-btn" onClick={() => move(i, i + 1)} disabled={i === chain.length - 1} aria-label={`Move ${m.id} down`} title="Move down (Alt+↓)"><Icon name="chevron-right" className="rot90" /></button>
                <button type="button" className={`icon-btn${testing === `${r.providerId}/${r.modelId}` ? " is-spinning" : ""}`} onClick={() => void test(r)} aria-label={`Test ${m.id}`} title="Test tool calling and structured output"><Icon name="refresh" /></button>
                <button type="button" className="icon-btn is-delete" onClick={() => void save(chain.filter((_, j) => j !== i))} aria-label={`Remove ${m.id} from the chain`} title="Remove from the chain"><Icon name="trash" /></button>
              </span>
            </li>
          );
        })}
        {!chain.length ? <li className="empty-row muted">The chain is empty. Add a model below, or add a key: its provider's free models join the chain.</li> : null}
      </ol>

      <form className="chain-add" onSubmit={(e) => { e.preventDefault(); if (provider && addModel) void save([...chain, { providerId: provider.id, modelId: addModel }]).then(() => setAddModel("")); }}>
        <span className="label">Add to the chain</span>
        <select className="input input-sm" aria-label="Provider" value={addProvider} onChange={(e) => { setAddProvider(e.target.value); setAddModel(""); }}>
          <option value="">Provider…</option>
          {data.providers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <select className="input input-sm" aria-label="Model" value={addModel} onChange={(e) => setAddModel(e.target.value)} disabled={!provider}>
          <option value="">Model…</option>
          {addable.map((m) => <option key={m.id} value={m.id}>{m.id}</option>)}
        </select>
        <button type="submit" className="btn btn-primary btn-sm" disabled={!addModel}><Icon name="plus" />Add</button>
        {provider ? <button type="button" className="btn btn-ghost btn-sm" onClick={() => void keyApi.refreshModels(provider.id).then((r) => notify(`${provider.name}: ${r.total} models.`, "ok"), (e) => notify(e instanceof ApiError ? e.message : "Could not list models.", "bad")).then(refresh)}>Refresh {provider.name}'s models</button> : null}
      </form>
    </div>
  );
}

export function UsageTab() {
  const [days, setDays] = useState(7);
  const usage = useQuery({ queryKey: ["usage", days], queryFn: () => api.get<UsageResponse>(`/usage?days=${days}`) });
  const t = usage.data?.total;
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");
  return (
    <div className="usage">
      <div className="usage-head">
        <div className="seg" role="group" aria-label="Period">
          {[1, 7, 30].map((d) => <button key={d} type="button" aria-pressed={days === d} onClick={() => setDays(d)}>{d === 1 ? "24 hours" : `${d} days`}</button>)}
        </div>
      </div>
      <div className="stat-row">
        <div className="stat"><span className="stat-n">{t?.requests ?? 0}</span><span className="stat-l">requests</span></div>
        <div className="stat"><span className="stat-n">{t ? pct(t.ok, t.requests) : "—"}</span><span className="stat-l">answered</span></div>
        <div className="stat"><span className="stat-n">{t?.rateLimited ?? 0}</span><span className="stat-l">rate limits (quota signals)</span></div>
        <div className="stat"><span className="stat-n">{t ? (t.tokensIn + t.tokensOut).toLocaleString() : 0}</span><span className="stat-l">tokens</span></div>
      </div>
      <table className="usage-table">
        <thead><tr><th>Provider</th><th>Model</th><th>Requests</th><th>Answered</th><th>Rate limited</th><th>Avg time</th><th>Tokens in / out</th><th>Last</th></tr></thead>
        <tbody>
          {usage.data?.rows.map((r) => (
            <tr key={`${r.provider}/${r.model}`}>
              <td>{r.provider}</td><td className="mono">{r.model}</td><td className="num">{r.requests}</td><td className="num">{pct(r.ok, r.requests)}</td>
              <td className={`num${r.rateLimited ? " warn" : ""}`}>{r.rateLimited}</td><td className="num">{r.avgMs !== null ? `${r.avgMs} ms` : "—"}</td>
              <td className="num">{r.tokensIn.toLocaleString()} / {r.tokensOut.toLocaleString()}</td><td className="muted">{ago(r.last)}</td>
            </tr>
          ))}
          {usage.data && !usage.data.rows.length ? <tr><td colSpan={8} className="muted">Nothing yet. Questions from Home and Chat are counted here.</td></tr> : null}
        </tbody>
      </table>
    </div>
  );
}
