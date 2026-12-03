import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router";
import { ulid } from "ulid";
import { AGENT_SOURCES, addDays, localDateOf, MessagingPlatform, type AgentJob, type AgentJobView, type AgentProfile, type AgentSchedule, type ArtifactEntry, type JobHistoryEntry, type JobOccurrence, type WriteAgentJob } from "@nexus/schema";
import { SOURCE_LABEL } from "../agents/AgentDialogs";
import { ApiError, api } from "../api";
import { ErrorNote } from "../components/ErrorNote";
import { Icon } from "../components/Icon";
import { channelName, deliveryLabel, useMessagingConnection } from "../messaging/MessagingPage";
import "./jobs.css";

type LegacyJob = { agentId: string; name: string; schedule: AgentSchedule };
const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const outcome = { queued: "Queued", running: "Running", succeeded: "Completed", failed: "Failed", missed: "Missed", cancelled: "Cancelled", interrupted: "Interrupted" };
const timeLabel = (instant: string, zone: string) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: zone }).format(new Date(instant));
const fields = (job: AgentJob, enabled: boolean): WriteAgentJob => ({ name: job.name, kind: job.kind, agentId: job.agentId, prompt: job.prompt,
  recurrence: job.recurrence, time: job.time, timeZone: job.timeZone, destination: job.destination, enabled, baseRevision: job.revision });

function JobEditor({ defaults, agents, endpoint, onClose, onSaved, destinations }: {
  defaults: WriteAgentJob; agents: AgentProfile[]; endpoint: string; onClose: () => void; onSaved: () => Promise<unknown>; destinations: Record<MessagingPlatform, boolean>;
}) {
  const [pending, setPending] = useState(defaults);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { title.current?.focus(); }, []);
  const set = (patch: Partial<WriteAgentJob>) => { setPending(value => ({ ...value, ...patch })); preview.reset(); };
  const { recurrence, time, timeZone } = pending;
  const query = endpoint.slice(endpoint.indexOf("?"));
  const preview = useMutation({ mutationFn: () => api.post<{ upcoming: JobOccurrence[] }>(`/agent-jobs/preview${query}`, { recurrence, time, timeZone }) });
  const save = useMutation({ mutationFn: (enabled: boolean) => pending.baseRevision ? api.patch(endpoint, { ...pending, enabled }) : api.post(endpoint, { ...pending, enabled }), onSuccess: async () => { await onSaved(); onClose(); } });
  const seekPreview = (event: FormEvent) => { event.preventDefault(); preview.mutate(); };
  const agent = agents.find(item => item.id === pending.agentId);

  return <section className="job-editor" aria-label={pending.kind === "morning_brief" ? "Morning brief editor" : "Personal reminder editor"}>
    <h2 tabIndex={-1} ref={title}>{pending.baseRevision ? "Edit job" : pending.kind === "morning_brief" ? "Morning brief" : "Personal reminder"}</h2>
    <form onSubmit={seekPreview} className="job-form">
      <label>Name<input className="input" value={pending.name} required maxLength={100} onChange={event => set({ name: event.target.value })} /></label>
      {pending.kind === "morning_brief" ? <label>Workspace agent<select className="input" value={pending.agentId ?? ""} required onChange={event => set({ agentId: event.target.value || null })}>
        <option value="">Choose an agent</option>{agents.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label> : null}
      <label>{pending.kind === "reminder" ? "Reminder text" : "Additional instructions"}<textarea className="input textbox" required={pending.kind === "reminder"} maxLength={2400} value={pending.prompt} onChange={event => set({ prompt: event.target.value })} /></label>
      <div className="job-fields"><label>Repeats<select className="input" value={recurrence.type} onChange={event => {
        const type = event.target.value;
        set({ recurrence: type === "once" ? { type, date: addDays(localDateOf(new Date(), timeZone), 1) } : type === "weekly" ? { type, weekday: 1 } : { type: "daily" } });
      }}><option value="once">Once</option><option value="daily">Daily</option><option value="weekly">Weekly</option></select></label>
        {recurrence.type === "once" ? <label>Date<input className="input" type="date" required value={recurrence.date} onChange={event => set({ recurrence: { type: "once", date: event.target.value } })} /></label> : null}
        {recurrence.type === "weekly" ? <label>Day<select className="input" value={recurrence.weekday} onChange={event => set({ recurrence: { type: "weekly", weekday: Number(event.target.value) } })}>
          {weekdays.map((label, index) => <option key={label} value={index + 1}>{label}</option>)}
        </select></label> : null}
        <label>Local time<input className="input" type="time" required value={time} onChange={event => set({ time: event.target.value })} /></label>
        <label>Time zone<input className="input" required value={timeZone} onChange={event => set({ timeZone: event.target.value })} /></label>
      </div>
      <label>Destination<select className="input" value={pending.destination} onChange={event => set({ destination: MessagingPlatform.safeParse(event.target.value).data ?? "local" })}>
        <option value="local">Nexus</option>{MessagingPlatform.options.map(platform => <option key={platform} value={platform} disabled={!destinations[platform]}>Paired {channelName[platform]} chat</option>)}</select></label>
      <div className="row"><button type="submit" className="btn" disabled={preview.isPending || save.isPending}>Preview schedule</button><button className="btn" type="button" onClick={onClose}>Cancel</button></div>
    </form>
    {preview.data ? <section className="job-preview" aria-label="Schedule preview">
      <h3>Schedule preview</h3><p>{pending.destination === "local" ? "Nexus" : `Paired ${channelName[pending.destination]} chat`} · {timeZone}</p>
      {pending.destination !== "local" && pending.kind === "morning_brief" ? <p>{channelName[pending.destination]} receives a short summary. The full report stays in Nexus.</p> : null}
      {agent ? <p>{agent.name} can read {AGENT_SOURCES.filter(source => agent.scope[source]).map(source => SOURCE_LABEL[source].toLowerCase()).join(", ") || "no selected workspace sources"}.</p> : <p>This reminder uses the text above and works with AI off.</p>}
      {preview.data.upcoming.length ? <ul>{preview.data.upcoming.map(item => <li key={item.instant}>{timeLabel(item.instant, item.timeZone)}{item.adjustedTo ? ` · moved from ${item.time} when the clocks change` : ""}</li>)}</ul> : <p>No future occurrences.</p>}
      <div className="row"><button type="button" className="btn btn-primary" disabled={save.isPending || !preview.data.upcoming.length} onClick={() => save.mutate(true)}>Save and enable</button>
        <button type="button" className="btn" disabled={save.isPending} onClick={() => save.mutate(false)}>Save paused</button></div>
    </section> : null}
    {preview.error || save.error ? <ErrorNote error={preview.error ?? save.error} /> : null}
  </section>;
}

