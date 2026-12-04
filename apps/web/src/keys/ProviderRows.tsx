// One provider and its keys on the Keys page (DEC-045): switches that change routing everywhere,
// health at a glance, and per-key actions (reveal, rename or replace, copy, model scope, flag,
// check, delete). A revealed key stays in this component's state for 30 seconds only.
import { useEffect, useState, type FormEvent } from "react";
import { ApiError } from "../api";
import { ConfirmDelete } from "../components/ConfirmDelete";
import { Icon } from "../components/Icon";
import { Popover } from "../components/Popover";
import { Toggle } from "../components/Toggle";
import { MenuButton } from "../shell/Menu";
import { clock, keyApi, keyHasIssue, providerSummary, statusText, useKeysRefresh, type KeyView, type ProviderView } from "./keys";

export type Notify = (text: string, tone?: "ok" | "bad") => void;

const errorText = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

function StatusDot({ k }: { k: KeyView }) {
  const tone = !k.enabled ? "off" : !k.readable ? "bad" : k.health.status === "healthy" ? "ok" : k.health.status === "unknown" ? "idle" : k.health.status === "rate_limited" ? "warn" : "bad";
  return <span className={`kdot kdot-${tone}`} aria-hidden="true" />;
}

export function ModelScope({ provider, k, onDone }: { provider: ProviderView; k: KeyView; onDone: Notify }) {
  const refresh = useKeysRefresh();
  const [scope, setScope] = useState<string[] | null>(k.modelScope);
  const [filter, setFilter] = useState("");
  const models = provider.models.filter((m) => m.id.toLowerCase().includes(filter.toLowerCase())).slice(0, 200);
  const save = async (next: string[] | null) => {
    setScope(next);
    try { await keyApi.patch(k.id, { modelScope: next }); await refresh(); } catch (e) { onDone(errorText(e, "Could not save the model scope."), "bad"); }
  };
  const toggle = (id: string) => {
    const base = scope ?? provider.models.map((m) => m.id);
    const next = base.includes(id) ? base.filter((x) => x !== id) : [...base, id];
    void save(next.length === provider.models.length ? null : next);
  };
  return (
    <div className="scope">
      <p className="pop-title">Models this key may serve</p>
      <label className="scope-all"><input type="checkbox" checked={scope === null} onChange={() => void save(null)} /> Every model</label>
      {provider.models.length > 8 ? <input className="input input-sm" placeholder="Filter models" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter models" /> : null}
      <ul className="scope-list">
        {models.map((m) => (
          <li key={m.id}><label><input type="checkbox" checked={scope === null || scope.includes(m.id)} onChange={() => toggle(m.id)} /> <span className="mono">{m.id}</span></label></li>
        ))}
        {!provider.models.length ? <li className="muted">No models listed yet. Use Refresh models.</li> : null}
      </ul>
    </div>
  );
}

function KeyRow({ provider, k, selected, onSelect, notify }: { provider: ProviderView; k: KeyView; selected: boolean; onSelect: (on: boolean) => void; notify: Notify }) {
  const refresh = useKeysRefresh();
  const [revealed, setRevealed] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  useEffect(() => {
    if (!revealed) return;
    const t = setTimeout(() => setRevealed(null), 30_000);
    return () => clearTimeout(t);
  }, [revealed]);

  const run = async (what: string, fn: () => Promise<unknown>, done?: string) => {
    setBusy(what);
    try { await fn(); if (done) notify(done, "ok"); } catch (e) { notify(errorText(e, `Could not ${what}.`), "bad"); } finally { setBusy(null); await refresh(); }
  };
  const reveal = () => (revealed ? setRevealed(null) : void run("show the key", async () => setRevealed((await keyApi.reveal(k.id)).key)));
  const copy = () => void run("copy the key", async () => {
    const { key } = await keyApi.reveal(k.id);
    await navigator.clipboard.writeText(key);
  }, `Copied ${k.label}.`);
  const check = () => void run("check the key", async () => {
    const r = await keyApi.check(k.id);
    notify(r.result.status === "healthy" ? `${k.label}: healthy${r.result.latencyMs ? ` (${r.result.latencyMs} ms)` : ""}.` : `${k.label}: ${statusText[r.result.status]}${r.result.detail ? ` — ${r.result.detail}` : ""}`, r.result.status === "healthy" ? "ok" : "bad");
  });

  return (
    <li className={`key-row${k.enabled ? "" : " is-off"}${keyHasIssue(k) ? " has-issue" : ""}`} aria-label={`Key ${k.label}`}>
      <input type="checkbox" className="key-select" checked={selected} onChange={(e) => onSelect(e.target.checked)} aria-label={`Select ${k.label}`} />
      <Toggle size="sm" checked={k.enabled} label={`${k.label} ${k.enabled ? "on" : "off"}`} onChange={(on) => void run("switch the key", () => keyApi.patch(k.id, { enabled: on }))} />
      <StatusDot k={k} />
      {editing ? (
        <EditKey k={k} accountKey={provider.accountKey} onDone={async (msg) => { setEditing(false); if (msg) notify(msg, "ok"); await refresh(); }} onError={(m) => notify(m, "bad")} />
      ) : (
        <>
          <span className="key-secret mono" title={revealed ? "Hidden again after 30 seconds" : "First and last four characters"}>{revealed ?? k.hint}</span>
          <span className="key-label mono">{k.label}</span>
          <span className={`key-status st-${k.health.status}`}>
            {!k.readable ? "unreadable here" : statusText[k.health.status]}
            {k.flagged ? <span className="key-flag" title={k.note ?? "Flagged as not working (a note to yourself; routing is unchanged)"}><Icon name="flag" /> flagged</span> : null}
            {k.modelScope ? <span className="key-scope" title={k.modelScope.join(", ")}>{k.modelScope.length} model{k.modelScope.length === 1 ? "" : "s"}</span> : null}
          </span>
          <span className="key-time" title={k.health.detail ?? undefined}>{k.health.checkedAt ? clock(k.health.checkedAt) : ""}{k.health.latencyMs ? <span className="muted"> · {k.health.latencyMs} ms</span> : null}</span>
          <span className="key-actions">
            <button type="button" className="icon-btn" onClick={reveal} aria-label={revealed ? `Hide ${k.label}` : `Show ${k.label}`} title={revealed ? "Hide" : "Show the full key"} disabled={!k.readable}><Icon name={revealed ? "eye-off" : "eye"} /></button>
            <button type="button" className="icon-btn" onClick={() => setEditing(true)} aria-label={`Edit ${k.label}`} title="Rename or replace the key"><Icon name="edit" /></button>
            <button type="button" className="icon-btn" onClick={copy} aria-label={`Copy ${k.label}`} title="Copy the full key" disabled={!k.readable}><Icon name="copy" /></button>
            <Popover label={`Model scope for ${k.label}`} align="end" triggerClass={`icon-btn${k.modelScope ? " is-set" : ""}`} triggerTitle="Model scope: which models this key may serve" trigger={<><Icon name="filter" /><span className="visually-hidden">Model scope for {k.label}</span></>}>
              <ModelScope provider={provider} k={k} onDone={notify} />
            </Popover>
            <button type="button" className={`icon-btn${k.flagged ? " is-set" : ""}`} aria-pressed={k.flagged} onClick={() => void run("flag the key", () => keyApi.patch(k.id, { flagged: !k.flagged }))} aria-label={`Flag ${k.label} as not working`} title="Mark as not working (a note to yourself; routing is unchanged)"><Icon name="flag" /></button>
            <button type="button" className={`icon-btn${busy === "check the key" ? " is-spinning" : ""}`} onClick={check} aria-label={`Check ${k.label}`} title="Check this key now" disabled={!!busy}><Icon name="refresh" /></button>
            <button type="button" className="icon-btn is-delete" onClick={() => setConfirmDelete(true)} aria-label={`Delete ${k.label}`} title="Delete this key"><Icon name="trash" /></button>
          </span>
          <ConfirmDelete open={confirmDelete} title={`Delete ${k.label}?`} action="Delete key"
            onConfirm={() => { setConfirmDelete(false); void run("delete the key", () => keyApi.remove(k.id), `Deleted ${k.label}.`); }} onClose={() => setConfirmDelete(false)}>
            <p>The key is deleted from this computer's vault, and routing stops using it. This cannot be undone.</p>
          </ConfirmDelete>
        </>
      )}
    </li>
  );
}

function EditKey({ k, accountKey, onDone, onError }: { k: KeyView; accountKey: boolean; onDone: (msg: string | null) => void; onError: (m: string) => void }) {
  const [label, setLabel] = useState(k.label);
  const [secret, setSecret] = useState("");
  const [note, setNote] = useState(k.note ?? "");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await keyApi.patch(k.id, { label: label.trim() || k.label, note: note.trim() || null, ...(secret.trim() ? { key: secret.trim() } : {}) });
      onDone(secret.trim() ? `Replaced ${label}. Check it to confirm it works.` : `Saved ${label}.`);
    } catch (err) { onError(errorText(err, "Could not save the key.")); }
  };
  return (
    <form className="key-edit" onSubmit={(e) => void submit(e)} aria-label={`Edit ${k.label}`}>
      <label><span className="visually-hidden">Name</span><input className="input input-sm mono" value={label} onChange={(e) => setLabel(e.target.value)} aria-label="Key name" /></label>
      <label className="grow"><span className="visually-hidden">Replace key</span><input className="input input-sm mono" type="password" autoComplete="off" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={accountKey ? "Replace with accountId:token (optional)" : "Paste a new key to replace it (optional)"} aria-label="Replace key" /></label>
      <label className="grow"><span className="visually-hidden">Note</span><input className="input input-sm" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional)" aria-label="Note" /></label>
      <button type="submit" className="btn btn-primary btn-sm">Save</button>
      <button type="button" className="btn btn-sm" onClick={() => onDone(null)}>Cancel</button>
    </form>
  );
}

