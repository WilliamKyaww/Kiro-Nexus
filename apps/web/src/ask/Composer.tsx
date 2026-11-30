import { useId, useRef, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router";
import type { WorkspaceView } from "@nexus/schema";
import { api } from "../api";
import { ErrorNote } from "../components/ErrorNote";
import { Icon } from "../components/Icon";
import { useAsk, useAskStatus } from "./ask";

/**
 * The composer. Ask only reads. Edit, chosen explicitly for one message at a time, lets Nexus
 * propose changes that are written for review and kept only when the user accepts them.
 * On Home it is the wireframe's composer: the text, then a tool row of the Ask and Edit
 * segments, context chips, the provider link and Send. In a conversation it is the compact
 * one-row version, with its context chips under it.
 */
export interface ComposerOptions {
  conversationId?: string; busy?: boolean; initialQuestion?: string;
  onStarted?: (id: string) => void; onDraft?: (text: string) => void;
}
export function Composer({ conversationId, busy = false, onStarted, initialQuestion = "", onDraft }: ComposerOptions) {
  const status = useAskStatus();
  const workspace = useQuery({ queryKey: ["workspace"], queryFn: () => api.get<WorkspaceView>("/workspace") });
  const ask = useAsk();
  const navigate = useNavigate();
  const [question, setQuestion] = useState(initialQuestion);
  const fieldId = useId();
  const sending = useRef(false);
  const [mode, setMode] = useState<"ask" | "edit">("ask");
  const compact = conversationId !== undefined || !!onStarted;
  const available = status.data?.available === true;
  const editAvailable = available && status.data?.edit?.available === true;
  const editing = mode === "edit" && editAvailable;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const q = question.trim();
    if (!q || !available || busy || sending.current || ask.isPending) return;
    sending.current = true;
    ask.mutate({ question: q, conversationId, mode: editing ? "edit" : "ask" }, {
      onSuccess: (id) => {
        setQuestion("");
        onDraft?.("");
        setMode("ask"); // Edit applies to one message; the next one is Ask again unless chosen
        if (!conversationId) { if (onStarted) onStarted(id); else navigate(`/c/${id}`); }
      },
      onSettled: () => { sending.current = false; },
    });
  };
  const p = status.data?.profile;
  const editTitle = !available ? "Set up an AI provider first" : !editAvailable ? (status.data?.edit?.message ?? "This model cannot propose changes") : undefined;

  const segments = (
    <div className="seg" role="group" aria-label="Mode">
      <button type="button" aria-pressed={!editing} onClick={() => setMode("ask")}>Ask</button>
      <button type="button" aria-pressed={editing} disabled={!editAvailable} title={editTitle} onClick={() => setMode("edit")}>Edit</button>
    </div>
  );
  const chips = (
    <>
      <span className="chip"><Icon name="folder" /><span className="sr-only">Workspace: </span>{workspace.data?.workspace?.name ?? "none"}</span>
      {available && p ? (
        <span className="chip" data-testid="model-chip">{p.fixture ? <span className="fixture-mark" aria-hidden="true" /> : null}Model: {p.model} via {p.receivingHost}{p.fixture ? " (test double)" : ""}</span>
      ) : (
        <span className="chip"><span className="off-dot" aria-hidden="true" />AI is off</span>
      )}
      {!available ? <Link className="link" to="/settings">Open Settings</Link> : null}
    </>
  );
  const send = (
    <button type="submit" className="btn btn-primary btn-send" disabled={!available || !question.trim() || ask.isPending || busy}>
      <Icon name="send" /><span>{ask.isPending ? "Sending…" : "Send"}</span>
    </button>
  );

  return (
    <form className={compact ? "composer-form composer-form-compact" : "composer-form"} onSubmit={submit} aria-label="Ask about your notes and projects">
      <div className={compact ? "composer composer-compact" : "composer"}>
        <label htmlFor={fieldId} className="sr-only">{editing ? "Describe the changes for Nexus to propose" : "Ask about your notes and projects"}</label>
        <textarea id={fieldId} rows={compact ? 1 : 3} value={question} onChange={(e) => { setQuestion(e.target.value); onDraft?.(e.target.value); }}
          disabled={!available || busy} aria-describedby={fieldId + "-mode"}
          placeholder={!available ? "Set up an AI provider to ask questions" : editing ? "Create the missing issue, link it to its meeting note and update the note line" : compact ? "Ask a follow-up" : "Which action from the kickoff still has no issue?"}
          onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) submit(e); }} />
        <div className="composer-bar">
          {segments}
          {compact ? null : chips}
          {send}
        </div>
      </div>
      <div className="composer-notes">
        {compact ? <div className="composer-chips">{chips}</div> : null}
        <p id={fieldId + "-mode"}>
          {editing
            ? "Edit proposes changes to your notes and issues. Nexus writes them for you to review one at a time, and keeps only what you accept."
            : "Ask only reads. It never changes your notes or issues."}
        </p>
        {!available ? <p>{status.data?.message ?? "Checking AI…"} Notes and projects work fully without it.</p> : null}
        {available && p ? <p>{editing ? "Edit" : "Ask"} sends excerpts of the notes and issues it reads to {p.receivingHost}.</p> : null}
        {available && !editAvailable && status.data?.edit?.message ? <p>{status.data.edit.message}</p> : null}
      </div>
      {ask.error ? <ErrorNote error={ask.error} /> : null}
    </form>
  );
}
