// The graph's search language, after Obsidian's search (which Obsidian's graph filters and colour
// groups use). Words must all match (AND); `OR` gives alternatives; a leading `-` leaves out;
// "quotes" keep a phrase; (brackets) group. A plain word matches an item's name (its title, path,
// issue key or tags) or its text. Operators:
// - on the name: `path:`, `file:`, `tag:`, `kind:` and `status:`;
// - on the text: `content:`; and `line:`, `block:`, `section:`, `task:`, `task-todo:` and
//   `task-done:`, whose words must all be found within one line, block, section or task;
// - `match-case:` and `ignore-case:`, for the words they hold;
// - `/regular expression/`, and `[property]` or `[property:value]` from a note's properties.
// An operator takes a word, a "phrase", a /regex/ or a (group): `tag:(plan OR idea)`,
// `line:(budget -draft)`. Matching ignores case unless asked. An item's text arrives later than
// its name (the page fetches it only for a search that reads it); until then only names match.
// Pure, so the page, the groups and the tests agree.
import { readFrontMatter } from "../notes/frontMatter";

export interface Searchable {
  kind: string;
  label: string;
  path?: string;
  key?: string;
  status?: string;
  tags?: readonly string[];
}

type NameField = "path" | "file" | "tag" | "kind" | "status";
type Scope = "line" | "block" | "section" | "task" | "task-todo" | "task-done";
type Operator = NameField | Scope | "content" | "match-case" | "ignore-case";
type Node =
  | { t: "or" | "and"; items: Node[] }
  | { t: "not"; item: Node }
  | { t: "op"; op: Operator; item: Node }
  | { t: "word"; text: string }
  | { t: "regex"; source: string }
  | { t: "prop"; name: string; value: string | null };
/** A parsed search. */
export interface Query { root: Node; text: boolean }

const NAME_FIELDS = new Set<string>(["path", "file", "tag", "kind", "status"]);
const SCOPES = new Set<string>(["line", "block", "section", "task", "task-todo", "task-done"]);
const OPERATORS = new Set<string>([...NAME_FIELDS, ...SCOPES, "content", "match-case", "ignore-case"]);
const KIND_WORDS: Record<string, string> = {
  note: "note", notes: "note", issue: "issue", issues: "issue", tag: "tag", tags: "tag",
  file: "file", files: "file", attachment: "file", attachments: "file",
  missing: "missing", unresolved: "missing", unwritten: "missing",
};
const fold = (text: string) => text.toLocaleLowerCase("en-GB");

// ---------- Reading the search ----------

type Token =
  | { t: "(" | ")" | "-" | "OR" }
  | { t: "op"; op: Operator }
  | { t: "word"; text: string }
  | { t: "regex"; source: string }
  | { t: "prop"; name: string; value: string | null };

