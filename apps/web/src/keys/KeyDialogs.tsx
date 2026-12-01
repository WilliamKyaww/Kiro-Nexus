// Adding keys (one at a time, or a whole .env file) and exporting them (DEC-045).
import { useEffect, useState, type FormEvent } from "react";
import { ApiError } from "../api";
import { Modal } from "../components/Modal";
import { keyApi, useKeysRefresh, type KeysResponse } from "./keys";
import type { Notify } from "./ProviderRows";

export function AddKeyDialog({ open, onClose, data, presetProvider, presetCatalogue, notify }: {
  open: boolean; onClose: () => void; data: KeysResponse | undefined; presetProvider: string | null; presetCatalogue: string | null; notify: Notify;
}) {
  const refresh = useKeysRefresh();
  const [target, setTarget] = useState("");
  const [label, setLabel] = useState("");
  const [key, setKey] = useState("");
  const [custom, setCustom] = useState({ name: "", baseUrl: "", model: "" });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!open) return;
    setTarget(presetProvider ? `p:${presetProvider}` : presetCatalogue ? `c:${presetCatalogue}` : "");
    setLabel(""); setKey(""); setError(null); setCustom({ name: "", baseUrl: "", model: "" });
  }, [open, presetProvider, presetCatalogue]);
  const configured = data?.providers ?? [];
  const catalogue = data?.catalogue.unconfigured ?? [];
  const chosenCatalogue = target.startsWith("c:") ? catalogue.find((c) => c.id === target.slice(2)) : null;
  const chosenProvider = target.startsWith("p:") ? configured.find((p) => p.id === target.slice(2)) : null;
  const accountKey = chosenCatalogue?.accountKey || chosenProvider?.accountKey;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const body = target === "custom"
        ? { custom: { name: custom.name, baseUrl: custom.baseUrl, model: custom.model || undefined }, key, label: label || undefined }
        : target.startsWith("p:") ? { providerId: target.slice(2), key, label: label || undefined } : { catalogueId: target.slice(2), key, label: label || undefined };
      const k = await keyApi.add(body);
      notify(`Added ${k.label}. Checking it now.`, "ok");
      await refresh();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not add the key.");
    } finally { setSaving(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Add a key" footer={
      <>
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button type="submit" form="add-key-form" className="btn btn-primary" disabled={saving || !target || !key.trim()}>{saving ? "Adding…" : "Add key"}</button>
      </>
    }>
      <form id="add-key-form" className="form-stack" onSubmit={(e) => void submit(e)} aria-label="Add a key">
        <label>Provider
          <select className="input" value={target} onChange={(e) => setTarget(e.target.value)} required>
            <option value="" disabled>Choose a provider…</option>
            {configured.length ? <optgroup label="Your providers">{configured.map((p) => <option key={p.id} value={`p:${p.id}`}>{p.name}</option>)}</optgroup> : null}
            {catalogue.length ? <optgroup label="Free providers">{catalogue.map((c) => <option key={c.id} value={`c:${c.id}`}>{c.name}</option>)}</optgroup> : null}
            <option value="custom">Another OpenAI-compatible provider…</option>
          </select>
        </label>
        {chosenCatalogue ? <p className="hint">{chosenCatalogue.note}{chosenCatalogue.signUpUrl ? <> <a href={chosenCatalogue.signUpUrl} target="_blank" rel="noreferrer">Get a free key</a></> : null}</p> : null}
        {target === "custom" ? (
          <div className="form-grid">
            <label>Name<input className="input" value={custom.name} onChange={(e) => setCustom({ ...custom, name: e.target.value })} required /></label>
            <label>Base URL<input className="input mono" value={custom.baseUrl} onChange={(e) => setCustom({ ...custom, baseUrl: e.target.value })} placeholder="https://…/v1" required /></label>
            <label>Model<input className="input mono" value={custom.model} onChange={(e) => setCustom({ ...custom, model: e.target.value })} placeholder="Optional: refresh models later" /></label>
          </div>
        ) : null}
        <label>Key name <span className="muted">(optional)</span><input className="input mono" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="For example GROQ_KEY" /></label>
        <label>API key<input className="input mono" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder={accountKey ? "accountId:token" : "Paste the key"} required /></label>
        <p className="hint">Encrypted in your user profile ({data?.storage === "os-protected" ? "protected by Windows" : "with a local key file"}), never in your workspace.</p>
        {error ? <p className="form-error" role="alert">{error}</p> : null}
      </form>
    </Modal>
  );
}

export function ImportDialog({ open, onClose, notify }: { open: boolean; onClose: () => void; notify: Notify }) {
  const refresh = useKeysRefresh();
  const [text, setText] = useState("");
  const [result, setResult] = useState<Awaited<ReturnType<typeof keyApi.import>> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setText(""); setResult(null); setError(null); } }, [open]);
  const readFile = async (file: File | undefined) => { if (file) setText(await file.text()); };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const r = await keyApi.import(text);
      setResult(r);
      setText(""); // the pasted keys leave the page as soon as they are stored
      notify(`Imported ${r.added.length} key${r.added.length === 1 ? "" : "s"}.`, "ok");
      await refresh();
    } catch (err) { setError(err instanceof ApiError ? err.message : "Could not import the keys."); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Import keys" wide footer={
      result ? <button type="button" className="btn btn-primary" onClick={onClose}>Done</button> : (
        <>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" form="import-form" className="btn btn-primary" disabled={busy || !text.trim()}>{busy ? "Importing…" : "Import"}</button>
        </>
      )
    }>
      {result ? (
        <div className="import-result" role="status">
          <p><strong>{result.added.length}</strong> added · <strong>{result.duplicates.length}</strong> already here · <strong>{result.needsAddress.length}</strong> need an address · <strong>{result.skipped.length}</strong> skipped</p>
          {result.added.length ? <p className="muted">Added: {result.added.map((a) => `${a.name} → ${a.provider}`).join(", ")}</p> : null}
          {result.needsAddress.length ? <p className="muted">Switched off until you add their base URL: {result.needsAddress.map((a) => a.name).join(", ")}</p> : null}
          {result.skipped.length ? <p className="muted">Skipped: {result.skipped.map((s) => `${s.name} (${s.reason})`).join(", ")}</p> : null}
          <p className="hint">Use <strong>Check all</strong> to see which keys work.</p>
        </div>
      ) : (
        <form id="import-form" className="form-stack" onSubmit={(e) => void submit(e)} aria-label="Import keys">
          <p className="hint">Paste a <code>.env</code> file (lines such as <code>GROQ_KEY=…</code>) or a Nexus key export. Each key goes to its provider; keys already stored are skipped.</p>
          <label className="file-pick">Choose a file <input type="file" accept=".env,.txt,.json,text/plain,application/json" onChange={(e) => void readFile(e.target.files?.[0])} /></label>
          <label>Keys<textarea className="input mono" rows={9} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} autoComplete="off" placeholder={"GROQ_KEY=gsk_…\nGOOGLE_KEY=AIza…"} /></label>
          {error ? <p className="form-error" role="alert">{error}</p> : null}
        </form>
      )}
    </Modal>
  );
}
