import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router";
import { AGENT_SOURCES, type AgentProfile, type WorkspaceView } from "@nexus/schema";
import { AgentAvatar } from "../agents/AgentAvatar";
import { SOURCE_LABEL } from "../agents/AgentDialogs";
import { ApiError, api } from "../api";
import { ErrorNote } from "../components/ErrorNote";
import { Icon } from "../components/Icon";
import { useAsk, useAskStatus, useConversation, type AskMode } from "./ask";
import { followUps, type FollowUp } from "../chat/followUps";
import { TranscriptActions } from "../chat/TranscriptActions";
import { ModelPicker, useRoutableModels } from "../chat/ChatBits";
import { setChatPrefs, useChatPrefs } from "../chat/chatPrefs";

/**
 * The composer. Ask only reads. Edit, chosen explicitly for one message at a time, lets Nexus
 * propose changes that are written for review and kept only when the user accepts them.
 * On Home it is the wireframe's composer: the text, then a tool row of the Ask and Edit
 * segments, context chips, the provider link and Send. In a conversation it is the compact
 * one-row version, with its context chips under it.
 *
 * Switching mode changes words, never places (Will, 4 December 2026: "fixed position for
 * everything please, only the texts should change", DEC-137). The chips are one row of a fixed
 * height, and the agent menu takes the model chip's place in it. Every mode's notes are drawn in
 * the same spot, the other modes' hidden, so the notes are always as tall as the tallest.
 */
export interface ComposerOptions {
  conversationId?: string; busy?: boolean; initialQuestion?: string;
  onStarted?: (id: string) => void; onDraft?: (text: string, mode?: "ask" | "chat") => void;
  initialMode?: "ask" | "chat";
  initialAgentId?: string;
  /** The chat page: the mode follows the chat settings, and Enter sends (Shift+Enter for a new line). */
  rememberMode?: boolean;
}
function SuggestedFollowUps({ id, draft, onChoose }: { id: string; draft: string; onChoose: (item: FollowUp) => void }) {
  const conversation = useConversation(id).data;
  const prompts = conversation ? followUps(conversation, draft) : [];
  if (!prompts.length) return null;
  return <div className="row" role="group" aria-label="Suggested follow-ups">
    {prompts.map((item) => (
      <button className="chip chip-button" type="button" key={item.label} title={item.prompt} onClick={() => onChoose(item)}>{item.label}</button>
    ))}
  </div>;
}

