import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import { AGENT_SOURCES, type AgentContextView, type AgentProfile, type AgentSource, type CapabilityTool, type CapabilityView, type InstalledSkill } from "@nexus/schema";
import { SOURCE_LABEL, errorMessage } from "../agents/AgentDialogs";
import { EXAMPLE_SKILLS, addExampleSkills } from "../agents/examples";
import { api, notePathParam } from "../api";
import { PlatformMark } from "../components/PlatformMark";
import { ErrorNote } from "../components/ErrorNote";
import { Icon } from "../components/Icon";
import { Toggle } from "../components/Toggle";
import { channelName, useMessagingConnection } from "../messaging/MessagingPage";
import { InstalledExternalSkill, SkillBrowser, SkillMarkdown, type InstalledSkillView } from "./SkillDiscovery";
import "./capabilities.css";
import { notify } from "../shell/actionCards";

type Selection = { kind: "skill"; path: string } | { kind: "tools"; source: AgentSource };
const skillName = (path: string) => path.split("/").at(-1)?.replace(/\.md$/i, "") ?? path;
// An agent can use up to six skills at once (SaveAgentSkills).
const SKILL_SLOTS = 6;

function SkillDetails({ path, agent, context, remote, query, busy, onToggle, onSaved, onRemoved }: {
  path: string; agent: AgentProfile; context: AgentContextView; remote: InstalledSkillView | undefined; query: string; busy: boolean;
  onToggle: (path: string, enabled: boolean) => void; onSaved: (item: InstalledSkill) => Promise<void>; onRemoved: (preserved: boolean) => Promise<void>;
}) {
  const skill = context.skills.find(item => item.path === path);
  const note = useQuery({ queryKey: ["note", path], queryFn: () => api.get<{ content: string }>(`/notes/content?${new URLSearchParams({ path })}`), enabled: skill?.available === true });
  if (!skill) return <p>This skill is unavailable.</p>;
  const name = skillName(path);
  const full = context.skills.filter(item => item.selected).length >= SKILL_SLOTS;
  const open = skill.available ? <Link to={notePathParam(path)} className="btn btn-sm"><Icon name="note" />Open in Notes</Link> : null;
  return <>
    <div className="cap-detail-head">
      <div>
        <h2>{name}</h2>
        {remote ? <p className="cap-lede">{remote.metadata.description}</p> : null}
      </div>
      <Toggle label={`Enable ${name}`} checked={skill.selected} disabled={busy || (!skill.available && !skill.selected) || (!skill.selected && full)} onChange={enabled => onToggle(path, enabled)} />
    </div>
    <p className={`cap-state${skill.selected ? " is-on" : ""}`}>{!skill.available ? "The file is missing." : skill.selected ? `On for ${agent.name}.` : full ? `Off for ${agent.name}. It already uses six skills, the most an agent can.` : `Off for ${agent.name}.`}</p>
    {remote
      ? <InstalledExternalSkill key={remote.id} item={remote} query={query} onSaved={onSaved} onRemoved={onRemoved}>{open}</InstalledExternalSkill>
      : <>
        <ul className="cap-facts"><li><Icon name="edit" />Written in this workspace</li><li>{path}</li></ul>
        {open ? <div className="row cap-installed-actions">{open}</div> : null}
      </>}
    {note.isPending && skill.available ? <p role="status">Loading skill…</p> : null}
    {note.data ? <SkillMarkdown text={note.data.content} /> : null}
    {note.error ? <ErrorNote error={note.error} /> : null}
  </>;
}

