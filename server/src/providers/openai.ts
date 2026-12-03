// One OpenAI-compatible chat-completions adapter (PRD-074, PRD-075).
import { sanitiseDiagnostic } from "./sanitise.mjs";

export type ProviderErrorKind = "auth" | "rate_limit" | "timeout" | "cancelled" | "network" | "http" | "bad_response";

export class ProviderError extends Error {
  constructor(readonly kind: ProviderErrorKind, message: string, readonly status: number | null = null, readonly retryAfterMs: number | null = null) {
    super(message);
  }
}

export interface ChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: Array<{ id: string; type: "function"; function: { name: string; arguments: string } }>;
  tool_call_id?: string;
}

export interface ChatRequest {
  baseUrl: string;
  model: string;
  key: string;
  messages: ChatMessage[];
  tools?: Array<{ type: "function"; function: { name: string; description: string; parameters: unknown } }>;
  toolChoice?: unknown;
  responseFormat?: unknown;
  signal?: AbortSignal;
  timeoutMs?: number;
  maxRetries?: number;
  /** A cap on the reply, for key checks. */
  maxTokens?: number;
  /** Extra headers some providers ask for (OpenRouter's referer and title). */
  headers?: Record<string, string>;
  /**
   * Stream the reply (plain text replies only): called with the text so far as it arrives.
   * A provider that answers without a stream is read as usual.
   */
  onDelta?: (textSoFar: string) => void;
  /** Called with a short status line for each retry (for progress display). */
  onRetry?: (why: string) => void;
}

export interface ChatResult {
  message: { content: string | null; tool_calls?: ChatMessage["tool_calls"] };
  fixture: boolean;
  model: string;
  /** Token counts when the provider reports them. */
  usage?: { tokensIn: number | null; tokensOut: number | null };
}

const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  const t = setTimeout(resolve, ms);
  signal?.addEventListener("abort", () => { clearTimeout(t); reject(new ProviderError("cancelled", "Cancelled.")); }, { once: true });
});

/** The provider's own error text, sanitised at the source: it may echo the key. */
function providerMessage(body: unknown, key: string): string {
  // Google's OpenAI-compatible endpoint wraps its error in an array.
  const error = Array.isArray(body) ? body[0] : body;
  const msg = (error as { error?: { message?: unknown } })?.error?.message;
  return typeof msg === "string" ? sanitiseDiagnostic(msg, { keys: [key], max: 300 }) : "";
}

/** Read an OpenAI-style server-sent event stream into one reply. */
async function readStream(res: Response, req: ChatRequest, fixture: boolean): Promise<ChatResult> {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let text = "";
  let model = req.model;
  let usage: { prompt_tokens?: unknown; completion_tokens?: unknown } | undefined;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (!data || data === "[DONE]") continue;
      let chunk: { model?: unknown; usage?: typeof usage; choices?: Array<{ delta?: { content?: unknown } }> } | null = null;
      try { chunk = JSON.parse(data); } catch { continue; }
      const piece = chunk?.choices?.[0]?.delta?.content;
      if (typeof piece === "string" && piece) { text += piece; req.onDelta?.(text); }
      if (chunk?.usage) usage = chunk.usage;
      if (typeof chunk?.model === "string") model = chunk.model;
    }
  }
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  if (!text) throw new ProviderError("bad_response", "The provider's stream ended without a reply.");
  return { message: { content: text }, fixture, model, usage: { tokensIn: num(usage?.prompt_tokens), tokensOut: num(usage?.completion_tokens) } };
}

