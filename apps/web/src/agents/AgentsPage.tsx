import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import { AGENT_SOURCES, type AgentProfile } from "@nexus/schema";
import { api } from "../api";
import { Icon } from "../components/Icon";
import { useKeys } from "../keys/keys";
import { AgentEditor, DeleteAgentDialog, SOURCE_LABEL, modelLabel, errorMessage } from "./AgentDialogs";
import { AgentCheckPanel } from "./AgentCheckPanel";
import { AgentContextPanel } from "./AgentContextPanel";
import "./agents.css";

export function AgentsPage({ workspaceId }: { workspaceId: string }) {
  const client = useQueryClient();
  const queryKey = ["agent-roster", workspaceId] as const;
  const query = new URLSearchParams({ workspaceId }).toString();
  const roster = useQuery({ queryKey, queryFn: () => api.get<{ agents: AgentProfile[] }>("/agents?" + query), retry: false });
  const keys = useKeys();
  const [editing, setEditing] = useState<AgentProfile | "new" | null>(null);
  const [deleting, setDeleting] = useState<AgentProfile | null>(null);
  const [panel, setPanel] = useState<{ id: string; kind: "check" | "context" } | null>(null);
  const togglePanel = (id: string, kind: "check" | "context") =>
    setPanel((open) => open?.id === id && open.kind === kind ? null : { id, kind });

  const refresh = async () => {
    await client.invalidateQueries({ queryKey });
  };
  const agents = roster.data?.agents ?? [];

  return (
    <section className="agents-page" aria-labelledby="agents-heading">
      <header className="page-head">
        <div>
          <h1 id="agents-heading">Agents</h1>
          <p className="sub">Set up specialists for this workspace.</p>
        </div>
        {agents.length > 0 && !roster.isError && (
          <button type="button" className="btn btn-primary" onClick={() => setEditing("new")}>
            <Icon name="plus" /> New agent
          </button>
        )}
      </header>

      {roster.isPending && <p role="status" className="sub">Loading agents…</p>}
      {roster.isError && (
        <div className="agents-state">
          <h2>Could not load agents</h2>
          <p role="alert">{errorMessage(roster.error)}</p>
          <button type="button" className="btn" disabled={roster.isFetching} onClick={() => void roster.refetch()}>Retry</button>
        </div>
      )}
      {roster.isSuccess && (agents.length > 0 ? (
        <ul className="agents-roster" aria-label="Workspace agents">
          {agents.map((agent) => {
            const sources = AGENT_SOURCES.filter((source) => agent.scope[source]).map((source) => SOURCE_LABEL[source]);
            return (
              <li className="agents-row" key={agent.id}>
                <div className="agents-row-details">
                  <h2>{agent.name}</h2>
                  {agent.persona && <p className="agents-persona">{agent.persona}</p>}
                  <dl className="agents-meta">
                    <div><dt>Model</dt><dd>{modelLabel(agent.model, keys.data?.providers ?? [])}</dd></div>
                    <div><dt>Scope</dt><dd>{sources.length ? sources.join(", ") : "No sources selected"}</dd></div>
                  </dl>
                </div>
                <div className="agents-actions">
                  <button type="button" className="btn" aria-label={"Check " + agent.name} aria-expanded={panel?.id === agent.id && panel.kind === "check"} onClick={() => togglePanel(agent.id, "check")}>Check</button>
                  <button type="button" className="btn" aria-label={"Context for " + agent.name} aria-expanded={panel?.id === agent.id && panel.kind === "context"} onClick={() => togglePanel(agent.id, "context")}>Context</button>
                  <Link className="btn" to={`/scheduled-jobs?template=morning-brief&agent=${encodeURIComponent(agent.id)}`} aria-label={`Schedule a morning brief for ${agent.name}`}>Morning brief</Link>
                  <button type="button" className="btn" aria-label={"Edit " + agent.name} onClick={() => setEditing(agent)}>Edit</button>
                  <button type="button" className="btn" aria-label={"Delete " + agent.name} onClick={() => setDeleting(agent)}>Delete</button>
                </div>
                {panel?.id === agent.id && panel.kind === "check" && <AgentCheckPanel key={agent.revision} agent={agent} query={query} onClose={() => setPanel(null)} />}
                {panel?.id === agent.id && panel.kind === "context" && <AgentContextPanel agent={agent} query={query} onClose={() => setPanel(null)} />}
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="agents-state">
          <h2>No agents yet</h2>
          <p>Give your first agent a role and choose which workspace sources it can use.</p>
          <button type="button" className="btn btn-primary" onClick={() => setEditing("new")}>
            <Icon name="plus" /> New agent
          </button>
        </div>
      ))}
      <AgentEditor
        editing={editing}
        query={query}
        providers={keys.data?.providers ?? []}
        modelsLoading={keys.isPending}
        modelsError={keys.isError}
        onClose={() => setEditing(null)}
        refresh={refresh}
      />
      <DeleteAgentDialog agent={deleting} query={query} onClose={() => setDeleting(null)} refresh={refresh} />
    </section>
  );
}
