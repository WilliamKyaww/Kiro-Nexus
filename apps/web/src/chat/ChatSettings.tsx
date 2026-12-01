// The chat's Settings sidebar (nexus-refresh), as in FreeLLMAPI's Playground: the model and mode
// for the next message, and every provider and key with the switches that change routing
// everywhere (the same switches as the Keys page).
import { useState } from "react";
import { Link } from "react-router";
import { ApiError } from "../api";
import { Icon } from "../components/Icon";
import { Toggle } from "../components/Toggle";
import { useAskStatus } from "../ask/ask";
import { keyApi, statusText, useKeys, useKeysRefresh, type KeyView } from "../keys/keys";
import { ModelSelect } from "./ChatBits";
import { useChatPrefs } from "./chatPrefs";

function KeyLine({ k, onMessage }: { k: KeyView; onMessage: (m: string) => void }) {
  const refresh = useKeysRefresh();
  const [busy, setBusy] = useState(false);
  const act = async (fn: () => Promise<unknown>, done?: (r: unknown) => string) => {
    setBusy(true);
    try { const r = await fn(); if (done) onMessage(done(r)); } catch (e) { onMessage(e instanceof ApiError ? e.message : "That did not work."); }
    setBusy(false);
    await refresh();
  };
  const tone = !k.enabled ? "off" : k.health.status === "healthy" ? "ok" : k.health.status === "unknown" ? "idle" : k.health.status === "rate_limited" ? "warn" : "bad";
  return (
    <li className={`side-key${k.enabled ? "" : " is-off"}`}>
      <Toggle size="sm" checked={k.enabled} label={`${k.label} ${k.enabled ? "on" : "off"}`} onChange={(on) => void act(() => keyApi.patch(k.id, { enabled: on }))} />
      <span className="side-key-text">
        <span className="side-key-top"><span className="mono">{k.hint}</span> <span className="side-key-label mono" title={k.label}>{k.label}</span></span>
        <span className="side-key-state">{k.enabled ? "On" : "Off"} · <span className={`kdot kdot-${tone}`} aria-hidden="true" /> {statusText[k.health.status]}</span>
      </span>
      <button type="button" className={`icon-btn${k.flagged ? " is-set" : ""}`} aria-pressed={k.flagged} aria-label={`Flag ${k.label}`} title="Flag as not working (a note; routing is unchanged)" onClick={() => void act(() => keyApi.patch(k.id, { flagged: !k.flagged }))}><Icon name="flag" /></button>
      <button type="button" className={`icon-btn${busy ? " is-spinning" : ""}`} aria-label={`Check ${k.label}`} title="Check this key" disabled={busy}
        onClick={() => void act(() => keyApi.check(k.id), (r) => { const x = r as Awaited<ReturnType<typeof keyApi.check>>; return `${k.label}: ${statusText[x.result.status]}${x.result.latencyMs ? ` (${x.result.latencyMs} ms)` : ""}`; })}><Icon name="refresh" /></button>
    </li>
  );
}

export function ChatSettings({ onClose }: { onClose: () => void }) {
  const keys = useKeys();
  const status = useAskStatus();
  const refresh = useKeysRefresh();
  const prefs = useChatPrefs();
  const [message, setMessage] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const providers = keys.data?.providers ?? [];
  const allKeys = providers.flatMap((p) => p.keys);
  const on = allKeys.filter((k) => k.enabled && providers.find((p) => p.id === k.providerId)?.enabled).length;
  const checkAll = async () => {
    setChecking(true);
    try { const r = await keyApi.checkAll(); setMessage(`Checked ${r.checked}: ${r.healthy} healthy.`); } catch (e) { setMessage(e instanceof ApiError ? e.message : "Could not check the keys."); }
    setChecking(false);
    await refresh();
  };
  const editOk = status.data?.edit?.available === true;
  return (
    <aside className="chat-side chat-settings" aria-label="Chat settings">
      <header className="side-head">
        <h2>Settings</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Hide settings" title="Hide settings"><Icon name="panel" /></button>
      </header>
      <div className="side-scroll">
        <section className="side-section">
          <label className="side-label">Model<ModelSelect compact /></label>
          <p className="hint">
            {prefs.mode === "chat" ? "Chat mode: the model answers directly and does not read your workspace." : `Ask mode: Nexus reads your workspace and cites it.${editOk ? " Edit proposes changes for review." : ""}`}
            {" "}Switch modes in the composer.
          </p>
        </section>
        <section className="side-section">
          <div className="side-row">
            <h3>API keys <span className="muted">{on} of {allKeys.length} on</span></h3>
            <button type="button" className="btn btn-sm" onClick={() => void checkAll()} disabled={checking || !allKeys.length}><Icon name="refresh" className={checking ? "spin" : undefined} /> Check all</button>
          </div>
          <p className="hint">Switches change routing everywhere, as on the Keys page. Check all skips switched-off keys; test those one at a time. A flag is a note to yourself and does not change routing.</p>
          {message ? <p className="side-message" role="status">{message}</p> : null}
          <ul className="side-providers">
            {providers.map((p) => (
              <li key={p.id} className={p.enabled ? "" : "is-off"}>
                <div className="side-provider">
                  <Toggle checked={p.enabled} label={`${p.name} ${p.enabled ? "on" : "off"}`} onChange={(v) => void keyApi.provider(p.id, { enabled: v }).catch((e) => setMessage(e instanceof ApiError ? e.message : "Could not switch it.")).then(refresh)} />
                  <span className="side-provider-name">{p.name}</span>
                </div>
                <ul className="side-keys">{p.keys.map((k) => <KeyLine key={k.id} k={k} onMessage={setMessage} />)}</ul>
              </li>
            ))}
          </ul>
          {!providers.length ? <p className="muted">No keys yet.</p> : null}
          <Link className="link" to="/keys">Manage keys</Link>
        </section>
      </div>
    </aside>
  );
}
