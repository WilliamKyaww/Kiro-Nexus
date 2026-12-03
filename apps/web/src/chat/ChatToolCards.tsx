// What a chat turn's tools did, shown under its reply (Will, 2 December; DEC-055).
// - A request to read the workspace: Allow lets this conversation read notes and issues (never
//   write), and asks the same question again; Not now leaves it.
// - A drafted note: its path and Markdown, and Create note, which the user's click alone performs.
// - What was read, once allowed, in one quiet line.
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Link } from "react-router";
import { api, notePathParam } from "../api";
import { ErrorNote } from "../components/ErrorNote";
import { Icon } from "../components/Icon";
import type { Conversation, Message } from "../ask/ask";
import { useChatPrefs } from "./chatPrefs";
import { CopyText } from "./TranscriptActions";

export function ChatToolCards({ message, conversation, question, latest }: {
  message: Message; conversation: Conversation; question: string | null; latest: boolean;
}) {
  const tools = message.chatTools;
  if (!tools) return null;
  return (
    <div className="chat-tools">
      {tools.read.length ? <p className="chat-read"><Icon name="eye" />Read {tools.read.slice(0, 6).join(", ")}{tools.read.length > 6 ? ` and ${tools.read.length - 6} more` : ""}. Nothing was changed.</p> : null}
      {tools.accessRequest ? <AccessCard conversation={conversation} reason={tools.accessRequest.reason} question={question} latest={latest} /> : null}
      {tools.proposedNotes.map((n, i) => <DraftNote key={`${message.id}:${i}`} path={n.path} content={n.content} summary={n.summary} />)}
    </div>
  );
}

function AccessCard({ conversation, reason, question, latest }: { conversation: Conversation; reason: string; question: string | null; latest: boolean }) {
  const client = useQueryClient();
  const prefs = useChatPrefs();
  const [dismissed, setDismissed] = useState(false);
  const allow = useMutation({
    mutationFn: async () => {
      await api.post(`/conversations/${encodeURIComponent(conversation.id)}/access`, { workspace: true });
      if (question) await api.post(`/conversations/${encodeURIComponent(conversation.id)}/ask`, { question, mode: "chat", route: prefs.route });
    },
    onSettled: () => { void client.invalidateQueries({ queryKey: ["conversation", conversation.id] }); },
  });
  const granted = conversation.access?.workspace === true;
  if (dismissed) return <p className="chat-read"><Icon name="lock" />You kept your workspace private for this question.</p>;
  return (
    <section className="permission-card" aria-label="Permission to read your workspace">
      <div className="permission-icon" aria-hidden="true"><Icon name="shield" /></div>
      <div className="permission-body">
        <p className="permission-title">Let Chat read this workspace?</p>
        {reason ? <p className="permission-reason">“{reason}”</p> : null}
        <p className="permission-scope">It can search and read your notes and issues in this conversation. It cannot change anything, and a note it drafts is created only when you choose Create.</p>
        {granted ? <p className="permission-done"><Icon name="check" />Allowed for this conversation.</p> : latest ? (
          <div className="permission-actions">
            <button type="button" className="btn btn-primary btn-sm" disabled={allow.isPending} onClick={() => allow.mutate()}>{allow.isPending ? "Allowing…" : "Allow and ask again"}</button>
            <button type="button" className="btn btn-ghost btn-sm" disabled={allow.isPending} onClick={() => setDismissed(true)}>Not now</button>
          </div>
        ) : null}
        {allow.error ? <ErrorNote error={allow.error} /> : null}
      </div>
    </section>
  );
}

export function DraftNote({ path: proposed, content, summary, onCreate }: { path: string; content: string; summary: string | null; onCreate?: () => Promise<{ path: string }> }) {
  const client = useQueryClient();
  const [path, setPath] = useState(proposed);
  const create = useMutation({
    mutationFn: () => onCreate ? onCreate() : api.post<{ path: string }>("/notes", { path: /\.md$/i.test(path.trim()) ? path.trim() : `${path.trim()}.md`, content }),
    onSuccess: () => { void client.invalidateQueries({ queryKey: ["notes"] }); void client.invalidateQueries({ queryKey: ["recent-notes"] }); },
  });
  const made = create.data?.path ?? null;
  return (
    <section className="draft-note" aria-label={`Drafted note ${proposed}`}>
      <header className="draft-note-head">
        <Icon name="note" />
        <span className="draft-note-kind">New note</span>
        {made || onCreate ? <code className="draft-note-path">{made ?? proposed}</code> : (
          <label className="draft-note-path-field"><span className="visually-hidden">Path</span>
            <input value={path} onChange={(e) => setPath(e.target.value)} spellCheck={false} disabled={create.isPending} />
          </label>
        )}
      </header>
      {summary ? <p className="draft-note-summary">{summary}</p> : null}
      <div className="draft-note-body md"><ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown></div>
      <footer className="draft-note-foot">
        {made ? <>
          <span className="draft-note-made"><Icon name="check" />Created</span>
          <Link className="btn btn-sm" to={notePathParam(made)}>Open note</Link>
        </> : <>
          <button type="button" className="btn btn-primary btn-sm" disabled={create.isPending || !path.trim()} onClick={() => create.mutate()}>{create.isPending ? "Creating…" : "Create note"}</button>
          <span className="draft-note-hint">Nothing is saved until you choose Create.</span>
        </>}
        <CopyText text={content} label="Copy Markdown" />
      </footer>
      {create.error ? <ErrorNote error={create.error} /> : null}
    </section>
  );
}

/** The conversation's read access, with a way to turn it off (DEC-055). */
export function WorkspaceAccess({ conversation }: { conversation: Conversation }) {
  const client = useQueryClient();
  const off = useMutation({
    mutationFn: () => api.post(`/conversations/${encodeURIComponent(conversation.id)}/access`, { workspace: false }),
    onSettled: () => { void client.invalidateQueries({ queryKey: ["conversation", conversation.id] }); },
  });
  return (
    <p className="access-chip" role="status"><Icon name="eye" />Chat can read this workspace in this conversation.
      <button type="button" className="link-button" disabled={off.isPending} onClick={() => off.mutate()}>Turn off</button></p>
  );
}
