import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { Composer } from "./Composer";
import { Icon } from "../components/Icon";
import { api } from "../api";
import { ConversationSurface } from "../pages/ConversationPage";

/**
 * The chat beside the page. One instance lives in the shell; only its trigger is drawn into the
 * page's header (`slot`, from ChatBesidePage), so moving between pages or resizing across 900 px
 * keeps the conversation and its draft. On Home and Chat (`enabled` false) it closes and Ctrl+J
 * does nothing, since those pages have their own composer.
 */
export function ChatPanel({ workspaceId, slot, enabled }: { workspaceId: string; slot: HTMLElement | null; enabled: boolean }) {
  const [opened, setOpened] = useState(false), [mounted, setMounted] = useState(false), [id, setId] = useState("");
  const dialog = useRef<HTMLDialogElement>(null), trigger = useRef<HTMLButtonElement>(null);
  // Close the dialog first: while a modal dialog is open the rest of the page is inert, so focus
  // could not reach the trigger. Then focus it on the next frame, after the browser's own restore.
  const closeAndReturn = () => {
    if (dialog.current?.open) dialog.current.close();
    setOpened(false);
    requestAnimationFrame(() => trigger.current?.focus());
  };
  const drafts = useRef(new Map<string, { text: string; mode?: "ask" | "chat" }>());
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
        event.preventDefault(); closeAndReturn();
      }
    };
    present(); mq.addEventListener("change", present); document.addEventListener("keydown", escape);
    return () => { mq.removeEventListener("change", present); document.removeEventListener("keydown", escape); d.close(); };
  }, [opened]);
  // "Ask about the selection" in a note: a new chat opens with the passage quoted.
  const [draftKey, setDraftKey] = useState(0);
  useEffect(() => {
    const onDraft = (e: Event) => {
      const text = (e as CustomEvent<string>).detail;
      if (typeof text !== "string") return;
      drafts.current.set("", { text });
      setId("");
      setDraftKey((k) => k + 1);
      setMounted(true);
      setOpened(true);
    };
    window.addEventListener("nexus:chat-draft", onDraft);
    return () => window.removeEventListener("nexus:chat-draft", onDraft);
  }, []);
  // Ctrl+J (Cmd+J) opens and closes the chat beside the page, as in Manuscript.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!enabled) return;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "j") { e.preventDefault(); setMounted(true); setOpened((o) => !o); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled]);
  // Leaving for Home or Chat closes it; the conversation and draft wait for the next page.
  useEffect(() => { if (!enabled) setOpened(false); }, [enabled]);
  const close = () => closeAndReturn();
  const draft = drafts.current.get(id);
  const onDraft = (text: string, mode?: "ask" | "chat") => {
    if (text) drafts.current.set(id, { text, mode: mode ?? drafts.current.get(id)?.mode });
    else drafts.current.delete(id);
  };
  const triggerButton = <button ref={trigger} className="icon-btn chat-dock-btn" type="button" aria-label="Chat panel" aria-expanded={opened}
    data-tip={opened ? "Close the chat (Ctrl+J)" : "Chat beside the page (Ctrl+J)"}
    onClick={() => { setMounted(true); setOpened(!opened); }}><Icon name="chat" /></button>;
  return <>{slot && enabled ? createPortal(triggerButton, slot) : null}
    {mounted && createPortal(<dialog className="chat-panel" ref={dialog} aria-label="Chat panel" onCancel={(e) => {
      if (e.target !== e.currentTarget || e.defaultPrevented) return;
      e.preventDefault();
      close();
    }}>
      <header className="chat-head">
        <label className="chat-pick"><span className="visually-hidden">Conversation</span>
          <select aria-label="Conversation" value={id} onChange={e => setId(e.target.value)}>
            <option value="">New chat</option>
            {id && !conversations.data?.conversations.some(c => c.id === id) && <option value={id}>Current conversation</option>}
            {conversations.data?.conversations.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
          </select>
          <Icon name="chevron-down" className="chat-pick-chev" />
        </label>
        {id && <button type="button" className="icon-btn is-add" aria-label="New chat" onClick={() => setId("")}><Icon name="plus" /></button>}
        {id && <button type="button" className="icon-btn" aria-label="Expand chat" onClick={() => {
          const current = drafts.current.get(id);
          close();
          navigate("/c/" + id, { state: { chatDraft: current?.text, chatDraftMode: current?.mode } });
        }}><Icon name="fit" /></button>}
        <button type="button" className="icon-btn" aria-label="Close chat" onClick={close}><Icon name="x" /></button>
      </header>
      <div className="chat-scroll" onClick={e => {
        if ((e.target as Element).closest("a[href]") && window.matchMedia("(max-width: 900px)").matches) close();
      }}>
        {id ? <ConversationSurface key={id} id={id} inPanel initialQuestion={draft?.text} initialMode={draft?.mode} onDraft={onDraft}
          onReview={() => { if (window.matchMedia("(max-width: 900px)").matches) close(); }} /> :
          <Composer key={draftKey} initialQuestion={draft?.text} initialMode={draft?.mode} onDraft={onDraft} onStarted={setId} />}
      </div>
    </dialog>, document.body)}
  </>;
}