function ProviderBaseUrl({ p, notify }: { p: ProviderView; notify: Notify }) {
  const refresh = useKeysRefresh();
  const [url, setUrl] = useState(p.needsBaseUrl ? "" : p.baseUrl);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    try { await keyApi.provider(p.id, { baseUrl: url }); notify(`Saved ${p.name}'s address.`, "ok"); } catch (err) { notify(errorText(err, "Could not save the address."), "bad"); }
    await refresh();
  };
  return (
    <form className="provider-url" onSubmit={(e) => void save(e)}>
      <label className="grow">Base URL <input className="input input-sm mono" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…/v1" /></label>
      <button type="submit" className="btn btn-sm">Save address</button>
    </form>
  );
}

export function ProviderRow({ p, open, onToggleOpen, selected, onSelect, notify, onAddKey }: {
  p: ProviderView; open: boolean; onToggleOpen: () => void; selected: Set<string>; onSelect: (id: string, on: boolean) => void; notify: Notify; onAddKey: (providerId: string) => void;
}) {
  const refresh = useKeysRefresh();
  const s = providerSummary(p);
  const [renaming, setRenaming] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [editingUrl, setEditingUrl] = useState(false);
  const [name, setName] = useState(p.name);
  const act = async (what: string, fn: () => Promise<unknown>, done?: string) => {
    try { await fn(); if (done) notify(done, "ok"); } catch (e) { notify(errorText(e, `Could not ${what}.`), "bad"); }
    await refresh();
  };
  return (
    <li className={`provider-row${p.enabled ? "" : " is-off"}${open ? " is-open" : ""}`} aria-label={`Provider ${p.name}`}>
      <div className="provider-head">
        <Toggle checked={p.enabled} label={`${p.name} ${p.enabled ? "on" : "off"}`} onChange={(on) => void act("switch the provider", () => keyApi.provider(p.id, { enabled: on }))} />
        {renaming ? (
          <form className="inline-rename" onSubmit={(e) => { e.preventDefault(); setRenaming(false); void act("rename the provider", () => keyApi.provider(p.id, { name })); }}>
            <input className="input input-sm" value={name} onChange={(e) => setName(e.target.value)} aria-label="Provider name" autoFocus onBlur={() => setRenaming(false)} />
          </form>
        ) : (
          <button type="button" className="provider-name" onClick={onToggleOpen} aria-expanded={open}>
            {p.name}
            <span className="count-pill">{p.keys.length}</span>
            {s.healthy ? <span className="health ok"><span className="kdot kdot-ok" aria-hidden="true" />{s.healthy} healthy</span> : null}
            {s.issues ? <span className="health bad"><span className="kdot kdot-bad" aria-hidden="true" />{s.issues} {s.issues === 1 ? "issue" : "issues"}</span> : null}
            {!s.healthy && !s.issues && p.keys.length ? <span className="health idle">not checked</span> : null}
            {p.needsBaseUrl ? <span className="health bad">needs its address</span> : null}
          </button>
        )}
        <span className="provider-host muted">{p.needsBaseUrl ? "" : p.receivingHost}</span>
        <MenuButton
          label={<Icon name="more" />} ariaLabel={`More for ${p.name}`} className="icon-btn"
          items={[
            { key: "add", label: "Add a key", icon: "plus", onSelect: () => onAddKey(p.id) },
            { key: "check", label: "Check all its keys", icon: "check-circle", onSelect: () => void act("check the keys", () => keyApi.checkAll(p.id), `Checked ${p.name}'s keys.`) },
            { key: "models", label: "Refresh models", icon: "refresh", onSelect: () => void act("refresh the models", async () => { const r = await keyApi.refreshModels(p.id); notify(`${p.name}: ${r.total} models (${r.added} new).`, "ok"); }) },
            { key: "rename", label: "Rename", icon: "edit", onSelect: () => setRenaming(true) },
            { key: "address", label: "Edit address", icon: "link", onSelect: () => { setEditingUrl(true); if (!open) onToggleOpen(); } },
            { key: "sep", separator: true },
            { key: "remove", label: "Remove provider and its keys", icon: "trash", danger: true, onSelect: () => setRemoving(true) },
          ]}
        />
        <ConfirmDelete open={removing} title={`Remove ${p.name}?`} action="Remove provider"
          onConfirm={() => { setRemoving(false); void act("remove the provider", () => keyApi.removeProvider(p.id), `Removed ${p.name}.`); }} onClose={() => setRemoving(false)}>
          <p><strong>{p.name}</strong> and its {p.keys.length === 1 ? "key are" : `${p.keys.length} keys are`} deleted from this computer's vault. This cannot be undone.</p>
        </ConfirmDelete>
        <button type="button" className="icon-btn chevron" onClick={onToggleOpen} aria-label={open ? `Collapse ${p.name}` : `Expand ${p.name}`} aria-expanded={open}><Icon name={open ? "chevron-down" : "chevron-right"} /></button>
      </div>
      {open ? (
        <div className="provider-body">
          {p.needsBaseUrl || editingUrl ? <ProviderBaseUrl p={p} notify={(t, tone) => { notify(t, tone); if (tone !== "bad") setEditingUrl(false); }} /> : null}
          {p.note ? <p className="provider-note muted">{p.note}{p.signUpUrl ? <> · <a href={p.signUpUrl} target="_blank" rel="noreferrer">Get a key</a></> : null}</p> : null}
          <ul className="key-list">
            {p.keys.map((k) => <KeyRow key={k.id} provider={p} k={k} selected={selected.has(k.id)} onSelect={(on) => onSelect(k.id, on)} notify={notify} />)}
          </ul>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => onAddKey(p.id)}><Icon name="plus" /> Add another key</button>
        </div>
      ) : null}
    </li>
  );
}
