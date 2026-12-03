import { AGENT_CONTEXT_LIMIT, GitSkillSource, type SkillCatalogueEntry, type SkillCollection, type SkillListing, type SkillRepositoryView } from "@nexus/schema";
import { z } from "zod";
import { NexusError } from "../errors";
import { fixtureOrigin, rawFile, repoPath, resolveCommit, sourceJson, utf8, wholeTree, type TreeEntry } from "./github";
import { parseSkill } from "./import";
import { parseSkillLink } from "./links";

// Recommended skills (DEC-110): openly licensed, short enough for an agent's context, and about
// the work Nexus agents do with notes, boards, calendars and briefs. Each is pinned to a commit
// checked on 3 December 2026; the preview still verifies every byte and the licence file.
const KNOWLEDGE = { owner: "anthropics", repository: "knowledge-work-plugins", ref: "7c79abd1e3d642ae1c56c128d65c9e818d121c33" };
const OBSIDIAN = { owner: "obsidianmd", repository: "obsidian-skills", ref: "9c9560a870fd490b0e1a847f2c8401a50e2d931d" };
const SKILLS = { owner: "anthropics", repository: "skills", ref: "6e83444ffacecd38b93d1be8381967de84a427f6" };
const MEETINGS = { owner: "Azure-Samples", repository: "agent-skills-dotnet-demo", ref: "6eb76d77b3c2990ddef8724b5571f5467b78ee27" };

const curated: SkillCatalogueEntry[] = [
  { id: "obsidian-markdown", name: "obsidian-markdown", title: "Linked Markdown notes", category: "Notes and writing", licence: "MIT", author: "Steph Ango",
    description: "Write notes with wikilinks, embeds, callouts and properties, so they connect in the graph.",
    source: { ...OBSIDIAN, path: "plugins/obsidian/skills/obsidian-markdown/SKILL.md" } },
  { id: "meeting-notes", name: "meeting-notes", title: "Meeting notes", category: "Notes and writing", licence: "MIT", author: "Bruno Capuano",
    description: "Summarise a transcript and pull out the decisions and actions.",
    source: { ...MEETINGS, path: "skills/meeting-notes/SKILL.md" } },
  { id: "process-doc", name: "process-doc", title: "Process document", category: "Notes and writing", licence: "Apache-2.0", author: "Anthropic",
    description: "Turn how something is done into a step-by-step procedure, with owners and exceptions.",
    source: { ...KNOWLEDGE, path: "operations/skills/process-doc/SKILL.md" } },
  { id: "status-report", name: "status-report", title: "Status report", category: "Projects and planning", licence: "Apache-2.0", author: "Anthropic",
    description: "A weekly or monthly update: what is on track, what is at risk and the decisions needed.",
    source: { ...KNOWLEDGE, path: "operations/skills/status-report/SKILL.md" } },
  { id: "standup", name: "standup", title: "Stand-up update", category: "Projects and planning", licence: "Apache-2.0", author: "Anthropic",
    description: "Yesterday, today and blockers, from the board's recent moves or a few rough notes.",
    source: { ...KNOWLEDGE, path: "engineering/skills/standup/SKILL.md" } },
  { id: "sprint-planning", name: "sprint-planning", title: "Sprint planning", category: "Projects and planning", licence: "Apache-2.0", author: "Anthropic",
    description: "Size the backlog against the time available, set a goal and separate must-haves from stretch work.",
    source: { ...KNOWLEDGE, path: "product-management/skills/sprint-planning/SKILL.md" } },
  { id: "risk-assessment", name: "risk-assessment", title: "Risk assessment", category: "Projects and planning", licence: "Apache-2.0", author: "Anthropic",
    description: "Rate risks by likelihood and impact, and suggest how to reduce each one.",
    source: { ...KNOWLEDGE, path: "operations/skills/risk-assessment/SKILL.md" } },
  { id: "research-synthesis", name: "research-synthesis", title: "Research synthesis", category: "Research and review", licence: "Apache-2.0", author: "Anthropic",
    description: "Distil interview notes, surveys or feedback into themes, insights and next steps.",
    source: { ...KNOWLEDGE, path: "design/skills/research-synthesis/SKILL.md" } },
  { id: "discernment-nudge", name: "discernment-nudge", title: "Check my reasoning", category: "Research and review", licence: "Apache-2.0", author: "Anthropic",
    description: "After advice, a plan or a draft, add two or three questions that help you test it before you act.",
    source: { ...SKILLS, path: "skills/discernment-nudge/SKILL.md" } },
];

