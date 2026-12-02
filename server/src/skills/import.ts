import { createHash } from "node:crypto";
import { AGENT_CONTEXT_LIMIT, AgentToolId, SkillMetadata, type GitSkillSource, type SkillPreview } from "@nexus/schema";
import { z } from "zod";
import { NexusError } from "../errors";
import { sha256 } from "../workspace/atomic";
import { knownLicence, sourceJson } from "./catalogue";

const MAX_BYTES = 65_536;
const Sha = z.string().regex(/^[0-9a-f]{40}$/);
const Commit = z.object({ sha: Sha, commit: z.object({ tree: z.object({ sha: Sha }) }) });
const Tree = z.object({ truncated: z.literal(false), tree: z.array(z.object({ path: z.string(), mode: z.string(), type: z.string(), sha: Sha, size: z.number().optional() })).max(5000) });
const Blob = z.object({ sha: Sha, content: z.string().max(96_000), encoding: z.literal("base64"), size: z.number().int().min(1).max(MAX_BYTES) });
const invalid = (message: string) => new NexusError("VALIDATION", message);

function scalar(text: string): string {
  if (text.startsWith('"')) {
    try { const value = JSON.parse(text); if (typeof value === "string" && !/[\u0000-\u001f]/.test(value)) return value; } catch { /* reported below */ }
    throw invalid("Skill metadata contains an unsupported quoted value.");
  }
  if (/^[{[>|&*!`'@%]/.test(text) || /\s#|:\s/.test(text)) throw invalid("The skill uses unsupported YAML metadata.");
  return text;
}

/** The Markdown-only Agent Skills subset is shared by the preview and future local importers. */
export function validateSkill(content: string, source: GitSkillSource) {
  if (content.length > AGENT_CONTEXT_LIMIT || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(content)) throw invalid("The skill text exceeds the supported limits.");
  const lines = content.replace(/^\uFEFF/, "").split(/\r?\n/);
  const end = lines.indexOf("---", 1);
  if (lines[0] !== "---" || end < 2 || end > 35 || lines.slice(0, end).join("\n").length > 4096 || !lines.slice(end + 1).join("\n").trim()) {
    throw invalid("Supply a SKILL.md with bounded front matter and Markdown instructions.");
  }
  const header = new Map<string, string>();
  let metadata = false;
  for (let i = 1; i < end; i++) {
    const match = /^( {2})?([a-z-]+):\s*(.*)$/.exec(lines[i] ?? "");
    if (!match) throw invalid("Skill metadata must use the supported key and value format.");
    const [, indented, key, raw] = match;
    if (indented && !metadata) throw invalid("Only metadata author and version can be nested.");
    if (!indented) metadata = false;
    const field = indented ? `metadata.${key}` : key!;
    if (header.has(field)) throw invalid("Skill metadata contains a duplicate field.");
    if (field === "metadata" && !raw) { metadata = true; header.set(field, ""); continue; }
    if (!["name", "description", "license", "compatibility", "allowed-tools", "metadata.author", "metadata.version"].includes(field)) {
      throw invalid("This skill declares unsupported metadata or requirements.");
    }
    if (field === "description" && [">", ">-", "|", "|-"].includes(raw!)) {
      const content: string[] = [];
      while (i + 1 < end && lines[i + 1]?.startsWith("  ")) content.push(lines[++i]!.slice(2));
      header.set(field, content.join(raw!.startsWith(">") ? " " : "\n"));
    } else header.set(field, scalar(raw!));
  }
  if (header.get("compatibility") && header.get("compatibility") !== "Nexus text skills") throw invalid("This skill declares requirements outside the supported text-only subset.");
  const licence = header.get("license");
  if (licence && !/^(MIT|Apache-2\.0|BSD-[23]-Clause|CC0-1\.0|CC-BY-4\.0)$/.test(licence)) throw invalid("This skill has unsupported licence metadata.");
  const curated = knownLicence(source);
  const result = SkillMetadata.safeParse({ name: header.get("name"), description: header.get("description"), licence: licence ?? curated?.licence ?? null,
    author: header.get("metadata.author") ?? curated?.author ?? null, version: header.get("metadata.version") ?? null,
    tools: (header.get("allowed-tools") ?? "").split(/\s+/).filter(Boolean),
  });
  if (!result.success || result.data.tools.some(tool => !AgentToolId.safeParse(tool).success)) throw invalid("This skill has invalid metadata or requests unsupported tools.");
  if (result.data.name !== source.path.split("/").at(-2)) throw invalid("The skill name must match its source directory.");
  return result.data;
}

export async function previewSkill(source: GitSkillSource): Promise<Omit<SkillPreview, "id" | "previous">> {
  const root = `/repos/${encodeURIComponent(source.owner)}/${encodeURIComponent(source.repository)}`;
  const signal = AbortSignal.timeout(12_000);
  const received = Commit.safeParse(await sourceJson(`${root}/commits/${encodeURIComponent(source.ref)}`, signal));
  if (!received.success || (/^[0-9a-f]{40}$/i.test(source.ref) && received.data.sha !== source.ref.toLowerCase())) throw invalid("The skill revision could not be verified.");
  let sha = received.data.commit.tree.sha;
  const segments = source.path.split("/");
  let optionalAssets = false;
  let licenceSha: string | undefined;
  for (const [index, segment] of segments.entries()) {
    const tree = Tree.safeParse(await sourceJson(`${root}/git/trees/${sha}`, signal));
    if (!tree.success) throw invalid("The skill directory could not be read completely.");
    if (index === 0 && knownLicence(source)) {
      licenceSha = tree.data.tree.find(entry => entry.path === "LICENSE" && entry.mode === "100644" && entry.type === "blob")?.sha;
      if (!licenceSha) throw invalid("The curated skill's licence notice could not be verified.");
    }
    const entries = tree.data.tree.filter(entry => entry.path === segment);
    const entry = entries[0];
    const leaf = index === segments.length - 1;
    if (!entry || entries.length !== 1) throw new NexusError("NOT_FOUND", "The requested skill file was not found.");
    if (leaf ? entry.type !== "blob" || entry.mode !== "100644" : entry.type !== "tree" || entry.mode !== "040000") {
      throw invalid("A skill must be an ordinary text file. Links, submodules and executable entries are unsupported.");
    }
    if (leaf && (entry.size ?? 0) > MAX_BYTES) throw invalid("The skill is larger than 64 KiB.");
    if (leaf) optionalAssets = tree.data.tree.some(item => item.path !== segment);
    sha = entry.sha;
  }
  const { bytes, content } = await verifiedBlob(root, sha, signal);
  const metadata = validateSkill(content, source);
  if (licenceSha) {
    const licence = await verifiedBlob(root, licenceSha, signal);
    metadata.licenceNotice = SkillMetadata.shape.licenceNotice.parse(licence.content);
  }
  return { source, commit: received.data.sha, digest: sha256(bytes), content, metadata, optionalAssets };
}

async function verifiedBlob(root: string, sha: string, signal: AbortSignal) {
  const blob = Blob.safeParse(await sourceJson(`${root}/git/blobs/${sha}`, signal, 98_000));
  if (!blob.success || blob.data.sha !== sha) throw invalid("The skill blob could not be verified.");
  const encoded = blob.data.content.replace(/\r?\n/g, "");
  const bytes = Buffer.from(encoded, "base64");
  const hash = createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");
  if (bytes.length !== blob.data.size || bytes.toString("base64") !== encoded || hash !== sha) throw invalid("The downloaded skill bytes did not match the source blob.");
  let content: string;
  try { content = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes); }
  catch { throw invalid("The skill must use UTF-8 text."); }
  return { bytes, content };
}
