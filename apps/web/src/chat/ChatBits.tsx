// Small chat pieces (nexus-refresh): the model picker, a general chat reply rendered as Markdown,
// and the route footer ("google · gemini-2.5-flash · 7,992 ms"), as in FreeLLMAPI's Playground.
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Icon } from "../components/Icon";
import { Popover } from "../components/Popover";
import type { Message, RouteChoice } from "../ask/ask";
import { useKeys } from "../keys/keys";
import { CopyReply, CopyText } from "./TranscriptActions";
import { setChatPrefs, useChatPrefs } from "./chatPrefs";

/** Models that have a switched-on key, grouped by provider. */
export function useRoutableModels() {
  const keys = useKeys();
  const groups = (keys.data?.providers ?? [])
    .filter((p) => p.enabled && p.keys.some((k) => k.enabled && k.readable))
    .map((p) => ({ id: p.id, name: p.name, host: p.receivingHost, models: p.models.filter((m) => m.enabled) }))
    .filter((g) => g.models.length);
  return { groups, routing: keys.data?.routing ?? null, loading: keys.isLoading };
}

export const routeLabel = (route: RouteChoice | null, groups: ReturnType<typeof useRoutableModels>["groups"]) => {
  if (!route) return "Auto (fallback chain)";
  const g = groups.find((x) => x.id === route.providerId);
  return g ? `${g.name} · ${route.modelId}` : route.modelId;
};

export function ModelSelect({ compact = false }: { compact?: boolean }) {
  const { route } = useChatPrefs();
  const { groups } = useRoutableModels();
  const value = route ? `${route.providerId}|${route.modelId}` : "";
  const stale = route && !groups.some((g) => g.id === route.providerId && g.models.some((m) => m.id === route.modelId));
  return (
    <select className={`input${compact ? " input-sm" : ""}`} aria-label="Model" value={stale ? "" : value} onChange={(e) => {
      const v = e.target.value;
      if (!v) { setChatPrefs({ route: null }); return; }
      const [providerId, modelId] = v.split("|");
      setChatPrefs({ route: { providerId: providerId!, modelId: modelId! } });
    }}>
      <option value="">Auto (fallback chain)</option>
      {groups.map((g) => <optgroup key={g.id} label={g.name}>{g.models.map((m) => <option key={m.id} value={`${g.id}|${m.id}`}>{m.id}</option>)}</optgroup>)}
    </select>
  );
}

/** The composer's model chip: opens a picker of Auto and every routable model. */
export function ModelPicker({ chip }: { chip: React.ReactNode }) {
  const { route } = useChatPrefs();
  const { groups } = useRoutableModels();
  return (
    <Popover label="Choose a model" triggerClass="chip chip-button" triggerTitle="Choose which model answers" trigger={<>{chip}<Icon name="chevron-down" /></>}>
      {(close) => (
        <div className="model-menu">
          <p className="pop-title">Answer with</p>
          <button type="button" className={`model-opt${route ? "" : " is-on"}`} onClick={() => { setChatPrefs({ route: null }); close(); }}>
            <Icon name="bolt" /><span><strong>Auto</strong><span className="muted"> · the fallback chain</span></span>
          </button>
          {groups.map((g) => (
            <div key={g.id} className="model-group">
              <p className="model-group-name">{g.name}</p>
              {g.models.slice(0, 30).map((m) => {
                const on = route?.providerId === g.id && route.modelId === m.id;
                return (
                  <button key={m.id} type="button" className={`model-opt${on ? " is-on" : ""}`} onClick={() => { setChatPrefs({ route: { providerId: g.id, modelId: m.id } }); close(); }}>
                    <span className="mono">{m.id}</span>
                    {m.toolCalling === "yes" ? <span className="cap cap-yes">tools</span> : null}
                  </button>
                );
              })}
            </div>
          ))}
          {!groups.length ? <p className="muted">No switched-on keys. Add one on the Keys page.</p> : null}
        </div>
      )}
    </Popover>
  );
}

export function RouteFooter({ meta }: { meta: Message["meta"] }) {
  const r = meta?.route;
  if (!r) return null;
  const tokens = r.tokensIn !== null || r.tokensOut !== null ? `${(r.tokensIn ?? 0).toLocaleString()} in · ${(r.tokensOut ?? 0).toLocaleString()} out` : null;
  return (
    <p className="route-footer" aria-label="Answered by">
      <span>{r.provider}</span><span className="dot-sep" aria-hidden="true">·</span><span className="mono">{r.model}</span>
      <span className="dot-sep" aria-hidden="true">·</span><span>{r.latencyMs.toLocaleString()} ms</span>
      {tokens ? <><span className="dot-sep" aria-hidden="true">·</span><span>{tokens}</span></> : null}
      {r.fallbacks.length ? <span className="fallback-note" title={r.fallbacks.join("\n")}><Icon name="bolt" /> fell back {r.fallbacks.length} time{r.fallbacks.length === 1 ? "" : "s"}</span> : null}
    </p>
  );
}

/** A general chat reply: Markdown, no citations (the workspace was not read). */
export function ChatReply({ message }: { message: Message }) {
  const markdown = message.text ?? "";
  return (
    <article className="chat-reply" aria-label="Answer">
      {message.meta?.fixture ? <p className="fixture-banner"><span className="fixture-mark" aria-hidden="true" />Answer from the local test double: a fixed fixture, not AI.</p> : null}
      <div className="chat-reply-body md">
        <ReactMarkdown remarkPlugins={[remarkGfm]} components={{
          a: ({ href, children }) => <a href={href} target="_blank" rel="noreferrer noopener">{children}</a>,
          pre: ({ node, children, ...props }) => {
            const pre = <pre {...props}>{children}</pre>;
            const start = node?.position?.start.offset;
            const code = node?.children[0];
            // The parsed code value preserves indentation and blank lines. Markdown adds
            // one trailing newline for display, which is removed for the clipboard.
            if (start === undefined || !/^(?: {0,3})(?:`{3,}|~{3,})/.test(markdown.slice(start))
                || code?.type !== "element" || code.tagName !== "code") return pre;
            const snippet = code.children[0];
            if (snippet?.type !== "text") return pre;
            return <div className="transcript-code">
              {pre}
              <CopyText text={snippet.value.replace(/\n$/, "")} label="Copy code" />
            </div>;
          },
        }}>{markdown}</ReactMarkdown>
      </div>
      <RouteFooter meta={message.meta} />
      <CopyReply message={message} />
    </article>
  );
}
