import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { AgentRunCitation, AgentRunDetails as RunDetails, WorkspaceView } from "@nexus/schema";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { ErrorNote } from "../components/ErrorNote";
import { api } from "../api";
import { Icon } from "../components/Icon";
import { AnswerCard } from "../ask/AnswerCard";
import { AgentApprovalCard } from "../ask/AgentApprovalCard";
import { Composer, type ComposerOptions } from "../ask/Composer";
import { EditCard } from "../ask/EditCard";
import { cancelRun, editRunsToOpen, useAsk, useConversation, useProgress, useStream, type Message } from "../ask/ask";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { changeUrl, useReviewActions } from "../review/review";
import { ChatReply } from "../chat/ChatBits";
import { ChatToolCards, WorkspaceAccess } from "../chat/ChatToolCards";
import { useChatPrefs } from "../chat/chatPrefs";
import { channelName, deliveryLabel, useMessagingConnection } from "../messaging/MessagingPage";

function Running({ message }: { message: Message }) {
  const activity = useProgress(message.runId);
  const streamed = useStream(message.runId);
  const agent = message.authority === "agent";
  const [stopError, setStopError] = useState<unknown>();
  const stop = () => {
    if (!message.runId) return;
    setStopError(undefined);
    void cancelRun(message.runId, agent).catch(setStopError);
  };
  if (streamed) {
    return (
      <article className="chat-reply is-streaming" aria-label="Answer" aria-busy="true">
        <div className="chat-reply-body md"><ReactMarkdown remarkPlugins={[remarkGfm]}>{streamed}</ReactMarkdown></div>
        <div className="running" role="status" aria-live="polite">
          <span className="spinner" aria-hidden="true" /> <span className="running-text">Writing…</span>
          <button type="button" className="btn btn-sm" onClick={stop}><Icon name="stop" /> Stop</button>
        </div>
        {stopError ? <ErrorNote error={stopError} /> : null}
      </article>
    );
  }
  return (
    <div className="running" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" /> <span className="running-text">{activity ?? "Working…"}</span>
      <button type="button" className="btn" onClick={stop}>{agent ? "Stop" : "Cancel"}</button>
      {stopError ? <ErrorNote error={stopError} /> : null}
    </div>
  );
}

function sourceLink(source: AgentRunCitation) {
  const encode = encodeURIComponent;
  switch (source.kind) {
    case "note": return `/notes?path=${encode(source.path)}${source.headingSlug ? `&heading=${encode(source.headingSlug)}` : ""}`;
    case "issue": return `/issues/${encode(source.key)}`;
    case "event": return `/calendar?month=${encode(source.month)}&event=${encode(source.id)}`;
    case "timetable": return `/timetable?date=${encode(source.date)}&entry=${encode(source.id)}`;
  }
}

const TOOL_LABEL: Record<string, string> = {
  "nexus.notes.search": "Search notes", "nexus.notes.read": "Read note section", "nexus.issues.query": "Read issues",
  "nexus.calendar.list": "Read calendar", "nexus.timetable.list": "Read timetable", unavailable: "Unavailable tool",
  "nexus.issues.draft": "Draft issue", "nexus.issues.draft_status": "Draft status", "nexus.calendar.preview": "Preview event", "nexus.notes.draft": "Draft note",
  "nexus.calendar.draft_change": "Draft event change", "nexus.timetable.draft": "Draft timetable slot",
};

function AgentRunDetails({ runId, hasDrafts }: { runId: string; hasDrafts: boolean }) {
  const [open, setOpen] = useState(false);
  const workspace = useQuery({ queryKey: ["workspace"], queryFn: () => api.get<WorkspaceView>("/workspace"), enabled: open });
  const ws = workspace.data?.workspace;
  const telegram = useMessagingConnection("telegram", ws?.workspaceId ?? "", ws?.root ?? "", open && !!ws);
  const discord = useMessagingConnection("discord", ws?.workspaceId ?? "", ws?.root ?? "", open && !!ws);
  const deliveries = (["telegram", "discord"] as const).flatMap(platform => {
    const delivery = ({ telegram, discord })[platform].data?.deliveries.find(item => item.runId === runId);
    return delivery ? [{ platform, delivery }] : [];
  });
  const run = useQuery({ queryKey: ["agent-run", runId], queryFn: () => api.get<RunDetails>(`/agent-runs/${runId}`), enabled: open || hasDrafts, retry: false });
  return <>
    {run.data?.approvals.map(approval => <AgentApprovalCard key={approval.id} approval={approval} conversationId={run.data!.conversationId}
      actionable={run.data!.status === "succeeded" || run.data!.status === "failed"} />)}
    <details className="agent-run-details" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Run details</summary>
    {run.isError ? <ErrorNote error={run.error} /> : run.data
      ? <><p><span className="agent-run-status">{run.data.status}</span> · <span>{run.data.runId}</span></p>
        {run.data.tools.length ? <ul aria-label="Tools used">{run.data.tools.map((tool, index) => (
          <li key={index}>{TOOL_LABEL[tool.tool] ?? tool.tool} · {tool.status === "succeeded" && tool.count > 0 ? `${tool.count} ${tool.count === 1 ? "record" : "records"}` : tool.status}
            {tool.citations.length ? <ul>{tool.citations.map((citation, i) => <li key={i}><Link to={sourceLink(citation)}>{citation.label}</Link></li>)}</ul> : null}
          </li>
        ))}</ul> : null}
        {run.data.artifacts.length ? <ul aria-label="Artefacts from this run">{run.data.artifacts.map(item => <li key={item.id}><Link to={`/artefacts?id=${item.id}`}>{item.title}</Link></li>)}</ul> : null}
        {deliveries.map(({ platform, delivery }) => <p key={delivery.id}>{channelName[platform]} delivery · {deliveryLabel[delivery.status]} · <Link to={`/messaging?platform=${platform}`}>Open Messaging</Link></p>)}
      </>
      : open ? <p role="status">Loading run…</p> : null}
    </details>
  </>;
}

