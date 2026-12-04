import { Fragment, useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation } from "react-router";
import type { ReminderSettings, WorkspaceView } from "@nexus/schema";
import { CalendarSettings, DateTimeSettings, ProjectsSettings } from "../settings/PlanningSettings";
import { TimetableSettings } from "../settings/TimetableSettings";
import { SampleDataSettings } from "../sample/sampleData";
import "../settings/settings.css";
import { ApiError, api } from "../api";
import { ConfirmDelete } from "../components/ConfirmDelete";
import { ErrorNote } from "../components/ErrorNote";
import { Icon, type IconName } from "../components/Icon";
import { Modal } from "../components/Modal";
import { notificationsKey, useNotifications } from "../notifications/notifications";
import { AppearanceSettings } from "../theme/AppearanceSettings";
import { Toggle } from "../components/Toggle";
import { WorkspaceSettings } from "./WorkspacePage";
import { notify } from "../shell/actionCards";

type Cap = "unknown" | "yes" | "no" | "error";
export interface ProviderView {
  id: string; name: string; baseUrl: string; model: string; receivingHost: string;
  hasKey: boolean; keyStorage: "os-protected" | "file" | null;
  capabilities: { toolCalling: Cap; structuredOutput: Cap; testedAt: string | null; detail: string | null; fixture: boolean };
}
export interface ProvidersResponse {
  selectedId: string | null;
  profiles: ProviderView[];
  templates: Array<{ id: string; label: string; name: string; baseUrl: string; model: string; signUpUrl: string }>;
  desktopKeys: boolean;
}

export const providersKey = ["providers"] as const;
export function useProviders() {
  return useQuery({ queryKey: providersKey, queryFn: () => api.get<ProvidersResponse>("/providers") });
}

const capLabel = (c: Cap) => ({ yes: "Yes", no: "No", error: "Could not check", unknown: "Not tested" })[c];
const storageLabel = (p: ProviderView) => !p.hasKey ? "No key" : p.keyStorage === "os-protected" ? "Key saved, protected by Windows" : "Key saved in this profile's key file";

/** Store a key in the service's key vault (DEC-045); it never touches renderer storage. */
async function storeKey(profileId: string, key: string): Promise<void> {
  await api.put(`/providers/${encodeURIComponent(profileId)}/session-key`, { key });
}

/** Settings' categories. One shows at a time, chosen from the list beside it and kept in the URL's
 *  hash, so a link such as /settings#reminders opens that category (Will, 2 December). Those for the
 *  whole app come first; Projects, Calendar and Timetable form the Project management group, as
 *  the side bar's Plan group holds those pages (Will, 4 December 2026, DEC-143). */
const CATEGORIES: Array<{ id: string; label: string; icon: IconName; needsWorkspace?: boolean; group?: string }> = [
  { id: "appearance", label: "Appearance", icon: "sun" },
  { id: "settings-datetime", label: "Date and time", icon: "clock" },
  { id: "settings-workspace", label: "Workspace", icon: "folder" },
  { id: "settings-editing", label: "Editing", icon: "edit", needsWorkspace: true },
  { id: "settings-ai", label: "AI", icon: "sparkle" },
  { id: "reminders", label: "Reminders", icon: "bell" },
  { id: "settings-sample", label: "Sample data", icon: "star" },
  { id: "settings-projects", label: "Projects", icon: "board", group: "Project management" },
  { id: "settings-calendar", label: "Calendar", icon: "calendar", group: "Project management" },
  { id: "settings-timetable", label: "Timetable", icon: "timetable", group: "Project management" },
];

/**
 * Settings, as the wireframe's: centred at 860 px, one group per subject, each with its heading
 * (UI port, stream E). Appearance and providers belong to the profile; the workspace and
 * reminder groups say so when no workspace is open.
 */
