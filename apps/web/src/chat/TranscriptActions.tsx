import { useRef, useState } from "react";
import { useConversation, type Message } from "../ask/ask";
import { Icon } from "../components/Icon";
import { Modal } from "../components/Modal";
import { ReplayDialog, replaySource } from "./ReplayDialog";
import { formatMessage, formatTranscript, transcriptFilename } from "./transcript";

export function CopyText({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
      setManual(true);
    }
  }
  return (
    <>
      <button ref={button} className="btn btn-sm" type="button" onClick={() => void copy()}>
        <Icon name="copy" />{label}
      </button>
      {copied ? <span className="muted" role="status">Copied.</span> : null}
      <Modal open={manual} title="Copy text manually" onClose={() => { setManual(false); requestAnimationFrame(() => button.current?.focus()); }}>
        <p>Clipboard access is unavailable. Select the text and use your copy shortcut.</p>
        <textarea className="input transcript-copy-text" aria-label="Text to copy" value={text} readOnly onFocus={(e) => e.currentTarget.select()} />
      </Modal>
    </>
  );
}

export function CopyReply({ message }: { message: Message }) {
  const text = formatMessage(message);
  if (!text) return null;
  return <div className="transcript-copy"><CopyText text={text} label="Copy answer" /></div>;
}

export function TranscriptActions({ id, busy }: { id: string; busy: boolean }) {
  const query = useConversation(id);
  const conversation = query.data;
  const [selected, setSelected] = useState("");
  const [downloadError, setDownloadError] = useState(false);
  const [replay, setReplay] = useState<{ action: "edit" | "regenerate"; selectedId: string; revision: string } | null>(null);
  const replayTrigger = useRef<HTMLButtonElement>(null);
  if (!conversation?.messages.length) return null;
  const choices = conversation.messages.map((message, index) => ({ message, index }))
    .filter(({ message: m }) => m.role === "user" || m.status === "complete");
  const message = choices.find(({ message: m }) => m.id === selected)?.message;
  const source = message ? replaySource(conversation.messages, message.id) : null;
  const revision = conversation.revision;
  function openReplay(action: "edit" | "regenerate", trigger: HTMLButtonElement) {
    if (!message || !revision) return;
    replayTrigger.current = trigger;
    setReplay({ action, selectedId: message.id, revision });
  }
  function closeReplay() {
    setReplay(null);
    requestAnimationFrame(() => replayTrigger.current?.focus());
  }
  const replaying = replay ? replaySource(conversation.messages, replay.selectedId) : null;
  function download() {
    if (!conversation) return;
    let url: string | undefined;
    try {
      url = URL.createObjectURL(new Blob([formatTranscript(conversation)], { type: "text/markdown;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = transcriptFilename(conversation.title);
      link.click();
      setDownloadError(false);
    } catch {
      setDownloadError(true);
    } finally {
      if (url) {
        const created = url;
        setTimeout(() => URL.revokeObjectURL(created), 0);
      }
    }
  }
  return (
    <details className="transcript-actions">
      <summary>Conversation actions</summary>
      <div className="transcript-controls">
        <select className="input input-sm" aria-label="Choose a message" value={message?.id ?? ""} onChange={(e) => setSelected(e.target.value)}>
          <option value="">Choose a message</option>
          {choices.map(({ message: m, index }) => {
            const excerpt = (m.text ?? m.answer?.facts[0]?.text ?? "").replace(/\s+/g, " ").slice(0, 60);
            const speaker = m.role === "user" ? "You" : "Nexus";
            return <option key={m.id} value={m.id}>{index + 1}. {speaker}{excerpt ? ` · ${excerpt}` : ""}</option>;
          })}
        </select>
        {message ? <CopyText key={message.id} text={formatMessage(message)} label="Copy message" /> : null}
        {source && revision ? (
          <>
            <button type="button" className="btn btn-sm" disabled={busy} onClick={(e) => openReplay("regenerate", e.currentTarget)}>Regenerate</button>
            <button type="button" className="btn btn-sm" disabled={busy} onClick={(e) => openReplay("edit", e.currentTarget)}>Edit and resend</button>
          </>
        ) : null}
        <button className="btn btn-sm" type="button" onClick={download}>Download Markdown</button>
      </div>
      {replay && replaying ? (
        <ReplayDialog id={id} action={replay.action} source={replaying} revision={replay.revision}
          onClose={closeReplay} reload={async () => {
            const latest = (await query.refetch()).data;
            if (!latest?.revision || !replaySource(latest.messages, replay.selectedId)) return false;
            setReplay({ ...replay, revision: latest.revision });
            return true;
          }} />
      ) : null}
      {downloadError ? <p className="error" role="alert">Nexus could not start the download. Try again.</p> : null}
    </details>
  );
}
