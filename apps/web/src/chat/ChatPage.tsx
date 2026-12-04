// The Chat page (nexus-refresh), modelled on FreeLLMAPI's Playground: conversations on the left,
// the thread in the middle, and a Settings sidebar on the right. Both side panels collapse.
import { useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { ApiError, api } from "../api";
import { ConfirmDelete } from "../components/ConfirmDelete";
import { Icon } from "../components/Icon";
import { Composer } from "../ask/Composer";
import { useConversations } from "../ask/ask";
import { ConversationSurface } from "../pages/ConversationPage";
import { useQueryClient } from "@tanstack/react-query";
import { ChatExamples, type ChatExample } from "./ChatExamples";
import { ChatSettings } from "./ChatSettings";
import { routeLabel, useRoutableModels } from "./ChatBits";
import { setChatPrefs, useChatPrefs } from "./chatPrefs";
import "./chat.css";
import { notify } from "../shell/actionCards";

const ago = (iso: string) => {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86_400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86_400)} d ago`;
};

function ConversationList({ activeId, onHide }: { activeId: string | null; onHide: () => void }) {
  const conversations = useConversations();
  const client = useQueryClient();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [renaming, setRenaming] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [confirm, setConfirm] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const list = useMemo(() => (conversations.data?.conversations ?? []).filter((c) => c.title.toLowerCase().includes(query.trim().toLowerCase())), [conversations.data, query]);
  const rename = async (id: string) => {
    const was = conversations.data?.conversations.find((c) => c.id === id)?.title;
    // A corner card says so, with Undo (DEC-131).
    const retitle = (to: string) => async () => {
      await api.patch(`/conversations/${encodeURIComponent(id)}`, { title: to });
      await client.invalidateQueries({ queryKey: ["conversations"] });
      await client.invalidateQueries({ queryKey: ["conversation", id] });
    };
    try {
      await api.patch(`/conversations/${encodeURIComponent(id)}`, { title });
      if (was !== undefined && was !== title.trim()) notify(`Renamed the chat to “${title.trim()}”`, { undo: retitle(was), redo: retitle(title) });
    } catch (e) { setError(e instanceof ApiError ? e.message : "Could not rename it."); }
    setRenaming(null);
    await client.invalidateQueries({ queryKey: ["conversations"] });
    await client.invalidateQueries({ queryKey: ["conversation", id] });
  };
  const remove = async (id: string) => {
    setDeleting(true);
    try {
      await api.del(`/conversations/${encodeURIComponent(id)}`);
      notify(`Deleted the chat “${conversations.data?.conversations.find((c) => c.id === id)?.title ?? "Untitled"}”`);
      if (id === activeId) navigate("/chat");
    } catch (e) { setError(e instanceof ApiError ? e.message : "Could not delete it."); }
    setDeleting(false);
    setConfirm(null);
    await client.invalidateQueries({ queryKey: ["conversations"] });
  };
  const asking = conversations.data?.conversations.find((c) => c.id === confirm);
  return (
    <aside className="chat-side chat-list" aria-label="Conversations">
      <header className="side-head">
        <h2>Conversations</h2>
        <span className="side-head-actions">
          <Link className="icon-btn is-add" to="/chat" aria-label="Add chat" title="Add chat"><Icon name="plus" /></Link>
          <button type="button" className="icon-btn" onClick={onHide} aria-label="Hide conversations" title="Hide conversations"><Icon name="panel-left" /></button>
        </span>
      </header>
      <label className="search-field side-search"><Icon name="search" /><input type="search" placeholder="Search conversations" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search conversations" /></label>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      <ul className="conv-list">
        {list.map((c) => (
          <li key={c.id} className={c.id === activeId ? "is-active" : undefined}>
            {renaming === c.id ? (
              <form className="conv-rename" onSubmit={(e) => { e.preventDefault(); void rename(c.id); }}>
                <input className="input input-sm" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Conversation title" autoFocus />
                <button type="submit" className="btn btn-sm btn-primary">Save</button>
                <button type="button" className="btn btn-sm" onClick={() => setRenaming(null)}>Cancel</button>
              </form>
            ) : (
              <>
                <Link to={`/c/${c.id}`} className="conv-link" aria-current={c.id === activeId ? "page" : undefined}>
                  <span className="conv-title">{c.title}</span>
                  <span className="conv-meta">{ago(c.updatedAt)} · {c.messages} message{c.messages === 1 ? "" : "s"}</span>
                </Link>
                <span className="conv-actions">
                  <button type="button" className="icon-btn" aria-label={`Rename ${c.title}`} title="Rename" onClick={() => { setRenaming(c.id); setTitle(c.title); }}><Icon name="edit" /></button>
                  <button type="button" className="icon-btn is-delete" aria-label={`Delete ${c.title}`} title="Delete" onClick={() => setConfirm(c.id)}><Icon name="trash" /></button>
                </span>
              </>
            )}
          </li>
        ))}
        {conversations.data && !list.length ? <li className="muted conv-empty">{query ? "No conversation matches." : "No conversations yet."}</li> : null}
      </ul>
      <ConfirmDelete open={!!asking} title="Delete this chat?" action="Delete chat" busy={deleting}
        onConfirm={() => { if (asking) void remove(asking.id); }} onClose={() => setConfirm(null)}>
        <p><strong>{asking?.title}</strong> and its {asking?.messages === 1 ? "message are" : `${asking?.messages ?? 0} messages are`} deleted. This cannot be undone.</p>
      </ConfirmDelete>
    </aside>
  );
}

export function ChatPage() {
  const { id } = useParams();
  const { state } = useLocation();
  const navigate = useNavigate();
  const prefs = useChatPrefs();
  const { groups } = useRoutableModels();
  const narrow = typeof window !== "undefined" && window.matchMedia("(max-width: 900px)").matches;
  const [leftOpen, setLeftOpen] = useState(prefs.left && !narrow);
  const [rightOpen, setRightOpen] = useState(prefs.right && !narrow);
  const showLeft = (v: boolean) => { setLeftOpen(v); if (!narrow) setChatPrefs({ left: v }); };
  const showRight = (v: boolean) => { setRightOpen(v); if (!narrow) setChatPrefs({ right: v }); };
  const draft = typeof state?.chatDraft === "string" ? state.chatDraft : "";
  const draftMode = state?.chatDraftMode === "chat" || state?.chatDraftMode === "ask" ? state.chatDraftMode : undefined;
  // An example starts the composer again with its words and mode, and the mode is remembered as
  // a choice in the composer is.
  const [example, setExample] = useState<(ChatExample & { n: number }) | null>(null);
  const choose = (item: ChatExample) => {
    setChatPrefs({ mode: item.mode });
    setExample(e => ({ ...item, n: (e?.n ?? 0) + 1 }));
    requestAnimationFrame(() => {
      const field = document.querySelector<HTMLTextAreaElement>(".chat-new textarea");
      field?.focus();
      field?.setSelectionRange(field.value.length, field.value.length);
    });
  };
  return (
    <div className={`chat-layout view-flush${leftOpen ? " left-open" : ""}${rightOpen ? " right-open" : ""}`}>
      {leftOpen ? <ConversationList activeId={id ?? null} onHide={() => showLeft(false)} /> : null}
      <section className="chat-main" aria-label="Chat">
        <header className="chat-bar">
          {!leftOpen ? <button type="button" className="icon-btn" onClick={() => showLeft(true)} aria-label="Show conversations" title="Show conversations"><Icon name="panel-left" /></button> : null}
          <span className="chat-bar-title"><strong>Chat</strong><span className="muted"> · Default model {routeLabel(prefs.route, groups)}</span></span>
          <span className="chat-bar-actions">
            {id ? <Link className="btn btn-primary btn-sm" to="/chat"><Icon name="plus" /> Add chat</Link> : null}
            {!rightOpen ? <button type="button" className="icon-btn" onClick={() => showRight(true)} aria-label="Show settings" title="Show settings"><Icon name="panel" /></button> : null}
          </span>
        </header>
        <div className="chat-scroll-area">
          {id ? (
            <ConversationSurface key={id} id={id} inChat rememberMode initialQuestion={draft} initialMode={draftMode} />
          ) : (
            <div className="chat-new">
              <h1 className="chat-hello">What shall we work on?</h1>
              <p className="muted">Ask about your notes and projects, or chat with any of your models. Answers name the model and how long it took.</p>
              <Composer key={example?.n ?? 0} rememberMode onStarted={(cid) => navigate(`/c/${cid}`)} initialQuestion={example?.prompt ?? draft} initialMode={example?.mode ?? draftMode} />
              <ChatExamples onChoose={choose} />
            </div>
          )}
        </div>
      </section>
      {rightOpen ? <ChatSettings onClose={() => showRight(false)} /> : null}
    </div>
  );
}
