import { useState } from "react";
import { AGENT_SOURCES, type AgentCheck, type AgentProfile } from "@nexus/schema";
import { api } from "../api";
import { AgentCheckOutput } from "./AgentCheckOutput";
import { AgentSchedulePanel } from "./AgentSchedulePanel";
import { errorMessage, SOURCE_LABEL } from "./AgentDialogs";

type CheckState =
  | { status: "running" }
  | { status: "failed"; message: string }
  | AgentCheck;

export function AgentCheckPanel({ agent, query, onClose }: { agent: AgentProfile; query: string; onClose: () => void }) {
  const [result, setResult] = useState<CheckState | null>(null);
  const running = result?.status === "running";
  const sources = AGENT_SOURCES.filter((source) => source !== "timetable" && agent.scope[source]).map((source) => SOURCE_LABEL[source]);
  const run = async () => {
    if (running) return;
    setResult({ status: "running" });
    try {
      setResult(await api.post<AgentCheck>("/agents/" + encodeURIComponent(agent.id) + "/check?" + query, { baseRevision: agent.revision }));
    } catch (error) {
      setResult({ status: "failed", message: errorMessage(error) });
    }
  };

  return (
    <section className="agents-check" aria-label={"Check for " + agent.name}>
      <div className="agents-check-head">
        <h3>Workspace check</h3>
        <button type="button" className="btn" onClick={onClose}>Close check</button>
      </div>
      {sources.length
        ? <p className="sub">Running sends excerpts from {new Intl.ListFormat("en-GB").format(sources)} and saved agent context to the selected model.</p>
        : <p className="sub">Choose workspace sources in the agent’s settings before running a check.</p>}
      <button type="button" className="btn btn-primary" disabled={running || !sources.length} onClick={() => void run()}>Run check</button>
      {result?.status === "running" && <p role="status">Checking workspace sources…</p>}
      {result?.status === "failed" && <p role="alert" className="agents-error">{result.message}</p>}
      {(result?.status === "empty" || result?.status === "complete") && <AgentCheckOutput result={result} />}
      <AgentSchedulePanel agent={agent} query={query} />
    </section>
  );
}