/**
 * Retry a failed turn with the authority it had. An Edit that already proposed changes says so
 * and asks before sending it again, because a second run could propose them again.
 */
function RetryButton({ message, edit, disabled, onRetry }: { message: Message; edit: boolean; disabled: boolean; onRetry: () => void }) {
  const [asking, setAsking] = useState(false);
  const proposed = message.edit?.changes.length ?? 0;
  // A correction turn retries the same bound correction; the service refuses a second one.
  if (message.correctionOf) return <button type="button" className="btn" disabled={disabled} onClick={onRetry}>Retry correction</button>;
  if (asking) {
    return (
      <div className="row" role="group" aria-label="Retry this Edit">
        <span>This Edit already proposed {proposed === 1 ? "a change" : `${proposed} changes`}, listed below, which you can still review. Send the request again anyway?</span>
        <button type="button" className="btn btn-primary" disabled={disabled} onClick={() => { setAsking(false); onRetry(); }}>Retry Edit anyway</button>
        <button type="button" className="btn" onClick={() => setAsking(false)}>Cancel</button>
      </div>
    );
  }
  return <button type="button" className="btn" disabled={disabled} onClick={() => (edit && proposed ? setAsking(true) : onRetry())}>{edit ? "Retry Edit" : "Retry"}</button>;
}

export function ConversationPage() {
  const { id = "" } = useParams();
  const { state } = useLocation();
  return <ConversationSurface key={id} id={id} initialQuestion={typeof state?.chatDraft === "string" ? state.chatDraft : ""} />;
}

