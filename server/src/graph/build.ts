// The graph of notes and issues (wireframe features, Requirement 12; design, "Stream D").
// Built from the files through WorkspaceService. Each note is read once per modification time,
// and the whole result is kept until a note's time or the issues file's hash changes.
import { issueNodeId, noteNodeId, type GraphEdge, type GraphEdgeKind, type GraphNode, type GraphView, type Issue } from "@nexus/schema";
import { codeLines, inCodeAt, linksIn, parseHeadings, resolveNoteTarget, type NoteResolution } from "@nexus/markdown";
import type { WorkspaceService } from "../workspace/service";

/** What one note contributes to the graph, from its text alone. */
export interface NoteFacts {
  label: string;
  /** The targets of its [[links]] outside code, as written, each once. */
  targets: string[];
  /** Every issue-key-shaped word outside code and links, each once; filtered to existing keys later. */
  keys: string[];
}

interface GraphCache {
  notes: Map<string, NoteFacts & { modifiedAt: string }>;
  signature: string | null;
  view: GraphView | null;
}
const caches = new WeakMap<WorkspaceService, GraphCache>();

// The preview's issue-key pattern (MarkdownPreview.tsx).
const KEY = /\b([A-Z][A-Z0-9]{1,9}-[1-9][0-9]*)\b/g;
const HAS_KEY = /[A-Z][A-Z0-9]{1,9}-[1-9]/;
// The preview links none of these, so a key inside one is not a mention (an approximation of
// remark's inline links, autolinks and GFM bare URLs; link reference definitions are not modelled).
const INLINE_LINK = /!?\[[^\]\n]*\]\([^)\n]*\)/g;
const AUTOLINK = /<[A-Za-z][A-Za-z0-9+.-]{1,31}:[^\s<>]*>/g;
const BARE_URL = /\b(?:https?:\/\/|www\.)[^\s<]*/gi;
const spaces = (s: string) => " ".repeat(s.length);

const fileLabel = (path: string) => (path.split("/").pop() ?? path).replace(/\.md$/i, "");

/** A note's label: its first level-one heading, otherwise its file name without `.md`. */
export function noteLabel(path: string, markdown: string): string {
  const h1 = parseHeadings(markdown).find((h) => h.depth === 1 && h.text.trim() !== "");
  return h1 ? h1.text.trim() : fileLabel(path);
}

/**
 * The issue keys written in a note where the preview would link them: outside fenced, indented
 * and inline code (the shared rule of DEC-030), and outside [[links]], Markdown links and URLs.
 */
export function mentionedKeys(markdown: string): string[] {
  if (!HAS_KEY.test(markdown)) return [];
  const lines = markdown.split(/\r?\n/);
  const code = codeLines(markdown);
  const starts = [0];
  for (let i = 0; i < markdown.length; i++) if (markdown[i] === "\n") starts.push(i + 1);
  const wikilinks = new Map<number, Array<[number, number]>>();
  for (const l of linksIn(markdown)) wikilinks.set(l.line, [...(wikilinks.get(l.line) ?? []), [l.column, l.column + l.raw.length]]);
  // A code span can hide a key only in a run of non-blank lines that holds a backtick, so the
  // exact (and slower) inCodeAt check is needed only there.
  const ticks = new Array<boolean>(lines.length).fill(false);
  for (let i = 0; i < lines.length;) {
    if (code[i] || lines[i]!.trim() === "") { i++; continue; }
    let end = i;
    while (end < lines.length && !code[end] && lines[end]!.trim() !== "") end++;
    if (lines.slice(i, end).some((l) => l.includes("`"))) ticks.fill(true, i, end);
    i = end;
  }
  const out = new Set<string>();
  lines.forEach((line, i) => {
    if (code[i] || !HAS_KEY.test(line)) return;
    let visible = line;
    for (const [a, b] of wikilinks.get(i) ?? []) visible = visible.slice(0, a) + " ".repeat(b - a) + visible.slice(b);
    visible = visible.replace(INLINE_LINK, spaces).replace(AUTOLINK, spaces).replace(BARE_URL, spaces);
    for (const m of visible.matchAll(KEY)) {
      if (ticks[i] && inCodeAt(markdown, starts[i]! + (m.index ?? 0))) continue;
      out.add(m[1]!);
    }
  });
  return [...out];
}

export function noteFacts(path: string, markdown: string): NoteFacts {
  return {
    label: noteLabel(path, markdown),
    targets: [...new Set(linksIn(markdown).map((l) => l.target))],
    keys: mentionedKeys(markdown),
  };
}