export function SettingsPage() {
  const client = useQueryClient();
  const providers = useProviders();
  const workspace = useQuery({ queryKey: ["workspace"], queryFn: () => api.get<WorkspaceView>("/workspace") });
  // Settings opens with no workspace too (wireframe features, Requirement 1.3): appearance and
  // providers belong to the profile; the workspace and reminder sections say none is open.
  const ws = workspace.data?.workspace ?? null;
  const refresh = () => Promise.all([client.invalidateQueries({ queryKey: providersKey }), client.invalidateQueries({ queryKey: ["ask", "status"] })]);
  const [message, setMessage] = useState<string | null>(null);
  const [addingProvider, setAddingProvider] = useState(false);
  const location = useLocation();
  const available = CATEGORIES.filter((c) => !c.needsWorkspace || ws);
  const current = available.find((c) => c.id === location.hash.slice(1)) ?? available[0]!;

  const test = useMutation({
    mutationFn: (id: string) => api.post<{ profile: ProviderView }>(`/providers/${encodeURIComponent(id)}/test`),
    onSuccess: ({ profile }) => { setMessage(`Tested ${profile.name}: tool calling ${capLabel(profile.capabilities.toolCalling).toLowerCase()}, structured output ${capLabel(profile.capabilities.structuredOutput).toLowerCase()}.`); void refresh(); },
    onError: (e) => { setMessage(e instanceof ApiError ? `Test failed: ${e.message}` : "Test failed."); void refresh(); },
  });
  const select = useMutation({ mutationFn: (id: string) => api.post(`/providers/${encodeURIComponent(id)}/select`),
    onSuccess: (_, id) => { void refresh(); notify(`Chat and Ask now use ${providers.data?.profiles.find((p) => p.id === id)?.name ?? "that provider"}`); } });
  // Removing says so in a corner card (DEC-131); the line here keeps test results.
  const remove = useMutation({
    mutationFn: async (id: string) => { await api.del(`/providers/${encodeURIComponent(id)}`); },
    onSuccess: () => { notify("Removed the provider, and deleted its key."); void refresh(); },
  });

  return (
    <section className="page set-view settings" aria-labelledby="settings-h">
      <header className="view-head">
        <div>
          <h1 id="settings-h">Settings</h1>
          {ws ? <p className="sub">{ws.name} workspace</p> : null}
        </div>
      </header>

      <div className="settings-layout">
      {/* The categories, Linear-style: choosing one shows only its settings (2 December). */}
      <nav className="settings-nav" aria-label="Settings categories">
        {available.map((c, i) => (
          <Fragment key={c.id}>
            {c.group && c.group !== available[i - 1]?.group ? <p className="settings-nav-group" aria-hidden="true">{c.group}</p> : null}
            <Link to={{ hash: c.id }} replace aria-current={c.id === current.id ? "page" : undefined}>
              <Icon name={c.icon} /><span>{c.label}</span>
            </Link>
          </Fragment>
        ))}
      </nav>
      <div className="settings-body">

      {current.id === "appearance" ? <AppearanceSettings /> : null}
      {current.id === "settings-datetime" ? <DateTimeSettings /> : null}
      {current.id === "settings-sample" ? <SampleDataSettings hasWorkspace={!!ws} /> : null}
      {current.id === "settings-projects" ? <ProjectsSettings /> : null}
      {current.id === "settings-calendar" ? <CalendarSettings /> : null}
      {current.id === "settings-timetable" ? <TimetableSettings /> : null}

      {/* The open workspace, then opening another, the sample and the recent list: the old
          Workspace page lives here now (Will, 4 December, DEC-130). */}
      {current.id === "settings-workspace" ? <WorkspaceSettings /> : null}

      {ws && current.id === "settings-editing" ? <EditingSettings workspaceId={ws.workspaceId} /> : null}

      {current.id === "settings-ai" ? <section className="set-group" aria-labelledby="settings-ai-h" id="settings-ai">
        {/* Add provider sits at the right of the heading and asks in a popup (DEC-139). */}
        <div className="set-group-head">
          <h2 id="settings-ai-h">AI provider</h2>
          {providers.data ? <button type="button" className="btn btn-primary" onClick={() => setAddingProvider(true)}><Icon name="plus" />Add provider</button> : null}
        </div>
        <p className="set-intro"><strong>Keys and the fallback chain live on the <Link className="link" to="/keys">Keys page</Link>.</strong> Add provider adds one custom provider with one model and key.</p>
        <p className="set-intro">
          Ask sends short excerpts of the notes and issues it retrieves to the provider you choose, and nothing else.
          Notes and projects work without a provider. Free plans may use what you send for training, so use fictional
          data until you are happy with that.
        </p>
        <p className="set-status" role="status" aria-live="polite">{message ?? ""}</p>
        {providers.error ? <ErrorNote error={providers.error} /> : null}
        {providers.data?.profiles.length ? (
          <ul className="rows-boxed provider-list">
            {providers.data.profiles.map((p) => (
              <ProviderRow key={p.id} profile={p} selected={providers.data.selectedId === p.id}
                onUse={() => select.mutate(p.id)} onTest={() => test.mutate(p.id)} onRemove={() => remove.mutate(p.id)}
                testing={test.isPending} testingThis={test.isPending && test.variables === p.id}
                onKeyStored={() => { setMessage(`Key stored for ${p.name}.`); void refresh(); }} />
            ))}
          </ul>
        ) : null}
        {providers.isSuccess && providers.data.profiles.length === 0 ? (
          <div className="empty-state"><p><strong>No provider yet.</strong> AI is off.</p></div>
        ) : null}
        {providers.data ? <AddProviderDialog open={addingProvider} onClose={() => setAddingProvider(false)} templates={providers.data.templates}
          onAdded={(text) => { setMessage(text); void refresh(); }} testAfter={(id) => test.mutate(id)} /> : null}
      </section> : null}

      {current.id !== "reminders" ? null : ws ? <RemindersSettings /> : workspace.isSuccess ? (
        <section className="set-group" aria-labelledby="reminders-h" id="reminders">
          <h2 id="reminders-h">Reminders</h2>
          <p className="set-intro">No workspace is open. Reminder settings belong to a workspace, so open one to change them.</p>
        </section>
      ) : null}
      </div>
      </div>
    </section>
  );
}

