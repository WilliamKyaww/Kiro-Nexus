import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { AGENT_AVATARS, AGENT_SOURCES, type AgentFields, type AgentModel, type AgentProfile, type AgentSource } from "@nexus/schema";
import { api, ApiError } from "../api";
import { Icon } from "../components/Icon";
import { Modal } from "../components/Modal";
import type { ProviderView } from "../keys/keys";
import { AgentAvatar } from "./AgentAvatar";
import { AVATAR_LABEL, AVATAR_SRC, avatarOf, suggestAvatar } from "./avatars";
import { notify } from "../shell/actionCards";

export const SOURCE_LABEL: Record<AgentSource, string> = { notes: "Notes", issues: "Issues", calendar: "Calendar", timetable: "Timetable" };

const blank = (): AgentFields => ({ name: "", persona: "", model: null, scope: { notes: false, issues: false, calendar: false } });

export function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : "Could not reach Nexus. Try again.";
}

export function modelLabel(model: AgentModel | null, providers: ProviderView[]): string {
  if (!model) return "Auto";
  const provider = providers.find(({ id }) => id === model.providerId);
  return provider ? provider.name + " · " + model.modelId : model.modelId;
}

const modelValue = (model: AgentModel | null) => model ? JSON.stringify([model.providerId, model.modelId]) : "";

interface DialogProps {
  query: string;
  onClose: () => void;
  refresh: () => Promise<void>;
}