function History({ job, query }: { job: AgentJob; query: string }) {
  const [cursor, setCursor] = useState<string | null>(null);
  const history = useQuery({ queryKey: ["job-history", job.id, cursor], queryFn: () => api.get<{ entries: JobHistoryEntry[]; next: string | null }>(`/agent-jobs/${job.id}/runs?${query}${cursor ? `&before=${encodeURIComponent(cursor)}` : ""}`), refetchInterval: cursor ? false : 2000 });
  const artefacts = useQuery({ queryKey: ["artefacts", query, "job", job.id], queryFn: () => api.get<{ entries: ArtifactEntry[] }>(`/artifacts?${query}&jobId=${job.id}`), enabled: job.kind === "morning_brief", retry: false });
  const byRun = new Map(artefacts.data?.entries.map(entry => [entry.runId, entry.id]));
  return <div className="job-history">
    {history.isPending ? <p role="status">Loading history…</p> : null}
    {history.error ? <ErrorNote error={history.error} /> : null}
    {history.data && !history.data.entries.length ? <p className="muted">No runs yet.</p> : null}
    <ul>{history.data?.entries.map(entry => <li key={entry.id}>
      <strong>{outcome[entry.status]}</strong><span>{timeLabel(entry.intendedAt, job.timeZone)} · {entry.trigger === "manual" ? "Run now" : "Scheduled"}</span>
      {entry.detail ? <span>{entry.detail}</span> : null}
      {entry.conversationId ? <Link to={`/c/${entry.conversationId}`}>Open run</Link> : null}
      {byRun.has(entry.runId) ? <Link to={`/artefacts?id=${byRun.get(entry.runId)}`}>Open report</Link> : null}
    </li>)}</ul>
    {history.data?.next ? <button className="btn btn-sm" type="button" onClick={() => setCursor(history.data?.next ?? null)}>Older runs</button> : null}
    {cursor ? <button className="btn btn-sm" type="button" onClick={() => setCursor(null)}>Latest runs</button> : null}
  </div>;
}

