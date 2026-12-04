import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router";
import { ulid } from "ulid";
import { AGENT_SOURCES, addDays, localDateOf, MessagingPlatform, TIMETABLE_CATEGORIES, type AgentJob, type AgentJobView, type AgentProfile, type AgentSchedule, type ArtifactEntry, type JobHistoryEntry, type JobOccurrence, type TimetableCategory, type WriteAgentJob } from "@nexus/schema";
import { SOURCE_LABEL, errorMessage } from "../agents/AgentDialogs";
import { addExampleJobs } from "../agents/examples";
import { ApiError, api } from "../api";
import { ConfirmDelete } from "../components/ConfirmDelete";
import { ErrorNote } from "../components/ErrorNote";
import { Icon } from "../components/Icon";
import { Modal } from "../components/Modal";
import { channelName, deliveryLabel, useMessagingConnection } from "../messaging/MessagingPage";
import "./jobs.css";
import { notify } from "../shell/actionCards";

type LegacyJob = { agentId: string; name: string; schedule: AgentSchedule };
const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const outcome = { queued: "Queued", running: "Running", succeeded: "Completed", failed: "Failed", missed: "Missed", cancelled: "Cancelled", interrupted: "Interrupted" };
const timeLabel = (instant: string, zone: string) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: zone }).format(new Date(instant));
const fields = (job: AgentJob, enabled: boolean): WriteAgentJob => ({ name: job.name, kind: job.kind, agentId: job.agentId, prompt: job.prompt,
  recurrence: job.recurrence, time: job.time, timeZone: job.timeZone, destination: job.destination, ...(job.category ? { category: job.category } : {}), enabled, baseRevision: job.revision });

/** The Timetable's categories, offered for a schedule as well (Will, 3 December, DEC-121). */
export const CATEGORY_LABEL: Record<TimetableCategory, string> = {
  classes: "Classes", extracurricular: "Extracurricular", social: "Social", wellbeing: "Wellbeing", life_admin: "Life admin", work: "Work", other: "Other",
};
const KIND_NAME = { reminder: "Personal reminder", morning_brief: "Morning brief" } as const;
type Editor = { defaults: WriteAgentJob; id?: string };
/** A type's first timing: a reminder once, tomorrow at 15:00; a brief daily at 08:00. */
const timingFor = (kind: WriteAgentJob["kind"], timeZone: string): Pick<WriteAgentJob, "time" | "recurrence"> => kind === "morning_brief"
  ? { time: "08:00", recurrence: { type: "daily" } }
  : { time: "15:00", recurrence: { type: "once", date: addDays(localDateOf(new Date(), timeZone), 1) } };

/**
 * Adding or editing a schedule in a popup, as an event or a class is (Will, 3 December): its name
 * with an optional category, its type, what it says, when it runs and where it goes. The next
 * runs show as the timing changes; Add schedule (Save when editing) saves it, enabled or paused.
 */