export async function chat(req: ChatRequest): Promise<ChatResult> {
  const maxRetries = req.maxRetries ?? 2;
  // Streaming applies to plain replies; a provider that refuses the stream option is asked again without it.
  let stream = !!req.onDelta && !req.tools && !req.responseFormat;
  const timeoutMs = req.timeoutMs ?? 60_000;
  let lastError: ProviderError | null = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (req.signal?.aborted) throw new ProviderError("cancelled", "Cancelled.");
    const controller = new AbortController();
    const onAbort = () => controller.abort("cancelled");
    req.signal?.addEventListener("abort", onAbort, { once: true });
    const timer = setTimeout(() => controller.abort("timeout"), timeoutMs);
    try {
      let res: Response;
      try {
        res = await fetch(`${req.baseUrl}/chat/completions`, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${req.key}`, ...(req.headers ?? {}) },
          body: JSON.stringify({
            model: req.model,
            messages: req.messages,
            ...(req.tools ? { tools: req.tools } : {}),
            ...(req.toolChoice ? { tool_choice: req.toolChoice } : {}),
            ...(req.responseFormat ? { response_format: req.responseFormat } : {}),
            ...(req.maxTokens ? { max_tokens: req.maxTokens } : {}),
            ...(stream ? { stream: true, stream_options: { include_usage: true } } : {}),
            temperature: 0,
          }),
          signal: controller.signal,
        });
      } catch {
        if (req.signal?.aborted) throw new ProviderError("cancelled", "Cancelled.");
        if (controller.signal.reason === "timeout") throw new ProviderError("timeout", `The provider did not answer within ${Math.round(timeoutMs / 1000)} s.`);
        throw new ProviderError("network", "Could not reach the provider. Check the address and your connection.");
      }
      const fixture = res.headers.get("x-nexus-fixture") === "1";
      if (stream && res.ok && (res.headers.get("content-type") ?? "").includes("text/event-stream") && res.body) return await readStream(res, req, fixture);
      const text = await res.text();
      let body: unknown = null;
      try { body = text ? JSON.parse(text) : null; } catch { body = null; }
      const said = providerMessage(body, req.key);
      if (res.status === 401 || res.status === 403) throw new ProviderError("auth", `The provider rejected the key${said ? `: ${said}` : "."}`, res.status);
      if (res.status === 429) {
        const ra = Number(res.headers.get("retry-after"));
        throw new ProviderError("rate_limit", `The provider is rate limiting requests${said ? `: ${said}` : "."}`, 429, Number.isFinite(ra) ? ra * 1000 : null);
      }
      if (res.status >= 500) throw new ProviderError("http", `The provider had an error (${res.status}).`, res.status);
      if (stream && res.status === 400) { stream = false; attempt--; continue; }
      if (!res.ok) throw new ProviderError("http", `The provider refused the request (${res.status})${said ? `: ${said}` : "."}`, res.status);
      const message = (body as { choices?: Array<{ message?: ChatResult["message"] }> })?.choices?.[0]?.message;
      if (!message) throw new ProviderError("bad_response", "The provider returned a response Nexus could not read.");
      const u = (body as { usage?: { prompt_tokens?: unknown; completion_tokens?: unknown } })?.usage;
      const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
      return { message, fixture, model: String((body as { model?: unknown })?.model ?? req.model), usage: { tokensIn: num(u?.prompt_tokens), tokensOut: num(u?.completion_tokens) } };
    } catch (e) {
      const err = e instanceof ProviderError ? e : new ProviderError("network", "Could not reach the provider.");
      const retriable = err.kind === "rate_limit" || err.kind === "timeout" || (err.kind === "http" && (err.status ?? 0) >= 500) || err.kind === "network";
      if (!retriable || attempt === maxRetries) throw err;
      lastError = err;
      const wait = err.retryAfterMs !== null ? Math.min(err.retryAfterMs, 10_000) : 500 * 2 ** attempt;
      req.onRetry?.(`${err.kind === "rate_limit" ? "Rate limited" : "Provider problem"}; retrying in ${Math.round(wait / 100) / 10} s`);
      await sleep(wait, req.signal);
    } finally {
      clearTimeout(timer);
      req.signal?.removeEventListener("abort", onAbort);
    }
  }
  throw lastError ?? new ProviderError("network", "Could not reach the provider.");
}
