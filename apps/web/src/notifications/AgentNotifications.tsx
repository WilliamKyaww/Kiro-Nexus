import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Navigate, useSearchParams } from "react-router";
import type { AgentNotification, AgentNotificationPreferences, MessagingPlatform, TelegramDeliveryStatus, WorkspaceView } from "@nexus/schema";
import { api } from "../api";
import { ErrorNote } from "../components/ErrorNote";
import { Icon } from "../components/Icon";
import { channelName, deliveryLabel, useMessagingConnection } from "../messaging/MessagingPage";
import { when } from "./notifications";

const key = ["agent-notifications"] as const;
type View = { notifications: AgentNotification[]; preferences: AgentNotificationPreferences; workspaceId: string; unseen: number };
const status = { pending: "Desktop delivery pending", sending: "Sending to desktop", delivered: "Delivered to desktop", failed: "Desktop delivery failed",
  unavailable: "Desktop delivery unavailable", outcome_unknown: "Desktop outcome unknown", offline: "Desktop offline", quiet: "Quiet hours" };
const path = (id: string, workspaceId: string) => `/notifications/open?agent=${encodeURIComponent(id)}&ws=${encodeURIComponent(workspaceId)}`;
export const useAgentNotifications = () => useQuery({ queryKey: key, queryFn: () => api.get<View>("/agent-notifications"), retry: false });

function Preferences({ preferences }: { preferences: AgentNotificationPreferences }) {
  const client = useQueryClient();
  const [value, setValue] = useState(preferences);
  const save = useMutation({ mutationFn: () => api.put("/agent-notifications/settings", value), onSuccess: () => client.invalidateQueries({ queryKey: key }) });
  const submit = (event: FormEvent) => { event.preventDefault(); save.mutate(); };
  return <details className="agent-notification-settings"><summary>Agent notification settings</summary>
    <form onSubmit={submit}>
      <label className="row"><input type="checkbox" checked={value.desktop} onChange={event => setValue({ ...value, desktop: event.target.checked })} /> Desktop notifications</label>
      <label className="row"><input type="checkbox" checked={value.summaryOnly} onChange={event => setValue({ ...value, summaryOnly: event.target.checked })} /> Summaries and reminders on desktop</label>
      <div className="row"><label>Quiet from <input type="time" className="input input-sm" value={value.quietFrom ?? ""} onChange={event => setValue({ ...value, quietFrom: event.target.value || null })} /></label>
        <label>Quiet until <input type="time" className="input input-sm" value={value.quietTo ?? ""} onChange={event => setValue({ ...value, quietTo: event.target.value || null })} /></label></div>
      <button className="btn btn-sm" type="submit" disabled={save.isPending}>Save notification settings</button>
      {save.isSuccess ? <p role="status">Saved.</p> : null}
      {save.error ? <ErrorNote error={save.error} /> : null}
    </form>
  </details>;
}

function Receipt({ item, workspaceId, delivery }: { item: AgentNotification; workspaceId: string; delivery?: { platform: MessagingPlatform; status: TelegramDeliveryStatus } }) {
  const client = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const retry = useMutation({ mutationFn: () => api.post(`/deliveries/${item.id}/retry`, { confirmUnknown: confirm }),
    onSuccess: async () => { setConfirm(false); await client.invalidateQueries({ queryKey: key }); } });
  return <li className="delivery" data-testid="agent-notification">
    <div className="row notif-row"><Icon name="bell" className="row-icon" /><span className="row-main">
      <strong><Link to={path(item.id, workspaceId)}>{item.title}</Link>{!item.readAt ? <small> · New</small> : null}</strong>
      <small>{item.detail} · {when(item.createdAt)} · {status[item.delivery]}</small>
      {delivery ? <small>{channelName[delivery.platform]} · {deliveryLabel[delivery.status]}</small> : null}
    </span></div>
    {["failed", "unavailable", "outcome_unknown"].includes(item.delivery) ? <div className="row agent-notification-actions">
      {confirm ? <span>The desktop might have shown it already.</span> : null}
      <button className="btn btn-sm" type="button" disabled={retry.isPending} onClick={() => {
        if (item.delivery === "outcome_unknown" && !confirm) setConfirm(true); else retry.mutate();
      }}>{confirm ? "Send again" : "Retry delivery"}</button>
      {confirm ? <button className="btn btn-sm" type="button" onClick={() => setConfirm(false)}>Cancel</button> : null}
    </div> : null}
    {retry.error ? <ErrorNote error={retry.error} /> : null}
  </li>;
}

export function AgentNotifications() {
  const view = useAgentNotifications();
  const workspace = useQuery({ queryKey: ["workspace"], queryFn: () => api.get<WorkspaceView>("/workspace") });
  const ws = workspace.data?.workspace;
  const telegram = useMessagingConnection("telegram", ws?.workspaceId ?? "", ws?.root ?? "", !!ws);
  const discord = useMessagingConnection("discord", ws?.workspaceId ?? "", ws?.root ?? "", !!ws);
  if (view.error) return <section className="notif-group"><h2 className="group-h">Agent activity</h2><ErrorNote error={view.error} /></section>;
  if (!view.data) return null;
  const { notifications, preferences, workspaceId } = view.data;
  return <section className="notif-group" aria-label="Agent activity">
    <h2 className="group-h">Agent activity</h2>
    <Preferences key={JSON.stringify(preferences)} preferences={preferences} />
    {notifications.length ? <ul className="rows-boxed deliveries">{notifications.map(item => {
      const target = item.target;
      const delivery = (["telegram", "discord"] as const).flatMap(platform => {
        const match = ({ telegram, discord })[platform].data?.deliveries.find(candidate => target.type === "run" ? candidate.runId === target.runId
          : candidate.kind === "reminders" && candidate.jobId === target.jobId);
        return match ? [{ platform, status: match.status }] : [];
      })[0];
      return <Receipt key={item.id} item={item} workspaceId={workspaceId} delivery={delivery} />;
    })}</ul>
      : <p className="empty-state">No agent notifications yet.</p>}
  </section>;
}

export function OpenAgentNotification() {
  const [params] = useSearchParams();
  const id = params.get("agent") ?? "";
  const ws = params.get("ws");
  const client = useQueryClient();
  const workspace = useQuery({ queryKey: ["workspace"], queryFn: () => api.get<WorkspaceView>("/workspace") });
  const open = workspace.data?.workspace;
  const matches = !!open && (!ws || open.workspaceId === ws);
  const receipt = useMutation({ mutationFn: () => api.post<{ notification: AgentNotification }>(`/agent-notifications/${encodeURIComponent(id)}/read`),
    onSuccess: () => client.invalidateQueries({ queryKey: key }) });
  useEffect(() => { if (matches && id) receipt.mutate(); }, [matches, id, open?.root]); // the current root must be checked even after a copied workspace opens
  if (workspace.data && !matches) return <section className="page"><h1>Notification from another workspace</h1><Link to="/workspace">Open the original workspace</Link></section>;
  if (!id || receipt.error) return <section className="page"><h1>Notification unavailable</h1>{receipt.error ? <ErrorNote error={receipt.error} /> : null}<Link to="/notifications">All notifications</Link></section>;
  if (!receipt.data) return <p role="status">Opening notification…</p>;
  const target = receipt.data.notification.target;
  return <Navigate replace to={target.type === "run" ? `/c/${target.conversationId}${target.approvalId ? `?approval=${target.approvalId}` : ""}` : `/scheduled-jobs?job=${target.jobId}`} />;
}