/** One provider profile: what it is and what it can do on the left, its actions on the right. */
function ProviderRow({ profile: p, selected, onUse, onTest, onRemove, testing, testingThis, onKeyStored }: {
  profile: ProviderView; selected: boolean; onUse: () => void; onTest: () => void; onRemove: () => void;
  testing: boolean; testingThis: boolean; onKeyStored: () => void;
}) {
  const [keyOpen, setKeyOpen] = useState(false);
  const [removing, setRemoving] = useState(false);
  return (
    <li className={selected ? "provider selected" : "provider"} aria-label={`Provider ${p.name}`}>
      <div className="provider-main">
        <div className="provider-head">
          <strong>{p.name}</strong>
          {selected ? <span className="chip chip-in-use"><Icon name="check" />In use</span> : null}
          {p.capabilities.fixture ? <span className="chip chip-fixture"><span className="fixture-mark" aria-hidden="true" />Test double (fixture, not AI)</span> : null}
        </div>
        <p className="provider-meta">Model <span className="provider-model">{p.model}</span> · sends excerpts to <strong>{p.receivingHost}</strong></p>
        <p className="provider-meta">Tool calling: <strong>{capLabel(p.capabilities.toolCalling)}</strong> · Structured output: <strong>{capLabel(p.capabilities.structuredOutput)}</strong> · {storageLabel(p)}</p>
        {p.capabilities.detail ? <p className="provider-meta">{p.capabilities.detail}</p> : null}
      </div>
      <div className="provider-actions">
        {!selected ? <button type="button" className="btn" onClick={onUse}>Use this provider</button> : null}
        <button type="button" className="btn" onClick={onTest} disabled={testing || !p.hasKey}>{testingThis ? "Testing" : "Test"}</button>
        {keyOpen ? null : <button type="button" className="btn" onClick={() => setKeyOpen(true)}>{p.hasKey ? "Replace key" : "Add key"}</button>}
        <button type="button" className="btn btn-delete" onClick={() => setRemoving(true)}><Icon name="trash" />Remove</button>
      </div>
      <ConfirmDelete open={removing} title={`Remove ${p.name}?`} action="Remove provider" onConfirm={() => { setRemoving(false); onRemove(); }} onClose={() => setRemoving(false)}>
        <p>The provider{p.hasKey ? " and its saved key are" : " is"} deleted from this computer. This cannot be undone.</p>
      </ConfirmDelete>
      {keyOpen ? <KeyForm profile={p} onClose={() => setKeyOpen(false)} onDone={() => { setKeyOpen(false); onKeyStored(); }} /> : null}
    </li>
  );
}