export function ScheduledJobsPage({ workspaceId, workspaceRoot, timeZone }: { workspaceId: string; workspaceRoot: string; timeZone: string }) {
  const client = useQueryClient();
  const [params, setParams] = useSearchParams();
  const query = new URLSearchParams({ workspaceId, workspaceRoot }).toString();
  const key = ["agent-jobs", workspaceId, workspaceRoot] as const;
  const jobs = useQuery({ queryKey: key, queryFn: () => api.get<{ jobs: AgentJobView[]; legacy: LegacyJob[] }>(`/agent-jobs?${query}`), retry: false });
  const roster = useQuery({ queryKey: ["agent-roster", workspaceId, workspaceRoot], queryFn: () => api.get<{ agents: AgentProfile[] }>(`/agents?workspaceId=${encodeURIComponent(workspaceId)}`) });
  const telegram = useMessagingConnection("telegram", workspaceId, workspaceRoot);
  const discord = useMessagingConnection("discord", workspaceId, workspaceRoot);
  const channels = { telegram, discord };
  const agents = roster.data?.agents ?? [];
  const [editor, setEditor] = useState<{ defaults: WriteAgentJob; id?: string } | null>(null);
  const [history, setHistory] = useState<string | null>(params.get("job"));
  const [removing, setRemoving] = useState<string | null>(null);
  const manualRequests = useRef(new Map<string, string>());
  const refresh = () => client.invalidateQueries({ queryKey: key });
  const action = useMutation({ mutationFn: ({ item, action, requestId }: { item: AgentJobView; action: "run" | "toggle" | "remove"; requestId?: string }) => {
    const path = `/agent-jobs/${item.job.id}`;
    if (action === "run") return api.post(`${path}/run?${query}`, { requestId });
    if (action === "remove") return api.del(`${path}?${query}&revision=${item.job.revision}`);
    return api.patch(`${path}?${query}`, fields(item.job, !item.enabled));
  }, onSuccess: async (_, { item, action }) => { if (action === "run") manualRequests.current.delete(item.job.id); setRemoving(null); await refresh(); },
    onError: (error, { item, action }) => {
      if (action === "run" && error instanceof ApiError && error.status < 500) manualRequests.current.delete(item.job.id);
    },
  });
  const runNow = (item: AgentJobView) => {
    const requestId = manualRequests.current.get(item.job.id) ?? ulid();
    manualRequests.current.set(item.job.id, requestId);
    action.mutate({ item, action: "run", requestId });
  };
  const template = (kind: WriteAgentJob["kind"], agentId?: string): WriteAgentJob => ({ name: kind === "morning_brief" ? "Morning brief" : "Personal reminder",
    kind, agentId: kind === "morning_brief" ? agentId ?? agents[0]?.id ?? null : null, prompt: "", time: kind === "morning_brief" ? "08:00" : "15:00", timeZone,
    recurrence: kind === "morning_brief" ? { type: "daily" } : { type: "once", date: addDays(localDateOf(new Date(), timeZone), 1) },
    destination: "local", enabled: true, baseRevision: null,
  });
  const viaAgent = params.get("template") === "morning-brief" && agents.length ? agents.find(agent => agent.id === params.get("agent")) : undefined;
  const draft = editor ?? (viaAgent ? { defaults: template("morning_brief", viaAgent.id) } : null);
  const closeEditor = () => { setEditor(null); if (viaAgent) setParams({}, { replace: true }); };
  const deliveryEnabled = (platform: MessagingPlatform) => {
    const connection = channels[platform].data?.connection;
    return !!connection?.peer && connection.status === "ready" && connection.preferences[draft?.defaults.kind === "reminder" ? "reminders" : "briefs"];
  };

  return <section className="page jobs-page" aria-labelledby="jobs-heading">
    <header className="page-head"><div><h1 id="jobs-heading">Scheduled jobs</h1><p className="sub">Set reminders and briefs to run while this workspace is open.</p></div>
      <div className="row"><button className="btn btn-primary" type="button" disabled={!!draft} data-tip="A reminder at a time you choose. It works with AI off." onClick={() => setEditor({ defaults: template("reminder") })}><Icon name="plus" />Personal reminder</button>
        <button className="btn btn-primary" type="button" disabled={!!draft || !agents.length} data-tip={agents.length ? "A daily report from one of your agents" : "Make an agent first, in Agents"} onClick={() => setEditor({ defaults: template("morning_brief") })}><Icon name="plus" />Morning brief</button></div>
    </header>
    {draft ? <JobEditor key={draft.id ?? draft.defaults.kind} defaults={draft.defaults} agents={agents} endpoint={`/agent-jobs${draft.id ? `/${draft.id}` : ""}?${query}`} onClose={closeEditor} onSaved={refresh}
      destinations={{ telegram: deliveryEnabled("telegram"), discord: deliveryEnabled("discord") }} /> : null}
    {jobs.isPending ? <p role="status">Loading jobs…</p> : null}
    {jobs.error || action.error ? <ErrorNote error={jobs.error ?? action.error} /> : null}
    {jobs.data && !jobs.data.jobs.length && !jobs.data.legacy.length ? <p className="muted">No scheduled jobs yet.</p> : null}
    <ul className="job-list" aria-label="Scheduled jobs">
      {jobs.data?.jobs.map(item => {
        const finished = item.job.recurrence.type === "once" && !item.enabled && item.last?.trigger === "scheduled";
        const destination = item.job.destination;
        const name = destination === "local" ? "Nexus" : channelName[destination];
        const delivery = destination === "local" ? undefined : channels[destination].data?.deliveries.find(entry => entry.jobId === item.job.id && (entry.kind === "briefs" || entry.kind === "reminders"));
        return <li key={item.job.id}>
        <div className="job-row"><div><h2>{item.job.name}</h2><p>{item.enabled ? "Enabled" : finished ? "One-off slot settled" : "Paused"} · {name} · {item.job.timeZone}</p>
          {delivery ? <p>{name} delivery · {deliveryLabel[delivery.status]}</p> : null}
          <p>{item.upcoming[0] ? `Next ${timeLabel(item.upcoming[0].instant, item.job.timeZone)}` : "No upcoming occurrence"}{item.last ? ` · ${outcome[item.last.status]}` : ""}</p></div>
          {/* Run now and Pause keep their words; Edit, History and Delete are icons named after the job. */}
          <div className="row job-actions"><button className="btn btn-sm" type="button" disabled={action.isPending} onClick={() => runNow(item)}>Run now</button>
            {finished ? null : <button className="btn btn-sm" type="button" disabled={action.isPending} onClick={() => action.mutate({ item, action: "toggle" })}>{item.enabled ? "Pause" : "Enable"}</button>}
            <button className="icon-btn" type="button" aria-label={`Edit ${item.job.name}`} onClick={() => setEditor({ defaults: fields(item.job, item.enabled), id: item.job.id })}><Icon name="edit" /></button>
            <button className="icon-btn" type="button" aria-label={`History of ${item.job.name}`} aria-expanded={history === item.job.id} onClick={() => setHistory(id => id === item.job.id ? null : item.job.id)}><Icon name="clock" /></button>
            <button className="icon-btn" type="button" aria-label={`Delete ${item.job.name}`} onClick={() => setRemoving(item.job.id)}><Icon name="trash" /></button></div>
        </div>
        {item.upcoming.length > 1 ? <details className="job-history"><summary>Upcoming occurrences</summary><ul>{item.upcoming.map(slot => <li key={slot.instant}>{timeLabel(slot.instant, slot.timeZone)}{slot.adjustedTo ? ` · moved from ${slot.time}` : ""}</li>)}</ul></details> : null}
        {history === item.job.id ? <History job={item.job} query={query} /> : null}
        {removing === item.job.id ? <div className="row job-confirm" role="group" aria-label={`Delete ${item.job.name}?`}><p>Delete this job?</p><button className="btn btn-sm btn-danger" type="button" onClick={() => action.mutate({ item, action: "remove" })}>Delete job</button><button type="button" className="btn btn-sm" onClick={() => setRemoving(null)}>Keep job</button></div> : null}
      </li>; })}
    </ul>
    {jobs.data?.legacy.length ? <section><h2>Agent check-ins</h2><ul className="job-list">{jobs.data.legacy.map(item => <li key={item.agentId} className="job-row">
      <div><h3>{item.name}</h3><p>{item.schedule.enabled ? "Enabled" : "Paused"} · every {item.schedule.intervalMinutes} minutes</p>
      <p>{item.schedule.nextAt ? `Next ${timeLabel(item.schedule.nextAt, timeZone)}` : "No upcoming check-in"}{item.schedule.last ? ` · ${item.schedule.last.status}` : ""}</p></div><Link to="/agents">Open Agents</Link>
    </li>)}</ul></section> : null}
  </section>;
}
