import { Link } from "react-router";
import type { AgentCheck, AgentCitation } from "@nexus/schema";
import { notePathParam } from "../api";
import { statusLabel } from "../format";

function citationPath(citation: AgentCitation): string {
  switch (citation.kind) {
    case "note": return notePathParam(citation.path);
    case "issue": return "/issues/" + encodeURIComponent(citation.key);
    case "event": return "/calendar?" + new URLSearchParams({ month: citation.month, event: citation.id }).toString();
  }
}

export function FindingSources({ citations }: { citations: AgentCitation[] }) {
  return (
    <ul aria-label="Sources">
      {citations.map((citation) => (
        <li key={citationPath(citation)}><Link to={citationPath(citation)}>{citation.label}</Link></li>
      ))}
    </ul>
  );
}

export function AgentCheckOutput({ result, onReview, busy }: { result: AgentCheck; onReview?: (index: number) => void; busy?: boolean }) {
  if (result.status === "empty") {
    return <p role="status">{result.reason === "no-sources" ? "No workspace sources are selected." : "No recent notes, open issues or upcoming events matched this agent’s scope."}</p>;
  }
  return (
    <div aria-live="polite" className="agents-output">
      <p className="sub">Answered by {result.model.provider} · {result.model.id}{result.model.fixture ? " (test fixture)" : ""}</p>
      {result.findings.length === 0 && result.suggestions.length === 0 && <p>Nothing needs your attention.</p>}
      {result.findings.length > 0 && (
        <ul className="agents-findings">
          {result.findings.map((finding, index) => (
            <li key={index}><p>{finding.text}</p><FindingSources citations={finding.citations} /></li>
          ))}
        </ul>
      )}
      {result.suggestions.length > 0 && (
        <>
          <h4>Suggestions</h4>
          <ul className="agents-findings">
            {result.suggestions.map((suggestion, index) => (
              <li key={index}>
                <p>{suggestion.text}</p>
                <FindingSources citations={suggestion.citations} />
                {suggestion.statusChange && onReview && (
                  <div className="agents-suggestion-action">
                    <p className="sub">{statusLabel[suggestion.statusChange.before]} → {statusLabel[suggestion.statusChange.after]}</p>
                    <button type="button" className="btn" disabled={busy} onClick={() => onReview(index)}>Open for review</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