function tokens(input: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  const startOfTerm = () => { const last = out.at(-1); return !last || last.t !== "op"; };
  while (i < input.length) {
    const ch = input[i]!;
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === "(" || ch === ")") { out.push({ t: ch }); i++; continue; }
    if (ch === "-" && i + 1 < input.length && !/\s/.test(input[i + 1]!) && startOfTerm()) { out.push({ t: "-" }); i++; continue; }
    if (ch === '"') {
      const close = input.indexOf('"', i + 1);
      const text = close < 0 ? input.slice(i + 1) : input.slice(i + 1, close);
      if (text) out.push({ t: "word", text });
      i = close < 0 ? input.length : close + 1;
      continue;
    }
    if (ch === "/") {
      // A /regular expression/, up to the next slash not escaped.
      let j = i + 1;
      while (j < input.length && input[j] !== "/") j += input[j] === "\\" ? 2 : 1;
      if (j < input.length && j > i + 1) { out.push({ t: "regex", source: input.slice(i + 1, j) }); i = j + 1; continue; }
    }
    if (ch === "[") {
      const close = input.indexOf("]", i + 1);
      if (close > i + 1) {
        const inner = input.slice(i + 1, close);
        const colon = inner.indexOf(":");
        const name = (colon < 0 ? inner : inner.slice(0, colon)).trim();
        const value = colon < 0 ? null : inner.slice(colon + 1).trim().replace(/^"(.*)"$/, "$1");
        if (name) out.push({ t: "prop", name, value: value === "" ? null : value });
        i = close + 1;
        continue;
      }
    }
    // An operator (`line:`), then whatever follows it is read afresh: a word, "phrase", /regex/,
    // (group) or another operator (`line:match-case:Plan`).
    const op = /^([A-Za-z-]+):/.exec(input.slice(i));
    if (op && OPERATORS.has(fold(op[1]!))) { out.push({ t: "op", op: fold(op[1]!) as Operator }); i += op[0].length; continue; }
    // A word, up to a space, a bracket or a quote.
    let j = i;
    while (j < input.length && !/[\s()"]/.test(input[j]!)) j++;
    const word = input.slice(i, j);
    i = j;
    if (word === "OR") out.push({ t: "OR" });
    else if (word) out.push({ t: "word", text: word });
  }
  return out;
}

/** Recursive descent: or := and ("OR" and)*; and := unary*; unary := "-" unary | atom. */
function parse(list: Token[]): Node | null {
  let at = 0;
  const peek = () => list[at];
  function or(): Node | null {
    const items: Node[] = [];
    for (;;) {
      const a = and();
      if (a) items.push(a);
      if (peek()?.t !== "OR") break;
      at++;
    }
    return items.length === 0 ? null : items.length === 1 ? items[0]! : { t: "or", items };
  }
  function and(): Node | null {
    const items: Node[] = [];
    while (at < list.length && peek()!.t !== "OR" && peek()!.t !== ")") {
      const u = unary();
      if (u) items.push(u);
    }
    return items.length === 0 ? null : items.length === 1 ? items[0]! : { t: "and", items };
  }
  function unary(): Node | null {
    const token = list[at++]!;
    if (token.t === "-") { const item = at < list.length && peek()!.t !== "OR" && peek()!.t !== ")" ? unary() : null; return item ? { t: "not", item } : null; }
    if (token.t === "(") { const inner = or(); if (peek()?.t === ")") at++; return inner; }
    if (token.t === "op") {
      // An operator with nothing after it (still being typed) asks for nothing.
      const next = peek();
      if (!next || next.t === "OR" || next.t === ")") return null;
      const item = unary();
      return item ? { t: "op", op: token.op, item } : null;
    }
    if (token.t === "word" || token.t === "regex" || token.t === "prop") return token;
    return null; // a stray ")" or "OR"
  }
  let root = or();
  // A closing bracket with no opening one: read on past it.
  while (at < list.length) {
    at++;
    const more = or();
    if (more) root = root ? { t: "and", items: [root, more] } : more;
  }
  return root;
}

/** Whether matching the node reads an item's text, not just its name. */
function readsText(node: Node, field: "any" | NameField = "any"): boolean {
  switch (node.t) {
    case "or": case "and": return node.items.some((n) => readsText(n, field));
    case "not": return readsText(node.item, field);
    case "op": return NAME_FIELDS.has(node.op) ? readsText(node.item, node.op as NameField) : node.op === "match-case" || node.op === "ignore-case" ? readsText(node.item, field) : true;
    case "prop": return true;
    default: return field === "any";
  }
}

/** The search in `text`, or null when it asks for nothing (empty, or an operator still being typed). */
export function parseQuery(text: string): Query | null {
  const root = parse(tokens(text));
  return root ? { root, text: readsText(root) } : null;
}

/** Whether a search reads items' text (so the page fetches it). */
export const needsText = (query: Query | null | undefined) => !!query?.text;

// ---------- Matching ----------

interface Context {
  field: "any" | "content" | NameField;
  /** The text being searched: the item's own, or one line, block, section or task of it. */
  text: string;
  matchCase: boolean;
}

const fileName = (path: string) => path.split("/").pop() ?? path;
const tagIs = (tag: string, wanted: string) => { const t = fold(tag); return t === wanted || t.startsWith(`${wanted}/`); };

function contains(haystack: string, needle: string, matchCase: boolean): boolean {
  return matchCase ? haystack.includes(needle) : fold(haystack).includes(fold(needle));
}

const regexCache = new Map<string, RegExp | null>();
function regex(source: string, matchCase: boolean): RegExp | null {
  const key = `${matchCase ? "c" : "i"}\u0000${source}`;
  if (!regexCache.has(key)) {
    let re: RegExp | null = null;
    try { re = new RegExp(source, matchCase ? "u" : "iu"); } catch { re = null; }
    if (regexCache.size > 200) regexCache.clear();
    regexCache.set(key, re);
  }
  return regexCache.get(key)!;
}

/** One word, phrase or /regex/ against the item, in the context's field. */
function termHolds(node: { t: "word"; text: string } | { t: "regex"; source: string }, item: Searchable, ctx: Context): boolean {
  const re = node.t === "regex" ? regex(node.source, ctx.matchCase) : null;
  if (node.t === "regex" && !re) return false;
  const test = (value: string | undefined) => !!value && (re ? re.test(value) : contains(value, (node as { text: string }).text, ctx.matchCase));
  const tags = item.tags ?? [];
  switch (ctx.field) {
    case "path": return test(item.path);
    case "file": return test(item.path && fileName(item.path));
    case "tag": {
      if (re) return tags.some((tag) => re.test(tag));
      const wanted = fold((node as { text: string }).text.replace(/^#/, ""));
      return tags.some((tag) => tagIs(tag, wanted));
    }
    case "kind": {
      if (re) return re.test(item.kind);
      const word = fold((node as { text: string }).text);
      return item.kind === (KIND_WORDS[word] ?? word);
    }
    case "status": {
      if (re) return !!item.status && re.test(item.status);
      return !!item.status && fold(item.status) === fold((node as { text: string }).text).replace(/[\s-]+/g, "_");
    }
    case "content": return test(ctx.text);
    default: return [item.label, item.path, item.key, ...tags.map((tag) => `#${tag}`), ctx.text].some(test);
  }
}

// The units a scope searches within.
const LIST_ITEM = /^\s*(?:[-*+]|\d{1,9}[.)])\s/;
const TASK = /^\s*(?:[-*+]|\d{1,9}[.)])\s+\[(.)\]\s?(.*)$/;
const HEADING = /^ {0,3}#{1,6}(?:\s|$)/;

function units(text: string, scope: Scope): string[] {
  const lines = text.split(/\r?\n/);
  if (scope === "line") return lines;
  if (scope === "section") {
    const out: string[][] = [[]];
    for (const line of lines) { if (HEADING.test(line)) out.push([]); out.at(-1)!.push(line); }
    return out.map((s) => s.join("\n"));
  }
  if (scope === "block") {
    // Paragraphs, with each heading and each list item a block of its own.
    const out: string[][] = [];
    let open = false;
    for (const line of lines) {
      if (line.trim() === "") { open = false; continue; }
      if (!open || HEADING.test(line) || LIST_ITEM.test(line)) out.push([]);
      out.at(-1)!.push(line);
      open = !HEADING.test(line);
    }
    return out.map((b) => b.join("\n"));
  }
  return lines.flatMap((line) => {
    const m = TASK.exec(line);
    if (!m) return [];
    const done = m[1] !== " ";
    return scope === "task" || (scope === "task-done") === done ? [m[2]!] : [];
  });
}

/** A note's (or issue's) properties, by lower-case name: each value as a list of strings. */
const propertyCache = new WeakMap<object, Map<string, Map<string, string[]>>>();
function properties(text: string): Map<string, string[]> {
  const fm = readFrontMatter(text);
  const out = new Map<string, string[]>();
  if (!fm) return out;
  if (fm.properties) {
    for (const p of fm.properties) out.set(fold(p.key), Array.isArray(p.value) ? p.value : [p.value]);
    return out;
  }
  // YAML that Nexus does not edit: read its simple `key: value` lines.
  for (const line of text.split(/\r?\n/).slice(1, fm.end)) {
    const m = /^([^\s:#-][^:]*):\s*(.*)$/.exec(line);
    if (m) out.set(fold(m[1]!.trim()), [m[2]!.trim().replace(/^["']|["']$/g, "")]);
  }
  return out;
}

function propHolds(node: { name: string; value: string | null }, item: Searchable, own: string, matchCase: boolean): boolean {
  let byText = propertyCache.get(item);
  if (!byText) { byText = new Map(); propertyCache.set(item, byText); }
  let props = byText.get(own);
  if (!props) { props = properties(own); byText.clear(); byText.set(own, props); }
  const values = props.get(fold(node.name));
  if (!values) return false;
  if (node.value === null) return true;
  return values.some((v) => contains(v, node.value!, matchCase));
}

function holds(node: Node, item: Searchable, ctx: Context, own: string): boolean {
  switch (node.t) {
    case "or": return node.items.some((n) => holds(n, item, ctx, own));
    case "and": return node.items.every((n) => holds(n, item, ctx, own));
    case "not": return !holds(node.item, item, ctx, own);
    case "word": case "regex": return termHolds(node, item, ctx);
    case "prop": return propHolds(node, item, own, ctx.matchCase);
    case "op": {
      const op = node.op;
      if (op === "match-case" || op === "ignore-case") return holds(node.item, item, { ...ctx, matchCase: op === "match-case" }, own);
      if (NAME_FIELDS.has(op)) return holds(node.item, item, { ...ctx, field: op as NameField }, own);
      if (op === "content") return holds(node.item, item, { ...ctx, field: "content" }, own);
      // A scope: some one line, block, section or task holds every word.
      return units(ctx.text, op as Scope).some((unit) => holds(node.item, item, { ...ctx, field: "content", text: unit }, own));
    }
  }
}

/**
 * Whether an item matches. `text` is its Markdown (a note) or its text (an issue), when the page
 * has it; without it, words match the name only, and text operators find nothing.
 */
export function matchesQuery(query: Query, item: Searchable, text?: string): boolean {
  const own = text ?? "";
  return holds(query.root, item, { field: "any", text: own, matchCase: false }, own);
}
