import { linksIn, parseHeadings, resolveHeading, resolveNoteTarget, slugOf } from "@nexus/markdown";
import { IssuesFile, serialise } from "@nexus/schema";
import { ConversationStore } from "../ask/conversations";
import { readStore } from "../calendar/store";
import { NexusError } from "../errors";
import type { ReviewEngine } from "../review/engine";
import { sha256 } from "./atomic";
import type { WorkspaceService } from "./service";
import { markdownDestinations } from "./merge-markdown";

export const refuse = (why: string) => new NexusError("CONFLICT", why);
export interface MergeWrite { path: string; before: string; after: string }
export async function mergePlan(service: WorkspaceService, engine: ReviewEngine, source: string, destination: string, at: string) {
  const from = service.notePath(source).rel, to = service.notePath(destination).rel;
  if (from.toLowerCase() === to.toLowerCase()) throw refuse("Choose a different destination.");
  const a = await service.readNoteRaw(from), b = await service.readNoteRaw(to);
  if (!a || !b) throw refuse("Both notes must still exist.");
  const { notes } = await service.listNoteTree(true);
  if (!notes.includes(from) || !notes.includes(to)) throw refuse("Choose the exact paths from the workspace tree.");
  if (/[\[\]#|]/.test(to)) throw refuse("The destination path cannot be represented exactly as a wikilink.");
  const remaining = notes.filter(p => p !== from);
  const eol = b.content.includes("\r\n") ? "\r\n" : "\n";
  const boundary = b.content ? (b.content.endsWith("\n") ? eol : eol + eol) : "";
  const offset = (b.content + boundary).split("\n").length - 1;
  const combinedHeadings = parseHeadings(b.content + boundary + a.content);
  const sourceHeadings = parseHeadings(a.content);
  const movedSlug = (slug: string | null, text: string | null) => {
    if (!slug && !text) return null;
    const old = resolveHeading(sourceHeadings, slug, text);
    const heading = sourceHeadings.find(h => h.slug === old.slug);
    const match = heading && combinedHeadings.find(h => h.line === offset + heading.line && h.text === heading.text);
    if (!match) throw refuse("A linked heading cannot be mapped exactly in the destination.");
    return match.slug;
  };
  const affected = new Set<string>(), records: string[] = [];
  const definitions = new Set<string>();
  function rewrite(content: string, path: string) {
    const nextPath = path === from ? to : path;
    const lines = content.split("\n");
    for (const ref of linksIn(content).reverse()) {
      const prev = resolveNoteTarget(ref.target, notes, path);
      const next = resolveNoteTarget(ref.target, remaining, nextPath);
      if (prev.status !== "ok") {
        if (JSON.stringify(prev) !== JSON.stringify(next)) throw refuse(`Resolve ${ref.raw} in ${path} before merging.`);
        continue;
      }
      if (prev.path !== from && next.status === "ok" && next.path === prev.path) continue;
      const target = prev.path === from ? to : prev.path;
      if (/[\[\]#|]/.test(target)) throw refuse("A target path cannot be represented exactly as a wikilink.");
      const explicit = target.replace(/\.md$/i, "");
      const check = resolveNoteTarget(explicit, remaining, nextPath);
      if (check.status !== "ok" || check.path !== target) throw refuse(`The new target for ${ref.raw} is ambiguous.`);
      const newSlug = prev.path === from && ref.heading ? movedSlug(slugOf(ref.heading), ref.heading) : null;
      const body = ref.raw.slice(2, -2), alias = body.match(/(\\?\|[\s\S]*)$/)?.[1] ?? "";
      const replacement = "[[" + explicit + (ref.heading ? "#" + (newSlug ?? ref.heading) : "") + alias + "]]";
      const line = lines[ref.line]!;
      if (line.slice(ref.column, ref.column + ref.raw.length) !== ref.raw) throw refuse("The link span changed. Preview again.");
      lines[ref.line] = line.slice(0, ref.column) + replacement + line.slice(ref.column + ref.raw.length);
      affected.add(path);
    }
    const md = markdownDestinations(lines.join("\n"), path, from, to, hash => movedSlug(slugOf(hash), hash)!);
    if (md.changed) affected.add(path);
    if (path === from || path === to) for (const id of md.definitions) {
      if (definitions.has(id)) throw refuse(`The two notes both define the reference “${id}”. Give them distinct names before merging.`);
      definitions.add(id);
    }
    return md.content;
  }

  const merged = rewrite(b.content, to) + boundary + rewrite(a.content, from);
  // A heading that contains a rewritten link or an unterminated fenced block
  // can change the meaning of a previously accepted passage. Decline that merge.
  if (JSON.stringify(parseHeadings(merged)) !== JSON.stringify(combinedHeadings) ||
      linksIn(merged).length !== linksIn(a.content).length + linksIn(b.content).length ||
      combinedHeadings.length !== parseHeadings(b.content).length + sourceHeadings.length) throw refuse("The merged Markdown would change heading or link boundaries.");
  const writes: MergeWrite[] = [{ path: to, before: b.content, after: merged }];
  let bytes = Buffer.byteLength(merged) + Buffer.byteLength(b.content);
  for (const path of remaining) {
    if (path === to) continue;
    const raw = await service.readNoteRaw(path);
    if (!raw) throw refuse("The note tree changed. Preview the merge again.");
    const after = rewrite(raw.content, path);
    if (after === raw.content) continue;
    if (sha256(raw.content) !== raw.revision) throw refuse("An affected file is not valid UTF-8.");
    writes.push({ path, before: raw.content, after }); bytes += Buffer.byteLength(raw.content) + Buffer.byteLength(after);
    if (bytes > 16 * 1024 * 1024) throw refuse("This merge exceeds the local transaction size limit.");
  }
  if (sha256(a.content) !== a.revision || sha256(b.content) !== b.revision) throw refuse("Both notes must be valid UTF-8.");
  const issuesBefore = (await service.readCollectionBytes("issues")).toString("utf8");
  const issues = IssuesFile.parse(JSON.parse(issuesBefore));
  const sourcePath = (path?: string | null) => !!path && (process.platform === "win32" ? path.toLowerCase() === from.toLowerCase() : path === from);
  for (const issue of issues.issues) {
    if (!issue.noteLinks.some(l => sourcePath(l.notePath))) continue;
    records.push(issue.key);
    const seen = new Set<string>();
    issue.noteLinks = issue.noteLinks.map(l => !sourcePath(l.notePath) ? l : { ...l, notePath: to, headingSlug: movedSlug(l.headingSlug, l.headingText) })
      .filter(l => { const key = JSON.stringify([l.notePath, l.headingSlug]); if (seen.has(key)) return false; seen.add(key); return true; });
    issue.revision++; issue.updatedAt = at;
  }
  if (records.length) writes.push({ path: ".nexus/issues.json", before: issuesBefore, after: serialise(IssuesFile, issues) });
  const calendarBefore = await service.readDataFile("calendar.json", true);
  const calendar = readStore(calendarBefore);
  if (!calendar.rows) throw refuse("Resolve calendar file problems before merging notes.");
  if (calendarBefore && calendar.rows.some(row => sourcePath(row.value.notePath))) {
    const events = calendar.rows.map(row => {
      if (!sourcePath(row.value.notePath)) return row.raw;
      records.push(row.value.title);
      return { ...row.raw, notePath: to, revision: (row.value.revision ?? 0) + 1, updatedAt: at };
    });
    writes.push({ path: ".nexus/calendar.json", before: calendarBefore, after: JSON.stringify({ schemaVersion: 1, events }, null, 2) + "\n" });
  }
  const touched = new Set([from, ...writes.map(w => w.path)]);
  if (engine.unsettledChanges().some(c => touched.has(c.file))) throw refuse("Resolve pending reviews on the affected files before merging.");
  if (engine.allChanges().some(({ change }) => sourcePath(change.file))) throw refuse("The source path is still referenced in review history.");
  const store = new ConversationStore(service);
  for (const id of await service.listConversationIds(true)) {
    const conversation = await store.get(id);
    for (const message of conversation.messages) {
      if (message.status === "running") throw refuse("Wait for the current conversation to finish.");
      if (Object.values(message.answer?.citations ?? {}).some(c => c.target.kind === "note" && sourcePath(c.target.path))) throw refuse(`The source is cited in “${conversation.title}”.`);
    }
  }
  if (Buffer.byteLength(JSON.stringify(writes)) > 16 * 1024 * 1024) throw refuse("This merge exceeds the local transaction size limit.");
  return { from, to, sourceRevision: a.revision, writes, backlinks: [...affected], records, appended: a.content, merged };
}
