import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { AGENT_CONTEXT_LIMIT, type AgentContextView, type AgentProfile } from "@nexus/schema";
import { api, notePathParam } from "../api";
import { Icon } from "../components/Icon";
import { Modal } from "../components/Modal";
import { errorMessage } from "./AgentDialogs";
import { TeachAgentSkill } from "./TeachAgentSkill";

export function AgentContextPanel({ agent, query, onClose }: { agent: AgentProfile; query: string; onClose: () => void }) {
  const base = "/agents/" + encodeURIComponent(agent.id) + "/context";
  const context = useQuery({
    queryKey: ["agent-context", query, agent.id],
    queryFn: () => api.get<AgentContextView>(base + "?" + query),
    retry: false,
  });
  return (
    <section className="agent-panel agents-context" aria-label={"Memory and skills for " + agent.name}>
      <div className="agent-panel-head">
        <h3>Memory and skills</h3>
        <button type="button" className="icon-btn" aria-label="Close memory and skills" onClick={onClose}><Icon name="x" /></button>
      </div>
      {context.isPending && <p role="status">Loading agent context…</p>}
      {context.isError && (
        <>
          <p role="alert" className="agents-error">{errorMessage(context.error)}</p>
          <button type="button" className="btn" onClick={() => void context.refetch()}>Retry</button>
        </>
      )}
      {context.data && !context.isError && (
        <>
          <MemoryEditor key={context.data.memory?.revision ?? "new"} current={context.data.memory} path={base + "/memory?" + query} refresh={() => context.refetch()} />
          <SkillLibrary key={context.data.selectionRevision ?? "new"} context={context.data} path={base + "/skills?" + query} draftPath={base + "/teach?" + query} refresh={() => context.refetch()} />
        </>
      )}
    </section>
  );
}

function MemoryEditor({ current, path, refresh }: {
  current: AgentContextView["memory"];
  path: string;
  refresh: () => Promise<unknown>;
}) {
  const [content, setContent] = useState(current?.content ?? "");
  const [baseRevision, setBaseRevision] = useState(current?.revision ?? null);
  const [savedPath, setSavedPath] = useState(current?.path);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const saved = await api.put<NonNullable<AgentContextView["memory"]>>(path, { content, baseRevision });
      setContent(saved.content);
      setBaseRevision(saved.revision);
      setSavedPath(saved.path);
      setMessage({ error: false, text: "Memory saved." });
    } catch (error) {
      setMessage({ error: true, text: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="agents-form agents-context-part" aria-label="Agent memory" onSubmit={save}>
      <label className="agents-field">
        <span>Memory</span>
        <textarea className="input textbox-lg" maxLength={AGENT_CONTEXT_LIMIT} value={content} placeholder="No memory saved yet. Write what this agent should always remember, such as preferences, names and standing decisions." onChange={(event) => setContent(event.target.value)} />
      </label>
      <div className="agents-actions">
        <button type="submit" className="btn btn-primary" disabled={busy}>Save memory</button>
        {savedPath && <Link className="btn" to={notePathParam(savedPath)}>Open memory note</Link>}
        {message?.error && <button type="button" className="btn" onClick={() => void refresh()}>Reload memory</button>}
      </div>
      {message && <p role={message.error ? "alert" : "status"} className={message.error ? "agents-error" : "sub"}>{message.text}</p>}
    </form>
  );
}

function SkillLibrary({ context, path, draftPath, refresh }: {
  context: AgentContextView;
  path: string;
  draftPath: string;
  refresh: () => Promise<unknown>;
}) {
  const [view, setView] = useState(context);
  const [paths, setPaths] = useState(() => new Set(context.skills.filter(({ selected }) => selected).map(({ path }) => path)));
  const [teaching, setTeaching] = useState(false);
  // Add skill asks in a popup, like every Add (DEC-139); its error shows there.
  const [writing, setWriting] = useState(false);
  const [name, setName] = useState("");
  const [content, setContent] = useState("");
  const [writeError, setWriteError] = useState<string | null>(null);
  const nameField = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!writing) return;
    setName(""); setContent(""); setWriteError(null);
    requestAnimationFrame(() => nameField.current?.focus());
  }, [writing]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  const skills = context.skills.filter((skill) => skill.available || paths.has(skill.path));

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      setView(await api.put<AgentContextView>(path, { paths: [...paths], baseRevision: view.selectionRevision }));
      setMessage({ error: false, text: "Skill selection saved." });
    } catch (error) {
      setMessage({ error: true, text: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  };
  const create = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await api.post(path, { name, content });
      setWriting(false);
      await refresh();
      setMessage({ error: false, text: "Skill created. Select it to use it in this agent." });
    } catch (error) {
      setWriteError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="agents-context-part">
      <form className="agents-form" aria-label="Choose skills" onSubmit={save}>
        <fieldset className="agents-scope agents-skill-options">
          <legend>Skills</legend>
          {skills.length === 0 && <p className="sub">No skills available. Add a Markdown skill to reuse a procedure.</p>}
          {skills.map(({ path, available }) => (
            <div key={path}>
              <label>
                <input type="checkbox" checked={paths.has(path)} disabled={busy} onChange={(event) => {
                  const next = new Set(paths);
                  if (event.target.checked) next.add(path); else next.delete(path);
                  setPaths(next);
                }} />
                {path.split("/").at(-1)?.slice(0, -3)}
              </label>
              {available ? <Link to={notePathParam(path)} aria-label={"Open " + path.split("/").at(-1)}>Open note</Link> : <span className="sub">Missing file</span>}
            </div>
          ))}
        </fieldset>
        <div className="agents-actions">
          {context.skills.length > 0 && <button type="submit" className="btn btn-primary" disabled={busy}>Save skills</button>}
          <button type="button" className="btn btn-primary" onClick={() => setWriting(true)}><Icon name="plus" />Add skill</button>
          <button type="button" className="btn" aria-expanded={teaching} data-tip="Paste a finished task and let the model draft a reusable skill from it" onClick={() => setTeaching(!teaching)}><Icon name="sparkle" />Teach a task</button>
          <Link className="btn" to="/capabilities"><Icon name="search" />Find skills</Link>
        </div>
      </form>
      {teaching && <TeachAgentSkill draftPath={draftPath} savePath={path} refresh={refresh} />}
      <Modal open={writing} onClose={() => setWriting(false)} title="Add skill" wide className="add-dialog" footer={<>
        <button type="button" className="btn btn-ghost" onClick={() => setWriting(false)}>Cancel</button>
        <button type="submit" form="add-skill-form" className="btn btn-primary" disabled={busy}><Icon name="plus" />{busy ? "Adding" : "Add skill"}</button>
      </>}>
        <form id="add-skill-form" className="agents-form" aria-label="Add skill" onSubmit={create}>
          <label className="agents-field"><span>Skill name</span><input ref={nameField} className="input" required maxLength={80} value={name} onChange={(event) => setName(event.target.value)} /></label>
          <label className="agents-field"><span>Skill Markdown</span><textarea className="input textbox-lg" required maxLength={AGENT_CONTEXT_LIMIT} value={content} onChange={(event) => setContent(event.target.value)} /></label>
          <p className="hint">Saved in the workspace's Agent context/Skills folder. Select it afterwards to use it in this agent.</p>
          {writeError && <p className="agents-error" role="alert">{writeError}</p>}
        </form>
      </Modal>
      {message && <p className={message.error ? "agents-error" : "sub"} role={message.error ? "alert" : "status"}>{message.text}</p>}
      {message?.error && <button type="button" className="btn" onClick={() => void refresh()}>Reload skills</button>}
    </div>
  );
}
