// Front matter: where it ends, shared by the headings, the tags and the link rule.

/**
 * The closing line of a front matter block (nexus-refresh D5): a `---` first line, closed by a
 * `---` or `...` line within the next 200, with YAML-shaped lines between (at least one
 * `key:`, and otherwise only list items, indented lines or comments). -1 when the note has
 * none, so a note that merely starts with a horizontal rule keeps its headings. Its lines are
 * properties, not Markdown, so a YAML comment there is never a heading.
 */
export function frontMatterEnd(lines: readonly string[]): number {
  if (lines[0]?.trimEnd() !== "---") return -1;
  for (let i = 1; i < lines.length && i <= 200; i++) {
    const line = lines[i]!.trimEnd();
    if (line !== "---" && line !== "...") continue;
    const body = lines.slice(1, i).filter((l) => l.trim());
    const key = (l: string) => /^[^\s:#-][^:]*:(?:\s|$)/.test(l);
    const yaml = body.every((l) => key(l) || /^\s/.test(l) || /^-(?:\s|$)/.test(l) || /^#/.test(l));
    return body.length === 0 || (yaml && body.some(key)) ? i : -1;
  }
  return -1;
}

/** A tag as Obsidian allows it: letters, digits, `_`, `-` and `/`, not only digits. */
export const TAG = /^[\p{L}\p{N}_\-/]+$/u;
export const isTag = (tag: string) => tag !== "" && TAG.test(tag) && !/^[\d/]+$/.test(tag);