export function ConversationSurface({ id, inPanel = false, inChat = false, onReview, ...composer }: { id: string; inPanel?: boolean; inChat?: boolean; onReview?: () => void } & ComposerOptions) {
  const conversation = useConversation(id);
  const client = useQueryClient();
  const navigate = useNavigate();
  const retry = useAsk();
  const prefs = useChatPrefs();
  const { correction } = useReviewActions();
  const endRef = useRef<HTMLDivElement>(null);
  const count = conversation.data?.messages.length ?? 0;
  useEffect(() => {
    const scroll = endRef.current?.closest<HTMLElement>(".chat-scroll");
    if (scroll) scroll.scrollTop = scroll.scrollHeight;
    else endRef.current?.scrollIntoView({ block: "end" });
  }, [count]);

  // When an Edit answer that this tab asked for arrives, go to its first change, highlighted
  // (architecture 7.3, step 4). It happens once per run, so returning to the conversation later
  // never navigates away by itself.
  useEffect(() => {
    for (const m of conversation.data?.messages ?? []) {
      if (m.role !== "assistant" || !m.runId || m.status === "running" || !editRunsToOpen.has(m.runId)) continue;
      editRunsToOpen.delete(m.runId);
      const first = m.edit?.changes[0];
      if (first) {
        void client.invalidateQueries({ queryKey: ["review"] });
        onReview?.(); navigate(`${changeUrl(first)}&from=${encodeURIComponent(`/c/${id}`)}`);
        return;
      }
    }
  }, [conversation.data, client, id, navigate, onReview]);

  if (conversation.error) return <section className="page conversation"><ErrorNote error={conversation.error} /><Link className="link" to="/">Home</Link></section>;
  if (!conversation.data) return <section className="page conversation" aria-busy="true"><p className="muted">Loading conversation…</p></section>;
  const c = conversation.data;
  const busy = c.messages.some((m) => m.status === "running");
  const lastAgent = c.messages.at(-1)?.agent?.id;
  const userTurn = (index: number) => [...c.messages.slice(0, index)].reverse().find((m) => m.role === "user");

  return (
    <section className="page conversation" aria-label={inPanel ? c.title : undefined} aria-labelledby={inPanel ? undefined : "conv-h"}>
      {!inPanel && !inChat && <><p className="crumbs"><Link to="/chat">Chat</Link><Icon name="chevron-right" /><strong>Conversation</strong></p>
      <h1 id="conv-h">{c.title}</h1></>}
      {inChat ? <h1 id="conv-h" className="chat-title">{c.title}</h1> : null}
      {inChat ? <UsageLine messages={c.messages} /> : null}
      {c.access?.workspace ? <WorkspaceAccess conversation={c} /> : null}
      <ol className="transcript">
        {c.messages.map((m, i) => (
          <li key={m.id} className={`turn ${m.role}${m.authority === "edit" ? " edit-turn" : ""}`}>
            {/* The question as a bubble on the right; an Edit turn has a small "Edit" tag beside it, and
                assistive technology hears who asked for what. */}
            {m.role === "user" ? (
              <div className="msg-user">
                {m.authority === "edit" ? <span className="ask-tag" aria-hidden="true">Edit</span> : null}
                {m.agent ? <span className="ask-tag agent-turn-label">{m.agent.name}</span> : null}
                {m.origin ? <span className="ask-tag agent-turn-label">{channelName[m.origin]}</span> : null}
                <p className="question"><span className="sr-only">{m.authority === "edit" ? "You asked Nexus to edit:" : "You asked:"} </span>{m.text}</p>
              </div>
            ) : null}
            {m.role === "assistant" && m.status === "running" ? <Running message={m} /> : null}
            {m.role === "assistant" && m.status === "complete" ? (m.authority === "chat" || (!m.answer && m.text) ? <ChatReply message={m} /> : <AnswerCard message={m} conversationId={c.id} question={userTurn(i)?.text ?? null} latest={i === c.messages.length - 1} />) : null}
            {m.role === "assistant" && m.status === "complete" && m.authority === "agent" ? <>
              {m.meta?.scopeNote && m.meta.scopeNote !== "Read-only agent run" ? <p className="answer-note">{m.meta.scopeNote}</p> : null}
              {m.agentSources?.length ? <ul className="row" aria-label="Answer sources">{m.agentSources.map(({ handle, target }) => (
                <li key={handle}><Link className="chip" to={sourceLink(target)}>{handle} · {target.label}</Link></li>
              ))}</ul> : null}
            </> : null}
            {m.role === "assistant" && m.status === "complete" && m.chatTools ? <ChatToolCards message={m} conversation={c} question={userTurn(i)?.text ?? null} latest={i === c.messages.length - 1} /> : null}
            {m.role === "assistant" && (m.status === "failed" || m.status === "cancelled") ? (
              <div className={m.status === "failed" ? "error" : "notice"} role={m.status === "failed" ? "alert" : "note"}>
                <p>{m.status === "cancelled" ? "Cancelled." : m.correctionOf ? "The correction did not finish." : "This question could not be answered."} {m.error?.message}</p>
                {m.authority !== "agent" && <RetryButton message={m} edit={userTurn(i)?.authority === "edit"} disabled={busy || retry.isPending || correction.isPending}
                  onRetry={() => {
                    if (m.correctionOf) {
                      correction.mutate({ changeId: m.correctionOf, action: "retry" }, { onSuccess: () => void client.invalidateQueries({ queryKey: ["conversation", c.id] }) });
                      return;
                    }
                    const turn = userTurn(i);
                    if (turn?.authority === "agent") return;
                    retry.mutate({ question: turn?.text ?? "", conversationId: c.id, mode: turn?.authority ?? "ask", route: prefs.route }, { onSuccess: () => void client.invalidateQueries({ queryKey: ["conversation", c.id] }) });
                  }} />}
                {m.error?.code === "PROVIDER_AUTH" ? <> <Link className="link" to="/settings#settings-ai">Check the key in Settings</Link> · <Link className="link" to="/keys">Open Keys</Link></> : null}
              </div>
            ) : null}
            {m.authority === "agent" && m.role === "assistant" && m.runId ? <AgentRunDetails runId={m.runId} hasDrafts={m.agentHasDrafts === true} /> : null}
            {m.role === "assistant" && m.status !== "running" ? <EditCard message={m} conversationId={c.id} /> : null}
          </li>
        ))}
      </ol>
      <div ref={endRef} />
      <Composer conversationId={c.id} busy={busy} initialAgentId={lastAgent} {...composer} />
      {inChat || lastAgent ? null : <p className="convo-hint">Nexus reads your last few questions here to understand a follow-up, then checks the workspace again for every answer. Edit proposes changes that you accept or reject one at a time.</p>}
    </section>
  );
}

/** "3 answers · 24,180 tokens in · 1,020 out", from the routes that answered (DEC-046). */
function UsageLine({ messages }: { messages: Message[] }) {
  const answered = messages.filter((m) => m.role === "assistant" && m.status === "complete");
  if (!answered.length) return null;
  const tin = answered.reduce((n, m) => n + (m.meta?.route?.tokensIn ?? 0), 0);
  const tout = answered.reduce((n, m) => n + (m.meta?.route?.tokensOut ?? 0), 0);
  return <p className="chat-usage">{answered.length} answer{answered.length === 1 ? "" : "s"}{tin || tout ? ` · ${tin.toLocaleString()} tokens in · ${tout.toLocaleString()} out` : ""}</p>;
}
