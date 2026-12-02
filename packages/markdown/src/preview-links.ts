// The preview's [[links]] and issue mentions, placed from the shared rule (R7-14). noteLinks
// finds them in the source, as the backlinks and the graph do, and this turns each one into a
// link node of the preview's Markdown tree at its source offsets. The preview therefore links
// what the other two count. A link stays text where the tree cannot hold it: inside a link,
// code or HTML, across table cells, or where the tree's text no longer matches the source.
import type { Link, Parent, PhrasingContent, Root, Text } from "mdast";
import { inlineTagsIn, noteLinks } from "./links";

/** One link to place: its source range, its URL, and its text. */
export interface PreviewLink {
  start: number;
  end: number;
  url: string;
  /** The source range whose nodes become the link's text (an alias keeps its formatting), or null. */
  inner: [number, number] | null;
  /** The link's text when `inner` is null or cannot be kept. */
  text: string;
  /** What the tree's text must hold at the start and end of the range, to check the offsets. */
  head: string;
  tail: string;
}

/** The [[links]], the mentions of known issues and the `#tags` in a note, as preview links. */
export function previewLinks(source: string, issueKeys: ReadonlySet<string>): PreviewLink[] {
  const starts = [0];
  for (let i = 0; i < source.length; i++) if (source[i] === "\n") starts.push(i + 1);
  const { links, mentions } = noteLinks(source);
  const out: PreviewLink[] = [];
  for (const l of links) {
    const start = starts[l.line]! + l.column;
    const heading = l.heading ? `#${encodeURIComponent(l.heading)}` : "";
    out.push({
      start, end: start + l.raw.length,
      url: `nexus-note:${encodeURIComponent(l.target)}${heading}`,
      inner: l.aliasSpan ? [starts[l.line]! + l.aliasSpan[0], starts[l.line]! + l.aliasSpan[1]] : null,
      text: l.alias ?? (l.heading ? `${l.target} › ${l.heading}` : l.target),
      head: "[[", tail: "]]",
    });
  }
  for (const m of mentions) {
    if (!issueKeys.has(m.key)) continue;
    const start = starts[m.line]! + m.column;
    out.push({ start, end: start + m.key.length, url: `nexus-issue:${m.key}`, inner: null, text: m.key, head: m.key, tail: m.key });
  }
  // `#tags` in the text (after Obsidian), which the preview shows as tags.
  for (const t of inlineTagsIn(source)) {
    const start = starts[t.line]! + t.column;
    const raw = `#${t.tag}`;
    out.push({ start, end: start + raw.length, url: `nexus-tag:${encodeURIComponent(t.tag)}`, inner: null, text: raw, head: raw, tail: raw });
  }
  return out.sort((a, b) => a.start - b.start);
}

type Node = Root | PhrasingContent | Parent;
type Range = [number, number];
/** Nodes a link may pass through on the way down to its text. */
const CONTAINERS = new Set(["root", "blockquote", "list", "listItem", "table", "tableRow", "footnoteDefinition"]);
/** Nodes whose children are inline text, where a link can be placed. */
const PHRASING = new Set(["paragraph", "heading", "emphasis", "strong", "delete", "tableCell"]);
/**
 * Inline nodes a [[link]]'s text may hold (an alias's formatting). Links and images may not, and
 * the shared rule already leaves out a [[link]] that holds a URL, an address or inline HTML.
 */
const INSIDE = new Set(["text", "emphasis", "strong", "delete", "inlineCode"]);

function pointsFor(source: string) {
  const starts = [0];
  for (let i = 0; i < source.length; i++) if (source[i] === "\n") starts.push(i + 1);
  return (offset: number) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid]! <= offset) lo = mid; else hi = mid - 1; }
    return { line: lo + 1, column: offset - starts[lo]! + 1, offset };
  };
}

