import type { AgentContextView, AgentFields, AgentProfile, WriteAgentJob } from "@nexus/schema";
import { ApiError, api } from "../api";

/**
 * Examples for an empty Agents, Scheduled jobs or Capabilities page (Will, 4 December 2026: "have
 * a button where if the user clicks some present agents, scheduling and capabilities are
 * placed/populated. This is so that the demo can be easier"). Each page's Add examples fills that
 * page only. A morning brief needs an agent, so it adds the Morning briefer when there is none,
 * and skills are switched on for an agent, so they add the Project tracker when there is none.
 * Nexus wrote every word here, and nothing is fetched: the examples work offline.
 */
export const EXAMPLE_AGENTS: AgentFields[] = [
  {
    name: "Morning briefer", avatar: "amber", model: null,
    persona: "You write a short morning brief. Read today's calendar, timetable and open issues, then say what is on, what is due and one thing to prepare. Keep it under 150 words and name the notes and issues you used.",
    scope: { notes: true, issues: true, calendar: true, timetable: true },
  },
  {
    name: "Project tracker", avatar: "blue", model: null,
    persona: "You keep the boards honest. Find issues that are overdue, stalled or without an owner, and actions in meeting notes that have no issue yet. Say what to do next, most urgent first. Suggest changes; never make them.",
    scope: { notes: true, issues: true, calendar: false, timetable: false },
  },
  {
    name: "Note gardener", avatar: "leaf-green", model: null,
    persona: "You look after the notes. Find notes with no links, notes that cover the same ground and long sections that would read better as notes of their own. Suggest links and merges, and quote the lines you mean.",
    scope: { notes: true, issues: false, calendar: false, timetable: false },
  },
];

export const EXAMPLE_SKILLS: Array<{ name: string; content: string }> = [
  { name: "Meeting notes", content: `# Meeting notes

Use this when the user asks you to tidy, summarise or check the notes from a meeting.

## Steps

1. Find the meeting's date, who was there and what it was for. Say which of these the notes leave out.
2. List the decisions, one sentence each, in the note's own words.
3. List the actions as tasks: what, who and by when. Leave out an owner or a date rather than guess one.
4. Check each action against the board, and say which ones have no issue yet.
5. End with the questions the meeting left open.

## Checks

- Quote decisions; never invent one.
- Keep the summary shorter than the notes.
` },
  { name: "Status report", content: `# Status report

Use this for a weekly or project status report.

## Steps

1. Read the project's board: what reached Done this week, what is in progress and what is blocked.
2. Read the week's meeting notes for decisions and risks.
3. Write four short sections: Done, In progress, Blocked (with what would unblock each) and Next.
4. Put the one thing the reader must act on first, in bold.

## Checks

- Name each issue by its key, such as NEX-12.
- Write "No change" in a section rather than pad it.
` },
  { name: "Weekly review", content: `# Weekly review

Use this at the end of a week, or when the user asks how the week went.

## Steps

1. Look back: the week's calendar and timetable, the issues closed and the notes written.
2. Name three things that went well and one that slipped, with the reason.
3. Look ahead: next week's deadlines and events, and the three tasks that matter most.
4. Suggest one change to try next week.

## Checks

- Give dates and times from the calendar, in the workspace's time zone.
- Keep it to one screen.
` },
];

const rosterOf = async (workspaceId: string) => (await api.get<{ agents: AgentProfile[] }>(`/agents?${new URLSearchParams({ workspaceId })}`)).agents;
const addAgent = (workspaceId: string, fields: AgentFields) => api.post<AgentProfile>(`/agents?${new URLSearchParams({ workspaceId })}`, fields);

/** The named example agent, added if the workspace has none of that name. */
async function exampleAgent(workspaceId: string, name: string): Promise<AgentProfile> {
  const existing = (await rosterOf(workspaceId)).find(agent => agent.name === name);
  return existing ?? addAgent(workspaceId, EXAMPLE_AGENTS.find(agent => agent.name === name)!);
}

/** Adds the example agents that the workspace does not have yet, and returns how many it added. */
export async function addExampleAgents(workspaceId: string): Promise<number> {
  const names = new Set((await rosterOf(workspaceId)).map(agent => agent.name));
  let added = 0;
  for (const fields of EXAMPLE_AGENTS) if (!names.has(fields.name)) { await addAgent(workspaceId, fields); added += 1; }
  return added;
}

/** Adds a daily morning brief, an evening plan and a Friday review, and the brief's agent if needed. */
export async function addExampleJobs(workspaceId: string, workspaceRoot: string, timeZone: string): Promise<{ jobs: number; agent: string | null }> {
  const before = new Set((await rosterOf(workspaceId)).map(agent => agent.name));
  const briefer = await exampleAgent(workspaceId, "Morning briefer");
  const base = { timeZone, destination: "local" as const, enabled: true, baseRevision: null };
  const jobs: WriteAgentJob[] = [
    { ...base, name: "Morning brief", kind: "morning_brief", agentId: briefer.id, prompt: "", recurrence: { type: "daily" }, time: "08:00" },
    { ...base, name: "Plan tomorrow", kind: "reminder", agentId: null, category: "life_admin", recurrence: { type: "daily" }, time: "21:00",
      prompt: "Plan tomorrow: check the calendar and choose the three tasks that matter most." },
    { ...base, name: "Weekly review", kind: "reminder", agentId: null, category: "work", recurrence: { type: "weekly", weekday: 5 }, time: "16:00",
      prompt: "Weekly review: tick off what is done, move what slipped and note one thing to change next week." },
  ];
  const query = new URLSearchParams({ workspaceId, workspaceRoot });
  for (const job of jobs) await api.post(`/agent-jobs?${query}`, job);
  return { jobs: jobs.length, agent: before.has(briefer.name) ? null : briefer.name };
}

/**
 * Writes the example skills into the workspace's skill library (Agent context/Skills) and switches
 * them on for the agent given, or for the Project tracker, added if there is no agent.
 */
export async function addExampleSkills(workspaceId: string, agent?: AgentProfile): Promise<{ skills: number; agent: string; added: boolean }> {
  const query = new URLSearchParams({ workspaceId });
  const had = agent ? true : (await rosterOf(workspaceId)).some(item => item.name === "Project tracker");
  const owner = agent ?? await exampleAgent(workspaceId, "Project tracker");
  const root = `/agents/${owner.id}/context`;
  const paths: string[] = [];
  for (const skill of EXAMPLE_SKILLS) {
    try { paths.push((await api.post<{ path: string }>(`${root}/skills?${query}`, skill)).path); }
    catch (error) {
      // A note of that name is kept as it is, and switched on as the example would be.
      if (error instanceof ApiError && error.code === "EXISTS") paths.push(`Agent context/Skills/${skill.name}.md`);
      else throw error;
    }
  }
  const context = await api.get<AgentContextView>(`${root}?${query}`);
  const selected = context.skills.filter(skill => skill.selected).map(skill => skill.path);
  const next = [...new Set([...selected, ...paths])].slice(0, 6);
  await api.put(`${root}/skills?${query}`, { paths: next, baseRevision: context.selectionRevision });
  return { skills: paths.length, agent: owner.name, added: !had };
}