const fixture: SkillCatalogueEntry[] = [
  { id: "lantern-round", name: "lantern-round", title: "Lantern round", category: "Projects and planning", licence: "MIT", author: "Fictional workshop",
    description: "Check the fictional lantern inventory.", source: { owner: "fictional", repository: "lantern-skills", ref: "main", path: "lantern-round/SKILL.md" } },
];

const same = (a: GitSkillSource, b: GitSkillSource) => a.owner.toLowerCase() === b.owner.toLowerCase()
  && a.repository.toLowerCase() === b.repository.toLowerCase() && a.path === b.path;

/** The author a recommended skill's catalogue entry names, for skills whose front matter has none. */
export function curatedAuthor(source: GitSkillSource): string | null {
  return curated.find(entry => same(entry.source, source))?.author ?? null;
}

export async function skillCatalogue(query: string): Promise<SkillCatalogueEntry[]> {
  if (fixtureOrigin()) await sourceJson("/catalogue", AbortSignal.timeout(5000), 10_000);
  const entries = fixtureOrigin() ? fixture : curated;
  const needle = query.toLocaleLowerCase("en-GB").trim();
  return entries.filter(entry => `${entry.title} ${entry.description} ${entry.category} ${entry.source.owner} ${entry.name}`.toLocaleLowerCase("en-GB").includes(needle));
}

const Repository = z.object({
  description: z.string().nullable().optional(), stargazers_count: z.number().optional(), default_branch: z.string().optional(),
  license: z.object({ spdx_id: z.string().nullable().optional() }).nullable().optional(),
});

const LIST_LIMIT = 120;
const count = new Intl.NumberFormat("en-GB");
const browsed = new Map<string, { view: SkillRepositoryView; at: number }>();

async function inParallel<T, R>(items: T[], limit: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) { const index = next++; results[index] = await work(items[index]!); }
  }));
  return results;
}

const installable = (path: string) => GitSkillSource.shape.path.safeParse(path).success;
const skillFolder = (path: string) => (path.split("/").at(-2) ?? "").toLowerCase();

/**
 * The SKILL.md files a listing shows, in order. Some repositories keep skills in tool folders
 * such as .claude/skills or .gemini/skills, which Nexus does not install from (each folder name
 * must start with a letter or digit). Those sorted first, so a popular collection opened on 67
 * skills Nexus could not install (Will, 3 December: Browse seemed to do nothing). So the skills
 * Nexus can install come first, and a copy it cannot install is left out when the same skill is
 * listed from another folder.
 */
export function listedSkillFiles<T extends Pick<TreeEntry, "path" | "type">>(entries: T[], prefix: string): T[] {
  const files = entries.filter(entry => entry.type === "blob" && /(^|\/)SKILL\.md$/.test(entry.path) && (!prefix || entry.path.startsWith(prefix + "/")));
  const available = new Set(files.filter(entry => installable(entry.path)).map(entry => skillFolder(entry.path)));
  return files.filter(entry => installable(entry.path) || !available.has(skillFolder(entry.path)))
    .sort((a, b) => Number(installable(b.path)) - Number(installable(a.path)) || a.path.localeCompare(b.path));
}

