// The graph of notes and issues (wireframe features, Requirement 12; design, "Stream D").
// Built from the files through WorkspaceService. Every request reads each note and compares its
// revision (the SHA-256 of its bytes) with the last build's. A note is parsed again only when its
// revision changed, and the whole result is reused while neither a note nor the issues file has
// changed. A modification time is not enough: an editor or a copy can keep it while changing the
// text (R7-13). Change events are not enough either: the watcher reports an outside edit only
// after the write settles, and can miss one, so a request in between would get stale edges.
import { issueNodeId, noteNodeId, type GraphCreatedView, type GraphEdge, type GraphEdgeKind, type GraphFileLink, type GraphNode, type GraphTextView, type GraphUnresolved, type GraphView, type Issue } from "@nexus/schema";
import { fileLinksIn, isFileTarget, isTag, markdownNoteLinksIn, mentionsIn, noteLinks, noteTags, parseHeadings, resolveNoteTarget, type NoteResolution } from "@nexus/markdown";
import { listAttachments } from "../workspace/attachments";
import type { WorkspaceService } from "../workspace/service";

/** What one note contributes to the graph, from its text alone. */
export interface NoteFacts {
  label: string;
  /** The targets of its [[links]] where the preview shows them, as written, each once. */
  targets: string[];
  /** Every issue-key mention where the preview shows one, each once; filtered to existing keys later. */
  keys: string[];
  /** Its tags, without `#`: its `tags` property, then the `#tags` in its text (after Obsidian). */
  tags?: string[];
  /** Its links to files that are not notes, as written (after Obsidian's attachments in the graph). */
  files?: Array<{ target: string; wiki: boolean }>;
  /** Its Markdown links to notes (`[text](../folder/note.md)`), decoded, without anchors. */
  notePaths?: string[];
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
    tags: noteTags(markdown),
    files: fileLinksIn(markdown),
    notePaths: markdownNoteLinksIn(markdown),
  };
}

/** A relative path joined to a folder, `.` and `..` worked out; null when it climbs out of the workspace. */
function joinPath(folder: string, rel: string): string | null {
  const parts = folder ? folder.split("/") : [];
  for (const part of rel.replace(/\\/g, "/").split("/")) {
    if (part === "..") { if (!parts.length) return null; parts.pop(); }
    else if (part !== "." && part !== "") parts.push(part);
  }
  return parts.join("/") || null;
}

/**
 * The attachment a note's link points at, or null: a [[file]] by its path from the workspace,
 * from the note's folder or by a file name only one attachment has (as Obsidian finds it); a
 * Markdown link by its path from the note's folder, decoded.
 */
