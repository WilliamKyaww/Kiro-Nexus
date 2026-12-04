import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router";
import { AGENT_SOURCES, type AgentProfile } from "@nexus/schema";
import { api } from "../api";
import { Icon } from "../components/Icon";
import { useKeys, type ProviderView } from "../keys/keys";
import { AgentAvatar } from "./AgentAvatar";
import { AgentEditor, DeleteAgentDialog, SOURCE_LABEL, modelLabel, errorMessage } from "./AgentDialogs";
import { AgentCheckPanel } from "./AgentCheckPanel";
import { AgentContextPanel } from "./AgentContextPanel";
import { AgentSchedulePanel } from "./AgentSchedulePanel";
import { checkKey, dismissCheck, startCheck, useCheckRuns } from "./checkRuns";
import { EXAMPLE_AGENTS, addExampleAgents } from "./examples";
import { notify } from "../shell/actionCards";
import "./agents.css";

type PanelKind = "context" | "check-ins";

/** What a check sends: the scope minus the timetable, which a check does not read. */
export function checkSources(agent: AgentProfile): string {
  const sources = AGENT_SOURCES.filter((source) => source !== "timetable" && agent.scope[source]).map((source) => SOURCE_LABEL[source]);
  return sources.length ? new Intl.ListFormat("en-GB").format(sources) : "";
}

function modelPhrase(agent: AgentProfile, providers: ProviderView[]): string {
  return agent.model ? modelLabel(agent.model, providers) : "the model Nexus routing picks";
}

