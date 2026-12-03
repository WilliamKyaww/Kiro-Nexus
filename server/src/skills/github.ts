// The one transport for external skills: GitHub's public REST API for commits, trees and
// repository search, and raw.githubusercontent.com for file bytes at an exact commit. Raw bytes
// are trusted only after their Git blob hash matches the tree entry the API returned, so they
// are as verified as the API's blob endpoint and do not spend the API's hourly allowance
// (60 requests an hour without credentials). Tests point both at one loopback fixture.
import { createHash } from "node:crypto";
import { z } from "zod";
import { NexusError } from "../errors";

export function fixtureOrigin(): string | null {
  const raw = process.env.NEXUS_SKILL_FIXTURE_ORIGIN;
  if (!raw) return null;
  const origin = new URL(raw);
  if (origin.protocol !== "http:" || origin.hostname !== "127.0.0.1" || !origin.port || raw !== origin.origin) {
    throw new NexusError("VALIDATION", "The skill test source must be a loopback origin.");
  }
  return origin.origin;
}

const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });

function limited(response: Response) {
  const reset = Number(response.headers.get("x-ratelimit-reset"));
  const until = Number.isFinite(reset) && reset > 0 ? ` until ${time.format(new Date(reset * 1000))}` : "";
  return new NexusError("CONFLICT", `GitHub is limiting skill requests${until}. Try again later.`, { reason: "rate-limit" });
}

async function read(response: Response, limit: number): Promise<Buffer> {
  const reader = response.body?.getReader();
  if (!reader) throw new NexusError("INVALID_DATA", "The skill source returned no data.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.length;
      if (size > limit) throw new NexusError("VALIDATION", "The skill source exceeded the response limit.");
      chunks.push(part.value);
    }
    return Buffer.concat(chunks);
  } catch (error) {
    if (error instanceof NexusError) throw error;
    throw new NexusError("CONFLICT", "The skill source returned an incomplete response.");
  } finally { await reader.cancel().catch(() => undefined); }
}

async function get(url: string, signal: AbortSignal, headers: Record<string, string>): Promise<Response> {
  let response: Response;
  try { response = await fetch(url, { signal, redirect: "error", headers }); }
  catch { throw new NexusError("CONFLICT", "The skill source is unreachable. Try again when it is available."); }
  if (response.ok) return response;
  await response.body?.cancel().catch(() => undefined);
  if (response.status === 429 || (response.status === 403 && response.headers.get("x-ratelimit-remaining") === "0")) throw limited(response);
  if (response.status === 404) throw new NexusError("NOT_FOUND", "The skill source could not be found.");
  if (response.status === 422) throw new NexusError("VALIDATION", "GitHub could not run that search.");
  throw new NexusError("CONFLICT", "The skill source could not be read.");
}

/** A JSON document from GitHub's REST API (or the fixture). */
export async function sourceJson(path: string, signal: AbortSignal, limit = 256_000): Promise<unknown> {
  const origin = fixtureOrigin() ?? "https://api.github.com";
  const response = await get(origin + path, signal, { accept: "application/vnd.github+json", "x-github-api-version": "2026-03-10" });
  const bytes = await read(response, limit);
  try { return JSON.parse(bytes.toString("utf8")); }
  catch { throw new NexusError("CONFLICT", "The skill source returned an invalid response."); }
}

export const Sha = z.string().regex(/^[0-9a-f]{40}$/);
const Commit = z.object({ sha: Sha, commit: z.object({ tree: z.object({ sha: Sha }) }) });
export const TreeEntry = z.object({ path: z.string().max(4096), mode: z.string(), type: z.string(), sha: Sha, size: z.number().optional() });
export type TreeEntry = z.infer<typeof TreeEntry>;
const Tree = z.object({ truncated: z.boolean(), tree: z.array(TreeEntry).max(100_000) });

export const repoPath = (owner: string, repository: string) => `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repository)}`;

/** Resolves a branch, tag, commit or HEAD to one commit and its root tree. */
export async function resolveCommit(owner: string, repository: string, ref: string, signal: AbortSignal) {
  // One changed file per page: the commit's own fields are all Nexus needs, and a large commit's
  // full file list can run to megabytes.
  const received = Commit.safeParse(await sourceJson(`${repoPath(owner, repository)}/commits/${encodeURIComponent(ref)}?per_page=1`, signal, 1_000_000));
  if (!received.success || (/^[0-9a-f]{40}$/i.test(ref) && received.data.sha !== ref.toLowerCase())) {
    throw new NexusError("VALIDATION", "The skill revision could not be verified.");
  }
  return { commit: received.data.sha, tree: received.data.commit.tree.sha };
}

/** One level of a tree, as before: used when a recursive listing is truncated. */
export async function treeLevel(owner: string, repository: string, sha: string, signal: AbortSignal) {
  const tree = Tree.safeParse(await sourceJson(`${repoPath(owner, repository)}/git/trees/${sha}`, signal));
  if (!tree.success || tree.data.truncated) throw new NexusError("VALIDATION", "The skill directory could not be read completely.");
  return tree.data.tree;
}

// Whole-repository listings, kept briefly so browsing a repository and previewing one of its
// skills share one request. A tree is addressed by its hash, so a cached copy cannot be stale.
const trees = new Map<string, { entries: TreeEntry[] | null; at: number }>();

/** Every entry under a root tree, or null when GitHub truncates the listing. */
export async function wholeTree(owner: string, repository: string, sha: string, signal: AbortSignal): Promise<TreeEntry[] | null> {
  const key = `${owner}/${repository}/${sha}`.toLowerCase();
  const kept = trees.get(key);
  if (kept && Date.now() - kept.at < 15 * 60_000) return kept.entries;
  const tree = Tree.safeParse(await sourceJson(`${repoPath(owner, repository)}/git/trees/${sha}?recursive=1`, signal, 6_000_000));
  if (!tree.success) throw new NexusError("VALIDATION", "The skill directory could not be read completely.");
  const entries = tree.data.truncated ? null : tree.data.tree;
  if (trees.size >= 24) trees.delete(trees.keys().next().value!);
  trees.set(key, { entries, at: Date.now() });
  return entries;
}

export const gitBlobSha = (bytes: Buffer) => createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");

/** A file's bytes at an exact commit. When `sha` is given, the bytes must hash to it. */
export async function rawFile(owner: string, repository: string, commit: string, path: string, signal: AbortSignal, limit: number, sha?: string): Promise<Buffer> {
  const fixture = fixtureOrigin();
  const tail = `${encodeURIComponent(owner)}/${encodeURIComponent(repository)}/${commit}/${path.split("/").map(encodeURIComponent).join("/")}`;
  const response = await get(fixture ? `${fixture}/raw/${tail}` : `https://raw.githubusercontent.com/${tail}`, signal, { accept: "text/plain" });
  const bytes = await read(response, limit);
  if (sha && gitBlobSha(bytes) !== sha) throw new NexusError("VALIDATION", "The downloaded skill bytes did not match the source blob.");
  return bytes;
}

export function utf8(bytes: Buffer): string {
  try { return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes); }
  catch { throw new NexusError("VALIDATION", "The skill must use UTF-8 text."); }
}