export function Composer({ conversationId, busy = false, onStarted, initialQuestion = "", onDraft, initialMode, initialAgentId, rememberMode = false }: ComposerOptions) {
  const status = useAskStatus();
  const workspace = useQuery({ queryKey: ["workspace"], queryFn: () => api.get<WorkspaceView>("/workspace") });
  const ask = useAsk();
  const navigate = useNavigate();
  const [question, setQuestion] = useState(initialQuestion);
  const fieldId = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const sending = useRef(false);
  const prefs = useChatPrefs();
  const [mode, setModeState] = useState<AskMode | "agent">(initialAgentId ? "agent" : initialMode ?? (rememberMode ? prefs.mode : "ask"));
  const [agentId, setAgentId] = useState(initialAgentId ?? "");
  const lastPreference = useRef(prefs.mode);
  useEffect(() => {
    if (rememberMode && lastPreference.current !== prefs.mode) setModeState(prefs.mode);
    lastPreference.current = prefs.mode;
  }, [rememberMode, prefs.mode]);
  const setMode = (m: AskMode | "agent") => {
    setModeState(m);
    setFieldError(null);
    if (ask.error) ask.reset();
    if (rememberMode && (m === "ask" || m === "chat")) setChatPrefs({ mode: m });
  };
  const compact = conversationId !== undefined || !!onStarted;
  const available = status.data?.available === true;
  // General chat needs only a switched-on key, not a tested tool-calling model.
  const chatAvailable = available || (status.data?.routing?.routes ?? 0) > 0;
  const editAvailable = available && status.data?.edit?.available === true;
  const editing = mode === "edit" && editAvailable;
  const chatting = mode === "chat";
  const agentMode = mode === "agent";
  const activeWorkspace = workspace.data?.workspace;
  const selectedRoot = useRef(activeWorkspace?.root);
  useEffect(() => {
    if (selectedRoot.current && selectedRoot.current !== activeWorkspace?.root) setAgentId("");
    selectedRoot.current = activeWorkspace?.root;
  }, [activeWorkspace?.root]);
  const roster = useQuery({
    queryKey: ["agent-roster", activeWorkspace?.workspaceId, activeWorkspace?.root],
    queryFn: () => api.get<{ agents: AgentProfile[] }>(`/agents?${new URLSearchParams({ workspaceId: activeWorkspace?.workspaceId ?? "" })}`),
    // Loaded in every mode, so Agent's hidden notes are already their real height.
    enabled: !!activeWorkspace, retry: false,
  });
  const profiles = roster.data?.agents ?? [];
  const agent = !selectedRoot.current || selectedRoot.current === activeWorkspace?.root ? profiles.find(item => item.id === agentId) : undefined;
  const models = useRoutableModels();
  const receiving = agent?.model ? models.groups.find(group => group.id === agent.model?.providerId) : null;
  const canSend = agentMode ? !!agent && chatAvailable : chatting ? chatAvailable : available;
  const scope = agent ? AGENT_SOURCES.filter(source => agent.scope[source]).map(source => SOURCE_LABEL[source]) : [];
  const agentNotice = !activeWorkspace ? "Open a workspace to choose an agent."
    : roster.isPending ? "Loading agents…" : roster.isError ? "Nexus could not load the workspace agents."
      : !profiles.length ? "Add an agent for this workspace." : !agent ? "Choose a workspace agent."
        : !chatAvailable ? "Add a key to enable agent replies." : null;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const q = question.trim();
    if (!canSend || busy || sending.current || ask.isPending) return;
    const message = !q ? "Enter a message."
      : q.length > 8000 ? "Use 8,000 characters or fewer." : null;
    setFieldError(message);
    field.current?.focus();
    if (message) { ask.reset(); return; }
    sending.current = true;
    ask.mutate({
      question: q, conversationId, workspaceId: workspace.data?.workspace?.workspaceId,
      mode: editing ? "edit" : chatting ? "chat" : "ask", route: prefs.route,
      agent: agentMode && agent && activeWorkspace ? { agentId: agent.id, agentRevision: agent.revision, workspaceRoot: activeWorkspace.root } : undefined,
    }, {
      onSuccess: (id) => {
        setQuestion("");
        onDraft?.("");
        if (editing) setMode(rememberMode ? prefs.mode : "ask"); // Edit applies to one message
        if (!conversationId) { if (onStarted) onStarted(id); else navigate(`/c/${id}`); }
      },
      onError: (error) => {
        if (error instanceof ApiError && Array.isArray(error.details)) {
          const issue = error.details.find((detail) => detail?.path === "question" && typeof detail.message === "string");
          if (issue) setFieldError(issue.message);
        }
      },
      onSettled: () => { sending.current = false; },
    });
  };
  const p = status.data?.profile;
  const editTitle = !available ? "Set up an AI provider first" : !editAvailable ? (status.data?.edit?.message ?? "This model cannot propose changes") : undefined;

  const segments = (
    <div className="seg" role="group" aria-label="Mode">
      <button type="button" aria-pressed={!editing && !chatting && !agentMode} onClick={() => setMode("ask")} title="Answers from your notes and issues, with citations. Read-only.">Ask</button>
      <button type="button" aria-pressed={editing} disabled={!editAvailable} title={editTitle ?? "Proposes changes you review one at a time"} onClick={() => setMode("edit")}>Edit</button>
      <button type="button" aria-pressed={chatting} disabled={!chatAvailable} title="General chat with the model. It does not read your workspace." onClick={() => setMode("chat")}>Chat</button>
      <button type="button" aria-pressed={agentMode} onClick={() => setMode("agent")}>Agent</button>
    </div>
  );
  // One row that never wraps: a long name is cut short with an ellipsis instead.
  const chips = (
    <div className="composer-chips">
      <span className="chip"><Icon name="folder" /><span className="chip-text"><span className="sr-only">Workspace: </span>{workspace.data?.workspace?.name ?? "none"}</span></span>
      {agentMode ? <>
        {profiles.length > 0 ? <span className="composer-agent">
          {agent ? <AgentAvatar agent={agent} size={22} /> : null}
          <select className="input input-sm agent-choice" aria-label="Workspace agent" value={agent?.id ?? ""} onChange={event => { setAgentId(event.target.value); ask.reset(); }} disabled={busy || ask.isPending}>
            <option value="">Choose an agent</option>
            {profiles.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}
          </select>
        </span> : null}
        {agent ? <span className="chip"><span className="chip-text">{agent.model ? `${agent.model.modelId}${receiving ? ` via ${receiving.host}` : ""}` : "Auto model"}</span></span> : null}
      </> : (available || (chatting && chatAvailable)) && p ? (
        <ModelPicker chip={prefs.route
          ? <span className="chip-text" data-testid="model-chip">Model: {prefs.route.modelId}</span>
          : <span className="chip-text" data-testid="model-chip">{p.fixture ? <span className="fixture-mark" aria-hidden="true" /> : null}Model: {p.model} via {p.receivingHost}{p.fixture ? " (test double)" : ""}</span>} />
      ) : (
        <span className="chip"><span className="off-dot" aria-hidden="true" /><span className="chip-text">AI is off</span></span>
      )}
      {!canSend && (!agentMode || !chatAvailable) ? <Link className="link" to="/keys">Add a key</Link> : null}
    </div>
  );
  // Each mode's notes. They all stand in one spot and only the current mode's show.
  type Lane = "ask" | "edit" | "chat" | "agent";
  const current: Lane = agentMode ? "agent" : editing ? "edit" : chatting ? "chat" : "ask";
  const lanes: Lane[] = ["ask", ...(editAvailable ? ["edit" as const] : []), ...(chatAvailable ? ["chat" as const] : []), "agent"];
  const laneNotes = (lane: Lane, on: boolean) => {
    const modeId = on ? fieldId + "-mode" : undefined;
    if (lane === "agent") return <>
      <p id={modeId}>{agentNotice ?? (scope.length ? `Read-only access to ${scope.join(", ").toLowerCase()}. Excerpts and selected skills go to ${receiving?.host ?? (agent?.model ? "the agent’s selected provider" : "the enabled model routes")}. Drafts need your decision.` : "No workspace sources selected. Enabled skills go to the agent’s model.")}</p>
      {roster.isSuccess && !profiles.length ? <Link to="/agents" className="link">Open Agents</Link> : null}
      {roster.isError ? <button className="btn btn-sm" type="button" onClick={() => void roster.refetch()}>Retry loading agents</button> : null}
    </>;
    const laneCanSend = lane === "chat" ? chatAvailable : available;
    return <>
      <p id={modeId}>{lane === "edit"
        ? "Edit proposes changes to your notes and issues. Nexus writes them for you to review one at a time, and keeps only what you accept."
        : lane === "chat" ? "Chat talks to the model directly. It does not read your notes or issues."
          : "Ask only reads. It never changes your notes or issues."}</p>
      {!laneCanSend ? <p>{status.data?.message ?? "Checking AI…"} Notes and projects work fully without it.</p> : null}
      {available && p && lane !== "chat" ? <p>{lane === "edit" ? "Edit" : "Ask"} sends excerpts of the notes and issues it reads to {prefs.route ? "the chosen model's provider" : p.receivingHost}.</p> : null}
      {available && !editAvailable && status.data?.edit?.message ? <p>{status.data.edit.message}</p> : null}
    </>;
  };
  const send = (
    <button type="submit" className="btn btn-primary btn-send" disabled={!canSend || !question.trim() || ask.isPending || busy}>
      <Icon name="send" /><span>{ask.isPending ? "Sending" : "Send"}</span>
    </button>
  );

  return (
    <form className={compact ? "composer-form composer-form-compact" : "composer-form"} onSubmit={submit} aria-label="Ask about your notes and projects">
      {/* Shown whatever the mode, so switching mode does not move the box; a follow-up brings its own mode. */}
      {conversationId && !busy && !ask.isPending && (available || chatAvailable) ? (
        <SuggestedFollowUps id={conversationId} draft={question} onChoose={(item) => {
          setMode(item.mode);
          setQuestion(item.prompt);
          onDraft?.(item.prompt, item.mode);
          field.current?.focus();
        }} />
      ) : null}
      <div className={compact ? "composer composer-compact" : "composer"}>
        <label htmlFor={fieldId} className="sr-only">{agentMode ? "Message the selected agent" : editing ? "Describe the changes for Nexus to propose" : "Ask about your notes and projects"}</label>
        <textarea id={fieldId} ref={field} rows={compact ? 1 : 3} value={question} onChange={(e) => {
          setQuestion(e.target.value);
          setFieldError(null);
          if (ask.error) ask.reset();
          onDraft?.(e.target.value);
        }}
          disabled={!canSend || busy} aria-invalid={fieldError ? true : undefined}
          aria-describedby={fieldId + "-mode" + (fieldError ? " " + fieldId + "-error" : "")}
          placeholder={agentMode ? (agent ? `Message ${agent.name}` : "Choose an agent below") : !canSend ? "Set up an AI provider to ask questions" : chatting ? "Message the model" : editing ? "Describe the change to your notes or issues" : conversationId ? "Ask a follow-up" : "Ask about your notes, issues and projects"}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) submit(e);
            else if (e.key === "Enter" && !e.shiftKey && (rememberMode || chatting) && !e.nativeEvent.isComposing) submit(e);
          }} />
        <div className="composer-bar">
          {segments}
          {compact ? null : chips}
          {send}
        </div>
      </div>
      <div className="composer-notes">
        {compact ? chips : null}
        <div className="composer-lanes">
          {lanes.map(lane => {
            const on = lane === current;
            return <div key={lane} className={on ? "composer-lane is-on" : "composer-lane"} aria-hidden={on ? undefined : true} inert={!on}>{laneNotes(lane, on)}</div>;
          })}
        </div>
      </div>
      {fieldError ? <p id={fieldId + "-error"} className="error" role="alert">{fieldError}</p>
        : ask.error ? <ErrorNote error={ask.error} /> : null}
      {conversationId ? <TranscriptActions key={conversationId} id={conversationId} busy={busy || ask.isPending} /> : null}
    </form>
  );
}
