import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import type { AgentCheckIn, AgentProfile, AgentSchedule, ChangeView, SetAgentSchedule } from "@nexus/schema";
import { api } from "../api";
import { Icon } from "../components/Icon";
import { Toggle } from "../components/Toggle";
import { changeUrl, openChangesKey } from "../review/review";
import { errorMessage } from "./AgentDialogs";
import { AgentCheckOutput } from "./AgentCheckOutput";

const cadenceOptions = [
  [15, "Every 15 minutes"], [60, "Every hour"], [180, "Every 3 hours"], [1440, "Every day"],
] as const;

// Scheduled check-ins, opened from the clock in an agent's tile (DEC-067). They used to sit under
// the one-off check's two-step panel.
export function AgentSchedulePanel({ agent, query, onClose }: { agent: AgentProfile; query: string; onClose: () => void }) {
  const base = "/agents/" + encodeURIComponent(agent.id) + "/schedule";
  const schedule = useQuery({
    queryKey: ["agent-schedule", query, agent.id],
    queryFn: () => api.get<AgentSchedule>(base + "?" + query),
    retry: false,
    refetchInterval: ({ state }) => state.data?.last?.status === "running" ? 500 : 5000,
  });
  return (
    <section className="agent-panel" aria-label={"Check-ins for " + agent.name}>
      <div className="agent-panel-head">
        <h3>Scheduled check-ins</h3>
        <button type="button" className="icon-btn" aria-label="Close check-ins" onClick={onClose}><Icon name="x" /></button>
      </div>
      {schedule.isPending && <p role="status">Loading check-in settings…</p>}
      {schedule.isError && (
        <>
          <p role="alert" className="agents-error">{errorMessage(schedule.error)}</p>
          <button type="button" className="btn" onClick={() => void schedule.refetch()}>Retry</button>
        </>
      )}
      {schedule.data && !schedule.isError && (
        <ScheduleForm agent={agent} schedule={schedule.data} base={base} query={query} refresh={() => schedule.refetch()} />
      )}
    </section>
  );
}

function ScheduleForm({ agent, schedule, base, query, refresh }: {
  agent: AgentProfile;
  schedule: AgentSchedule;
  base: string;
  query: string;
  refresh: () => Promise<unknown>;
}) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const [draft, setDraft] = useState<SetAgentSchedule | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; text: string } | null>(null);
  const settings = draft ?? {
    baseRevision: schedule.revision, enabled: schedule.enabled, intervalMinutes: schedule.intervalMinutes, rule: schedule.rule,
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      await api.put(base + "?" + query, settings);
      await refresh();
      setDraft(null);
      setNotice({ error: false, text: settings.enabled ? "Check-ins enabled." : "Check-ins paused." });
    } catch (error) {
      setNotice({ error: true, text: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  };

  const run = async () => {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      await api.post(base + "/run?" + query);
      await refresh();
    } catch (error) {
      setNotice({ error: true, text: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  };

  const review = async (checkId: string, index: number) => {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const change = await api.post<ChangeView>(base + "/review?" + query, { checkId, index });
      await client.invalidateQueries({ queryKey: openChangesKey });
      navigate(changeUrl(change));
    } catch (error) {
      setNotice({ error: true, text: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  };
  const canReview = schedule.rule === "draft" && agent.scope.issues && schedule.last?.agentRevision === agent.revision;

  return (
    <>
      <p className="sub">Check-ins run while this workspace is open. They send permitted excerpts and agent context to the selected model.</p>
      <form className="agents-form agents-context-part" aria-label="Check-in settings" onSubmit={save}>
        <div className="agents-schedule-toggle">
          <span>Enable scheduled check-ins</span>
          <Toggle label="Enable scheduled check-ins" checked={settings.enabled} disabled={busy} onChange={(enabled) => setDraft({ ...settings, enabled })} />
        </div>
        <div className="agents-schedule-fields">
          <label className="agents-field"><span>Frequency</span>
            <select className="input" value={settings.intervalMinutes} onChange={(event) => {
              const cadence = cadenceOptions.find(([value]) => String(value) === event.target.value);
              if (cadence) setDraft({ ...settings, intervalMinutes: cadence[0] });
            }}>
              {cadenceOptions.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
            </select>
          </label>
          <label className="agents-field"><span>Action rule</span>
            <select className="input" value={settings.rule} onChange={(event) => setDraft({ ...settings, rule: event.target.value === "draft" ? "draft" : "report" })}>
              <option value="report">Read and report</option>
              <option value="draft">Prepare suggestions for review</option>
            </select>
          </label>
        </div>
        <div className="agents-actions">
          <button type="submit" className="btn btn-primary" disabled={busy || !draft}>Save settings</button>
          <button type="button" className="btn" disabled={busy || !!draft || schedule.last?.status === "running"} onClick={() => void run()}>Run check-in now</button>
          {draft && <button type="button" className="btn" disabled={busy} onClick={() => setDraft(null)}>Discard edits</button>}
        </div>
      </form>
      {notice && <p role={notice.error ? "alert" : "status"} className={notice.error ? "agents-error" : "sub"}>{notice.text}</p>}
      <p className="sub">{schedule.nextAt
        ? "Next check-in " + new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" }).format(new Date(schedule.nextAt))
        : "Check-ins are paused."}</p>
      <LatestCheckIn run={schedule.last} onReview={canReview && !draft ? review : undefined} busy={busy} />
    </>
  );
}

function LatestCheckIn({ run, onReview, busy }: {
  run: AgentCheckIn | null;
  onReview?: (checkId: string, index: number) => Promise<void>;
  busy: boolean;
}) {
  if (!run) return <p className="sub">No check-ins yet.</p>;
  if (run.status === "running") return <p role="status">Check-in running…</p>;
  if (run.status === "finished") return (
    <AgentCheckOutput result={run.result} busy={busy} onReview={onReview ? (index) => void onReview(run.id, index) : undefined} />
  );
  const label = run.status === "failed" ? "Check-in failed." : run.status === "stale" ? "Check-in out of date." : "Check-in interrupted.";
  return <p role="status" className={run.status === "failed" ? "agents-error" : "sub"}><strong>{label}</strong> {run.message}</p>;
}
