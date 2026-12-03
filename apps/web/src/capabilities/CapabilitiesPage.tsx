import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import { AGENT_SOURCES, type AgentContextView, type AgentProfile, type AgentSource, type CapabilityTool, type CapabilityView, type InstalledSkill } from "@nexus/schema";
import { SOURCE_LABEL } from "../agents/AgentDialogs";
import { api, notePathParam } from "../api";
import { ErrorNote } from "../components/ErrorNote";
import { Icon } from "../components/Icon";
import { Toggle } from "../components/Toggle";
import { channelName, useMessagingConnection } from "../messaging/MessagingPage";
import { InstalledExternalSkill, SkillDiscovery, type InstalledSkillView } from "./SkillDiscovery";
import "./capabilities.css";

type Selection = { kind: "skill"; path: string } | { kind: "tools"; source: AgentSource };
const skillName = (path: string) => path.split("/").at(-1)?.replace(/\.md$/i, "") ?? path;

function SkillDetails({ path, context, endpoint, refresh, imported }: {
  path: string; context: AgentContextView; endpoint: string; refresh: () => Promise<unknown>; imported: boolean;
}) {
  const skill = context.skills.find(item => item.path === path);
  const note = useQuery({ queryKey: ["note", path], queryFn: () => api.get<{ content: string }>(`/notes/content?${new URLSearchParams({ path })}`), enabled: skill?.available === true });
  const change = useMutation({ mutationFn: (enabled: boolean) => {
    const paths = new Set(context.skills.filter(item => item.selected).map(item => item.path));
    if (enabled) paths.add(path); else paths.delete(path);
    return api.put(endpoint, { paths: [...paths], baseRevision: context.selectionRevision });
  }, onSuccess: refresh });
  if (!skill) return <p>This skill is unavailable.</p>;
  return <>
    <div className="cap-detail-head"><h2>{skillName(path)}</h2><Toggle label={`Enable ${skillName(path)}`} checked={skill.selected} disabled={change.isPending || (!skill.available && !skill.selected)} onChange={enabled => change.mutate(enabled)} /></div>
    <dl className="cap-meta"><dt>Source</dt><dd>{imported ? "Imported GitHub Markdown" : "Workspace Markdown"}</dd><dt>Availability</dt><dd>{skill.available ? "Installed" : "Missing file"}</dd><dt>Selection</dt><dd>{skill.selected ? "Enabled for this agent" : "Disabled for this agent"}</dd></dl>
    {skill.available ? <div className="row"><Link to={notePathParam(path)} className="btn btn-sm">Open in Notes</Link></div> : null}
    {note.isPending && skill.available ? <p role="status">Loading skill…</p> : null}
    {note.data ? <pre className="cap-skill-text">{note.data.content}</pre> : null}
    {note.error ? <ErrorNote error={note.error} /> : null}
    {change.error ? <><ErrorNote error={change.error} /><button className="btn btn-sm" type="button" onClick={() => { change.reset(); void refresh(); }}>Reload selection</button></> : null}
  </>;
}