const rangeOf = (n: { position?: { start: { offset?: number }; end: { offset?: number } } | undefined }): Range | null => {
  const a = n.position?.start.offset;
  const b = n.position?.end.offset;
  return a === undefined || b === undefined ? null : [a, b];
};
function textOf(n: Node): string | null {
  if (n.type === "text") return (n as Text).value;
  const only = n.type === "link" ? (n as Link).children : [];
  return only.length === 1 && only[0]!.type === "text" ? only[0]!.value : null;
}

const ESCAPABLE = /[!-/:-@[-`{-~]/;
const REFERENCE = /&(?:#[xX][0-9A-Fa-f]{1,6}|#[0-9]{1,7}|[A-Za-z][A-Za-z0-9]{1,31});/y;

/**
 * One step along the source (at `j`) and a text node's value (at `i`), as the parser turned one
 * into the other: an escape is its character, a character reference is what it stands for (one
 * character, or a surrogate pair), and what the value lacks (the markers of quotes, list items
 * and emphasis, and stripped spaces) is passed over.
 */
function step(source: string, j: number, value: string, i: number): [number, number] {
  const ch = source[j]!;
  if (ch === "\\" && ESCAPABLE.test(source[j + 1] ?? "") && value[i] === source[j + 1]) return [j + 2, i + 1];
  if (ch === "&") {
    REFERENCE.lastIndex = j;
    const ref = REFERENCE.exec(source)?.[0];
    if (ref && !value.startsWith(ref, i)) {
      const code = value.charCodeAt(i);
      return [j + ref.length, i + (code >= 0xd800 && code <= 0xdbff ? 2 : 1)];
    }
  }
  return ch === value[i] ? [j + 1, i + 1] : [j + 1, i];
}

/** Where a node's text is in the source, from `from` and before `limit`, or null. */
function locate(source: string, value: string, from: number, limit: number): Range | null {
  let i = 0;
  let j = from;
  let start = -1;
  while (j < limit && i < value.length) {
    const [nj, ni] = step(source, j, value, i);
    if (ni > i && start < 0) start = j;
    [j, i] = [nj, ni];
  }
  return i === value.length && start >= 0 ? [start, j] : null;
}

/**
 * Each child's source range. A node made after parsing (remark-gfm makes some literal autolinks
 * that way) has none: it is found by its text between its neighbours, or left without one.
 */
function childRanges(parent: Parent, source: string, point: ReturnType<typeof pointsFor>): Array<Range | null> {
  const known = parent.children.map((child) => rangeOf(child));
  const end = rangeOf(parent)?.[1] ?? source.length;
  let cursor: number | null = rangeOf(parent)?.[0] ?? null;
  return parent.children.map((child, k) => {
    if (known[k]) { cursor = known[k]![1]; return known[k]!; }
    const text = textOf(child as Node);
    const limit = known.slice(k + 1).find((r) => r !== null)?.[0] ?? end;
    const found = cursor === null || !text ? null : locate(source, text, cursor, limit);
    if (!found) { cursor = null; return null; }
    cursor = found[1];
    const position = { start: point(found[0]), end: point(found[1]) };
    child.position = position;
    if (child.type === "link") child.children[0]!.position = position;
    return found;
  });
}

/** The index in a text node's value of a source offset within its range. */
function valueIndex(node: Text, range: Range, source: string, offset: number): number {
  if (source.slice(range[0], range[1]) === node.value) return offset - range[0];
  let i = 0;
  for (let j = range[0]; j < offset && i < node.value.length;) {
    const [nj, ni] = step(source, j, node.value, i);
    // An offset inside an escape or a reference (the [ of "\[[") is the character it gives.
    if (nj > offset) return i;
    [j, i] = [nj, ni];
  }
  return i;
}

/** A text node split at a source offset inside it. */
function split(node: Text, range: Range, source: string, offset: number, point: ReturnType<typeof pointsFor>): [Text, Text] {
  const k = valueIndex(node, range, source, offset);
  return [
    { type: "text", value: node.value.slice(0, k), position: { start: point(range[0]), end: point(offset) } },
    { type: "text", value: node.value.slice(k), position: { start: point(offset), end: point(range[1]) } },
  ];
}

interface Piece { node: PhrasingContent; range: Range }

/** Cut pieces at a source offset; null when the offset falls inside a node that is not text. */
function cut(pieces: Piece[], offset: number, source: string, point: ReturnType<typeof pointsFor>): [Piece[], Piece[]] | null {
  const before: Piece[] = [];
  const after: Piece[] = [];
  for (const p of pieces) {
    if (p.range[1] <= offset) before.push(p);
    else if (p.range[0] >= offset) after.push(p);
    else if (p.node.type !== "text") return null;
    else {
      const [a, b] = split(p.node, p.range, source, offset, point);
      before.push({ node: a, range: [p.range[0], offset] });
      after.push({ node: b, range: [offset, p.range[1]] });
    }
  }
  return [before, after];
}

const joined = (pieces: Piece[]) => pieces.map((p) => (p.node.type === "text" ? p.node.value : "\u0000")).join("");
const nonEmpty = (pieces: Piece[]) => pieces.filter((p) => p.node.type !== "text" || p.node.value !== "");

function place(parent: Parent, item: PreviewLink, source: string, point: ReturnType<typeof pointsFor>): boolean {
  const ranges = childRanges(parent, source, point);
  const hit = ranges.flatMap((r, k) => (r && r[0] < item.end && r[1] > item.start ? [k] : []));
  if (hit.length === 0) return false;
  const first = hit[0]!;
  const last = hit[hit.length - 1]!;
  if (ranges.slice(first, last + 1).some((r) => r === null)) return false;
  const only = parent.children[first]!;
  if (first === last && only.type !== "text") {
    const r = ranges[first]!;
    const inside = r[0] <= item.start && item.end <= r[1];
    return inside && "children" in only && (CONTAINERS.has(only.type) || PHRASING.has(only.type)) && place(only as Parent, item, source, point);
  }
  if (!PHRASING.has(parent.type)) return false;
  const pieces: Piece[] = parent.children.slice(first, last + 1).map((node, k) => ({ node: node as PhrasingContent, range: ranges[first + k]! }));
  const outer = cut(pieces, item.start, source, point);
  const end = outer && cut(outer[1], item.end, source, point);
  if (!outer || !end) return false;
  const [left, rest] = [outer[0], end[0]];
  const right = end[1];
  const body = joined(rest);
  if (!body.startsWith(item.head) || !body.endsWith(item.tail) || rest.some((p) => !INSIDE.has(p.node.type))) return false;
  if (item.head === item.tail && body !== item.head) return false;
  // An alias keeps its formatting when its range falls on text boundaries; otherwise plain text.
  let children: PhrasingContent[] = [{ type: "text", value: item.text }];
  if (item.inner) {
    const a = cut(rest, item.inner[0], source, point);
    const b = a && cut(a[1], item.inner[1], source, point);
    const kept = b ? nonEmpty(b[0]) : [];
    if (kept.length > 0) children = kept.map((p) => p.node);
  }
  const link: Link = { type: "link", url: item.url, title: null, children, position: { start: point(item.start), end: point(item.end) } };
  parent.children.splice(first, last - first + 1, ...([...nonEmpty(left).map((p) => p.node), link, ...nonEmpty(right).map((p) => p.node)] as typeof parent.children));
  return true;
}

/**
 * Place the note's [[links]] and known issue mentions in its parsed tree. `source` is the text
 * the tree was parsed from (a leading byte order mark is ignored, as the parser ignores it).
 */
export function placePreviewLinks(tree: Root, source: string, issueKeys: ReadonlySet<string>): void {
  const text = source.startsWith("\uFEFF") ? source.slice(1) : source;
  const point = pointsFor(text);
  for (const item of previewLinks(text, issueKeys)) place(tree, item, text, point);
}
