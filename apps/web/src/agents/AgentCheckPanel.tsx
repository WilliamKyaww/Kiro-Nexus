import { useState } from "react";
import { Link } from "react-router";
import { AGENT_SOURCES, type AgentCheck, type AgentCitation, type AgentProfile } from "@nexus/schema";
import { api, notePathParam } from "../api";
import { errorMessage, SOURCE_LABEL } from "./AgentDialogs";

type CheckState =
  | { status: "running" }
  | { status: "failed"; message: string }
  | AgentCheck;

function citationPath(citation: AgentCitation): string {
  switch (citation.kind) {
    case "note": return notePathParam(citation.path);
    case "issue": return "/issues/" + encodeURIComponent(citation.key);
    case "event": return "/calendar?" + new URLSearchParams({ month: citation.month, event: citation.id }).toString();
  }
}

export function AgentCheckPanel({ agent, query, onClose }: { agent: AgentProfile; query: string; onClose: () => void }) {
  const [result, setResult] = useState<CheckState | null>(null);
  const running = result?.status === "running";
  const sources = AGENT_SOURCES.filter((source) => agent.scope[source]).map((source) => SOURCE_LABEL[source]);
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
      {result?.status === "empty" && <p role="status">{result.reason === "no-sources" ? "No workspace sources are selected." : "No recent notes, open issues or upcoming events matched this agent’s scope."}</p>}
      {result?.status === "complete" && (
        <div aria-live="polite">
          <p className="sub">Answered by {result.model.provider} · {result.model.id}{result.model.fixture ? " (test fixture)" : ""}</p>
          {result.findings.length === 0 ? <p>Nothing needs your attention.</p> : (
            <ul className="agents-findings">
              {result.findings.map((finding, index) => (
                <li key={index}>
                  <p>{finding.text}</p>
                  <ul aria-label="Sources">
                    {finding.citations.map((citation) => (
                      <li key={citationPath(citation)}><Link to={citationPath(citation)}>{citation.label}</Link></li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