export function AgentsPage({ workspaceId }: { workspaceId: string }) {
  const client = useQueryClient();
  const queryKey = ["agent-roster", workspaceId] as const;
  const query = new URLSearchParams({ workspaceId }).toString();
  const roster = useQuery({ queryKey, queryFn: () => api.get<{ agents: AgentProfile[] }>("/agents?" + query), retry: false });
  const keys = useKeys();
  const providers = keys.data?.providers ?? [];
  const runs = useCheckRuns();
  const [editing, setEditing] = useState<AgentProfile | "new" | null>(null);
  const [deleting, setDeleting] = useState<AgentProfile | null>(null);
  const [panel, setPanel] = useState<{ id: string; kind: PanelKind } | null>(null);
  const togglePanel = (id: string, kind: PanelKind) =>
    setPanel((open) => open?.id === id && open.kind === kind ? null : { id, kind });

  // "Show" on the corner card opens /agents?check=<id>: bring that agent's results into view.
  const [params, setParams] = useSearchParams();
  const wanted = params.get("check");
  const tiles = useRef(new Map<string, HTMLLIElement>());
  useEffect(() => {
    if (!wanted || !roster.isSuccess) return;
    tiles.current.get(wanted)?.scrollIntoView({ block: "center" });
    tiles.current.get(wanted)?.querySelector<HTMLElement>(".agent-panel h3")?.focus();
    setParams({}, { replace: true });
  }, [wanted, roster.isSuccess, setParams]);

  const refresh = async () => {
    await client.invalidateQueries({ queryKey });
  };
  const agents = roster.data?.agents ?? [];
  // Add examples fills an empty roster with three agents to try (Will, 4 December 2026).
  const examples = useMutation({
    mutationFn: () => addExampleAgents(workspaceId),
    onSuccess: async (added) => {
      await client.invalidateQueries({ queryKey: ["agent-roster"] });
      notify(added ? `Added ${added} example agents: ${new Intl.ListFormat("en-GB").format(EXAMPLE_AGENTS.map(agent => agent.name))}` : "The example agents are already here.");
    },
    onError: (error) => notify(`Could not add the examples: ${errorMessage(error)}`, { tone: "error" }),
  });

  return (
    <section className="agents-page" aria-labelledby="agents-heading">
      <header className="page-head">
        <div>
          <h1 id="agents-heading">Agents</h1>
          <p className="sub">Set up specialists for this workspace.</p>
        </div>
        {agents.length > 0 && !roster.isError && (
          <button type="button" className="btn btn-primary" onClick={() => setEditing("new")}>
            <Icon name="plus" /> Add agent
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
            const sent = checkSources(agent);
            const model = modelPhrase(agent, providers);
            const run = runs.get(checkKey(workspaceId, agent.id));
            const disclosure = sent
              ? `Check now: sends excerpts from ${sent} and saved agent context to ${model}. Nothing is changed.`
              : "Check now. No workspace sources are selected, so nothing is sent: choose them with Edit.";
            const open = (kind: PanelKind) => panel?.id === agent.id && panel.kind === kind;
            return (
              <li className="agent-tile" key={agent.id} ref={(el) => { if (el) tiles.current.set(agent.id, el); else tiles.current.delete(agent.id); }}>
                <div className="agent-head">
                  <AgentAvatar agent={agent} size={48} />
                  <div className="agents-row-details">
                    <h2>{agent.name}</h2>
                    {agent.persona && <p className="agents-persona">{agent.persona}</p>}
                    <dl className="agents-meta">
                      <div><dt>Model</dt><dd>{modelLabel(agent.model, providers)}</dd></div>
                      <div><dt>Scope</dt><dd>{sources.length ? sources.join(", ") : "No sources selected"}</dd></div>
                    </dl>
                  </div>
                  <div className="agents-actions agent-tools" role="group" aria-label={`Actions for ${agent.name}`}>
                    <button type="button" className={`agent-tool${run?.status === "running" ? " is-busy" : ""}`} aria-label={"Check " + agent.name}
                      aria-describedby={`agent-check-note-${agent.id}`} aria-busy={run?.status === "running" || undefined}
                      data-tip="Check now" disabled={run?.status === "running"}
                      onClick={() => startCheck(workspaceId, query, agent, sent, model)}>
                      <Icon name={run?.status === "running" ? "refresh" : "play"} />
                    </button>
                    <span id={`agent-check-note-${agent.id}`} className="visually-hidden">{disclosure}</span>
                    <button type="button" className="agent-tool" aria-label={"Check-ins for " + agent.name} aria-expanded={open("check-ins")} onClick={() => togglePanel(agent.id, "check-ins")}><Icon name="clock" /></button>
                    <button type="button" className="agent-tool" aria-label={"Memory and skills for " + agent.name} aria-expanded={open("context")} onClick={() => togglePanel(agent.id, "context")}><Icon name="bookmark" /></button>
                    <Link className="agent-tool" to={`/scheduled-jobs?template=morning-brief&agent=${encodeURIComponent(agent.id)}`} aria-label={`Schedule a morning brief for ${agent.name}`}><Icon name="sun" /></Link>
                    <button type="button" className="agent-tool" aria-label={"Edit " + agent.name} onClick={() => setEditing(agent)}><Icon name="edit" /></button>
                    <button type="button" className="agent-tool agent-tool-danger" aria-label={"Delete " + agent.name} onClick={() => setDeleting(agent)}><Icon name="trash" /></button>
                  </div>
                </div>
                {run && <AgentCheckPanel run={run} agentName={agent.name} onClose={() => dismissCheck(run.key)} />}
                {open("check-ins") && <AgentSchedulePanel agent={agent} query={query} onClose={() => setPanel(null)} />}
                {open("context") && <AgentContextPanel agent={agent} query={query} onClose={() => setPanel(null)} />}
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="agents-state">
          <h2>No agents yet</h2>
          <p>Give your first agent a role and choose which workspace sources it can use, or add three examples to try.</p>
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={() => setEditing("new")}>
              <Icon name="plus" /> Add agent
            </button>
            <button type="button" className="btn btn-primary" disabled={examples.isPending} onClick={() => examples.mutate()}>
              <Icon name="plus" /> {examples.isPending ? "Adding examples" : "Add examples"}
            </button>
          </div>
        </div>
      ))}
      <AgentEditor
        editing={editing}
        agents={agents}
        query={query}
        providers={providers}
        modelsLoading={keys.isPending}
        modelsError={keys.isError}
        onClose={() => setEditing(null)}
        refresh={refresh}
      />
      <DeleteAgentDialog agent={deleting} query={query} onClose={() => setDeleting(null)} refresh={refresh} />
    </section>
  );
}
