// One rule for [[wikilinks]] and issue-key mentions, shared by the preview, the backlinks, the
// graph and completion (architecture 6, DEC-006; .kiro/specs/backlinks-completion,
// requirement 1). Since R7-14 the preview places what this finds (preview-links.ts) instead of
// searching its own tree, so it links what the backlinks and the graph count wherever its tree
// can hold the link.

import { frontMatterEnd, isTag } from "./frontmatter";

// `\|` separates the alias too, as a table cell needs it written (R7-14).
const LINK = /\[\[([^[\]|#\n]+?)(?:#([^[\]|\n]+?))?(?:\\?\|([^[\]\n]+))?\]\]/dg;
/** An issue key, as the preview links it when the issue exists (PRD-020). */
const KEY = /\b([A-Z][A-Z0-9]{1,9}-[1-9][0-9]*)\b/g;
const HAS_KEY = /[A-Z][A-Z0-9]{1,9}-[1-9]/;

export interface LinkInNote {
  target: string;
  heading: string | null;
  alias: string | null;
  /** Zero-based line, and the column of the opening [[. */
  line: number;
  column: number;
  lineText: string;
  /** The link as written in the line. */
  raw: string;
  /** The columns of the alias in the line, without the spaces around it, or null. */
  aliasSpan: [number, number] | null;
}

/** An issue-key-shaped word where the preview shows a mention (if the issue exists). */
export interface MentionInNote {
  key: string;
  /** Zero-based line, and the column of the key's first letter. */
  line: number;
  column: number;
}

// Which lines are code, by CommonMark's block rules (R6-16). The preview (remark) renders a
// fenced block and an indented block as code, so a [[link]] there is not a link. Indentation
// counts from the content of the list item or quote that holds the line: a list item's
// indented continuation is ordinary text, and an indented line cannot interrupt a paragraph.
// Code spans are found per paragraph or heading, so one may cross a line break.
// Checked against the preview's own parser (remark-parse with remark-gfm) on generated notes.
// Within a line, linkSpans finds what the preview renders as a link of its own (R7-14).
// Not modelled: HTML blocks, the cells of a table (an unescaped | splits a [[link]] there), and
// link reference definitions and the links that use them.
type Box = { kind: "quote" } | { kind: "item"; indent: number; empty: boolean };
type Leaf = { kind: "fence"; char: string; length: number; depth: number } | { kind: "indented" } | { kind: "para"; id: number } | null;
/** One line's block context: whether it is code, and which paragraph (or heading) holds its text. */
interface LineBlock { code: boolean; inline: number }
const QUOTE = /^ {0,3}> ?/;
const ITEM = /^( {0,3})([-+*]|\d{1,9}[.)])( +|$)/;
const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const ATX = /^ {0,3}#{1,6}(?:\s|$)/;
const THEMATIC = /^ {0,3}([-*_])(?: *\1){2,} *$/;
const SETEXT = /^ {0,3}(?:=+|-+) *$/;
const indentOf = (s: string) => s.length - s.trimStart().length;
/** Tabs as spaces to the next multiple of four (CommonMark 2.2). Only block structure reads this. */
const expandTabs = (s: string) => { let out = ""; for (const ch of s) out += ch === "\t" ? " ".repeat(4 - (out.length % 4)) : ch; return out; };
const startsBlock = (s: string) => indentOf(s) < 4 && (QUOTE.test(s) || ITEM.test(s) || FENCE.test(s) || ATX.test(s) || THEMATIC.test(s));

function blocks(lines: readonly string[]): LineBlock[] {
  const stack: Box[] = [];
  let leaf: Leaf = null;
  let inlines = 0;
  const text = (): LineBlock => ({ code: false, inline: leaf?.kind === "para" ? leaf.id : -1 });
  return lines.map((raw): LineBlock => {
    const s = raw.includes("\t") ? expandTabs(raw) : raw;
    let at = 0;
    let matched = 0;
    for (const box of stack) {
      const rest = s.slice(at);
      if (box.kind === "quote") {
        const q = QUOTE.exec(rest);
        if (!q) break;
        at += q[0].length;
      } else if (rest.trim() !== "") {
        if (indentOf(rest) < box.indent) break;
        at += box.indent;
      } else if (box.empty) {
        break; // a list item may start with one blank line, not two
      }
      matched++;
    }
    let rest = s.slice(at);
    const blank = rest.trim() === "";
    if (!blank) for (const box of stack.slice(0, matched)) if (box.kind === "item") box.empty = false;
    const fence = leaf?.kind === "fence" ? leaf : null;
    if (fence && matched >= fence.depth) {
      const close = FENCE.exec(rest);
      if (close && close[1]![0] === fence.char && close[1]!.length >= fence.length && close[2]!.trim() === "") leaf = null;
      return { code: true, inline: -1 };
    }
    // A paragraph or an indented block still open here is interrupted by a new list item only
    // when the item has text and, if numbered, starts at 1 (as the preview's parser does).
    const interrupt = matched === stack.length && (leaf?.kind === "para" || leaf?.kind === "indented");
    if (matched < stack.length) {
      // A paragraph's lazy continuation keeps its quotes and list items open.
      if (leaf?.kind === "para" && !blank && !startsBlock(rest)) return text();
      stack.length = matched;
      leaf = null;
    }
    if (leaf?.kind === "indented") {
      if (blank || indentOf(rest) >= 4) return { code: true, inline: -1 };
      leaf = null;
    }
    // A setext underline turns the paragraph above into a heading, which ends it.
    if (leaf?.kind === "para" && SETEXT.test(rest)) { leaf = null; return { code: false, inline: -1 }; }
    for (;;) {
      if (indentOf(rest) >= 4 || THEMATIC.test(rest)) break;
      const q = QUOTE.exec(rest);
      const item = q ? null : ITEM.exec(rest);
      if (!q && !item) break;
      if (q) {
        stack.push({ kind: "quote" });
        at += q[0].length;
      } else {
        const empty = s.slice(at + item![0].length).trim() === "";
        if (interrupt && (empty || (/\d/.test(item![2]!) && !/^1[.)]$/.test(item![2]!)))) break;
        const width = item![1]!.length + item![2]!.length;
        const spaces = item![3]!.length;
        // Five or more spaces after the marker: the item's text starts one space in, so the rest is indented code.
        const indent = empty || spaces >= 5 ? width + 1 : width + spaces;
        stack.push({ kind: "item", indent, empty });
        at += indent;
      }
      rest = s.slice(at);
      leaf = null;
    }
    if (rest.trim() === "") { if (leaf?.kind === "para") leaf = null; return { code: false, inline: -1 }; }
    const open = FENCE.exec(rest);
    if (open && !(open[1]![0] === "`" && open[2]!.includes("`"))) {
      leaf = { kind: "fence", char: open[1]![0]!, length: open[1]!.length, depth: stack.length };
      return { code: true, inline: -1 };
    }
    if (indentOf(rest) >= 4 && leaf?.kind !== "para") { leaf = { kind: "indented" }; return { code: true, inline: -1 }; }
    if (THEMATIC.test(rest)) { leaf = null; return { code: false, inline: -1 }; }
    if (ATX.test(rest)) { leaf = null; return { code: false, inline: inlines++ }; }
    if (leaf?.kind !== "para") leaf = { kind: "para", id: inlines++ };
    return text();
  });
}

/** For each line of the note, whether the preview renders it inside a code block. */
export function codeLines(markdown: string): boolean[] {
  return blocks(markdown.split(/\r?\n/)).map((b) => b.code);
}

/**
 * The code spans of one paragraph or heading, whose lines are joined with "\n": a run of
 * backticks up to the next run of the same length (CommonMark 6.1). A backslash escapes a
 * backtick outside a span, not inside one.
 */
function codeSpans(text: string): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const runAt = (i: number) => { let j = i; while (text[j] === "`") j++; return j - i; };
  for (let i = 0; i < text.length;) {
    if (text[i] === "\\") { i += 2; continue; }
    if (text[i] !== "`") { i++; continue; }
    const n = runAt(i);
    let close = -1;
    for (let j = i + n; j < text.length;) {
      if (text[j] !== "`") { j++; continue; }
      const m = runAt(j);
      if (m === n) { close = j; break; }
      j += m;
    }
    if (close < 0) { i += n; continue; }
    out.push([i, close + n]);
    i = close + n;
  }
  return out;
}

/** Each line with its code spans blanked out (columns kept), or null for a line of a code block. */
function visibleLines(lines: readonly string[]): Array<string | null> {
  const info = blocks(lines);
  const out: Array<string | null> = lines.map((l, i) => (info[i]!.code ? null : l));
  for (let i = 0; i < lines.length;) {
    const id = info[i]!.inline;
    let end = i + 1;
    if (id >= 0) while (end < lines.length && info[end]!.inline === id) end++;
    if (id >= 0) {
      const joined = lines.slice(i, end).join("\n");
      const starts = lines.slice(i, end).reduce<number[]>((acc, l, k) => [...acc, k === 0 ? 0 : acc[k - 1]! + lines[i + k - 1]!.length + 1], []);
      for (const [from, to] of codeSpans(joined)) {
        starts.forEach((start, k) => {
          const a = Math.max(from, start) - start;
          const b = Math.min(to, start + lines[i + k]!.length) - start;
          if (b > a) out[i + k] = out[i + k]!.slice(0, a) + " ".repeat(b - a) + out[i + k]!.slice(b);
        });
      }
    }
    i = end;
  }
  return out;
}

// What the preview renders as a link of its own (R7-14). A [[link]] or an issue key that
// overlaps one is part of that link, not a link or mention of its own. Each pattern follows the
// preview's parser; where they differ, these find a little more, which is the safe side: a
// match left out here is left out of the preview too.
/** Inline links and images, with up to two levels of brackets in their text. */
const INLINE_LINK = /!?\[(?:\\.|[^[\]\\\n]|\[(?:\\.|[^[\]\\\n]|\[(?:\\.|[^[\]\\\n])*\])*\])*\]\((?:[^()\n]|\([^()\n]*\))*\)/g;
const AUTOLINK = /<[A-Za-z][A-Za-z0-9+.-]{1,31}:[^\s<>]*>/g;
const AUTOLINK_EMAIL = /<[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*>/g;
/** Inline HTML: a tag or a comment, which the preview shows as text, not as Markdown. */
const HTML_TAG = /<\/?[A-Za-z][A-Za-z0-9-]*(?:\s+[A-Za-z_:][\w.:-]*(?:\s*=\s*(?:[^\s"'=<>`]+|'[^'\n]*'|"[^"\n]*"))?)*\s*\/?>|<!--.*?-->/g;
// GFM's literal autolinks, with the patterns and checks of mdast-util-gfm-autolink-literal.
const GFM_URL = /(?<![\da-z])(https?:\/\/|www(?=\.))([\w-]*\.[\w\-.]*)([^\t\n\r ]*)/gi;
const GFM_EMAIL = /(?<![\w+\-.]|(?:^|[^\d@A-Za-z])(?:mailto|xmpp):)([\w+\-.]+)@([\w-]+(?:\.[\w-]+)+)/g;
const GFM_PROTOCOL_EMAIL = /(?<![\w+\-.@])(?:mailto|xmpp):([\w+\-.]+)@([\w-]+(?:\.[\w-]+)+)(\/(?:[\w\-/]|\.(?=[\dA-Za-z]))*)?/g;
const PUNCTUATION = /[\p{P}\p{S}]/u;
const URL_TRAIL = new Set(["!", "\"", "&", "'", ")", ",", ".", ":", ";", "<", ">", "?", "]", "}"]);
const count = (s: string, ch: string) => s.split(ch).length - 1;

function correctDomain(domain: string): boolean {
  const parts = domain.split(".");
  const bad = (p: string | undefined) => p !== undefined && p !== "" && (p.includes("_") || !/[\dA-Za-z]/.test(p));
  return parts.length >= 2 && !bad(parts[parts.length - 1]) && !bad(parts[parts.length - 2]);
}

/** The URL without its trailing punctuation, keeping a closing bracket that an opening one pairs. */
function trimUrl(url: string): string {
  let end = url.length;
  while (end > 0 && URL_TRAIL.has(url[end - 1]!)) end--;
  let out = url.slice(0, end);
  let trail = url.slice(end);
  let closing = count(out, ")");
  const opening = count(out, "(");
  for (let at = trail.indexOf(")"); at !== -1 && opening > closing; at = trail.indexOf(")")) {
    out += trail.slice(0, at + 1);
    trail = trail.slice(at + 1);
    closing++;
  }
  return out;
}

/** The column ranges of a line (code spans blanked) that the preview renders as links of their own. */
function linkSpans(line: string): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const all = (re: RegExp) => { for (const m of line.matchAll(re)) out.push([m.index, m.index + m[0].length]); };
  if (line.includes("](")) all(INLINE_LINK);
  if (line.includes("<")) { all(AUTOLINK); all(AUTOLINK_EMAIL); all(HTML_TAG); }
  if (line.includes(".")) {
    for (const m of line.matchAll(GFM_URL)) {
      const before = line[m.index - 1];
      if (before !== undefined && !/\s/.test(before) && !PUNCTUATION.test(before)) continue;
      const www = /^w/i.test(m[1]!);
      const protocol = www ? "" : m[1]!;
      const domain = www ? m[1]! + m[2]! : m[2]!;
      if (PUNCTUATION.test(domain[0] ?? "") || !correctDomain(domain)) continue;
      out.push([m.index, m.index + protocol.length + trimUrl(domain + m[3]!).length]);
    }
  }
  if (line.includes("@")) {
    for (const re of [GFM_EMAIL, GFM_PROTOCOL_EMAIL]) {
      for (const m of line.matchAll(re)) if (!/[\d\-_]$/.test(m[2]!)) out.push([m.index, m.index + m[0].length]);
    }
  }
  return out;
}

export interface NoteLinks {
  links: LinkInNote[];
  mentions: MentionInNote[];
}

/**
 * Every [[link]] and issue-key mention where the preview renders one: outside code (fenced,
 * indented and inline) and outside links of their own (Markdown links, autolinks, URLs, email
 * addresses and inline HTML). A key inside a [[link]] is part of that link.
 */
export function noteLinks(markdown: string): NoteLinks {
  const links: LinkInNote[] = [];
  const mentions: MentionInNote[] = [];
  if (!markdown.includes("[[") && !HAS_KEY.test(markdown)) return { links, mentions };
  const lines = markdown.split(/\r?\n/);
  visibleLines(lines).forEach((visible, line) => {
    if (visible === null) return;
    const hasLink = visible.includes("[[");
    const hasKey = HAS_KEY.test(visible);
    if (!hasLink && !hasKey) return;
    const raw = lines[line]!;
    const spans = linkSpans(visible);
    const inSpan = (from: number, to: number) => spans.some(([a, b]) => a < to && b > from);
    let rest = visible;
    if (hasLink) {
      for (const m of visible.matchAll(LINK)) {
        const from = m.index;
        const to = from + m[0].length;
        if (inSpan(from, to)) continue;
        // The parts as written: code spans are blank in `visible`, so the columns are the same.
        const part = (k: number) => { const at = m.indices?.[k]; return at ? raw.slice(at[0], at[1]) : null; };
        const alias = part(3);
        const aliasAt = m.indices?.[3];
        const aliasText = alias?.trim() || null;
        const lead = alias ? alias.length - alias.trimStart().length : 0;
        links.push({
          target: (part(1) ?? "").trim(), heading: part(2)?.trim() || null, alias: aliasText,
          line, column: from, lineText: raw, raw: raw.slice(from, to),
          aliasSpan: aliasText && aliasAt ? [aliasAt[0] + lead, aliasAt[0] + lead + aliasText.length] : null,
        });
        rest = rest.slice(0, from) + " ".repeat(to - from) + rest.slice(to);
      }
    }
    if (hasKey) {
      for (const m of rest.matchAll(KEY)) if (!inSpan(m.index, m.index + m[1]!.length)) mentions.push({ key: m[1]!, line, column: m.index });
    }
  });
  return { links, mentions };
}

/** A link target that names a file other than a note: it ends in an extension with a letter, not `.md`. */
export const isFileTarget = (target: string) => /\.(?=[a-z0-9]{1,5}$)[a-z0-9]*[a-z][a-z0-9]*$/i.test(target.trim()) && !/\.md$/i.test(target.trim());

/** Inline links and images, for their destinations: `](dest)` or `](<dest>)`, with an optional title. */
const DESTINATION = /!?\[(?:\\.|[^[\]\\\n]|\[(?:\\.|[^[\]\\\n])*\])*\]\(\s*(?:<([^<>\n]*)>|([^\s()<>]+))(?:\s+(?:"[^"\n]*"|'[^'\n]*'))?\s*\)/g;

/**
 * Where a note points at files that are not notes, outside code (after Obsidian's attachments in
 * the graph): each Markdown link or image to a relative path, as written (`wiki: false`), and
 * each [[link]] whose target has another extension (`wiki: true`). Web addresses, anchors and
 * links to notes are left out. Each once, in the order written.
 */
export function fileLinksIn(markdown: string): Array<{ target: string; wiki: boolean }> {
  const out: Array<{ target: string; wiki: boolean }> = [];
  const seen = new Set<string>();
  const add = (target: string, wiki: boolean) => {
    const key = `${wiki ? "w" : "m"}\u0000${target}`;
    if (!seen.has(key)) { seen.add(key); out.push({ target, wiki }); }
  };
  for (const link of noteLinks(markdown).links) if (isFileTarget(link.target)) add(link.target, true);
  if (!markdown.includes("](")) return out;
  for (const visible of visibleLines(markdown.split(/\r?\n/))) {
    if (visible === null || !visible.includes("](")) continue;
    for (const m of visible.matchAll(DESTINATION)) {
      const target = (m[1] ?? m[2] ?? "").trim();
      if (!target || /^[a-z][a-z\d+.-]*:|^[#/\\?]/i.test(target) || /\.md(?:[#?]|$)/i.test(target)) continue;
      add(target, false);
    }
  }
  return out;
}

/**
 * Where a note links to other notes with Markdown links, outside code, as Obsidian and
 * Manuscript count them in their graphs: each link (not an image) whose destination ends in
 * `.md` before any anchor or query, without the anchor, percent-decoded. Web addresses are left
 * out. Each once, in the order written. The graph resolves each from the note's folder.
 */
export function markdownNoteLinksIn(markdown: string): string[] {
  if (!markdown.includes("](")) return [];
  const out = new Set<string>();
  for (const visible of visibleLines(markdown.split(/\r?\n/))) {
    if (visible === null || !visible.includes("](")) continue;
    for (const m of visible.matchAll(DESTINATION)) {
      if (m[0].startsWith("!")) continue;
      const written = (m[1] ?? m[2] ?? "").trim();
      if (!written || /^[a-z][a-z\d+.-]*:/i.test(written)) continue;
      const path = written.split(/[#?]/)[0]!;
      if (!/\.md$/i.test(path)) continue;
      let decoded = path;
      try { decoded = decodeURIComponent(path); } catch { /* keep it as written */ }
      out.add(decoded);
    }
  }
  return [...out];
}

/** A `#tag` in a line of text: a `#` at the start or after a space, then tag characters. */
const INLINE_TAG = /(?<!\S)#([\p{L}\p{N}_\-/]+)/gu;

/** The `#tags` in a run of text (no block context): where each `#` is, and the tag without it. */
export function tagMatches(text: string): Array<{ index: number; tag: string; raw: string }> {
  if (!text.includes("#")) return [];
  const out: Array<{ index: number; tag: string; raw: string }> = [];
  for (const m of text.matchAll(INLINE_TAG)) {
    const tag = m[1]!.replace(/\/+$/, "");
    if (isTag(tag)) out.push({ index: m.index, tag, raw: `#${tag}` });
  }
  return out;
}

/** A `#tag` written in a note's text, where the preview shows it as a tag. */
export interface TagInNote {
  /** Without `#`, as written. */
  tag: string;
  /** Zero-based line, and the column of the `#`. */
  line: number;
  column: number;
}

/**
 * The `#tags` in a note's text, as Obsidian finds them: a `#` at the start of a line or after a
 * space, then letters, digits, `_`, `-` or `/`, not only digits. Front matter, code, [[links]]
 * and links of their own (Markdown links, autolinks, URLs, addresses, inline HTML) hold none.
 * A heading's `# ` is not a tag, since a space follows it. Every one, in the order written.
 */
export function inlineTagsIn(markdown: string): TagInNote[] {
  if (!markdown.includes("#")) return [];
  const lines = markdown.split(/\r?\n/);
  const properties = frontMatterEnd(lines);
  const out: TagInNote[] = [];
  visibleLines(lines).forEach((visible, line) => {
    if (visible === null || line <= properties || !visible.includes("#")) return;
    let text = visible;
    for (const m of visible.matchAll(LINK)) text = text.slice(0, m.index) + " ".repeat(m[0].length) + text.slice(m.index + m[0].length);
    const spans = linkSpans(text);
    for (const t of tagMatches(text)) {
      if (spans.some(([a, b]) => a < t.index + t.raw.length && b > t.index)) continue;
      out.push({ tag: t.tag, line, column: t.index });
    }
  });
  return out;
}

/** Every [[link]] where the preview renders one (see noteLinks). */
export function linksIn(markdown: string): LinkInNote[] {
  return noteLinks(markdown).links;
}

/** Every issue-key mention where the preview renders one (see noteLinks). */
export function mentionsIn(markdown: string): MentionInNote[] {
  return noteLinks(markdown).mentions;
}

/** Whether a position in the note is inside code, where [[ starts no link (completion, R6-16). */
export function inCodeAt(markdown: string, offset: number): boolean {
  const before = markdown.slice(0, offset);
  const line = before.split("\n").length - 1;
  const column = offset - (before.lastIndexOf("\n") + 1);
  const visible = visibleLines(markdown.split(/\r?\n/))[line];
  return visible === null || visible === undefined || (visible[column] === " " && markdown[offset] !== " ");
}

const nearby = (lines: readonly string[], i: number): [string | null, string | null] => {
  let b = i - 1;
  while (b >= 0 && !lines[b]!.trim()) b--;
  let a = i + 1;
  while (a < lines.length && !lines[a]!.trim()) a++;
  return [b >= 0 ? lines[b]! : null, a < lines.length ? lines[a]! : null];
};
const where = (lines: readonly string[], test: (text: string) => boolean) => lines.flatMap((t, i) => (test(t) ? [i] : []));

/**
 * The line of an unsaved draft that holds a link found on `line` of the saved note (R6-13), or
 * null when that cannot be told with certainty. The saved line is found again in the draft when
 * it is there once, or, when it is repeated, when exactly one copy has the same nearest
 * non-blank neighbours in both versions. A changed line is followed only by its link (`raw`),
 * when that is on exactly one line of each version. Otherwise nothing is guessed.
 */
export function lineInDraft(saved: string, draft: string, line: number, raw: string | null): number | null {
  const a = saved.split(/\r?\n/);
  const b = draft.split(/\r?\n/);
  const text = a[line];
  if (text === undefined || !text.trim() || (raw !== null && !text.includes(raw))) return null;
  if (saved === draft) return line;
  const inDraft = where(b, (t) => t === text);
  if (inDraft.length > 0) {
    const inSaved = where(a, (t) => t === text);
    if (inSaved.length === 1 && inDraft.length === 1) return inDraft[0]!;
    const [before, after] = nearby(a, line);
    const same = (lines: readonly string[]) => (i: number) => { const [x, y] = nearby(lines, i); return x === before && y === after; };
    const savedNear = inSaved.filter(same(a));
    const draftNear = inDraft.filter(same(b));
    return savedNear.length === 1 && draftNear.length === 1 ? draftNear[0]! : null;
  }
  if (raw === null) return null;
  const savedLinks = where(a, (t) => t.includes(raw));
  const draftLinks = where(b, (t) => t.includes(raw));
  return savedLinks.length === 1 && draftLinks.length === 1 ? draftLinks[0]! : null;
}

export type NoteResolution =
  | { status: "ok"; path: string }
  | { status: "missing" }
  | { status: "ambiguous"; candidates: string[] };

const stem = (p: string) => p.toLowerCase().replace(/\\/g, "/").replace(/\.md$/i, "");
const fileName = (p: string) => stem(p).split("/").pop() ?? "";
const folders = (p: string) => stem(p).split("/").slice(0, -1);

/**
 * The note a target means: the note at that path, otherwise the notes whose path ends with it
 * (usually just the file name). Several of those: the one closest to the linking note, by
 * shared leading folders, then by fewest folders. Equally close ones make the link ambiguous,
 * and the candidates are named rather than one picked.
 */
export function resolveNoteTarget(target: string, notes: readonly string[], from: string | null = null): NoteResolution {
  const wanted = stem(target.trim()).replace(/^\.?\//, "");
  if (!wanted) return { status: "missing" };
  const matches = notes.filter((p) => stem(p) === wanted || stem(p).endsWith(`/${wanted}`));
  if (matches.length === 0) return { status: "missing" };
  const exact = matches.filter((p) => stem(p) === wanted);
  if (exact.length === 1) return { status: "ok", path: exact[0]! };
  if (matches.length === 1) return { status: "ok", path: matches[0]! };
  const near = from ? folders(from) : [];
  const score = (p: string) => {
    const f = folders(p);
    let shared = 0;
    while (shared < f.length && shared < near.length && f[shared] === near[shared]) shared++;
    return { shared, depth: f.length };
  };
  const scored = matches.map((p) => ({ p, ...score(p) })).sort((a, b) => b.shared - a.shared || a.depth - b.depth || a.p.localeCompare(b.p));
  const best = scored[0]!;
  const tied = scored.filter((s) => s.shared === best.shared && s.depth === best.depth).map((s) => s.p);
  return tied.length === 1 ? { status: "ok", path: tied[0]! } : { status: "ambiguous", candidates: tied };
}

/** The target to write for a note: its file name, or its path when another note has that name. */
export function noteTargetFor(path: string, notes: readonly string[]): string {
  const name = path.replace(/\\/g, "/").replace(/\.md$/i, "");
  const short = name.split("/").pop() ?? name;
  const shared = notes.filter((p) => fileName(p) === short.toLowerCase()).length;
  return shared > 1 ? name : short;
}

/** A line with each link as the preview shows it: the alias, "Name › Heading", or the name. */
export function linkDisplay(line: string): string {
  return line.replace(LINK, (_all, target: string, heading?: string, alias?: string) => alias?.trim() || (heading?.trim() ? `${target.trim()} › ${heading.trim()}` : target.trim()));
}
