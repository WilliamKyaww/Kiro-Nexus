import { useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router";
import { MessagingPlatform, type AgentProfile, type TelegramConnection, type TelegramDelivery, type TelegramPreferences } from "@nexus/schema";
import { AgentAvatar } from "../agents/AgentAvatar";
import { api } from "../api";
import { PlatformMark } from "../components/PlatformMark";
import { ConfirmDelete } from "../components/ConfirmDelete";
import { ErrorNote } from "../components/ErrorNote";
import { Icon } from "../components/Icon";
import { Toggle } from "../components/Toggle";
import "./messaging.css";
import { notify } from "../shell/actionCards";

const connectionKey = ["messaging-connection"] as const;
export const channelName = { telegram: "Telegram", discord: "Discord" } satisfies Record<MessagingPlatform, string>;
const labels = { connecting: "Connecting", ready: "Ready for private messages", paused: "Paused", "webhook-conflict": "Webhook already configured",
  "poller-conflict": "Another service is polling this bot", "token-refused": "Bot token refused", offline: "Gateway unreachable", reconnect: "Reconnect this bot" };
const preferenceLabels: Array<[keyof TelegramPreferences, string]> = [["replies", "Replies"], ["reminders", "Personal reminders"], ["briefs", "Morning briefs"], ["progress", "Run progress"]];
export const deliveryLabel = { pending: "Pending", sending: "Sending", delivered: "Delivered", failed: "Failed", outcome_unknown: "Outcome unknown", cancelled: "Cancelled" };

export function useMessagingConnection(platform: MessagingPlatform, workspaceId: string, workspaceRoot: string, enabled = true) {
  const query = new URLSearchParams({ workspaceId, workspaceRoot, platform }).toString();
  return useQuery({ queryKey: [...connectionKey, platform, workspaceId, workspaceRoot], queryFn: () => api.get<{ connection: TelegramConnection | null; deliveries: TelegramDelivery[]; workspaceName: string }>(`/connections?${query}`),
    enabled, retry: false, refetchInterval: query => query.state.data?.connection?.pairingExpiresAt ? 2000 : false });
}

function Delivery({ item, endpoint, label }: { item: TelegramDelivery; endpoint: string; label: string }) {
  const client = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const retry = useMutation({ mutationFn: () => api.post(endpoint, { confirmUnknown: confirm }), onSuccess: async () => {
    setConfirm(false); await client.invalidateQueries({ queryKey: connectionKey });
  } });
  return <li><p>{item.kind === "briefs" ? "Morning brief" : item.kind === "reminders" ? "Personal reminder" : item.kind === "confirmation" ? "Reminder confirmation" : item.kind === "progress" ? "Run progress" : "Reply"} · {deliveryLabel[item.status]}</p>
    <div className="row">{item.conversationId ? <Link to={`/c/${item.conversationId}`}>Open run</Link> : null}
      {item.jobId ? <Link to={`/scheduled-jobs?job=${item.jobId}`}>Open job</Link> : null}
      {item.status === "failed" || item.status === "outcome_unknown" ? <button type="button" className="btn btn-sm" disabled={retry.isPending} onClick={() => {
        if (item.status === "outcome_unknown" && !confirm) setConfirm(true); else retry.mutate();
      }}>{confirm ? "Send again" : "Retry delivery"}</button> : null}
    </div>
    {confirm ? <p>{label} might have received this message already.</p> : null}
    {retry.error ? <ErrorNote error={retry.error} /> : null}
  </li>;
}

/** Copies `text`; the icon turns to a tick for a moment, and the name says so. */
function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return <button type="button" className="icon-btn icon-btn-line" aria-label={copied ? "Copied" : label} onClick={() => {
    void navigator.clipboard.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); });
  }}><Icon name={copied ? "check" : "copy"} /></button>;
}

