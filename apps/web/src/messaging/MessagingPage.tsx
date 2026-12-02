import { useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import type { AgentProfile, TelegramConnection, TelegramDelivery, TelegramPreferences } from "@nexus/schema";
import { api } from "../api";
import { ErrorNote } from "../components/ErrorNote";
import { Toggle } from "../components/Toggle";
import "./messaging.css";

const connectionKey = ["telegram-connection"] as const;
const labels = { connecting: "Connecting", ready: "Polling for private messages", paused: "Paused", "webhook-conflict": "Webhook already configured",
  "poller-conflict": "Another service is polling this bot", "token-refused": "Telegram refused the token", offline: "Telegram is unreachable", reconnect: "Reconnect this bot" };
const preferenceLabels: Array<[keyof TelegramPreferences, string]> = [["replies", "Replies"], ["reminders", "Personal reminders"], ["briefs", "Morning briefs"], ["progress", "Run progress"]];
export const telegramDeliveryLabel = { pending: "Pending", sending: "Sending", delivered: "Delivered", failed: "Failed", outcome_unknown: "Outcome unknown", cancelled: "Cancelled" };

export function useTelegramConnection(workspaceId: string, workspaceRoot: string, enabled = true) {
  const query = new URLSearchParams({ workspaceId, workspaceRoot }).toString();
  return useQuery({ queryKey: [...connectionKey, workspaceId, workspaceRoot], queryFn: () => api.get<{ connection: TelegramConnection | null; deliveries: TelegramDelivery[]; workspaceName: string }>(`/connections?${query}`),
    enabled, retry: false, refetchInterval: query => query.state.data?.connection?.pairingExpiresAt ? 2000 : false });
}

function Delivery({ item, endpoint }: { item: TelegramDelivery; endpoint: string }) {
  const client = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const retry = useMutation({ mutationFn: () => api.post(endpoint, { confirmUnknown: confirm }), onSuccess: async () => {
    setConfirm(false); await client.invalidateQueries({ queryKey: connectionKey });
  } });
  return <li><p>{item.kind === "briefs" ? "Morning brief" : item.kind === "reminders" ? "Personal reminder" : item.kind === "confirmation" ? "Reminder confirmation" : item.kind === "progress" ? "Run progress" : "Reply"} · {telegramDeliveryLabel[item.status]}</p>
    <div className="row">{item.conversationId ? <Link to={`/c/${item.conversationId}`}>Open run</Link> : null}
      {item.jobId ? <Link to={`/scheduled-jobs?job=${item.jobId}`}>Open job</Link> : null}
      {item.status === "failed" || item.status === "outcome_unknown" ? <button type="button" className="btn btn-sm" disabled={retry.isPending} onClick={() => {
        if (item.status === "outcome_unknown" && !confirm) setConfirm(true); else retry.mutate();
      }}>{confirm ? "Send again" : "Retry delivery"}</button> : null}
    </div>
    {confirm ? <p>Telegram might have received this message already.</p> : null}
    {retry.error ? <ErrorNote error={retry.error} /> : null}
  </li>;
}

function TokenForm({ onToken, agentOptions, reconnect = false }: { onToken: (token: string, agentId: string) => Promise<void>; agentOptions?: AgentProfile[]; reconnect?: boolean }) {
  const token = useRef<HTMLInputElement>(null);
  const agent = useRef<HTMLSelectElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>();
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const value = token.current?.value;
    if (!value || pending) return;
    token.current!.value = "";
    setPending(true); setError(undefined);
    try { await onToken(value, agent.current?.value ?? ""); }
    catch (error) { setError(error); }
    finally { setPending(false); }
  };
  return <form className="messaging-form" onSubmit={submit} aria-label={reconnect ? "Reconnect Telegram bot" : "Connect Telegram bot"}>
    {agentOptions ? <label>Workspace agent<select className="input" ref={agent} required><option value="">Choose an agent</option>
      {agentOptions.map(agent => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
    </select></label> : null}
    <label>Bot token<input className="input" ref={token} type="password" autoComplete="off" spellCheck={false} required /></label>
    <button className="btn btn-primary" type="submit" disabled={pending}>{pending ? "Checking bot…" : reconnect ? "Reconnect bot" : "Connect bot"}</button>
    {error ? <ErrorNote error={error} /> : null}
  </form>;
}

export function MessagingPage({ workspaceId, workspaceRoot }: { workspaceId: string; workspaceRoot: string }) {
  const client = useQueryClient();
  const query = new URLSearchParams({ workspaceId, workspaceRoot }).toString();
  const view = useTelegramConnection(workspaceId, workspaceRoot);
  const roster = useQuery({ queryKey: ["agent-roster", workspaceId, workspaceRoot], queryFn: () => api.get<{ agents: AgentProfile[] }>(`/agents?workspaceId=${encodeURIComponent(workspaceId)}`), retry: false });
  const agents = roster.data?.agents ?? [];
  const connection = view.data?.connection;
  const [link, setLink] = useState<{ url: string; expiresAt: string } | null>(null);
  const [disconnect, setDisconnect] = useState(false);
  const refresh = () => client.invalidateQueries({ queryKey: connectionKey });
  const base = `/connections/${connection?.id ?? ""}`;
  const action = useMutation({ mutationFn: (intent: { type: "pair" | "confirm" | "pause" | "resume" | "disconnect" | "preferences"; preferences?: TelegramPreferences }) => {
    if (intent.type === "pair") return api.post<{ url: string; expiresAt: string }>(`${base}/pair?${query}`).then(result => { setLink(result); });
    if (intent.type === "confirm") return api.post(`${base}/confirm?${query}`, { generation: connection?.candidate?.generation }).then(() => { setLink(null); });
    if (intent.type === "disconnect") return api.del(`${base}?${query}`).then(() => { setLink(null); setDisconnect(false); });
    return api.patch(`${base}?${query}`, intent.type === "preferences" ? { preferences: intent.preferences } : { paused: intent.type === "pause" });
  }, onSuccess: refresh });
  const connect = async (token: string, agentId: string) => { await api.post(`/connections?${query}`, { token, agentId }); await refresh(); };
  const reconnect = async (token: string) => { await api.post(`${base}/reconnect?${query}`, { token }); await refresh(); };
  const ready = connection?.status === "ready" || connection?.status === "connecting";
  return <section className="page messaging-page" aria-labelledby="messaging-heading">
    <header className="page-head"><div><h1 id="messaging-heading">Messaging</h1><p className="sub">Connect one Telegram bot to one private chat in this workspace.</p></div></header>
    <section className="messaging-panel" aria-label="Telegram">
      <h2>Telegram</h2>
      {view.isPending ? <p role="status">Checking connection…</p> : null}
      {view.error || roster.error ? <ErrorNote error={view.error ?? roster.error} /> : null}
      {view.data && !connection ? <>
        <p>Create a bot with <a href="https://t.me/BotFather" target="_blank" rel="noreferrer">BotFather</a> and enter its token here.</p>
        {agents.length ? <TokenForm onToken={connect} agentOptions={agents} /> : <p>Set up a workspace agent first. <Link to="/agents">Open Agents</Link></p>}
      </> : null}
      {connection ? <>
        <dl className="messaging-meta"><dt>Bot</dt><dd>@{connection.username}</dd><dt>Workspace</dt><dd>{view.data?.workspaceName}</dd>
          <dt>Agent</dt><dd>{agents.find(agent => agent.id === connection.agentId)?.name ?? "Unavailable"}</dd><dt>Gateway</dt><dd role="status">{labels[connection.status]}</dd>
          <dt>Token storage</dt><dd>{connection.credential === "os-protected" ? "OS-protected" : connection.credential === "session" ? "This service session" : "Token needed"}</dd>
          <dt>Private destination</dt><dd>{connection.peer ? `${connection.peer.name} · ${connection.peer.chatId}` : "Awaiting pairing"}</dd>
          {connection.lastContact ? <><dt>Last contact</dt><dd>{new Date(connection.lastContact).toLocaleString("en-GB")}</dd></> : null}</dl>
        {connection.status === "webhook-conflict" ? <p className="notice">The bot already has a webhook. Resolve it on the service that owns it before retrying.</p> : null}
        {connection.status === "poller-conflict" ? <p className="notice">Pause the other Telegram gateway before retrying this bot.</p> : null}
        {connection.credential === "session" ? <p className="notice">Reconnect after Nexus restarts. This computer did not provide OS-protected storage.</p> : null}
        {connection.status === "reconnect" || connection.status === "token-refused" ? <TokenForm onToken={reconnect} reconnect /> : null}
        {!connection.peer && ready ? <div className="messaging-pairing">
          <button className="btn" type="button" disabled={action.isPending} onClick={() => action.mutate({ type: "pair" })}>Create pairing link</button>
          {link && connection.pairingExpiresAt ? <p><a href={link.url} target="_blank" rel="noreferrer">Open private chat in Telegram</a> and choose Start within five minutes.</p> : null}
          {connection.candidate ? <div className="notice"><strong>{connection.candidate.name}</strong><p>Private chat {connection.candidate.chatId}</p>
            <button className="btn btn-primary" type="button" disabled={action.isPending} onClick={() => action.mutate({ type: "confirm" })}>Confirm private chat</button></div> : null}
        </div> : null}
        {connection.peer ? <fieldset className="messaging-preferences"><legend>Telegram delivery preferences</legend>{preferenceLabels.map(([field, label]) => <div key={field} className="row">
          <span>{label}</span><Toggle label={label} checked={connection.preferences[field]} disabled={action.isPending} onChange={enabled => action.mutate({ type: "preferences", preferences: { ...connection.preferences, [field]: enabled } })} /></div>)}</fieldset> : null}
        <div className="row messaging-actions">
          <button type="button" className="btn" disabled={action.isPending} onClick={() => action.mutate({ type: ready || connection.status === "offline" ? "pause" : "resume" })}>
            {ready || connection.status === "offline" ? "Pause connection" : "Retry connection"}</button>
          {disconnect ? <><button type="button" className="btn btn-danger" disabled={action.isPending} onClick={() => action.mutate({ type: "disconnect" })}>Disconnect bot</button>
            <button type="button" className="btn" onClick={() => setDisconnect(false)}>Keep connection</button></>
            : <button type="button" className="btn" onClick={() => setDisconnect(true)}>Disconnect…</button>}
        </div>
        {action.error ? <ErrorNote error={action.error} /> : null}
        {view.data?.deliveries.length ? <section className="messaging-deliveries" aria-label="Telegram deliveries"><h3>Delivery history</h3><ul>
          {view.data.deliveries.map(item => <Delivery key={item.id} item={item} endpoint={`${base}/deliveries/${item.id}/retry?${query}`} />)}
        </ul></section> : null}
      </> : null}
    </section>
  </section>;
}