function ToolDetails({ source, view, endpoint, refresh }: {
  source: AgentSource; view: CapabilityView; endpoint: string; refresh: () => Promise<unknown>;
}) {
  // A corner card says what changed, with Undo (DEC-131); Undo and Redo pass `quiet`, so they
  // do not add cards of their own.
  const change = useMutation({ mutationFn: ({ id, enabled }: { id: CapabilityTool["id"]; enabled: boolean; quiet?: boolean }) => api.patch(endpoint, { id, enabled, baseRevision: view.revision }),
    onSuccess: async (_, { id, enabled, quiet }) => {
      await refresh();
      if (quiet) return;
      const tool = view.tools.find(item => item.id === id);
      notify(`${enabled ? "Enabled" : "Disabled"} ${tool ? tool.name.toLowerCase() : "the tool"}`, {
        undo: () => change.mutateAsync({ id, enabled: !enabled, quiet: true }), redo: () => change.mutateAsync({ id, enabled, quiet: true }),
      });
    } });
  const operations = view.tools.filter(tool => tool.source === source);
  return <>
    <h2>{SOURCE_LABEL[source]}</h2>
    <dl className="cap-meta"><dt>Source</dt><dd>Nexus workspace</dd><dt>Required access</dt><dd>{SOURCE_LABEL[source]} in the agent’s scope</dd></dl>
    {view.availability === "ai-off" ? <p className="notice">AI is off for this agent. You can still change its tool settings.</p> : null}
    {view.availability === "model-without-tools" ? <p className="notice">Choose a tool-capable model to use these operations.</p> : null}
    <ul className="cap-operations" aria-label={`${SOURCE_LABEL[source]} operations`}>
      {operations.map(tool => <li key={tool.id}>
        <div><h3>{tool.name}</h3><p>{tool.input}</p><p>{tool.effect === "read" ? "Reads workspace data" : "Drafts a change for your decision"} · {tool.inScope ? (tool.enabled ? "Enabled" : "Disabled") : "Outside agent scope"}</p></div>
        <Toggle label={`Enable ${tool.name.toLowerCase()}`} checked={tool.enabled} disabled={!tool.inScope || change.isPending} onChange={enabled => change.mutate({ id: tool.id, enabled })} />
      </li>)}
    </ul>
    {change.error ? <><ErrorNote error={change.error} /><button className="btn btn-sm" type="button" onClick={() => { change.reset(); void refresh(); }}>Reload tool settings</button></> : null}
  </>;
}

