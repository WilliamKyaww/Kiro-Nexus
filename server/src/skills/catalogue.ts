import type { GitSkillSource, SkillCatalogueEntry } from "@nexus/schema";
import { NexusError } from "../errors";

const meetingNotes: SkillCatalogueEntry = {
  id: "meeting-notes", title: "Meeting notes", description: "Summarise a transcript and extract decisions and actions.", licence: "MIT",
  source: { owner: "Azure-Samples", repository: "agent-skills-dotnet-demo", ref: "6eb76d77b3c2990ddef8724b5571f5467b78ee27", path: "skills/meeting-notes/SKILL.md" },
};

export function fixtureOrigin(): string | null {
  const raw = process.env.NEXUS_SKILL_FIXTURE_ORIGIN;
  if (!raw) return null;
  const origin = new URL(raw);
  if (origin.protocol !== "http:" || origin.hostname !== "127.0.0.1" || !origin.port || raw !== origin.origin) {
    throw new NexusError("VALIDATION", "The skill test source must be a loopback origin.");
  }
  return origin.origin;
}

export async function sourceJson(path: string, signal: AbortSignal, limit = 256_000): Promise<unknown> {
  const origin = fixtureOrigin() ?? "https://api.github.com";
  let response: Response;
  try {
    response = await fetch(origin + path, { signal, redirect: "error", headers: { accept: "application/vnd.github+json", "x-github-api-version": "2026-03-10" } });
  } catch { throw new NexusError("CONFLICT", "The skill source is unreachable. Try again when it is available."); }
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    if (response.status === 429 || (response.status === 403 && response.headers.get("x-ratelimit-remaining") === "0")) {
      throw new NexusError("CONFLICT", "GitHub is limiting skill requests. Try again later.", { reason: "rate-limit" });
    }
    if (response.status === 404) throw new NexusError("NOT_FOUND", "The skill source could not be found.");
    throw new NexusError("CONFLICT", "The skill source could not be read.");
  }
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
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch (error) {
    if (error instanceof NexusError) throw error;
    throw new NexusError("CONFLICT", "The skill source returned an incomplete or invalid response.");
  } finally { await reader.cancel().catch(() => undefined); }
}

export async function skillCatalogue(query: string): Promise<SkillCatalogueEntry[]> {
  const fixture: GitSkillSource = { owner: "fictional", repository: "lantern-skills", ref: "main", path: "lantern-round/SKILL.md" };
  if (fixtureOrigin()) await sourceJson("/catalogue", AbortSignal.timeout(5000), 10_000);
  const entries = fixtureOrigin() ? [{ id: "lantern-round", title: "Lantern round", description: "Check the fictional lantern inventory.", licence: "MIT", source: fixture }] : [meetingNotes];
  const needle = query.toLowerCase().trim();
  return entries.filter(entry => `${entry.title} ${entry.description} ${entry.source.owner}`.toLowerCase().includes(needle));
}

export function knownLicence(source: GitSkillSource) {
  const known = meetingNotes.source;
  return source.owner.toLowerCase() === known.owner.toLowerCase() && source.repository.toLowerCase() === known.repository.toLowerCase()
    && source.ref === known.ref && source.path === known.path ? { licence: meetingNotes.licence, author: "Bruno Capuano" } : null;
}
