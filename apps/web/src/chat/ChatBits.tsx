// Small chat pieces (nexus-refresh): the model picker, a general chat reply rendered as Markdown,
// and the route footer ("google · gemini-2.5-flash · 7,992 ms"), as in FreeLLMAPI's Playground.
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api } from "../api";
import { Icon } from "../components/Icon";
import { Popover } from "../components/Popover";
import type { Message, RouteChoice } from "../ask/ask";
import { useKeys, type KeyView, type ModelView } from "../keys/keys";
import { CopyReply, CopyText } from "./TranscriptActions";
import { setChatPrefs, useChatPrefs } from "./chatPrefs";

/** A key that can answer: switched on, readable here, and not rejected or failing at its last
 *  check. One not checked yet still counts; a rate limit passes. */
export const keyUsable = (k: KeyView) => k.enabled && k.readable && k.health.status !== "auth_failed" && k.health.status !== "error";

// Model IDs that are not chat models: embeddings, speech, images, video, music, live audio,
// moderation and agents with their own protocol. A provider's model list includes them all.
const NOT_CHAT = /(embed|tts|transcri|whisper|audio|speech|image|imagen|veo|lyria|realtime|[-\/]live|robotics|computer-use|^(models\/)?aqa$|guard|orpheus|genie|deep-research|antigravity|nano-banana|translate|rerank|moderation)/i;

/** The models the picker offers: only those Nexus can actually use (Will, 2 December). */
export function usableModels(models: readonly ModelView[], keys: readonly KeyView[]): ModelView[] {
  const scopes = keys.map((k) => k.modelScope);
  const ids = new Set(models.map((m) => m.id));
  return models.filter((m) =>
    m.enabled && m.toolCalling !== "error" && !NOT_CHAT.test(m.id)
    // Google lists each model twice, with and without "models/"; keep the short one.
    && !(m.id.startsWith("models/") && ids.has(m.id.slice(7)))
    && scopes.some((scope) => !scope || scope.includes(m.id)));
}

/** Models with a working key, grouped by provider, and how many providers were left out. */
export function useRoutableModels() {
  const keys = useKeys();
  const providers = (keys.data?.providers ?? []).filter((p) => p.enabled && p.keys.some((k) => k.enabled));
  const groups = providers
    .map((p) => {
      const working = p.keys.filter(keyUsable);
      return { id: p.id, name: p.name, host: p.receivingHost, models: working.length ? usableModels(p.models, working) : [] };
    })
    .filter((g) => g.models.length);
  return { groups, hidden: providers.length - groups.length, routing: keys.data?.routing ?? null, loading: keys.isLoading, loaded: keys.isSuccess };
}

/** A pinned model whose key stopped working goes back to Auto, so a send never fails on it. */
function useDropStaleRoute() {
  const { route } = useChatPrefs();
  const { groups, loaded } = useRoutableModels();
  useEffect(() => {
    if (loaded && route && !groups.some((g) => g.id === route.providerId && g.models.some((m) => m.id === route.modelId))) setChatPrefs({ route: null });
  }, [loaded, route, groups]);
}

export const routeLabel = (route: RouteChoice | null, groups: ReturnType<typeof useRoutableModels>["groups"]) => {
  if (!route) return "Auto (fallback chain)";
  const g = groups.find((x) => x.id === route.providerId);
  return g ? `${g.name} · ${route.modelId}` : route.modelId;
};

export function ModelSelect({ compact = false }: { compact?: boolean }) {
  const { route } = useChatPrefs();
  const { groups } = useRoutableModels();
  useDropStaleRoute();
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
  const { groups, hidden } = useRoutableModels();
  useDropStaleRoute();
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
          {!groups.length ? <p className="muted">No working keys. Add or check one on the <Link className="link" to="/keys" onClick={close}>Keys page</Link>.</p> : null}
          {groups.length && hidden ? <p className="model-hidden muted">{hidden === 1 ? "1 provider is" : `${hidden} providers are`} hidden: the key was rejected or failed its last check. <Link className="link" to="/keys" onClick={close}>Check keys</Link></p> : null}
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
            const lang = /language-(\w+)/.exec(String((code.properties as { className?: unknown } | undefined)?.className ?? ""))?.[1];
            return <div className="transcript-code">
              {lang === "html" || lang === "svg" ? <HtmlPreview html={snippet.value} fallback={pre} /> : pre}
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

/**
 * A page the model wrote, previewed (DEC-055). The service serves it at a short-lived address with
 * its own security policy (no scripts, forms or outside requests), and the frame is sandboxed
 * again here, so the page can only show itself. Code is the default view; Preview is a click.
 */
function HtmlPreview({ html, fallback }: { html: string; fallback: React.ReactNode }) {
  const [view, setView] = useState<"code" | "preview">("code");
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const show = async () => {
    setView("preview");
    if (url) return;
    try { setUrl((await api.post<{ url: string }>("/previews", { html })).url); setFailed(false); } catch { setFailed(true); }
  };
  return (
    <div className="html-artifact">
      <div className="seg html-artifact-tabs" role="group" aria-label="Show">
        <button type="button" aria-pressed={view === "code"} onClick={() => setView("code")}>Code</button>
        <button type="button" aria-pressed={view === "preview"} onClick={() => void show()}>Preview</button>
      </div>
      {view === "code" ? fallback : failed ? <p className="muted">The preview could not be prepared. The code is still here.</p>
        : url ? <iframe className="html-artifact-frame" title="Preview of the page" sandbox="" src={url} referrerPolicy="no-referrer" /> : <p className="muted">Preparing the preview…</p>}
    </div>
  );
}
