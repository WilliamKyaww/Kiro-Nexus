// The graph of notes and issues (wireframe features, Requirement 12; design, "Stream D").
// Built from the files through WorkspaceService. Every request reads each note and compares its
// revision (the SHA-256 of its bytes) with the last build's. A note is parsed again only when its
// revision changed, and the whole result is reused while neither a note nor the issues file has
// changed. A modification time is not enough: an editor or a copy can keep it while changing the
// text (R7-13). Change events are not enough either: the watcher reports an outside edit only
// after the write settles, and can miss one, so a request in between would get stale edges.
import { issueNodeId, noteNodeId, type GraphEdge, type GraphEdgeKind, type GraphNode, type GraphView, type Issue } from "@nexus/schema";
import { mentionsIn, noteLinks, parseHeadings, resolveNoteTarget, type NoteResolution } from "@nexus/markdown";
import type { WorkspaceService } from "../workspace/service";

/** What one note contributes to the graph, from its text alone. */
export interface NoteFacts {
  label: string;
  /** The targets of its [[links]] where the preview shows them, as written, each once. */
  targets: string[];
  /** Every issue-key mention where the preview shows one, each once; filtered to existing keys later. */
  keys: string[];
}

interface GraphCache {
  notes: Map<string, NoteFacts & { revision: string }>;
  signature: string | null;
  view: GraphView | null;
}
const caches = new WeakMap<WorkspaceService, GraphCache>();
/** Notes read at once: enough to keep a rebuild of 500 notes well under a second on Windows. */
const READ_AHEAD = 16;

const fileLabel = (path: string) => (path.split("/").pop() ?? path).replace(/\.md$/i, "");

/** A note's label: its first level-one heading, otherwise its file name without `.md`. */
export function noteLabel(path: string, markdown: string): string {
  const h1 = parseHeadings(markdown).find((h) => h.depth === 1 && h.text.trim() !== "");
  return h1 ? h1.text.trim() : fileLabel(path);
}

/**
 * The issue keys written in a note where the preview links them, by the shared rule
 * (`mentionsIn`, R7-14): outside code, [[links]], Markdown links, autolinks, URLs, email
 * addresses and inline HTML.
 */
export function mentionedKeys(markdown: string): string[] {
  return [...new Set(mentionsIn(markdown).map((m) => m.key))];
}

export function noteFacts(path: string, markdown: string): NoteFacts {
  const { links, mentions } = noteLinks(markdown);
  return {
    label: noteLabel(path, markdown),
    targets: [...new Set(links.map((l) => l.target))],
    keys: [...new Set(mentions.map((m) => m.key))],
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

/** Each note's content and revision, read a few at a time, in the listing's order. */
async function readAll(service: WorkspaceService, paths: readonly string[]) {
  const out = new Array<{ content: string; revision: string } | null>(paths.length).fill(null);
  let next = 0;
  const worker = async () => {
    for (let i = next++; i < paths.length; i = next++) out[i] = await service.readNoteRaw(paths[i]!).catch(() => null);
  };
  await Promise.all(Array.from({ length: Math.min(READ_AHEAD, paths.length) }, worker));
  return out;
}

/**
 * The workspace's graph, from the notes' content as it is now. Repeated requests reuse the last
 * result while every note has the same revision and the issues file the same hash; otherwise only
 * the notes whose revision changed are parsed again.
 */
export async function buildGraph(service: WorkspaceService): Promise<GraphView> {
  let cache = caches.get(service);
  if (!cache) { cache = { notes: new Map(), signature: null, view: null }; caches.set(service, cache); }
  const paths = await service.listNotes();
  const raws = await readAll(service, paths);
  const next = new Map<string, NoteFacts & { revision: string }>();
  paths.forEach((path, i) => {
    const raw = raws[i];
    if (!raw) return; // removed or unreadable since the listing
    const known = cache.notes.get(path);
    next.set(path, known && known.revision === raw.revision ? known : { revision: raw.revision, ...noteFacts(path, raw.content) });
  });
  const signature = JSON.stringify([service.collectionHash("issues") ?? null, [...next].map(([path, n]) => [path, n.revision])]);
  cache.notes = next;
  if (cache.view && cache.signature === signature) return cache.view;
  const view = composeGraph(next, service.listIssues());
  cache.signature = signature;
  cache.view = view;
  return view;
}