export function resolveFileLink(link: { target: string; wiki: boolean }, from: string, files: ReadonlySet<string>, byName: ReadonlyMap<string, readonly string[]>): string | null {
  const join = (rel: string) => joinPath(folderOf(from), rel);
  if (link.wiki) {
    const target = link.target.replace(/\\/g, "/").replace(/^\.?\//, "");
    if (files.has(target)) return target;
    const near = join(target);
    if (near && files.has(near)) return near;
    const named = byName.get((target.split("/").pop() ?? target).toLowerCase()) ?? [];
    return named.length === 1 ? named[0]! : null;
  }
  let decoded: string;
  try { decoded = decodeURIComponent(link.target.split(/[?#]/)[0]!); } catch { return null; }
  const path = join(decoded);
  return path && files.has(path) ? path : null;
}

const keyOrder = (a: string, b: string) => {
  const [pa = "", na = "0"] = a.split("-");
  const [pb = "", nb = "0"] = b.split("-");
  return pa < pb ? -1 : pa > pb ? 1 : Number(na) - Number(nb);
};
const folderOf = (path: string) => path.split("/").slice(0, -1).join("/");

/**
 * Nodes and merged edges from each note's facts and the issues (no file access), with each
 * note's tags, its links to notes not yet written and, given the attachments, its links to them.
 */
export function composeGraph(notes: ReadonlyMap<string, NoteFacts>, issues: readonly Issue[], attachments?: readonly string[]): GraphView {
  const paths = [...notes.keys()];
  const sorted = [...issues].sort((a, b) => keyOrder(a.key, b.key));
  const keys = new Set(sorted.map((i) => i.key));
  const nodes: GraphNode[] = [
    ...paths.map((path): GraphNode => {
      const { label, tags } = notes.get(path)!;
      return { id: noteNodeId(path), kind: "note", label, path, ...(tags?.length ? { tags } : {}) };
    }),
    ...sorted.map((i): GraphNode => {
      // An issue's labels are its tags, where a label is written as a tag can be.
      const tags = (i.labels ?? []).filter(isTag);
      return { id: issueNodeId(i.key), kind: "issue", label: `${i.key} ${i.title}`, key: i.key, status: i.status, ...(tags.length ? { tags } : {}) };
    }),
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
  const exact = new Set(paths);
  const byLower = new Map<string, string[]>();
  for (const p of paths) byLower.set(p.toLowerCase(), [...(byLower.get(p.toLowerCase()) ?? []), p]);
  const noteFor = (notePath: string) => {
    const p = notePath.replace(/\\/g, "/").replace(/^\.?\//, "");
    if (exact.has(p)) return p;
    const loose = byLower.get(p.toLowerCase()) ?? [];
    return loose.length === 1 ? loose[0]! : null;
  };
  // A Markdown link's path: from the note's folder, otherwise from the workspace's top (as
  // Obsidian writes them), where a leading `/` also starts.
  const noteAt = (written: string, from: string) => {
    const target = written.replace(/\\/g, "/");
    const tries = target.startsWith("/") ? [joinPath("", target)] : [joinPath(folderOf(from), target), joinPath("", target)];
    for (const t of tries) { const p = t ? noteFor(t) : null; if (p) return p; }
    return null;
  };
  const unresolved = new Map<string, GraphUnresolved>();
  for (const path of paths) {
    const facts = notes.get(path)!;
    for (const target of facts.targets) {
      const r = resolve(target, path);
      if (r.status === "ok") add(noteNodeId(path), noteNodeId(r.path), "wikilink");
      else if (r.status === "missing" && !isFileTarget(target)) {
        const id = `${path}\u0000${target.toLowerCase()}`;
        if (!unresolved.has(id)) unresolved.set(id, { from: noteNodeId(path), target });
      }
    }
    for (const written of facts.notePaths ?? []) {
      const p = noteAt(written, path);
      if (p) add(noteNodeId(path), noteNodeId(p), "wikilink");
    }
    for (const key of facts.keys) if (keys.has(key)) add(noteNodeId(path), issueNodeId(key), "mention");
  }
  for (const issue of sorted) {
    for (const link of issue.noteLinks) {
      const path = noteFor(link.notePath);
      if (path) add(issueNodeId(issue.key), noteNodeId(path), "note-link");
    }
  }
  const order = (a: GraphEdge, b: GraphEdge) => (a.from < b.from ? -1 : a.from > b.from ? 1 : a.to < b.to ? -1 : a.to > b.to ? 1 : a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0);
  const view: GraphView = { nodes, edges: [...edges.values()].sort(order) };
  if (unresolved.size) view.unresolved = [...unresolved.values()];
  if (attachments) {
    const files = new Set(attachments);
    const byName = new Map<string, string[]>();
    for (const f of attachments) {
      const name = (f.split("/").pop() ?? f).toLowerCase();
      byName.set(name, [...(byName.get(name) ?? []), f]);
    }
    const found = new Map<string, GraphFileLink>();
    for (const path of paths) {
      for (const link of notes.get(path)!.files ?? []) {
        const file = resolveFileLink(link, path, files, byName);
        if (file) found.set(`${path}\u0000${file}`, { from: noteNodeId(path), path: file });
      }
    }
    if (found.size) view.files = [...found.values()];
  }
  return view;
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

/** A note's text the search reads, cut at this many characters. */
const TEXT_LIMIT = 200_000;

/** An issue's due date as YYYY-MM-DD, in its own zone for a timed one. */
function dueDate(due: Issue["due"]): string | null {
  if (!due) return null;
  if ("date" in due) return due.date;
  try { return new Intl.DateTimeFormat("en-CA", { timeZone: due.timeZone }).format(new Date(due.dateTime)); } catch { return due.dateTime.slice(0, 10); }
}

/**
 * An issue as the graph's search reads it: its fields as properties (so `[priority:high]` finds
 * it as `[status:draft]` finds a note), then its title as a heading, its description and its
 * checklist as tasks.
 */
export function issueText(issue: Issue): string {
  const due = dueDate(issue.due);
  const properties = [
    `status: ${issue.status}`, `priority: ${issue.priority}`,
    ...(issue.assignee ? [`assignee: ${JSON.stringify(issue.assignee)}`] : []),
    ...(due ? [`due: ${due}`] : []),
    ...(issue.labels?.length ? ["labels:", ...issue.labels.map((l) => `  - ${JSON.stringify(l)}`)] : []),
  ];
  const checks = (issue.checklist ?? []).map((c) => `- [${c.done ? "x" : " "}] ${c.text}`);
  return ["---", ...properties, "---", "", [`# ${issue.title}`, issue.description, checks.join("\n")].filter((s) => s.trim() !== "").join("\n\n")].join("\n");
}

/** Every note's and issue's text by node id, for the graph's search (`GET /graph/text`). */
export async function graphText(service: WorkspaceService): Promise<GraphTextView> {
  const paths = await service.listNotes();
  const raws = await readAll(service, paths);
  const texts: Record<string, string> = {};
  paths.forEach((path, i) => { const raw = raws[i]; if (raw) texts[noteNodeId(path)] = raw.content.slice(0, TEXT_LIMIT); });
  for (const issue of service.listIssues()) texts[issueNodeId(issue.key)] = issueText(issue);
  return { texts };
}

/** When each note and issue was made, by node id, for Animate (`GET /graph/created`). */
export async function graphCreated(service: WorkspaceService): Promise<GraphCreatedView> {
  const created: Record<string, string> = {};
  for (const n of await service.listNoteCreated()) created[noteNodeId(n.path)] = n.createdAt;
  for (const issue of service.listIssues()) created[issueNodeId(issue.key)] = issue.createdAt;
  return { created };
}

/**
 * The workspace's graph, from the notes' content as it is now. Repeated requests reuse the last
 * result while every note has the same revision and the issues file the same hash; otherwise only
 * the notes whose revision changed are parsed again. With `files`, the notes' links to
 * attachments are added from a fresh listing of the workspace's files.
 */
export async function buildGraph(service: WorkspaceService, options: { files?: boolean } = {}): Promise<GraphView> {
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
  if (options.files) return composeGraph(next, service.listIssues(), (await listAttachments(service)).files);
  if (cache.view && cache.signature === signature) return cache.view;
  const view = composeGraph(next, service.listIssues());
  cache.signature = signature;
  cache.view = view;
  return view;
}
