// GitHub links as Manuscript shows them (Will, 3 December, DEC-123): the GitHub mark and a short
// name instead of the whole address.

const decode = (part: string) => { try { return decodeURIComponent(part); } catch { return part; } };

/**
 * A GitHub address as a short name: the repository, with its branch, or a folder or file in it
 * and the repository; an issue, pull request or discussion as repository#number; a commit as
 * repository@abc1234; an account by its name. Null for anything not on github.com.
 */
export function githubLabel(href: string): string | null {
  let url: URL;
  try { url = new URL(href); } catch { return null; }
  if (!/^https?:$/.test(url.protocol) || !/^(www\.)?github\.com$/i.test(url.hostname)) return null;
  const parts = url.pathname.split("/").filter(Boolean).map(decode);
  const [owner, repo, kind, ...rest] = parts;
  if (!owner) return "GitHub";
  if (!repo) return owner;
  const name = repo.replace(/\.git$/i, "");
  if (!kind) return name;
  if (["issues", "pull", "discussions"].includes(kind) && /^\d+$/.test(rest[0] ?? "")) return `${name}#${rest[0]}`;
  if ((kind === "tree" || kind === "blob") && rest[0]) return rest.length > 1 ? `${rest.at(-1)} · ${name}` : `${name} (${rest[0]})`;
  if (kind === "commit" && rest[0]) return `${name}@${rest[0].slice(0, 7)}`;
  if (kind === "releases" && rest[0] === "tag" && rest[1]) return `${name} ${rest[1]}`;
  return `${name} · ${kind}`;
}