function TokenForm({ onToken, agentOptions, label, reconnect = false }: { onToken: (token: string, agentId: string) => Promise<void>; agentOptions?: AgentProfile[]; label: string; reconnect?: boolean }) {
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
  return <form className="messaging-form" onSubmit={submit} aria-label={`${reconnect ? "Reconnect" : "Connect"} ${label} bot`}>
    {agentOptions ? <label>Workspace agent<select className="input" ref={agent} required><option value="">Choose an agent</option>
      {agentOptions.map(agent => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
    </select></label> : null}
    <label>Bot token<input className="input" ref={token} type="password" autoComplete="off" spellCheck={false} required /></label>
    <button className="btn btn-primary" type="submit" disabled={pending}>{pending ? "Checking bot" : reconnect ? "Reconnect bot" : "Connect bot"}</button>
    {error ? <ErrorNote error={error} /> : null}
  </form>;
}

export function MessagingPage({ workspaceId, workspaceRoot }: { workspaceId: string; workspaceRoot: string }) {
  const [params, setParams] = useSearchParams();
  const platform = params.get("platform") === "discord" ? "discord" : "telegram";
  return <section className="page messaging-page" aria-labelledby="messaging-heading">
    <header className="page-head"><div><h1 id="messaging-heading">Messaging</h1><p className="sub">Connect a bot to a private chat in this workspace.</p></div></header>
    <div className="seg messaging-platforms" role="group" aria-label="Messaging platform">
      {MessagingPlatform.options.map(value => <button key={value} type="button" aria-pressed={value === platform} onClick={() => setParams(value === "telegram" ? {} : { platform: value })}><PlatformMark platform={value} />{channelName[value]}</button>)}
    </div>
    <MessagingPanel key={platform} workspaceId={workspaceId} workspaceRoot={workspaceRoot} platform={platform} />
  </section>;
}

function MessagingPanel({ workspaceId, workspaceRoot, platform }: { workspaceId: string; workspaceRoot: string; platform: MessagingPlatform }) {
  const client = useQueryClient();
  const label = channelName[platform];
  const query = new URLSearchParams({ workspaceId, workspaceRoot, platform }).toString();
  const view = useMessagingConnection(platform, workspaceId, workspaceRoot);
  const roster = useQuery({ queryKey: ["agent-roster", workspaceId, workspaceRoot], queryFn: () => api.get<{ agents: AgentProfile[] }>(`/agents?workspaceId=${encodeURIComponent(workspaceId)}`), retry: false });
  const agents = roster.data?.agents ?? [];
  const connection = view.data?.connection;
  const [link, setLink] = useState<{ url?: string; command?: string; expiresAt: string } | null>(null);
  const [disconnect, setDisconnect] = useState(false);
  const refresh = () => client.invalidateQueries({ queryKey: connectionKey });
  const base = `/connections/${connection?.id ?? ""}`;
  const action = useMutation({ mutationFn: (intent: { type: "pair" | "confirm" | "pause" | "resume" | "disconnect" | "preferences"; preferences?: TelegramPreferences }) => {
    if (intent.type === "pair") return api.post<NonNullable<typeof link>>(`${base}/pair?${query}`).then(result => { setLink(result); });
    if (intent.type === "confirm") return api.post(`${base}/confirm?${query}`, { generation: connection?.candidate?.generation }).then(() => { setLink(null); });
    if (intent.type === "disconnect") return api.del(`${base}?${query}`).then(() => { setLink(null); setDisconnect(false); });
    return api.patch(`${base}?${query}`, intent.type === "preferences" ? { preferences: intent.preferences } : { paused: intent.type === "pause" });
  }, onSuccess: async (_, intent) => {
    await refresh();
    // A corner card says what changed (DEC-131).
    const said = { confirm: "Connected the chat", pause: "Paused messaging", resume: "Resumed messaging",
      disconnect: "Disconnected", preferences: "Saved the message settings", pair: "" }[intent.type];
    if (said) notify(said);
  } });
  const connect = async (token: string, agentId: string) => { await api.post(`/connections?${query}`, { token, agentId }); await refresh(); };
  const reconnect = async (token: string) => { await api.post(`${base}/reconnect?${query}`, { token }); await refresh(); };
  const ready = connection?.status === "ready" || connection?.status === "connecting";
  const replying = agents.find(agent => agent.id === connection?.agentId);
  return <section className="messaging-panel" aria-label={label}>
      <div className="messaging-panel-head"><PlatformMark platform={platform} size={36} />
        <div><h2>{label}</h2><p className="sub">{platform === "discord" ? "Message a workspace agent in a direct message on Discord, and get its replies, reminders and morning briefs there."
          : "Message a workspace agent in a private Telegram chat, and get its replies, reminders and morning briefs there."}</p></div></div>
      {view.isPending ? <p role="status">Checking connection…</p> : null}
      {view.error || roster.error ? <ErrorNote error={view.error ?? roster.error} /> : null}
      {view.data && !connection ? <>
        {platform === "discord" ? <p>Create an app in the <a href="https://discord.com/developers/applications" target="_blank" rel="noreferrer">Discord Developer Portal</a> and enter its bot token here.</p>
          : <p>Create a bot with <a href="https://t.me/BotFather" target="_blank" rel="noreferrer">BotFather</a> and enter its token here.</p>}
        {agents.length ? <TokenForm onToken={connect} agentOptions={agents} label={label} /> : <p>Set up a workspace agent first. <Link to="/agents">Open Agents</Link></p>}
      </> : null}
      {connection ? <>
        <dl className="messaging-meta"><dt>Bot</dt><dd>@{connection.username}</dd><dt>Workspace</dt><dd>{view.data?.workspaceName}</dd>
          <dt>Agent</dt><dd>{replying ? <span className="messaging-agent"><AgentAvatar agent={replying} size={22} />{replying.name}</span> : "Unavailable"}</dd><dt>Gateway</dt><dd role="status">{labels[connection.status]}</dd>
          <dt>Token storage</dt><dd>{connection.credential === "os-protected" ? "OS-protected" : connection.credential === "session" ? "This service session" : "Token needed"}</dd>
          <dt>Private destination</dt><dd>{connection.peer ? `${connection.peer.name} · ${connection.peer.chatId}` : "Awaiting pairing"}</dd>
          {connection.lastContact ? <><dt>Last contact</dt><dd>{new Date(connection.lastContact).toLocaleString("en-GB")}</dd></> : null}</dl>
        {connection.status === "webhook-conflict" ? <p className="notice">The bot already has a webhook. Resolve it on the service that owns it before retrying.</p> : null}
        {connection.status === "poller-conflict" ? <p className="notice">Pause the other Telegram gateway before retrying this bot.</p> : null}
        {connection.credential === "session" ? <p className="notice">Reconnect after Nexus restarts. This computer did not provide OS-protected storage.</p> : null}
        {connection.status === "reconnect" || connection.status === "token-refused" ? <TokenForm onToken={reconnect} label={label} reconnect /> : null}
        {!connection.peer && ready ? <div className="messaging-pairing">
          {connection.installUrl ? <p><a href={connection.installUrl} target="_blank" rel="noreferrer">Install in a private Discord server</a> so you can open a DM with the bot.</p> : null}
          <button className="btn" type="button" disabled={action.isPending} onClick={() => action.mutate({ type: "pair" })}>{platform === "discord" ? "Get pairing command" : "Get pairing link"}</button>
          {link?.url && connection.pairingExpiresAt ? <p><a href={link.url} target="_blank" rel="noreferrer">Open private chat in Telegram</a> and choose Start within five minutes.</p> : null}
          {link?.command && connection.pairingExpiresAt ? <div className="messaging-command"><p>Send this command to the bot in a one-to-one DM within five minutes.</p>
            <div className="row"><input className="input" aria-label="Discord pairing command" value={link.command} readOnly onFocus={event => event.target.select()} />
              <CopyButton text={link.command} label="Copy the pairing command" /></div></div> : null}
          {connection.candidate ? <div className="messaging-candidate"><strong>{connection.candidate.name}</strong><p>Private chat {connection.candidate.chatId}</p>
            <button className="btn btn-primary" type="button" disabled={action.isPending} onClick={() => action.mutate({ type: "confirm" })}>Confirm private chat</button></div> : null}
        </div> : null}
        {connection.peer ? <fieldset className="messaging-preferences"><legend>{label} delivery preferences</legend>{preferenceLabels.map(([field, label]) => <div key={field} className="row">
          <span>{label}</span><Toggle label={label} checked={connection.preferences[field]} disabled={action.isPending} onChange={enabled => action.mutate({ type: "preferences", preferences: { ...connection.preferences, [field]: enabled } })} /></div>)}</fieldset> : null}
        <div className="row messaging-actions">
          <button type="button" className="btn" disabled={action.isPending} onClick={() => action.mutate({ type: ready || connection.status === "offline" ? "pause" : "resume" })}>
            {ready || connection.status === "offline" ? "Pause connection" : "Retry connection"}</button>
          <button type="button" className="btn btn-delete" onClick={() => { action.reset(); setDisconnect(true); }}><Icon name="trash" />Disconnect</button>
        </div>
        <ConfirmDelete open={disconnect} title={`Disconnect the ${label} bot?`} action="Disconnect bot" busy={action.isPending}
          error={action.variables?.type === "disconnect" ? action.error : null} onConfirm={() => action.mutate({ type: "disconnect" })} onClose={() => setDisconnect(false)}>
          <p>Nexus deletes the bot's token and its private chat, and stops sending to {label}. To use it again, connect it again.</p>
        </ConfirmDelete>
        {action.error && action.variables?.type !== "disconnect" ? <ErrorNote error={action.error} /> : null}
        {view.data?.deliveries.length ? <section className="messaging-deliveries" aria-label={`${label} deliveries`}><h3>Delivery history</h3><ul>
          {view.data.deliveries.map(item => <Delivery key={item.id} item={item} endpoint={`${base}/deliveries/${item.id}/retry?${query}`} label={label} />)}
        </ul></section> : null}
      </> : null}
  </section>;
}
