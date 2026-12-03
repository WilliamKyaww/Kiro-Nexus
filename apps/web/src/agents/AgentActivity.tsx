// The corner card for agent checks (Will, 3 December; DEC-067): while a check runs it says what
// is being sent and to which model, so one click is enough; when the check ends on another page it
// offers the result. On the Agents page the result shows in the agent's tile and the card goes.
import { useNavigate } from "react-router";
import { Icon } from "../components/Icon";
import { checkKey, dismissCheck, outcomeSummary, useCheckRuns } from "./checkRuns";
import "./agents.css";

export function AgentActivity({ workspaceId }: { workspaceId: string }) {
  const runs = useCheckRuns();
  const navigate = useNavigate();
  const shown = [...runs.values()].filter((run) => run.key === checkKey(workspaceId, run.agentId) && !(run.status !== "running" && run.seen));
  if (!shown.length) return null;
  return (
    <section className="agent-activity" aria-label="Agent activity">
      {shown.map((run) => (
        <div key={run.key} className={`agent-activity-card is-${run.status}`} role="status">
          {run.status === "running"
            ? <span className="agent-activity-spin" aria-hidden="true" />
            : <Icon name={run.status === "failed" ? "x" : "check"} className="agent-activity-mark" />}
          <div className="agent-activity-text">
            {run.status === "running" ? (
              <>
                <p><strong>{run.agentName}</strong> is checking the workspace</p>
                <p className="sub">{run.sources ? `Sending excerpts from ${run.sources} and the agent’s saved context to ${run.model}. Nothing is changed.` : "No workspace sources are selected, so nothing is sent."}</p>
              </>
            ) : (
              <>
                <p><strong>{run.agentName}</strong> {run.status === "failed" ? "could not finish its check" : "finished its check"}</p>
                <p className="sub">{outcomeSummary(run)}</p>
              </>
            )}
          </div>
          {run.status !== "running" ? (
            <div className="agent-activity-actions">
              <button type="button" className="btn btn-sm" onClick={() => navigate(`/agents?check=${encodeURIComponent(run.agentId)}`)}>Show</button>
              <button type="button" className="icon-btn" aria-label={`Dismiss ${run.agentName}’s check`} onClick={() => dismissCheck(run.key)}><Icon name="x" /></button>
            </div>
          ) : null}
        </div>
      ))}
    </section>
  );
}