/** Lists the skills in a repository, or in one folder of it, from any link a hub gives. */
export async function browseSkills(input: string): Promise<SkillRepositoryView> {
  const link = parseSkillLink(input);
  if (!link) throw new NexusError("VALIDATION", "Paste a link from GitHub, skills.sh or Agent Skills Hub, or type owner/repository.");
  const signal = AbortSignal.timeout(25_000);
  const about = Repository.safeParse(await sourceJson(repoPath(link.owner, link.repository), signal));
  const meta = about.success ? about.data : {};
  const ref = link.ref ?? meta.default_branch ?? "HEAD";
  const { commit, tree } = await resolveCommit(link.owner, link.repository, ref, signal);
  const prefix = link.path ? (/(^|\/)SKILL\.md$/.test(link.path) ? link.path.split("/").slice(0, -1).join("/") : link.path) : "";
  const key = `${link.owner}/${link.repository}/${commit}/${prefix}`.toLowerCase();
  const kept = browsed.get(key);
  const view = kept && Date.now() - kept.at < 10 * 60_000 ? kept.view : await (async () => {
    const entries = await wholeTree(link.owner, link.repository, tree, signal);
    if (!entries) throw new NexusError("VALIDATION", "This repository is too large to list. Paste a link to the skill’s folder instead.");
    const found = listedSkillFiles(entries, prefix);
    const shown = found.slice(0, LIST_LIMIT);
    const skills = await inParallel(shown, 8, async (entry: TreeEntry): Promise<SkillListing> => {
      const folder = entry.path.split("/").at(-2) ?? link.repository;
      const listing: SkillListing = { path: entry.path, name: folder, description: null, size: entry.size ?? 0, problem: null };
      if (!GitSkillSource.shape.path.safeParse(entry.path).success) return { ...listing, problem: "Nexus cannot install a skill from this folder name." };
      if (entry.mode !== "100644") return { ...listing, problem: "This SKILL.md is a link or an executable file." };
      if ((entry.size ?? 0) > 65_536) return { ...listing, problem: "Larger than 64 KiB." };
      try {
        const text = utf8(await rawFile(link.owner, link.repository, commit, entry.path, signal, 65_536, entry.sha));
        const parsed = parseSkill(text, { whole: false });
        const problem = text.length > AGENT_CONTEXT_LIMIT ? `Too long for an agent: ${count.format(text.length)} characters, and the limit is ${count.format(AGENT_CONTEXT_LIMIT)}.`
          : parsed.name === folder ? null : "Its name does not match its folder.";
        return { ...listing, name: parsed.name, description: parsed.description, problem };
      } catch (error) {
        if (error instanceof NexusError && error.code === "CONFLICT") throw error;
        return { ...listing, problem: error instanceof NexusError ? error.message : "Nexus could not read this skill." };
      }
    });
    const result: SkillRepositoryView = {
      owner: link.owner, repository: link.repository, ref, commit, description: meta.description ?? null,
      stars: meta.stargazers_count ?? null, licence: meta.license?.spdx_id && meta.license.spdx_id !== "NOASSERTION" ? meta.license.spdx_id : null,
      skills, more: Math.max(0, found.length - shown.length), focus: null,
    };
    if (browsed.size >= 24) browsed.delete(browsed.keys().next().value!);
    browsed.set(key, { view: result, at: Date.now() });
    return result;
  })();
  const wanted = link.skill?.toLowerCase();
  const focus = view.skills.find(skill => link.path && (skill.path === link.path || skill.path === `${link.path}/SKILL.md`))
    ?? (wanted ? view.skills.find(skill => skill.name === wanted || skill.path.split("/").at(-2)?.toLowerCase() === wanted) : undefined);
  return { ...view, focus: focus?.path ?? null };
}

const Search = z.object({ items: z.array(z.object({
  name: z.string(), owner: z.object({ login: z.string() }), description: z.string().nullable(), stargazers_count: z.number(),
  pushed_at: z.string().nullable().optional(), license: z.object({ spdx_id: z.string().nullable().optional() }).nullable().optional(),
})).max(100) });
const searched = new Map<string, { list: SkillCollection[]; at: number }>();

// With nothing typed, the search leans towards the work Nexus agents do.
const STARTER = "notes OR planning OR writing OR productivity OR meetings";

/** Public GitHub repositories tagged agent-skills, most starred first. */
export async function skillCollections(query: string): Promise<SkillCollection[]> {
  const words = query.replace(/[^\p{L}\p{N}\s.-]/gu, " ").trim().split(/\s+/).filter(Boolean).slice(0, 6).join(" ");
  const q = `${words || STARTER} topic:agent-skills`;
  const kept = searched.get(q);
  if (kept && Date.now() - kept.at < 10 * 60_000) return kept.list;
  const result = Search.safeParse(await sourceJson(`/search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=20`, AbortSignal.timeout(12_000), 1_000_000));
  if (!result.success) throw new NexusError("CONFLICT", "GitHub returned a search result Nexus could not read.");
  const list = result.data.items.map(item => ({
    owner: item.owner.login, repository: item.name, description: item.description?.slice(0, 300) ?? null, stars: item.stargazers_count,
    licence: item.license?.spdx_id && item.license.spdx_id !== "NOASSERTION" ? item.license.spdx_id : null, updatedAt: item.pushed_at ?? null,
  }));
  if (searched.size >= 32) searched.delete(searched.keys().next().value!);
  searched.set(q, { list, at: Date.now() });
  return list;
}