function ToolDetails({ source, view, endpoint, refresh }: {
  source: AgentSource; view: CapabilityView; endpoint: string; refresh: () => Promise<unknown>;
}) {
  const change = useMutation({ mutationFn: ({ id, enabled }: { id: CapabilityTool["id"]; enabled: boolean }) => api.patch(endpoint, { id, enabled, baseRevision: view.revision }), onSuccess: refresh });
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
  const [discover, setDiscover] = useState(false);
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Selection | null>(null);
  const openFrom = useRef<HTMLButtonElement | null>(null);
  const detail = useRef<HTMLElement>(null);
  const agents = roster.data?.agents ?? [];
  const active = agents.find(agent => agent.id === chosen) ?? agents[0];
  const agentId = active?.id ?? "";
  const workspaceQuery = new URLSearchParams({ workspaceId, workspaceRoot }).toString();
  const contextPath = `/agents/${agentId}/context`;
  const context = useQuery({ queryKey: ["agent-context", rosterQuery, agentId], queryFn: () => api.get<AgentContextView>(`${contextPath}?${rosterQuery}`), enabled: !!active && tab === "Skills", retry: false });
  const tools = useQuery({ queryKey: ["capabilities", workspaceId, workspaceRoot, agentId], queryFn: () => api.get<CapabilityView>(`/capabilities?${workspaceQuery}&agentId=${agentId}`), enabled: !!active && tab === "Tools", retry: false });
  const external = useQuery({ queryKey: ["skill-installs", workspaceId, workspaceRoot], queryFn: () => api.get<{ installed: InstalledSkillView[] }>(`/skill-installs?${workspaceQuery}`), enabled: !!active && tab === "Skills", retry: false });
  const telegram = useMessagingConnection("telegram", workspaceId, workspaceRoot, tab === "Connectors");
  const discord = useMessagingConnection("discord", workspaceId, workspaceRoot, tab === "Connectors");
  useEffect(() => { if (selected) detail.current?.focus(); }, [selected]);
  const needle = search.trim().toLocaleLowerCase("en-GB");
  const matches = (value: string) => value.toLocaleLowerCase("en-GB").includes(needle);
  const open = (item: Selection, element: HTMLButtonElement) => { openFrom.current = element; setSelected(item); };
  const back = () => { setSelected(null); requestAnimationFrame(() => openFrom.current?.focus()); };
  const sources = AGENT_SOURCES.filter(source => tools.data?.tools.some(tool => tool.source === source && matches(`Nexus ${SOURCE_LABEL[source]} ${tool.name} ${tool.inScope ? "" : "outside scope"} ${tool.enabled ? "enabled" : "disabled"}`)));
  const skills = (context.data?.skills ?? []).filter(skill => matches(`${skillName(skill.path)} workspace Markdown`));
  const remote = selected?.kind === "skill" ? external.data?.installed.find(item => item.path === selected.path) : undefined;
  const refreshSkills = async () => {
    await Promise.all([client.invalidateQueries({ queryKey: ["agent-context"] }), external.refetch(), client.invalidateQueries({ queryKey: ["note"] })]);
  };
  const onSaved = async (item: InstalledSkill) => {
    await refreshSkills();
    setDiscover(false); setSelected({ kind: "skill", path: item.path });
    setNotice("Skill library updated.");
  };

  return <section className="page capability-page" aria-labelledby="cap-title">
    <header className="page-head"><div><h1 id="cap-title">Capabilities</h1><p className="sub">Inspect the skills and tools available to a workspace agent.</p></div>
      {agents.length ? <label className="cap-agent">Workspace agent<select className="input" value={agentId} onChange={event => { choose(event.target.value); setSelected(null); }}>
        {agents.map(agent => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
      </select></label> : null}
    </header>
    {roster.isPending ? <p role="status">Loading agents…</p> : null}
    {roster.error ? <><ErrorNote error={roster.error} /><button type="button" className="btn" onClick={() => void roster.refetch()}>Reload agents</button></> : null}
    {roster.isSuccess && !agents.length ? <p>Create a workspace agent to manage capabilities. <Link to="/agents">Open Agents</Link></p> : null}
    {active ? <>
      <div className="cap-toolbar">
        <div className="seg" role="group" aria-label="Capability type">{(["Skills", "Tools", "Connectors"] as const).map(kind => <button type="button" key={kind} aria-pressed={tab === kind} onClick={() => { setTab(kind); setSearch(""); setSelected(null); setDiscover(false); }}>{kind}</button>)}</div>
        {!discover && tab !== "Connectors" ? <label className="cap-search"><Icon name="search" /><input type="search" className="input" aria-label={`Search ${tab.toLowerCase()}`} placeholder={`Search ${tab.toLowerCase()}`} value={search} onChange={event => setSearch(event.target.value)} /></label> : null}
        {tab === "Skills" ? <button type="button" className="btn" onClick={() => { setDiscover(value => !value); setSelected(null); }}>
          {discover ? "Installed skills" : "Discover skills"}</button> : null}
      </div>
      {notice ? <p role="status" className="muted">{notice}</p> : null}
      {tab === "Connectors" ? (["telegram", "discord"] as const).map(platform => {
        const view = ({ telegram, discord })[platform];
        const connection = view.data?.connection;
        return <section className="cap-external" aria-label={`${channelName[platform]} connector`} key={platform}><h2>{channelName[platform]}</h2>
          {view.error ? <ErrorNote error={view.error} /> : <p>{connection ? `${connection.username} · ${connection.peer ? "Private chat paired" : "Awaiting pairing"}` : "Connect a personal bot in Messaging."}</p>}
          <Link className="btn" to={`/messaging?platform=${platform}`}>Open {channelName[platform]} in Messaging</Link></section>;
      })
      : discover ? <SkillDiscovery query={workspaceQuery} onSaved={onSaved} /> : <div className={`cap-layout${selected ? " has-detail" : ""}`}>
        <section className="cap-list" aria-label={tab === "Skills" ? "Installed skills" : "Tool groups"}>
          {(tab === "Skills" ? context : tools).isPending ? <p role="status">Loading {tab.toLowerCase()}…</p> : null}
          {(tab === "Skills" ? context : tools).isError ? <><ErrorNote error={(tab === "Skills" ? context : tools).error} /><button type="button" className="btn" onClick={() => void (tab === "Skills" ? context : tools).refetch()}>Retry</button></> : null}
          {tab === "Skills" && context.data ? <>{skills.length ? <ul>{skills.map(skill => <li key={skill.path}>
            <button type="button" className="cap-row" aria-pressed={selected?.kind === "skill" && selected.path === skill.path} onClick={event => open({ kind: "skill", path: skill.path }, event.currentTarget)}>
              <span>{skillName(skill.path)}</span><small>{skill.available ? (skill.selected ? "Enabled" : "Installed") : "Missing file"}</small>
            </button>
          </li>)}</ul> : <p>{needle ? "No installed skills match your search." : "No skills installed. Add a Markdown skill from Agents."}</p>}</> : null}
          {tab === "Tools" && tools.data ? <>{sources.length ? <ul>{sources.map(source => <li key={source}>
            <button type="button" className="cap-row" aria-pressed={selected?.kind === "tools" && selected.source === source} onClick={event => open({ kind: "tools", source }, event.currentTarget)}>
              <span>{SOURCE_LABEL[source]}</span><small>{tools.data.tools.filter(tool => tool.source === source && tool.enabled).length} enabled</small>
            </button>
          </li>)}</ul> : <p>No tools match your search.</p>}</> : null}
        </section>
        <section className="cap-detail" aria-label="Capability details" tabIndex={-1} ref={detail}>
          {selected ? <button className="icon-btn icon-btn-line cap-back" type="button" aria-label={`Back to ${tab.toLowerCase()}`} onClick={back}><Icon name="chevron-left" /></button> : <p className="muted">Choose {tab === "Skills" ? "an installed skill" : "a tool group"} to inspect it.</p>}
          {selected?.kind === "skill" && context.data ? <SkillDetails key={selected.path} path={selected.path} context={context.data} endpoint={`${contextPath}/skills?${rosterQuery}`} imported={!!remote} refresh={() => context.refetch()} /> : null}
          {remote ? <InstalledExternalSkill key={remote.id} item={remote} query={workspaceQuery} onSaved={onSaved} onRemoved={async preserved => {
            await refreshSkills(); setSelected(null); setNotice(preserved ? "Uninstalled. Your edited Markdown remains in Notes." : "Uninstalled and disabled for all agents.");
          }} /> : null}
          {tab === "Skills" && external.error ? <ErrorNote error={external.error} /> : null}
          {selected?.kind === "tools" && tools.data ? <ToolDetails key={selected.source} source={selected.source} view={tools.data} endpoint={`/agents/${agentId}/capabilities?${workspaceQuery}`} refresh={() => client.invalidateQueries({ queryKey: ["capabilities", workspaceId, workspaceRoot, agentId] })} /> : null}
        </section>
      </div>}
    </> : null}
  </section>;
}
