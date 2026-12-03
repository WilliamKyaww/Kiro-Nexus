import { useState, type FormEvent } from "react";
import { AGENT_CONTEXT_LIMIT, type AgentSkillDraft } from "@nexus/schema";
import { api } from "../api";
import { errorMessage } from "./AgentDialogs";

export function TeachAgentSkill({ draftPath, savePath, refresh }: {
  draftPath: string;
  savePath: string;
  refresh: () => Promise<unknown>;
}) {
  const [source, setSource] = useState("");
  const [draft, setDraft] = useState<AgentSkillDraft | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; text: string } | null>(null);

  const generate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      setDraft(await api.post<AgentSkillDraft>(draftPath, { source }));
    } catch (error) {
      setNotice({ error: true, text: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draft || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      await api.post(savePath, { name, content: draft.markdown });
      setDraft(null);
      setSource("");
      setName("");
      await refresh();
      setNotice({ error: false, text: "Skill saved. Select it in Skills to use it in this agent." });
    } catch (error) {
      setNotice({ error: true, text: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="agents-new-skill">
      {draft ? (
        <form className="agents-form" aria-label="Review skill draft" onSubmit={save}>
          <p className="sub">Draft from {draft.model.provider} · {draft.model.id}{draft.model.fixture ? " (test fixture)" : ""}</p>
          <label className="agents-field"><span>Skill name</span>
            <input className="input" required maxLength={80} value={name} onChange={(event) => setName(event.target.value)} />
          </label>
          <label className="agents-field"><span>Skill draft Markdown</span>
            <textarea className="input textbox-lg" required maxLength={AGENT_CONTEXT_LIMIT} value={draft.markdown} onChange={(event) => setDraft({ ...draft, markdown: event.target.value })} />
          </label>
          <div className="agents-actions">
            <button type="submit" className="btn btn-primary" disabled={busy || !name.trim() || !draft.markdown.trim()}>Save skill</button>
            <button type="button" className="btn" disabled={busy} onClick={() => { setDraft(null); setNotice(null); }}>Discard draft</button>
          </div>
        </form>
      ) : (
        <form className="agents-form" aria-label="Teach a task" onSubmit={generate}>
          <label className="agents-field"><span>Completed exchange or task steps</span>
            <textarea className="input textbox-lg" required maxLength={AGENT_CONTEXT_LIMIT} value={source} onChange={(event) => setSource(event.target.value)} />
          </label>
          <p className="sub">Paste the part you want to reuse. Drafting sends this text to the selected model.</p>
          <div className="agents-actions">
            <button type="submit" className="btn btn-primary" disabled={busy || !source.trim()}>{busy ? "Drafting…" : "Draft skill"}</button>
          </div>
        </form>
      )}
      {notice && <p role={notice.error ? "alert" : "status"} className={notice.error ? "agents-error" : "sub"}>{notice.text}</p>}
    </div>
  );
}