/** B4 requirement 5.1: when ordinary reminders fire. Saved in the workspace (.nexus/reminders.json). */
function RemindersSettings() {
  const client = useQueryClient();
  const view = useNotifications();
  const [draft, setDraft] = useState<Partial<ReminderSettings> | null>(null);
  const save = useMutation({
    mutationFn: (patch: Partial<ReminderSettings>) => api.put<ReminderSettings>("/reminders/settings", patch),
    onSuccess: () => { setDraft(null); void client.invalidateQueries({ queryKey: notificationsKey }); },
  });
  const s = view.data?.settings;
  if (!s) return null;
  const value = { ...s, ...draft };
  const set = (patch: Partial<ReminderSettings>) => setDraft((d) => ({ ...d, ...patch }));
  const native = view.data?.native ?? null;
  return (
    <section className="set-group" aria-labelledby="reminders-h" id="reminders">
      <h2 id="reminders-h">Reminders</h2>
      <p className="set-intro">Reminders are delivered only while Nexus is running, from accepted dates only. These settings belong to this workspace.</p>
      <form className="set-form reminder-settings" aria-label="Reminder settings" onSubmit={(e) => { e.preventDefault(); if (draft) save.mutate(draft); }}>
        <label className="check-row"><input type="checkbox" checked={value.enabled} onChange={(e) => set({ enabled: e.target.checked })} /> Send reminders for due dates and events</label>
        <label>Time on an all-day due date
          <input type="time" value={value.allDayTime} onChange={(e) => set({ allDayTime: e.target.value })} required />
        </label>
        <label>Minutes before a timed due date or event
          <input type="number" min={0} max={10080} value={value.timedOffsetMinutes} onChange={(e) => set({ timedOffsetMinutes: Number(e.target.value) })} required />
        </label>
        {native ? (
          <label className="check-row"><input type="checkbox" checked={value.nativeNotifications} onChange={(e) => set({ nativeNotifications: e.target.checked })} disabled={!native.available} /> Also show desktop notifications{native.available ? "" : ` (unavailable: ${native.reason ?? "not supported"})`}</label>
        ) : null}
        <div className="set-submit">
          <button type="submit" className="btn btn-primary" disabled={!draft || save.isPending}>Save reminder settings</button>
          <span className="set-saved" role="status">{save.isSuccess && !draft ? "Saved." : draft ? "Unsaved changes" : ""}</span>
        </div>
        {save.error ? <ErrorNote error={save.error} /> : null}
      </form>
      <p className="set-foot"><Link className="link" to="/notifications">Notifications and the test reminder</Link></p>
    </section>
  );
}

/** Store a new key for a profile. It is never kept in the page: see storeKey. */
function KeyForm({ profile, onClose, onDone }: { profile: ProviderView; onClose: () => void; onDone: () => void }) {
  const [key, setKey] = useState("");
  const save = useMutation({ mutationFn: () => storeKey(profile.id, key), onSuccess: () => { setKey(""); onDone(); } });
  return (
    <form className="provider-key" onSubmit={(e) => { e.preventDefault(); save.mutate(); }} aria-label={`Key for ${profile.name}`}>
      <label>API key<input type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} required /></label>
      <button type="submit" className="btn btn-primary" disabled={save.isPending}>Save key</button>
      <button type="button" className="link-button" onClick={() => { setKey(""); onClose(); }}>Cancel</button>
      {save.error ? <ErrorNote error={save.error} /> : null}
    </form>
  );
}

/** Add provider, in a popup like every Add (DEC-139): an OpenAI-compatible provider with one
 *  model and, if given, its key, which is tested straight after. */