export function AgentEditor({ editing, ...props }: DialogProps & {
  editing: AgentProfile | "new" | null;
  agents: AgentProfile[];
  providers: ProviderView[];
  modelsLoading: boolean;
  modelsError: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const close = () => { if (!busy) props.onClose(); };
  const profile = editing === "new" ? null : editing;

  return (
    <Modal
      open={editing !== null}
      title={profile ? "Edit agent" : "Add agent"}
      wide
      className="agents-dialog"
      onClose={close}
    >
      {editing !== null && <AgentForm key={profile?.id ?? "new"} profile={profile} busy={busy} setBusy={setBusy} {...props} />}
    </Modal>
  );
}

function AgentForm({
  profile, agents, busy, setBusy, query, onClose, refresh, providers, modelsLoading, modelsError,
}: DialogProps & {
  profile: AgentProfile | null;
  agents: AgentProfile[];
  busy: boolean;
  setBusy: (busy: boolean) => void;
  providers: ProviderView[];
  modelsLoading: boolean;
  modelsError: boolean;
}) {
  // An agent keeps the avatar it shows; a new one is offered the first that no agent shows yet.
  const [fields, setFields] = useState<AgentFields>(() => profile ? {
    name: profile.name, persona: profile.persona, model: profile.model, scope: profile.scope, avatar: avatarOf(profile),
  } : { ...blank(), avatar: suggestAvatar(agents) });
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const choices = providers.filter((provider) => provider.enabled).map((provider) => ({
    provider,
    models: provider.models.filter((model) => model.enabled && provider.keys.some((key) =>
      key.enabled && key.readable && (!key.modelScope || key.modelScope.includes(model.id)),
    )),
  })).filter(({ models }) => models.length > 0);
  const current = fields.model;
  const unavailable = current !== null && !choices.some(({ provider, models }) =>
    provider.id === current.providerId && models.some(({ id }) => id === current.modelId),
  );

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || stale) return;
    if (!fields.name.trim()) { setError("Enter a name for the agent."); return; }
    setError(null);
    setBusy(true);
    try {
      if (profile) await api.patch("/agents/" + encodeURIComponent(profile.id) + "?" + query, { ...fields, baseRevision: profile.revision });
      else await api.post("/agents?" + query, fields);
      await refresh();
      onClose();
      notify(profile ? `Saved the agent “${fields.name.trim()}”` : `Added the agent “${fields.name.trim()}”`);
    } catch (cause) {
      setError(errorMessage(cause));
      setStale(cause instanceof ApiError && ["REVISION_MISMATCH", "NOT_FOUND", "CONFLICT"].includes(cause.code));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="agents-form" onSubmit={save}>
      <div className="agents-identity">
        <AgentAvatar agent={{ id: profile?.id ?? "", avatar: fields.avatar }} size={60} />
        <label className="agents-field">
          <span>Name</span>
          <input className="input" required autoFocus maxLength={80} value={fields.name} onChange={(event) => setFields({ ...fields, name: event.target.value })} />
        </label>
      </div>
      <fieldset className="agents-avatars">
        <legend>Avatar</legend>
        <div className="agents-avatar-options">
          {AGENT_AVATARS.map((avatar) => (
            <label key={avatar} className="agents-avatar-option" data-tip={AVATAR_LABEL[avatar]}>
              <input type="radio" name="agent-avatar" value={avatar} aria-label={AVATAR_LABEL[avatar]} checked={fields.avatar === avatar}
                onChange={() => setFields({ ...fields, avatar })} />
              <img className="agent-avatar" src={AVATAR_SRC[avatar]} alt="" width={44} height={44} draggable={false} />
            </label>
          ))}
        </div>
      </fieldset>
      <label className="agents-field">
        <span>Persona</span>
        <textarea className="input textbox-lg" maxLength={4000} value={fields.persona} placeholder="For example: track open decisions and deadlines, and keep answers short." onChange={(event) => setFields({ ...fields, persona: event.target.value })} />
      </label>
      <label className="agents-field">
        <span>Model</span>
        <select
          className="input"
          value={modelValue(current)}
          aria-describedby="agent-model-info"
          onChange={(event) => {
            const value = event.target.value;
            const selected = choices.flatMap(({ provider, models }) =>
              models.map((model) => ({ providerId: provider.id, modelId: model.id })),
            ).find((option) => modelValue(option) === value);
            setFields({ ...fields, model: selected ?? null });
          }}
        >
          <option value="">Auto (use Nexus routing)</option>
          {unavailable && <option value={modelValue(current)}>{modelLabel(current, providers)}{!modelsLoading && !modelsError ? " (unavailable)" : ""}</option>}
          {choices.map(({ provider, models }) => (
            <optgroup label={provider.name} key={provider.id}>
              {models.map((model) => <option key={model.id} value={modelValue({ providerId: provider.id, modelId: model.id })}>{model.id}</option>)}
            </optgroup>
          ))}
        </select>
      </label>
      <p id="agent-model-info" className="sub">
        {modelsLoading ? "Loading models from Keys…" : modelsError ? "Could not load models from Keys. You can still save this agent."
          : unavailable ? "The saved model is unavailable. Choose another model or Auto, or keep it for later."
          : choices.length ? "This choice applies to the agent."
          : <>No models are available. You can set one up in <Link to="/keys">Keys</Link> later.</>}
      </p>
      <fieldset className="agents-scope">
        <legend>Workspace sources</legend>
        <div>
          {AGENT_SOURCES.map((source) => (
            <label key={source}>
              <input type="checkbox" checked={fields.scope[source] === true} onChange={(event) => setFields({ ...fields, scope: { ...fields.scope, [source]: event.target.checked } })} />
              {SOURCE_LABEL[source]}
            </label>
          ))}
        </div>
      </fieldset>
      {error && <p role="alert" className="agents-error">{error}</p>}
      <div className="agents-actions agents-form-actions">
        <button type="button" className="btn" disabled={busy} onClick={onClose}>Cancel</button>
        {stale
          ? <button type="button" className="btn btn-primary" onClick={() => void refresh().then(onClose)}>Reload roster</button>
          : <button type="submit" className="btn btn-primary" disabled={busy}>{profile ? "Save agent" : "Add agent"}</button>}
      </div>
    </form>
  );
}

export function DeleteAgentDialog({ agent, query, onClose, refresh }: DialogProps & { agent: AgentProfile | null }) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ agent: AgentProfile; message: string } | null>(null);
  const close = () => { if (!busy) onClose(); };

  const remove = async () => {
    if (!agent || busy) return;
    setBusy(true);
    setFailure(null);
    try {
      const params = new URLSearchParams(query);
      params.set("baseRevision", agent.revision);
      await api.del("/agents/" + encodeURIComponent(agent.id) + "?" + params);
      await refresh();
      onClose();
      notify(`Deleted the agent “${agent.name}”`);
    } catch (cause) {
      setFailure({ agent, message: errorMessage(cause) });
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={agent !== null}
      title="Delete agent"
      className="agents-dialog"
      onClose={close}
      footer={<>
        <button type="button" className="btn btn-ghost" disabled={busy} onClick={close}>Cancel</button>
        <button type="button" className="btn btn-danger" disabled={busy} onClick={() => void remove()}><Icon name="trash" />Delete agent</button>
      </>}
    >
      {agent && <p><strong>{agent.name}</strong> is deleted from this workspace. This cannot be undone.</p>}
      {failure && failure.agent === agent && <p role="alert" className="agents-error">{failure.message}</p>}
    </Modal>
  );
}
