// The Keys page (DEC-045): every free-provider key in one place, the switches that route Nexus's
// questions, and their health. Providers, Models & routing, and Usage.
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { ApiError } from "../api";
import { ConfirmDelete } from "../components/ConfirmDelete";
import { Icon } from "../components/Icon";
import { AddKeyDialog, ImportDialog } from "./KeyDialogs";
import { downloadText, keyApi, keyHasIssue, useKeys, useKeysRefresh } from "./keys";
import { ProviderRow, type Notify } from "./ProviderRows";
import { RoutingTab, UsageTab } from "./RoutingTab";
import "./keys.css";
import { notify as showCard } from "../shell/actionCards";

type Tab = "providers" | "routing" | "usage";
type Filter = "all" | "healthy" | "issues" | "disabled";

export function KeysPage() {
  const keys = useKeys();
  const refresh = useKeysRefresh();
  const [tab, setTab] = useState<Tab>("providers");
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState<{ provider: string | null; catalogue: string | null } | null>(null);
  const [importing, setImporting] = useState(false);
  const [showCatalogue, setShowCatalogue] = useState(false);
  const [checking, setChecking] = useState(false);
  const [confirmExport, setConfirmExport] = useState<"env" | "json" | null>(null);
  const [deletingSelected, setDeletingSelected] = useState(false);
  const [message, setMessage] = useState<{ text: string; tone: "ok" | "bad" } | null>(null);
  // Results say so in a corner card (DEC-131); the line here shows only a check in progress.
  const notify: Notify = (text, tone = "ok") => { setMessage(null); showCard(text, { tone: tone === "bad" ? "error" : "done" }); };
  const data = keys.data;
  // "Check all keys" from the command palette.
  const [params, setParams] = useSearchParams();
  const asked = useRef(false);

  const providers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data?.providers ?? []).filter((p) => {
      if (q && !p.name.toLowerCase().includes(q) && !p.keys.some((k) => k.label.toLowerCase().includes(q) || k.hint.toLowerCase().includes(q))) return false;
      if (filter === "healthy") return p.enabled && p.keys.some((k) => k.enabled && k.health.status === "healthy");
      if (filter === "issues") return p.needsBaseUrl || p.keys.some(keyHasIssue);
      if (filter === "disabled") return !p.enabled || p.keys.some((k) => !k.enabled);
      return true;
    });
  }, [data, query, filter]);
  const keyCount = providers.reduce((n, p) => n + p.keys.length, 0);
  const onCount = (data?.providers ?? []).filter((p) => p.enabled).length;

  const checkAll = async () => {
    setChecking(true);
    setMessage({ text: "Checking every switched-on key…", tone: "ok" });
    try {
      const r = await keyApi.checkAll();
      notify(`Checked ${r.checked} key${r.checked === 1 ? "" : "s"}: ${r.healthy} healthy. Switched-off keys were skipped; check those one at a time.`, "ok");
    } catch (e) { notify(e instanceof ApiError ? e.message : "Could not check the keys.", "bad"); }
    setChecking(false);
    await refresh();
  };
  useEffect(() => {
    if (params.get("check") !== "1" || asked.current || !data?.providers.length) return;
    asked.current = true;
    setParams({}, { replace: true });
    void checkAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, data]);
  const doExport = async (format: "env" | "json") => {
    setConfirmExport(null);
    try {
      const r = await keyApi.export(format);
      downloadText(r.filename, r.content);
      notify(`Saved ${r.filename}. It contains working keys: keep it private.`, "ok");
    } catch (e) { notify(e instanceof ApiError ? e.message : "Could not export the keys.", "bad"); }
  };
  const bulk = async (action: "on" | "off" | "check" | "delete") => {
    const ids = [...selected];
    for (const id of ids) {
      try {
        if (action === "on" || action === "off") await keyApi.patch(id, { enabled: action === "on" });
        if (action === "check") await keyApi.check(id);
        if (action === "delete") await keyApi.remove(id);
      } catch { /* reported by the row's state */ }
    }
    if (action === "delete") setSelected(new Set());
    notify(`Done for ${ids.length} key${ids.length === 1 ? "" : "s"}.`, "ok");
    await refresh();
  };
  const toggleOpen = (id: string) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const select = (id: string, on: boolean) => setSelected((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; });

  return (
    <section className="page keys-page" aria-labelledby="keys-h">
      <header className="page-head">
        <div className="page-title">
          <h1 id="keys-h">Keys</h1>
          <p className="sub">Free-provider keys, one fallback chain. {data ? <>Stored {data.storage === "os-protected" ? "encrypted and protected by Windows" : "encrypted with a local key file"}, outside your workspace.</> : null}</p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn" data-tip="Test every switched-on key" onClick={() => void checkAll()} disabled={checking || !data?.providers.length}><Icon name="refresh" className={checking ? "spin" : undefined} /> Check all</button>
          <button type="button" className="btn" data-tip="Add many keys at once from a .env file" onClick={() => setImporting(true)}><Icon name="upload" /> Import .env</button>
          <button type="button" className="btn" data-tip="Copy every key as JSON (asks first)" onClick={() => setConfirmExport("json")} disabled={!data?.providers.length}><Icon name="download" /> Export</button>
          <button type="button" className="btn" data-tip="Save every key as a .env file (asks first)" onClick={() => setConfirmExport("env")} disabled={!data?.providers.length}><Icon name="download" /> Download .env</button>
          <button type="button" className="btn btn-primary" data-tip="Add a key from a free provider" onClick={() => setAdding({ provider: null, catalogue: null })}><Icon name="plus" /> Add key</button>
        </div>
      </header>

      {confirmExport ? (
        <div className="callout callout-warn" role="alertdialog" aria-label="Export keys">
          <p>The {confirmExport === "env" ? ".env file" : "export"} will contain every key in plain text. Save it somewhere private and never commit it.</p>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void doExport(confirmExport)}>Download</button>
          <button type="button" className="btn btn-sm" onClick={() => setConfirmExport(null)}>Cancel</button>
        </div>
      ) : null}

      <div className="tabs" role="tablist" aria-label="Keys sections">
        {([["providers", "Providers"], ["routing", "Models & routing"], ["usage", "Usage"]] as const).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? "tab is-active" : "tab"} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>

      {message ? <p className={`status-line ${message.tone}`} role="status">{message.text}<button type="button" className="icon-btn" aria-label="Dismiss" onClick={() => setMessage(null)}><Icon name="x" /></button></p> : null}

      {keys.isError ? <p className="form-error" role="alert">Could not load the keys.</p> : null}

      {tab === "providers" && data ? (
        <>
          <button type="button" className="catalogue-toggle" aria-expanded={showCatalogue} onClick={() => setShowCatalogue((s) => !s)}>
            {data.catalogue.configured} of {data.catalogue.total} free providers configured <Icon name={showCatalogue ? "chevron-down" : "chevron-right"} />
          </button>
          {showCatalogue ? (
            <ul className="catalogue">
              {data.catalogue.unconfigured.map((c) => (
                <li key={c.id}>
                  <div><strong>{c.name}</strong><span className="muted">{c.note}</span></div>
                  <span className="catalogue-actions">
                    {c.signUpUrl ? <a className="btn btn-ghost btn-sm" href={c.signUpUrl} target="_blank" rel="noreferrer">Get a key</a> : null}
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => setAdding({ provider: null, catalogue: c.id })}><Icon name="plus" />Add key</button>
                  </span>
                </li>
              ))}
            </ul>
          ) : null}

          <div className="list-toolbar">
            <label className="search-field"><Icon name="search" /><input type="search" placeholder="Filter providers or keys" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Filter providers or keys" /></label>
            <div className="seg" role="group" aria-label="Show">
              {(["all", "healthy", "issues", "disabled"] as const).map((f) => <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>{f[0]!.toUpperCase() + f.slice(1)}</button>)}
            </div>
            <span className="muted list-count">{providers.length} provider{providers.length === 1 ? "" : "s"} · {keyCount} key{keyCount === 1 ? "" : "s"} · {onCount} on</span>
          </div>

          {selected.size ? (
            <div className="bulk-bar" role="toolbar" aria-label="Selected keys">
              <span>{selected.size} selected</span>
              <button type="button" className="btn btn-sm" onClick={() => void bulk("on")}>Switch on</button>
              <button type="button" className="btn btn-sm" onClick={() => void bulk("off")}>Switch off</button>
              <button type="button" className="btn btn-sm" onClick={() => void bulk("check")}>Check</button>
              <button type="button" className="btn btn-sm btn-delete" onClick={() => setDeletingSelected(true)}><Icon name="trash" />Delete</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSelected(new Set())}>Clear</button>
            </div>
          ) : null}

          <ConfirmDelete open={deletingSelected} title={selected.size === 1 ? "Delete the selected key?" : `Delete ${selected.size} keys?`} action={selected.size === 1 ? "Delete key" : "Delete keys"}
            onConfirm={() => { setDeletingSelected(false); void bulk("delete"); }} onClose={() => setDeletingSelected(false)}>
            <p>{selected.size === 1 ? "The selected key is" : `The ${selected.size} selected keys are`} deleted from this computer's vault, and routing stops using {selected.size === 1 ? "it" : "them"}. This cannot be undone.</p>
          </ConfirmDelete>

          {data.providers.length ? (
            <ul className="provider-list" aria-label="Providers">
              {providers.map((p) => (
                <ProviderRow key={p.id} p={p} open={open.has(p.id) || !!query} onToggleOpen={() => toggleOpen(p.id)} selected={selected} onSelect={select} notify={notify} onAddKey={(id) => setAdding({ provider: id, catalogue: null })} />
              ))}
              {!providers.length ? <li className="empty-row muted">No provider matches.</li> : null}
            </ul>
          ) : (
            <div className="empty-panel">
              <Icon name="key" />
              <h2>No keys yet</h2>
              <p>Add a free key from Google AI Studio, Groq or OpenRouter, or import a <code>.env</code> file. Nexus tries them in order and moves on when one is rate limited.</p>
              <div className="empty-actions">
                <button type="button" className="btn btn-primary" onClick={() => setAdding({ provider: null, catalogue: "google" })}><Icon name="plus" />Add a Google AI Studio key</button>
                <button type="button" className="btn" onClick={() => setImporting(true)}>Import .env</button>
              </div>
            </div>
          )}
        </>
      ) : null}
      {tab === "routing" && data ? <RoutingTab data={data} notify={notify} /> : null}
      {tab === "usage" ? <UsageTab /> : null}

      <AddKeyDialog open={!!adding} onClose={() => setAdding(null)} data={data} presetProvider={adding?.provider ?? null} presetCatalogue={adding?.catalogue ?? null} notify={notify} />
      <ImportDialog open={importing} onClose={() => setImporting(false)} notify={notify} />
    </section>
  );
}