function AddProviderDialog({ open, onClose, templates, onAdded, testAfter }: {
  open: boolean; onClose: () => void; templates: ProvidersResponse["templates"]; onAdded: (m: string) => void; testAfter: (id: string) => void;
}) {
  const [start, setStart] = useState("");
  const [name, setName] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [model, setModel] = useState("");
  const [key, setKey] = useState("");
  const first = useRef<HTMLSelectElement>(null);
  const add = useMutation({
    mutationFn: async () => {
      const p = await api.post<ProviderView>("/providers", { name, baseUrl, model });
      if (key.trim()) await storeKey(p.id, key.trim());
      return p;
    },
    onSuccess: (p) => {
      const hadKey = !!key.trim();
      onClose();
      onAdded(`Added ${p.name}.${hadKey ? " Testing it now…" : " Add a key to use it."}`);
      if (hadKey) testAfter(p.id);
    },
  });
  const { reset } = add;
  useEffect(() => {
    if (!open) return;
    setStart(""); setName(""); setBaseUrl(""); setModel(""); setKey(""); reset();
    requestAnimationFrame(() => first.current?.focus());
  }, [open, reset]);
  const fromTemplate = (id: string) => {
    setStart(id);
    const t = templates.find((x) => x.id === id);
    if (!t) return;
    setName(t.name); setBaseUrl(t.baseUrl); setModel(t.model);
  };
  const submit = (e: FormEvent) => { e.preventDefault(); if (!add.isPending) add.mutate(); };
  return (
    <Modal open={open} onClose={onClose} title="Add provider" className="add-dialog" footer={<>
      <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
      <button type="submit" form="add-provider-form" className="btn btn-primary" disabled={add.isPending}><Icon name="plus" />{add.isPending ? "Adding" : "Add provider"}</button>
    </>}>
      <form id="add-provider-form" className="form-stack" onSubmit={submit} aria-label="Add a provider">
        <p className="hint">Any OpenAI-compatible provider, with one model and its key.</p>
        <label>Start from
          <select ref={first} value={start} onChange={(e) => fromTemplate(e.target.value)}>
            <option value="">Enter details yourself</option>
            {templates.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        </label>
        {templates[0] ? <p className="hint">For the Groq free plan, create a key at <a href={templates[0].signUpUrl} target="_blank" rel="noreferrer noopener">console.groq.com/keys</a>. Nexus has not yet confirmed this route works end to end.</p> : null}
        <label>Name<input value={name} onChange={(e) => setName(e.target.value)} required /></label>
        <label>Base URL<input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://api.example.com/v1" required /></label>
        <label>Model<input value={model} onChange={(e) => setModel(e.target.value)} required /></label>
        <label>API key<input type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} /></label>
        <p className="hint">Keys are encrypted in your user profile, outside your workspace, and survive a restart. Manage every key on the Keys page.</p>
        {add.error ? <ErrorNote error={add.error} /> : null}
      </form>
    </Modal>
  );
}

/** Saving (DEC-048): notes save as you type, and issue status and priority as you change them. */
function EditingSettings({ workspaceId }: { workspaceId: string }) {
  const client = useQueryClient();
  const ui = useQuery({ queryKey: ["notes-ui", workspaceId], queryFn: () => api.get<{ live: boolean; bookmarks: string[]; autosave?: boolean }>("/notes/ui") });
  const change = useMutation({
    mutationFn: (autosave: boolean) => api.patch<{ live: boolean; bookmarks: string[]; autosave?: boolean }>("/notes/ui", { kind: "autosave", autosave, workspaceId }),
    onSuccess: (next) => client.setQueryData(["notes-ui", workspaceId], next),
  });
  const on = ui.data?.autosave === true;
  return (
    <section className="set-group" aria-labelledby="settings-editing-h" id="settings-editing">
      <h2 id="settings-editing-h">Editing</h2>
      <div className="set-row">
        <div>
          <p className="set-row-title">Save automatically</p>
          <p className="set-intro">Notes save about 1.5 seconds after you stop typing, and an issue's status and priority save as soon as you change them. Ctrl+S still saves at once. Version history keeps at most one automatic version every five minutes.</p>
        </div>
        <Toggle checked={on} label="Save automatically" disabled={!ui.data || change.isPending} onChange={(v) => change.mutate(v)} />
      </div>
    </section>
  );
}
