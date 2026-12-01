import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { Composer } from "./Composer";
import { api } from "../api";
import { ConversationSurface } from "../pages/ConversationPage";

export function ChatPanel({ workspaceId }: { workspaceId: string }) {
  const [opened, setOpened] = useState(false), [mounted, setMounted] = useState(false), [id, setId] = useState("");
  const dialog = useRef<HTMLDialogElement>(null), trigger = useRef<HTMLButtonElement>(null);
  const drafts = useRef(new Map<string, string>());
  const navigate = useNavigate();
  const conversations = useQuery({ queryKey: ["conversations", workspaceId], enabled: mounted,
    queryFn: () => api.get<{ conversations: Array<{ id: string; title: string }> }>("/conversations") });
  useEffect(() => {
    const d = dialog.current;
    if (!d || !opened) return;
    const mq = window.matchMedia("(max-width: 900px)");
    function present() {
      if (!d) return;
      d.close();
      if (mq.matches) d.showModal(); else d.show();
      d.querySelector<HTMLElement>("select, button")?.focus();
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && !document.querySelector("dialog[open]:not(.chat-panel)")) {
        event.preventDefault(); setOpened(false); trigger.current?.focus();
      }
    };
    present(); mq.addEventListener("change", present); document.addEventListener("keydown", escape);
    return () => { mq.removeEventListener("change", present); document.removeEventListener("keydown", escape); d.close(); };
  }, [opened]);
  // Ctrl+J (Cmd+J) opens and closes the chat beside the page, as in Manuscript.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "j") { e.preventDefault(); setMounted(true); setOpened((o) => !o); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const close = () => { setOpened(false); trigger.current?.focus(); };
  const onDraft = (value: string) => drafts.current.set(id, value);
  return <><button ref={trigger} className="btn" type="button" aria-label="Chat panel" aria-expanded={opened}
    onClick={() => { setMounted(true); setOpened(!opened); }}>Chat</button>
    {mounted && createPortal(<dialog className="chat-panel" ref={dialog} aria-label="Chat panel" onCancel={e => { e.preventDefault(); close(); }}>
      <header className="chat-head"><select aria-label="Conversation" value={id} onChange={e => setId(e.target.value)}>
        <option value="">New chat</option>
        {id && !conversations.data?.conversations.some(c => c.id === id) && <option value={id}>Current conversation</option>}
        {conversations.data?.conversations.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
      </select>
      {id && <button className="btn" onClick={() => { close(); navigate("/c/" + id, { state: { chatDraft: drafts.current.get(id) } }); }}>Expand chat</button>}
      <button className="btn" onClick={close}>Close chat</button></header>
      <div className="chat-scroll" onClick={e => {
        if ((e.target as Element).closest("a[href]") && window.matchMedia("(max-width: 900px)").matches) close();
      }}>
        {id ? <ConversationSurface key={id} id={id} inPanel initialQuestion={drafts.current.get(id)} onDraft={onDraft}
          onReview={() => { if (window.matchMedia("(max-width: 900px)").matches) close(); }} /> :
          <Composer initialQuestion={drafts.current.get("")} onDraft={onDraft} onStarted={setId} />}
      </div>
    </dialog>, document.body)}
  </>;
}