export function CapabilitiesPage({ workspaceId, workspaceRoot }: { workspaceId: string; workspaceRoot: string }) {
  const client = useQueryClient();
  const rosterQuery = new URLSearchParams({ workspaceId }).toString();
  const roster = useQuery({ queryKey: ["agent-roster", workspaceId, workspaceRoot], queryFn: () => api.get<{ agents: AgentProfile[] }>(`/agents?${rosterQuery}`), retry: false });
  const [chosen, choose] = useState("");
  const [tab, setTab] = useState<"Skills" | "Tools" | "Connectors">("Skills");
  const [view, setView] = useState<"installed" | "browse">("installed");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Selection | null>(null);
  const openFrom = useRef<HTMLButtonElement | null>(null);
  const detail = useRef<HTMLElement>(null);
  const agents = roster.data?.agents ?? [];
  const active = agents.find(agent => agent.id === chosen) ?? agents[0];
  const agentId = active?.id ?? "";
  const workspaceQuery = new URLSearchParams({ workspaceId, workspaceRoot }).toString();
  const contextPath = `/agents/${agentId}/context`;
  const context = useQuery({ queryKey: ["agent-context", rosterQuery, agentId], queryFn: () => api.get<AgentContextView>(`${contextPath}?${rosterQuery}`), enabled: !!active, retry: false });
  const tools = useQuery({ queryKey: ["capabilities", workspaceId, workspaceRoot, agentId], queryFn: () => api.get<CapabilityView>(`/capabilities?${workspaceQuery}&agentId=${agentId}`), enabled: !!active, retry: false });
  const external = useQuery({ queryKey: ["skill-installs", workspaceId, workspaceRoot], queryFn: () => api.get<{ installed: InstalledSkillView[] }>(`/skill-installs?${workspaceQuery}`), enabled: !!active, retry: false });
  const telegram = useMessagingConnection("telegram", workspaceId, workspaceRoot, tab === "Connectors");
  const discord = useMessagingConnection("discord", workspaceId, workspaceRoot, tab === "Connectors");
  useEffect(() => { if (selected) detail.current?.focus(); }, [selected]);
  const needle = search.trim().toLocaleLowerCase("en-GB");
  const matches = (value: string) => value.toLocaleLowerCase("en-GB").includes(needle);
  const open = (item: Selection, element: HTMLButtonElement) => { openFrom.current = element; setSelected(item); };
  const back = () => { setSelected(null); requestAnimationFrame(() => openFrom.current?.focus()); };
  const sources = AGENT_SOURCES.filter(source => tools.data?.tools.some(tool => tool.source === source && matches(`Nexus ${SOURCE_LABEL[source]} ${tool.name} ${tool.inScope ? "" : "outside scope"} ${tool.enabled ? "enabled" : "disabled"}`)));
  const installed = external.data?.installed ?? [];
  const remoteFor = (path: string) => installed.find(item => item.path === path);
  const skills = (context.data?.skills ?? []).filter(skill => matches(`${skillName(skill.path)} ${remoteFor(skill.path) ? `${remoteFor(skill.path)!.source.owner} ${remoteFor(skill.path)!.metadata.description}` : "workspace Markdown"}`));
  const names = useMemo(() => new Set((context.data?.skills ?? []).map(skill => skillName(skill.path))), [context.data]);
  const selectedCount = context.data?.skills.filter(skill => skill.selected).length ?? 0;
  const remote = selected?.kind === "skill" ? remoteFor(selected.path) : undefined;
  const toggle = useMutation({
    mutationFn: ({ path, enabled }: { path: string; enabled: boolean; quiet?: boolean }) => {
      const paths = new Set(context.data?.skills.filter(item => item.selected).map(item => item.path));
      if (enabled) paths.add(path); else paths.delete(path);
      return api.put(`${contextPath}/skills?${rosterQuery}`, { paths: [...paths], baseRevision: context.data?.selectionRevision ?? null });
    },
    onSuccess: async (_, { path, enabled, quiet }) => {
      await context.refetch();
      if (quiet) return;
      notify(`${enabled ? "Switched on" : "Switched off"} “${skillName(path)}”`, {
        undo: () => toggle.mutateAsync({ path, enabled: !enabled, quiet: true }), redo: () => toggle.mutateAsync({ path, enabled, quiet: true }),
      });
    },
  });
  const refreshSkills = async () => {
    await Promise.all([client.invalidateQueries({ queryKey: ["agent-context"] }), external.refetch(), client.invalidateQueries({ queryKey: ["note"] })]);
  };
  const onSaved = async (item: InstalledSkill) => {
    await refreshSkills();
    setView("installed"); setSelected({ kind: "skill", path: item.path });
    notify(`${item.metadata.name} is installed and switched off. Switch it on for each agent that should use it.`);
  };
  const onRemoved = async (preserved: boolean) => {
    await refreshSkills(); setSelected(null);
    notify(preserved ? "Uninstalled. Your edited Markdown remains in Notes." : "Uninstalled and disabled for all agents.");
  };
  // Add examples writes three skills and switches them on for the agent in view, or for an
  // example agent when there is none (Will, 4 December 2026).
  const examples = useMutation({
    mutationFn: () => addExampleSkills(workspaceId, active),
    onSuccess: async ({ skills: added, agent, added: newAgent }) => {
      await Promise.all([client.invalidateQueries({ queryKey: ["agent-roster"] }), refreshSkills()]);
      setView("installed"); setTab("Skills");
      notify(`Added ${added} example skills${newAgent ? ` and the agent ${agent}` : ""}, switched on for ${agent}`);
    },
    onError: (error) => notify(`Could not add the examples: ${errorMessage(error)}`, { tone: "error" }),
  });
  const addExamples = <button type="button" className="btn btn-primary" disabled={examples.isPending} onClick={() => examples.mutate()}>
    <Icon name="plus" />{examples.isPending ? "Adding examples" : "Add examples"}</button>;
  const count = (kind: "Skills" | "Tools" | "Connectors") => kind === "Skills" ? context.data?.skills.length : kind === "Tools" ? tools.data?.tools.filter(tool => tool.enabled).length : undefined;

  return <section className="page capability-page" aria-labelledby="cap-title">
    <header className="page-head"><div><h1 id="cap-title">Capabilities</h1><p className="sub">The skills, tools and connectors each workspace agent can use.</p></div>
      {agents.length ? <label className="cap-agent">Workspace agent<select className="input" value={agentId} onChange={event => { choose(event.target.value); setSelected(null); }}>
        {agents.map(agent => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
      </select></label> : null}
    </header>
    {roster.isPending ? <p role="status">Loading agents…</p> : null}
    {roster.error ? <><ErrorNote error={roster.error} /><button type="button" className="btn" onClick={() => void roster.refetch()}>Reload agents</button></> : null}
    {roster.isSuccess && !agents.length ? <div className="cap-empty-state">
      <span className="cap-empty-mark" aria-hidden="true"><Icon name="bookmark" /></span>
      <h2>No agents yet</h2>
      <p>Skills, tools and connectors belong to a workspace agent. Add one in Agents, or add examples: {new Intl.ListFormat("en-GB").format(EXAMPLE_SKILLS.map(skill => skill.name))}, switched on for a Project tracker agent.</p>
      <div className="row">{addExamples}<Link to="/agents" className="btn">Open Agents</Link></div>
    </div> : null}
    {active ? <>
      <div className="cap-toolbar">
        <div className="cap-tabs" role="group" aria-label="Capability type">{(["Skills", "Tools", "Connectors"] as const).map(kind => (
          <button type="button" key={kind} aria-pressed={tab === kind} onClick={() => { setTab(kind); setSearch(""); setSelected(null); }}>
            {kind}{count(kind) !== undefined ? <span className="cap-count" aria-hidden="true">{count(kind)}</span> : null}
          </button>
        ))}</div>
        {tab === "Skills" ? <div className="seg" role="group" aria-label="Skill view">
          <button type="button" aria-pressed={view === "installed"} onClick={() => { setView("installed"); setSelected(null); }}>Installed skills</button>
          <button type="button" aria-pressed={view === "browse"} onClick={() => { setView("browse"); setSelected(null); }}>Browse skills</button>
        </div> : null}
        {(tab === "Tools" || (tab === "Skills" && view === "installed" && (context.data?.skills.length ?? 0) > 0)) ? <label className="cap-search"><Icon name="search" /><input type="search" className="input" aria-label={`Search ${tab.toLowerCase()}`} placeholder={`Search ${tab.toLowerCase()}`} value={search} onChange={event => setSearch(event.target.value)} /></label> : null}
      </div>
      {tab === "Connectors" ? <div className="cap-connectors">{(["telegram", "discord"] as const).map(platform => {
        const state = ({ telegram, discord })[platform];
        const connection = state.data?.connection;
        return <section className="cap-external cap-connector" aria-label={`${channelName[platform]} connector`} key={platform}><h2><PlatformMark platform={platform} size={28} />{channelName[platform]}</h2>
          {state.error ? <ErrorNote error={state.error} /> : <p>{connection ? `${connection.username} · ${connection.peer ? "Private chat paired" : "Awaiting pairing"}` : "Connect a personal bot in Messaging."}</p>}
          <Link className="btn" to={`/messaging?platform=${platform}`}>Open {channelName[platform]} in Messaging</Link></section>;
      })}</div>
      : tab === "Skills" && view === "browse" ? <SkillBrowser query={workspaceQuery} workspaceId={workspaceId} installed={names} onSaved={onSaved} />
      : tab === "Skills" && context.data && !context.data.skills.length ? <div className="cap-empty-state">
        <span className="cap-empty-mark" aria-hidden="true"><Icon name="bookmark" /></span>
        <h2>{active.name} has no skills yet</h2>
        <p>A skill teaches an agent a procedure: a status report, meeting notes or a stand-up. Add one from the recommendations, any skills hub or GitHub, or write your own in Agents.</p>
        <div className="row">
          <button type="button" className="btn btn-primary" onClick={() => setView("browse")}><Icon name="plus" />Add a skill</button>
          {addExamples}
          <Link to="/agents" className="btn">Write one in Agents</Link>
        </div>
      </div>
      : <div className={`cap-layout${selected ? " has-detail" : ""}`}>
        <section className="cap-list" aria-label={tab === "Skills" ? "Installed skills" : "Tool groups"}>
          {(tab === "Skills" ? context : tools).isPending ? <p role="status">Loading {tab.toLowerCase()}…</p> : null}
          {(tab === "Skills" ? context : tools).isError ? <><ErrorNote error={(tab === "Skills" ? context : tools).error} /><button type="button" className="btn" onClick={() => void (tab === "Skills" ? context : tools).refetch()}>Retry</button></> : null}
          {tab === "Skills" && context.data ? <>{skills.length ? <ul>{skills.map(skill => {
            const from = remoteFor(skill.path);
            const name = skillName(skill.path);
            return <li key={skill.path} className="cap-skill-row">
              <button type="button" className="cap-row" aria-pressed={selected?.kind === "skill" && selected.path === skill.path} onClick={event => open({ kind: "skill", path: skill.path }, event.currentTarget)}>
                <span>{name}</span><small>{!skill.available ? "Missing file" : from ? `${from.source.owner}/${from.source.repository}` : "Written in Nexus"}</small>
              </button>
              <Toggle size="sm" label={`Use ${name} for ${active.name}`} checked={skill.selected}
                title={!skill.selected && selectedCount >= SKILL_SLOTS ? "An agent can use up to six skills" : undefined}
                disabled={toggle.isPending || (!skill.available && !skill.selected) || (!skill.selected && selectedCount >= SKILL_SLOTS)}
                onChange={enabled => toggle.mutate({ path: skill.path, enabled })} />
            </li>;
          })}</ul> : <p>No installed skills match your search.</p>}</> : null}
          {tab === "Tools" && tools.data ? <>{sources.length ? <ul>{sources.map(source => <li key={source}>
            <button type="button" className="cap-row" aria-pressed={selected?.kind === "tools" && selected.source === source} onClick={event => open({ kind: "tools", source }, event.currentTarget)}>
              <span>{SOURCE_LABEL[source]}</span><small>{tools.data.tools.filter(tool => tool.source === source && tool.enabled).length} enabled</small>
            </button>
          </li>)}</ul> : <p>No tools match your search.</p>}</> : null}
        </section>
        <section className="cap-detail" aria-label="Capability details" tabIndex={-1} ref={detail}>
          {selected ? <button className="icon-btn cap-back" type="button" aria-label={`Back to ${tab.toLowerCase()}`} onClick={back}><Icon name="chevron-left" /></button> : <p className="muted">Choose {tab === "Skills" ? "a skill" : "a tool group"} to see what it does.</p>}
          {selected?.kind === "skill" && context.data && active ? <SkillDetails key={selected.path} path={selected.path} agent={active} context={context.data} remote={remote} query={workspaceQuery}
            busy={toggle.isPending} onToggle={(path, enabled) => toggle.mutate({ path, enabled })} onSaved={onSaved} onRemoved={onRemoved} /> : null}
          {tab === "Skills" && (external.error || toggle.error) ? <>
            <ErrorNote error={external.error ?? toggle.error} />
            {toggle.error ? <button className="btn btn-sm" type="button" onClick={() => { toggle.reset(); void context.refetch(); }}>Reload selection</button> : null}
          </> : null}
          {selected?.kind === "tools" && tools.data ? <ToolDetails key={selected.source} source={selected.source} view={tools.data} endpoint={`/agents/${agentId}/capabilities?${workspaceQuery}`} refresh={() => client.invalidateQueries({ queryKey: ["capabilities", workspaceId, workspaceRoot, agentId] })} /> : null}
        </section>
      </div>}
    </> : null}
  </section>;
}