function ScheduleDialog({ editor, agents, endpoint, onClose, onSaved, destinations }: {
  editor: Editor | null; agents: AgentProfile[]; endpoint: string; onClose: () => void; onSaved: () => Promise<unknown>; destinations: Record<MessagingPlatform, boolean>;
}) {
  // The fields start again from the defaults each time the popup opens.
  const [state, setState] = useState<{ source: Editor | null; pending: WriteAgentJob | null }>({ source: editor, pending: editor?.defaults ?? null });
  if (state.source !== editor) setState({ source: editor, pending: editor?.defaults ?? null });
  const pending = state.source === editor ? state.pending : editor?.defaults ?? null;
  const set = (patch: Partial<WriteAgentJob>) => setState(value => ({ ...value, pending: value.pending ? { ...value.pending, ...patch } : null }));
  const query = endpoint.slice(endpoint.indexOf("?"));
  const timing = pending ? { recurrence: pending.recurrence, time: pending.time, timeZone: pending.timeZone } : null;
  const preview = useQuery({ queryKey: ["job-preview", query, timing], enabled: !!timing && /^\d\d:\d\d$/.test(timing.time) && !!timing.timeZone.trim(), retry: false,
    queryFn: () => api.post<{ upcoming: JobOccurrence[] }>(`/agent-jobs/preview${query}`, timing) });
  const save = useMutation({ mutationFn: (job: WriteAgentJob) => job.baseRevision ? api.patch(endpoint, job) : api.post(endpoint, job),
    onSuccess: async (_, job) => { await onSaved(); onClose(); notify(job.baseRevision ? `Saved the job “${job.name}”` : `Added the job “${job.name}”`); } });
  const editing = !!editor?.id;
  const agent = pending ? agents.find(item => item.id === pending.agentId) : undefined;
  const noFuture = !!pending?.enabled && preview.data?.upcoming.length === 0;
  const submit = (event: FormEvent) => { event.preventDefault(); if (pending && !save.isPending && !noFuture) save.mutate(pending); };
  const close = () => { save.reset(); onClose(); };
  const kindTo = (kind: WriteAgentJob["kind"]) => {
    if (!pending || pending.kind === kind) return;
    // The name and the timing follow the type until they are changed.
    const untouched = JSON.stringify({ time: pending.time, recurrence: pending.recurrence }) === JSON.stringify(timingFor(pending.kind, pending.timeZone));
    set({ kind, agentId: kind === "morning_brief" ? pending.agentId ?? agents[0]?.id ?? null : null,
      ...(pending.name === KIND_NAME[pending.kind] ? { name: KIND_NAME[kind] } : {}), ...(untouched ? timingFor(kind, pending.timeZone) : {}) });
  };
  return <Modal open={!!editor} onClose={close} title={editing ? "Edit schedule" : "Add schedule"} wide className="schedule-dialog" footer={<>
    <button type="button" className="btn" onClick={close}>Cancel</button>
    <button type="submit" form="schedule-form" className="btn btn-primary" disabled={save.isPending || noFuture}>
      {editing ? (save.isPending ? "Saving" : "Save") : <><Icon name="plus" />{save.isPending ? "Adding" : "Add schedule"}</>}</button>
  </>}>
    {pending ? <form id="schedule-form" className="form-stack" onSubmit={submit} aria-label={editing ? "Edit schedule" : "Add schedule"}>
      <div className="schedule-name-row">
        <label>Name<input className="input" value={pending.name} required maxLength={100} autoFocus onChange={event => set({ name: event.target.value })} /></label>
        <label><span>Category <span className="muted">(optional)</span></span><select className="input" value={pending.category ?? ""} onChange={event => set({ category: (event.target.value || undefined) as TimetableCategory | undefined })}>
          <option value="">None</option>{TIMETABLE_CATEGORIES.map(category => <option key={category} value={category}>{CATEGORY_LABEL[category]}</option>)}
        </select></label>
      </div>
      <div className="field"><span className="field-label" id="schedule-type">Type</span>
        <div className="seg schedule-type" role="radiogroup" aria-labelledby="schedule-type">
          <input type="radio" id="schedule-kind-reminder" name="schedule-kind" checked={pending.kind === "reminder"} onChange={() => kindTo("reminder")} />
          <label htmlFor="schedule-kind-reminder"><Icon name="bell" />Reminder</label>
          <input type="radio" id="schedule-kind-brief" name="schedule-kind" checked={pending.kind === "morning_brief"} disabled={!agents.length && pending.kind !== "morning_brief"} onChange={() => kindTo("morning_brief")} />
          <label htmlFor="schedule-kind-brief" data-tip={agents.length ? "A daily report from one of your agents" : "Add an agent first, in Agents"}><Icon name="sparkle" />Morning brief</label>
        </div>
        <span className="muted schedule-type-hint">{pending.kind === "reminder" ? "A reminder at a time you choose. It works with AI off." : "A report from one of your agents."}</span>
      </div>
      {pending.kind === "morning_brief" ? <label>Workspace agent<select className="input" value={pending.agentId ?? ""} required onChange={event => set({ agentId: event.target.value || null })}>
        <option value="">Choose an agent</option>{agents.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label> : null}
      <label>{pending.kind === "reminder" ? "Reminder text" : "Additional instructions"}<textarea className="input textbox" required={pending.kind === "reminder"} maxLength={2400} value={pending.prompt} onChange={event => set({ prompt: event.target.value })} /></label>
      <div className="job-fields"><label>Repeats<select className="input" value={pending.recurrence.type} onChange={event => {
        const type = event.target.value;
        set({ recurrence: type === "once" ? { type, date: addDays(localDateOf(new Date(), pending.timeZone), 1) } : type === "weekly" ? { type, weekday: 1 } : { type: "daily" } });
      }}><option value="once">Once</option><option value="daily">Daily</option><option value="weekly">Weekly</option></select></label>
        {pending.recurrence.type === "once" ? <label>Date<input className="input" type="date" required value={pending.recurrence.date} onChange={event => set({ recurrence: { type: "once", date: event.target.value } })} /></label> : null}
        {pending.recurrence.type === "weekly" ? <label>Day<select className="input" value={pending.recurrence.weekday} onChange={event => set({ recurrence: { type: "weekly", weekday: Number(event.target.value) } })}>
          {weekdays.map((label, index) => <option key={label} value={index + 1}>{label}</option>)}
        </select></label> : null}
        <label>Local time<input className="input" type="time" required value={pending.time} onChange={event => set({ time: event.target.value })} /></label>
        <label>Time zone<input className="input" required value={pending.timeZone} onChange={event => set({ timeZone: event.target.value })} /></label>
      </div>
      <div className="schedule-name-row">
        <label>Destination<select className="input" value={pending.destination} onChange={event => set({ destination: MessagingPlatform.safeParse(event.target.value).data ?? "local" })}>
          <option value="local">Nexus</option>{MessagingPlatform.options.map(platform => <option key={platform} value={platform} disabled={!destinations[platform]}>Paired {channelName[platform]} chat</option>)}</select></label>
        <label className="schedule-enabled"><input type="checkbox" checked={pending.enabled} onChange={event => set({ enabled: event.target.checked })} />Enabled</label>
      </div>
      <section className="job-preview" aria-label="Schedule preview">
        <h3>Next runs</h3><p>{pending.destination === "local" ? "Nexus" : `Paired ${channelName[pending.destination]} chat`} · {pending.timeZone}</p>
        {pending.destination !== "local" && pending.kind === "morning_brief" ? <p>{channelName[pending.destination]} receives a short summary. The full report stays in Nexus.</p> : null}
        {pending.kind === "morning_brief" && agent ? <p>{agent.name} can read {AGENT_SOURCES.filter(source => agent.scope[source]).map(source => SOURCE_LABEL[source].toLowerCase()).join(", ") || "no selected workspace sources"}.</p> : null}
        {preview.isPending && preview.fetchStatus !== "idle" ? <p role="status">Working out the next runs…</p> : null}
        {preview.data ? preview.data.upcoming.length ? <ul>{preview.data.upcoming.map(item => <li key={item.instant}>{timeLabel(item.instant, item.timeZone)}{item.adjustedTo ? ` · moved from ${item.time} when the clocks change` : ""}</li>)}</ul>
          : <p>No future occurrences.{pending.enabled ? " Choose a later time, or clear Enabled to save it paused." : ""}</p> : null}
        {preview.error ? <ErrorNote error={preview.error} /> : null}
      </section>
      {save.error ? <ErrorNote error={save.error} /> : null}
    </form> : null}
  </Modal>;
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
  const [editor, setEditor] = useState<Editor | null>(null);
  const [history, setHistory] = useState<string | null>(params.get("job"));
  const [removing, setRemoving] = useState<string | null>(null);
  const removingItem = jobs.data?.jobs.find(entry => entry.job.id === removing);
  const manualRequests = useRef(new Map<string, string>());
  const refresh = () => client.invalidateQueries({ queryKey: key });
  const action = useMutation({ mutationFn: ({ item, action, requestId }: { item: AgentJobView; action: "run" | "toggle" | "remove"; requestId?: string }) => {
    const path = `/agent-jobs/${item.job.id}`;
    if (action === "run") return api.post(`${path}/run?${query}`, { requestId });
    if (action === "remove") return api.del(`${path}?${query}&revision=${item.job.revision}`);
    return api.patch(`${path}?${query}`, fields(item.job, !item.enabled));
  }, onSuccess: async (_, { item, action }) => {
    if (action === "run") manualRequests.current.delete(item.job.id); setRemoving(null); await refresh();
    // A corner card says what was done (DEC-131); pausing or resuming can be undone.
    if (action === "run") notify(`Started “${item.job.name}”. Its result appears in History.`);
    else if (action === "remove") notify(`Removed the job “${item.job.name}”`);
    else {
      const flip = (enabled: boolean) => async () => {
        const now = (await api.get<{ jobs: AgentJobView[] }>(`/agent-jobs?${query}`)).jobs.find((j) => j.job.id === item.job.id);
        if (!now) throw new Error(`“${item.job.name}” is no longer scheduled.`);
        await api.patch(`/agent-jobs/${item.job.id}?${query}`, fields(now.job, enabled));
        await refresh();
      };
      notify(item.enabled ? `Paused “${item.job.name}”` : `Resumed “${item.job.name}”`, { undo: flip(item.enabled), redo: flip(!item.enabled) });
    }
  },
    onError: (error, { item, action }) => {
      if (action === "run" && error instanceof ApiError && error.status < 500) manualRequests.current.delete(item.job.id);
    },
  });
  // Add examples fills an empty list with three schedules to try (Will, 4 December 2026).
  const examples = useMutation({
    mutationFn: () => addExampleJobs(workspaceId, workspaceRoot, timeZone),
    onSuccess: async ({ jobs: added, agent }) => {
      await Promise.all([refresh(), client.invalidateQueries({ queryKey: ["agent-roster"] })]);
      notify(`Added ${added} example schedules${agent ? `, and the agent ${agent} for the morning brief` : ""}`);
    },
    onError: (error) => notify(`Could not add the examples: ${errorMessage(error)}`, { tone: "error" }),
  });
  const runNow = (item: AgentJobView) => {
    const requestId = manualRequests.current.get(item.job.id) ?? ulid();
    manualRequests.current.set(item.job.id, requestId);
    action.mutate({ item, action: "run", requestId });
  };
  const template = (kind: WriteAgentJob["kind"], agentId?: string): WriteAgentJob => ({ name: KIND_NAME[kind],
    kind, agentId: kind === "morning_brief" ? agentId ?? agents[0]?.id ?? null : null, prompt: "", timeZone, ...timingFor(kind, timeZone),
    destination: "local", enabled: true, baseRevision: null,
  });
  // Agents' "Schedule a morning brief" opens the popup as a brief for that agent.
  const viaAgent = params.get("template") === "morning-brief" && agents.length ? agents.find(agent => agent.id === params.get("agent")) : undefined;
  useEffect(() => { if (viaAgent) setEditor(current => current ?? { defaults: template("morning_brief", viaAgent.id) }); }, [viaAgent?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const draft = editor;
  const closeEditor = () => { setEditor(null); if (params.has("template")) setParams({}, { replace: true }); };
  const deliveryEnabled = (platform: MessagingPlatform) => {
    const connection = channels[platform].data?.connection;
    return !!connection?.peer && connection.status === "ready" && connection.preferences[draft?.defaults.kind === "reminder" ? "reminders" : "briefs"];
  };

  return <section className="page jobs-page" aria-labelledby="jobs-heading">
    <header className="page-head"><div><h1 id="jobs-heading">Scheduled jobs</h1><p className="sub">Set reminders and briefs to run while this workspace is open.</p></div>
      {/* One way in (Will, 3 December): the popup asks for the type. */}
      <button className="btn btn-primary" type="button" onClick={() => setEditor({ defaults: template("reminder") })}><Icon name="plus" />Add schedule</button>
    </header>
    <ScheduleDialog editor={draft} agents={agents} endpoint={`/agent-jobs${draft?.id ? `/${draft.id}` : ""}?${query}`} onClose={closeEditor} onSaved={refresh}
      destinations={{ telegram: deliveryEnabled("telegram"), discord: deliveryEnabled("discord") }} />
    {jobs.isPending ? <p role="status">Loading jobs…</p> : null}
    {jobs.error || action.error ? <ErrorNote error={jobs.error ?? action.error} /> : null}
    {jobs.data && !jobs.data.jobs.length && !jobs.data.legacy.length ? <div className="jobs-empty">
      <p className="muted">No scheduled jobs yet. Add one, or add three examples to try: a morning brief, an evening plan and a Friday review.</p>
      <button className="btn btn-primary" type="button" disabled={examples.isPending} onClick={() => examples.mutate()}><Icon name="plus" />{examples.isPending ? "Adding examples" : "Add examples"}</button>
    </div> : null}
    <ul className="job-list" aria-label="Scheduled jobs">
      {jobs.data?.jobs.map(item => {
        const finished = item.job.recurrence.type === "once" && !item.enabled && item.last?.trigger === "scheduled";
        const destination = item.job.destination;
        const name = destination === "local" ? "Nexus" : channelName[destination];
        const delivery = destination === "local" ? undefined : channels[destination].data?.deliveries.find(entry => entry.jobId === item.job.id && (entry.kind === "briefs" || entry.kind === "reminders"));
        return <li key={item.job.id}>
        <div className="job-row"><div><h2>{item.job.name}{item.job.category ? <>{" "}<span className="job-category">{CATEGORY_LABEL[item.job.category]}</span></> : null}</h2><p>{item.enabled ? "Enabled" : finished ? "One-off slot settled" : "Paused"} · {name} · {item.job.timeZone}</p>
          {delivery ? <p>{name} delivery · {deliveryLabel[delivery.status]}</p> : null}
          <p>{item.upcoming[0] ? `Next ${timeLabel(item.upcoming[0].instant, item.job.timeZone)}` : "No upcoming occurrence"}{item.last ? ` · ${outcome[item.last.status]}` : ""}</p></div>
          {/* Run now and Pause keep their words; Edit, History and Delete are icons named after the job. */}
          <div className="row job-actions"><button className="btn btn-sm" type="button" disabled={action.isPending} onClick={() => runNow(item)}>Run now</button>
            {finished ? null : <button className="btn btn-sm" type="button" disabled={action.isPending} onClick={() => action.mutate({ item, action: "toggle" })}>{item.enabled ? "Pause" : "Enable"}</button>}
            <button className="icon-btn" type="button" aria-label={`Edit ${item.job.name}`} onClick={() => setEditor({ defaults: fields(item.job, item.enabled), id: item.job.id })}><Icon name="edit" /></button>
            <button className="icon-btn" type="button" aria-label={`History of ${item.job.name}`} aria-expanded={history === item.job.id} onClick={() => setHistory(id => id === item.job.id ? null : item.job.id)}><Icon name="clock" /></button>
            <button className="icon-btn is-delete" type="button" aria-label={`Delete ${item.job.name}`} onClick={() => { action.reset(); setRemoving(item.job.id); }}><Icon name="trash" /></button></div>
        </div>
        {item.upcoming.length > 1 ? <details className="job-history"><summary>Upcoming occurrences</summary><ul>{item.upcoming.map(slot => <li key={slot.instant}>{timeLabel(slot.instant, slot.timeZone)}{slot.adjustedTo ? ` · moved from ${slot.time}` : ""}</li>)}</ul></details> : null}
        {history === item.job.id ? <History job={item.job} query={query} /> : null}
      </li>; })}
    </ul>
    <ConfirmDelete open={!!removingItem} title={`Delete ${removingItem?.job.name ?? "this job"}?`} action="Delete job"
      busy={action.isPending} error={action.variables?.action === "remove" ? action.error : null}
      onConfirm={() => { if (removingItem) action.mutate({ item: removingItem, action: "remove" }); }} onClose={() => setRemoving(null)}>
      <p>It stops running and leaves the schedule. This cannot be undone.</p>
    </ConfirmDelete>
    {jobs.data?.legacy.length ? <section><h2>Agent check-ins</h2><ul className="job-list">{jobs.data.legacy.map(item => <li key={item.agentId} className="job-row">
      <div><h3>{item.name}</h3><p>{item.schedule.enabled ? "Enabled" : "Paused"} · every {item.schedule.intervalMinutes} minutes</p>
      <p>{item.schedule.nextAt ? `Next ${timeLabel(item.schedule.nextAt, timeZone)}` : "No upcoming check-in"}{item.schedule.last ? ` · ${item.schedule.last.status}` : ""}</p></div><Link to="/agents">Open Agents</Link>
    </li>)}</ul></section> : null}
  </section>;
}
