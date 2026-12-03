import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ulid } from "ulid";
import { api, ApiError } from "../api";
import { type Message, type RouteChoice } from "../ask/ask";
import { Modal } from "../components/Modal";
import { useRoutableModels } from "./ChatBits";

export function replaySource(messages: Message[], selectedId: string) {
  const selected = messages.find((m) => m.id === selectedId);
  if (!selected?.runId) return null;
  const question = messages.find((m) => m.role === "user" && m.runId === selected.runId);
  const answer = messages.find((m) => m.role === "assistant" && m.runId === selected.runId);
  if (!question?.text || question.status !== "complete" || !answer || answer.status === "running") return null;
  if (question.authority === "edit" || answer.authority === "edit" || question.correctionOf || answer.correctionOf || answer.edit) return null;
  if (question.authority === "agent" || answer.authority === "agent") return null;
  return { question, answer, mode: question.authority === "chat" ? "chat" as const : "ask" as const };
}

export function ReplayDialog({ id, action, source, revision, reload, onClose }: {
  id: string;
  action: "regenerate" | "edit";
  source: NonNullable<ReturnType<typeof replaySource>>;
  revision: string;
  reload: () => Promise<boolean>;
  onClose: () => void;
}) {
  const { groups } = useRoutableModels();
  const candidates = groups.flatMap((group) => group.models
    .filter((m) => source.mode === "chat" ? m.toolCalling !== "error" || m.structuredOutput !== "error"
      : [m.toolCalling, m.structuredOutput].some((capability) => capability === "yes" || (capability === "unknown" && m.source !== "manual")))
    .map((m) => ({ providerId: group.id, provider: group.name, modelId: m.id })));
  const original = source.answer.meta?.route;
  const matching = candidates.filter((m) => m.provider === original?.provider && m.modelId === original?.model);
  const encode = (choice: RouteChoice) => JSON.stringify([choice.providerId, choice.modelId]);
  const [choice, setChoice] = useState<string | null>(null);
  const chosen = choice ?? (matching.length === 1 ? encode(matching[0]!) : "");
  const candidate = candidates.find((m) => encode(m) === chosen);
  const staleRoute = !!chosen && !candidate;
  const edit = action === "edit";
  const [question, setQuestion] = useState(source.question.text ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<{ text: string; stale?: boolean } | null>(null);
  const submitting = useRef(false);
  const submitId = useRef<{ fingerprint: string; id: string } | null>(null);
  const client = useQueryClient();
  const trim = question.trim();
  async function send() {
    if (submitting.current) return;
    const min = source.mode === "chat" ? 1 : 3;
    if (trim.length < min || trim.length > 8000) {
      setError({ text: `Use ${min.toLocaleString("en-GB")} to 8,000 characters.` });
      return;
    }
    if (staleRoute) return;
    const body = {
      action, sourceQuestionId: source.question.id, baseRevision: revision,
      ...(edit ? { question: trim } : {}),
      route: candidate ? { providerId: candidate.providerId, modelId: candidate.modelId } : null,
    };
    const fingerprint = JSON.stringify(body);
    if (submitId.current?.fingerprint !== fingerprint) submitId.current = { fingerprint, id: ulid() };
    setChoice(chosen);
    submitting.current = true;
    setPending(true);
    setError(null);
    try {
      await api.post(`/conversations/${encodeURIComponent(id)}/replies`, { ...body, submitId: submitId.current.id });
      void client.invalidateQueries({ queryKey: ["conversation", id] });
      void client.invalidateQueries({ queryKey: ["conversations"] });
      onClose();
    } catch (error) {
      setError({
        text: error instanceof ApiError ? error.message : "Nexus could not confirm the send. Try again to recover the same request.",
        stale: error instanceof ApiError && error.code === "REVISION_MISMATCH",
      });
      if (!(error instanceof ApiError) || error.status >= 500) {
        void client.invalidateQueries({ queryKey: ["conversation", id] });
      }
    } finally {
      setPending(false);
      submitting.current = false;
    }
  }

  return <Modal open title={edit ? "Edit and resend" : "Regenerate answer"} onClose={() => { if (!pending) onClose(); }}
    footer={<>
      <button className="btn" type="button" disabled={pending} onClick={onClose}>Cancel</button>
      <button className="btn btn-primary" type="button" disabled={pending || staleRoute || error?.stale} onClick={() => void send()}>
        {pending ? "Sending…" : edit ? "Send revision" : "Regenerate"}
      </button>
    </>}>
    {edit
      ? <label className="side-label">Revised prompt<textarea className="input transcript-copy-text" value={question} onChange={(e) => setQuestion(e.target.value)} readOnly={pending} /></label>
      : <p className="replay-question">{source.question.text}</p>}
    <label className="side-label">Model for this answer
      <select className="input" value={chosen} disabled={pending} onChange={(e) => setChoice(e.target.value)}>
        <option value="">Auto</option>
        {staleRoute ? <option value={chosen} disabled>Previously selected model is unavailable</option> : null}
        {candidates.map((m) => <option key={encode(m)} value={encode(m)}>{m.provider} · {m.modelId}</option>)}
      </select>
    </label>
    {error ? <p className="error" role="alert">{error.text}</p> : null}
    {error?.stale ? <button type="button" className="btn btn-sm" onClick={async () => {
      if (await reload()) setError(null);
    }}>Reload latest messages</button> : null}
  </Modal>;
}
