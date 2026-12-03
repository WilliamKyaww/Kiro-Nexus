// Turns what a person copies from a skills hub into a GitHub repository, an optional ref and an
// optional place inside it (DEC-110). Every hub Nexus recognises publishes skills from public
// GitHub repositories, so one verified transport serves them all: a link from GitHub itself,
// skills.sh, Agent Skills Hub, a raw file, a git clone address or an install command.

export interface SkillLink {
  owner: string;
  repository: string;
  /** A branch, tag or commit. Null means the repository's default branch. */
  ref: string | null;
  /** A folder or a SKILL.md path inside the repository, without leading or trailing slashes. */
  path: string | null;
  /** A skill named by the link (skills.sh, `owner/repo@skill`, `--skill name`), matched by folder or name. */
  skill: string | null;
}

const OWNER = /^[a-z0-9][a-z0-9-]{0,38}$/i;
const REPOSITORY = /^[a-z0-9_-][a-z0-9_.-]{0,99}$/i;
const REF = /^[a-z0-9][a-z0-9_./-]{0,119}$/i;
const SEGMENT = /^[a-z0-9_.-][a-z0-9_.-]{0,99}$/i;
const SKILL = /^[a-z0-9][a-z0-9_.-]{0,63}$/i;

function clean(owner: string | undefined, repository: string | undefined, rest: Partial<Omit<SkillLink, "owner" | "repository">> = {}): SkillLink | null {
  const repo = repository?.replace(/\.git$/i, "");
  if (!owner || !repo || !OWNER.test(owner) || !REPOSITORY.test(repo) || repo === "." || repo === "..") return null;
  const ref = rest.ref ?? null;
  if (ref !== null && (!REF.test(ref) || ref.includes("..") || ref.endsWith("/") || ref.includes("//"))) return null;
  const path = rest.path?.replace(/^\/+|\/+$/g, "") || null;
  if (path !== null && (path.length > 240 || path.split("/").some(part => !SEGMENT.test(part) || part === "." || part === ".."))) return null;
  const skill = rest.skill ?? null;
  if (skill !== null && !SKILL.test(skill)) return null;
  return { owner, repository: repo, ref, path, skill };
}

function decode(part: string) {
  try { return decodeURIComponent(part); } catch { return part; }
}

function fromUrl(url: URL): SkillLink | null {
  const parts = url.pathname.split("/").filter(Boolean).map(decode);
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  if (host === "github.com") {
    const [owner, repository, kind, ref, ...rest] = parts;
    if (kind === "tree" || kind === "blob") return clean(owner, repository, { ref: ref ?? null, path: rest.join("/") || null });
    if (kind === undefined) return clean(owner, repository);
    return null;
  }
  if (host === "raw.githubusercontent.com") {
    const [owner, repository, ...rest] = parts;
    // Raw links name a ref either directly or as refs/heads/<branch> or refs/tags/<tag>.
    const named = rest[0] === "refs" && (rest[1] === "heads" || rest[1] === "tags");
    const ref = named ? rest[2] : rest[0];
    return clean(owner, repository, { ref: ref ?? null, path: rest.slice(named ? 3 : 1).join("/") || null });
  }
  if (host === "skills.sh") {
    const [owner, repository, skill] = parts;
    return clean(owner, repository, { skill: skill ?? null });
  }
  if (host === "agentskillshub.top") {
    const [kind, owner, repository] = parts;
    return kind === "skill" ? clean(owner, repository) : null;
  }
  return null;
}

/** Parses a pasted link, address or command. Returns null when nothing in it names a GitHub repository. */
export function parseSkillLink(input: string): SkillLink | null {
  let text = input.trim().replace(/^["'<]+|[">']+$/g, "");
  if (!text || text.length > 600) return null;
  // Install commands: `npx skills add <source> [--skill name]`, `/plugin marketplace add owner/repo`.
  const command = /^(?:npx\s+(?:-y\s+)?skills(?:@\S+)?\s+add|\/?plugin\s+marketplace\s+add|claude\s+plugin\s+marketplace\s+add|git\s+clone)\s+(\S+)(.*)$/i.exec(text);
  let skill: string | null = null;
  if (command) {
    text = command[1]!;
    skill = /--skill(?:=|\s+)([^\s"']+)/i.exec(command[2] ?? "")?.[1] ?? null;
  }
  const ssh = /^git@github\.com:([^/\s]+)\/([^/\s]+?)(?:\.git)?$/i.exec(text);
  if (ssh) return clean(ssh[1], ssh[2], { skill });
  if (/^https?:\/\//i.test(text) || /^(?:www\.)?(?:github\.com|raw\.githubusercontent\.com|skills\.sh|agentskillshub\.top)\//i.test(text)) {
    let url: URL;
    try { url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`); } catch { return null; }
    const link = fromUrl(url);
    return link && skill && !link.skill ? { ...link, skill } : link;
  }
  // owner/repo, owner/repo@skill or owner/repo/path/to/folder.
  const short = /^([^/\s@]+)\/([^/\s@]+)(?:@([^/\s]+)|\/(\S+))?$/.exec(text);
  if (short) return clean(short[1], short[2], { path: short[4] ?? null, skill: short[3] ?? skill });
  return null;
}
