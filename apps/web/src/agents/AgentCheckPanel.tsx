// The result of an agent's one-click check, inside its tile (DEC-067). The run itself lives in
// checkRuns, so it survives a visit to another page; this panel only shows it.
import { useEffect } from "react";
import { Icon } from "../components/Icon";
import { AgentCheckOutput } from "./AgentCheckOutput";
import { markSeen, type CheckRun } from "./checkRuns";

export function AgentCheckPanel({ run, agentName, onClose }: { run: CheckRun; agentName: string; onClose: () => void }) {
  // Shown here, so the corner card can go once the check has ended.
  useEffect(() => { if (run.status !== "running") markSeen(run.key); }, [run.key, run.status]);
  return (
    <section className="agent-panel" aria-label={"Check for " + agentName}>
      <div className="agent-panel-head">
        <h3 tabIndex={-1}>Workspace check</h3>
        {run.status !== "running" && <button type="button" className="icon-btn" aria-label="Close check results" onClick={onClose}><Icon name="x" /></button>}
      </div>
      {run.status === "running" && <p role="status" className="sub agent-running"><span className="agent-activity-spin" aria-hidden="true" />Checking {run.sources || "the workspace"}…</p>}
      {run.status === "failed" && <p role="alert" className="agents-error">{run.message}</p>}
      {run.status === "done" && <AgentCheckOutput result={run.result} />}
    </section>
  );
}