const keyOrder = (a: string, b: string) => {
  const [pa = "", na = "0"] = a.split("-");
  const [pb = "", nb = "0"] = b.split("-");
  return pa < pb ? -1 : pa > pb ? 1 : Number(na) - Number(nb);
};
const folderOf = (path: string) => path.split("/").slice(0, -1).join("/");

/** Nodes and merged edges from each note's facts and the issues (no file access). */
export function composeGraph(notes: ReadonlyMap<string, NoteFacts>, issues: readonly Issue[]): GraphView {
  const paths = [...notes.keys()];
  const sorted = [...issues].sort((a, b) => keyOrder(a.key, b.key));
  const keys = new Set(sorted.map((i) => i.key));
  const nodes: GraphNode[] = [
    ...paths.map((path): GraphNode => ({ id: noteNodeId(path), kind: "note", label: notes.get(path)!.label, path })),
    ...sorted.map((i): GraphNode => ({ id: issueNodeId(i.key), kind: "issue", label: `${i.key} ${i.title}`, key: i.key, status: i.status })),
  ];
  const edges = new Map<string, GraphEdge>();
  const add = (from: string, to: string, kind: GraphEdgeKind) => {
    if (from === to) return;
    const id = `${kind}\u0000${from}\u0000${to}`;
    if (!edges.has(id)) edges.set(id, { from, to, kind });
  };
  // A target resolves the same way from every note in one folder, so each pair is resolved once.
  const resolved = new Map<string, NoteResolution>();
  const resolve = (target: string, from: string) => {
    const id = `${target.toLowerCase()}\u0000${folderOf(from)}`;
    let r = resolved.get(id);
    if (!r) { r = resolveNoteTarget(target, paths, from); resolved.set(id, r); }
    return r;
  };
  for (const path of paths) {
    const facts = notes.get(path)!;
    for (const target of facts.targets) {
      const r = resolve(target, path);
      if (r.status === "ok") add(noteNodeId(path), noteNodeId(r.path), "wikilink");
    }
    for (const key of facts.keys) if (keys.has(key)) add(noteNodeId(path), issueNodeId(key), "mention");
  }
  const exact = new Set(paths);
  const byLower = new Map<string, string[]>();
  for (const p of paths) byLower.set(p.toLowerCase(), [...(byLower.get(p.toLowerCase()) ?? []), p]);
  const noteFor = (notePath: string) => {
    const p = notePath.replace(/\\/g, "/").replace(/^\.?\//, "");
    if (exact.has(p)) return p;
    const loose = byLower.get(p.toLowerCase()) ?? [];
    return loose.length === 1 ? loose[0]! : null;
  };
  for (const issue of sorted) {
    for (const link of issue.noteLinks) {
      const path = noteFor(link.notePath);
      if (path) add(issueNodeId(issue.key), noteNodeId(path), "note-link");
    }
  }
  const order = (a: GraphEdge, b: GraphEdge) => (a.from < b.from ? -1 : a.from > b.from ? 1 : a.to < b.to ? -1 : a.to > b.to ? 1 : a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0);
  return { nodes, edges: [...edges.values()].sort(order) };
}

/**
 * The workspace's graph. Repeated requests reuse the last result while every note keeps its
 * modification time and the issues file its hash; otherwise only the notes whose time changed
 * are read again.
 */
export async function buildGraph(service: WorkspaceService): Promise<GraphView> {
  let cache = caches.get(service);
  if (!cache) { cache = { notes: new Map(), signature: null, view: null }; caches.set(service, cache); }
  const times = await service.listNoteTimes();
  const signature = JSON.stringify([service.collectionHash("issues") ?? null, times.map((t) => [t.path, t.modifiedAt])]);
  if (cache.view && cache.signature === signature) return cache.view;
  const next = new Map<string, NoteFacts & { modifiedAt: string }>();
  for (const { path, modifiedAt } of times) {
    const known = cache.notes.get(path);
    if (known && known.modifiedAt === modifiedAt) { next.set(path, known); continue; }
    const raw = await service.readNoteRaw(path).catch(() => null);
    if (!raw) continue; // removed or unreadable since the listing
    next.set(path, { modifiedAt, ...noteFacts(path, raw.content) });
  }
  const view = composeGraph(next, service.listIssues());
  cache.notes = next;
  cache.signature = signature;
  cache.view = view;
  return view;
}
