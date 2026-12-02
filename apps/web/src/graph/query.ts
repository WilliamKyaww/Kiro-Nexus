// The graph's search language (after Obsidian's graph filters): it narrows the drawing and picks
// colour groups. Words must all match (AND); `OR` between words gives alternatives; a leading `-`
// excludes; "quotes" keep a phrase together. Operators: `path:`, `file:`, `tag:`, `kind:` and
// `status:`. A bare word matches an item's title, path, issue key or tags. Matching ignores case.
// Pure, so the page, the groups and the tests agree.

export interface Searchable {
  kind: string;
  label: string;
  path?: string;
  key?: string;
  status?: string;
  tags?: readonly string[];
}

type Field = "any" | "path" | "file" | "tag" | "kind" | "status";
interface Term { field: Field; value: string; negate: boolean }
/** Alternatives (OR) of terms that must all hold (AND). */
export interface Query { alternatives: Term[][] }

const FIELDS = new Set<Field>(["path", "file", "tag", "kind", "status"]);
const KIND_WORDS: Record<string, string> = {
  note: "note", notes: "note", issue: "issue", issues: "issue", tag: "tag", tags: "tag",
  file: "file", files: "file", attachment: "file", attachments: "file",
  missing: "missing", unresolved: "missing", unwritten: "missing",
};
const fold = (text: string) => text.toLocaleLowerCase("en-GB");

/** Words split on spaces outside double quotes; the quotes are kept for the term parser. */
function words(text: string): string[] {
  const out: string[] = [];
  let current = "", quoted = false;
  for (const ch of text) {
    if (ch === '"') { quoted = !quoted; current += ch; continue; }
    if (!quoted && /\s/.test(ch)) { if (current) out.push(current); current = ""; continue; }
    current += ch;
  }
  if (current) out.push(current);
  return out;
}

function term(word: string): Term | null {
  let rest = word, negate = false;
  if (rest.length > 1 && rest.startsWith("-")) { negate = true; rest = rest.slice(1); }
  let field: Field = "any";
  const colon = rest.indexOf(":");
  if (colon > 0) {
    const name = fold(rest.slice(0, colon)) as Field;
    if (FIELDS.has(name)) { field = name; rest = rest.slice(colon + 1); }
  }
  let value = fold(rest.replace(/"/g, "")).trim();
  if (field === "tag") value = value.replace(/^#/, "");
  if (field === "kind") value = KIND_WORDS[value] ?? value;
  if (field === "status") value = value.replace(/[\s-]+/g, "_");
  return value ? { field, value, negate } : null;
}

/** The query in `text`, or null when it asks for nothing (empty, or only operators being typed). */
export function parseQuery(text: string): Query | null {
  const alternatives: Term[][] = [[]];
  for (const word of words(text)) {
    if (word === "OR") { if (alternatives.at(-1)!.length) alternatives.push([]); continue; }
    const t = term(word);
    if (t) alternatives.at(-1)!.push(t);
  }
  const kept = alternatives.filter((a) => a.length > 0);
  return kept.length ? { alternatives: kept } : null;
}

const fileName = (path: string) => path.split("/").pop() ?? path;
const tagMatches = (tag: string, wanted: string) => { const t = fold(tag); return t === wanted || t.startsWith(`${wanted}/`); };

function holds(t: Term, item: Searchable): boolean {
  const tags = item.tags ?? [];
  switch (t.field) {
    case "path": return !!item.path && fold(item.path).includes(t.value);
    case "file": return !!item.path && fold(fileName(item.path)).includes(t.value);
    case "tag": return tags.some((tag) => tagMatches(tag, t.value));
    case "kind": return item.kind === t.value;
    case "status": return !!item.status && fold(item.status) === t.value;
    default: return [item.label, item.path, item.key, ...tags.map((tag) => `#${tag}`)].some((v) => !!v && fold(v).includes(t.value));
  }
}

export function matchesQuery(query: Query, item: Searchable): boolean {
  return query.alternatives.some((all) => all.every((t) => holds(t, item) !== t.negate));
}
