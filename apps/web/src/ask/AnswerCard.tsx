import { RouteFooter } from "../chat/ChatBits";
import { CopyReply } from "../chat/TranscriptActions";
import { Link } from "react-router";
import { Icon } from "../components/Icon";
import { exactTime } from "../shell/time";
import { citationHref, type AnswerItem, type Message } from "./ask";
import { TryInChat } from "../chat/TryInChat";

/** "today, 14:05", or "24 Nov, 14:05" on another day, in the browser's zone. */
function answeredAt(iso: string, now: Date = new Date()): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at);
  if (day(at) === day(now)) return `today, ${time}`;
  const sameYear = at.getFullYear() === now.getFullYear();
  return `${new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) }).format(at)}, ${time}`;
}

function Sources({ item, message, conversationId }: { item: AnswerItem; message: Message; conversationId: string }) {
  if (!item.sources.length) return null;
  return (
    <span className="sources">
      {item.sources.map((h) => {
        const c = message.answer?.citations[h];
        if (!c) return null;
        return (
          <Link key={h} className="cite" to={citationHref(c, conversationId, message.at)} title={`Open ${c.label}`}>
            <Icon name={c.target.kind === "issue" ? "board" : "note"} /><span className="cite-label">{c.label}</span>
          </Link>
        );
      })}
    </span>
  );
}

function Section({ title, items, message, conversationId, kind }: { title: string; items: AnswerItem[]; message: Message; conversationId: string; kind: string }) {
  if (!items.length) return null;
  return (
    <section className={`answer-section ${kind}`} aria-label={title}>
      <h3>{title}</h3>
      <ul>
        {items.map((item, i) => (
          <li key={i}>
            <span>{item.text}</span>
            {item.unsupported ? <span className="unsupported"> (not supported by a cited source)</span> : null}
            {item.qualifier ? <span className="qualifier"> {item.qualifier}</span> : null}
            <Sources item={item} message={message} conversationId={conversationId} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * A validated answer: recorded facts, discrepancies and suggestions are kept apart. It sits on
 * the panel like a note (DESIGN.md: the AI gets no look of its own): the mode tag and who
 * answered first, each section with its small marker, and what Nexus consulted at the foot.
 */
export function AnswerCard({ message, conversationId, question = null, latest = false }: { message: Message; conversationId: string; question?: string | null; latest?: boolean }) {
  const a = message.answer;
  if (!a) return null;
  const meta = message.meta;
  return (
    <article className="answer" aria-label="Answer">
      <p className="answer-meta">
        <span className="ask-tag">{message.authority === "edit" ? "Edit" : "Ask"}</span>
        <span>
          {meta ? <>Answered by {meta.model} via {meta.receivingHost}{meta.mode === "retrieval-first" ? " (retrieval-first mode)" : ""} · </> : null}
          <time dateTime={message.at} title={exactTime(message.at)}>{answeredAt(message.at)}</time>
        </span>
      </p>
      {meta?.fixture ? <p className="fixture-banner"><span className="fixture-mark" aria-hidden="true" />Answer from the local test double: a fixed, rule-based fixture, not AI.</p> : null}
      {a.insufficientEvidence ? (
        <div className="insufficient" role="note"><p><strong>Not enough evidence.</strong> {a.insufficientReason ?? "The workspace does not contain enough to answer this."}</p>
          {/* Ask cites notes and issues only. Chat, once allowed, also reads projects, the calendar and the timetable (DEC-055). */}
          {question && latest && message.authority !== "edit" ? <TryInChat conversationId={conversationId} question={question} /> : null}
        </div>
      ) : null}
      <Section title="Recorded facts" items={a.facts} message={message} conversationId={conversationId} kind="facts" />
      <Section title="Not confirmed by the evidence" items={a.unconfirmed ?? []} message={message} conversationId={conversationId} kind="unconfirmed" />
      <Section title="Discrepancies" items={a.discrepancies} message={message} conversationId={conversationId} kind="discrepancies" />
      <Section title="Suggestions (not established facts)" items={a.suggestions} message={message} conversationId={conversationId} kind="suggestions" />
      {a.removedCitations > 0 ? <p className="answer-note">Nexus removed {a.removedCitations} citation{a.removedCitations === 1 ? "" : "s"} that did not match any source it retrieved.</p> : null}
      {meta?.rejectedToolCalls.length ? <p className="answer-note">Nexus blocked an attempt to use {meta.rejectedToolCalls.join(", ")}: Ask is read-only.</p> : null}
      {meta ? <p className="answer-scope">{meta.scopeNote}</p> : null}
      <RouteFooter meta={meta} />
      <CopyReply message={message} />
    </article>
  );
}
