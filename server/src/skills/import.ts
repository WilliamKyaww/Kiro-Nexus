import { AGENT_CONTEXT_LIMIT, AgentToolId, SkillMetadata, type GitSkillSource, type SkillPreview } from "@nexus/schema";
import { NexusError } from "../errors";
import { sha256 } from "../workspace/atomic";
import { curatedAuthor } from "./catalogue";
import { rawFile, resolveCommit, treeLevel, utf8, wholeTree, type TreeEntry } from "./github";
import { detectLicence, LICENCE_FILE, openLicence } from "./licence";

const MAX_BYTES = 65_536;
const invalid = (message: string) => new NexusError("VALIDATION", message);
const count = new Intl.NumberFormat("en-GB");

export interface ParsedSkill {
  name: string;
  description: string;
  declaredLicence: string | null;
  author: string | null;
  version: string | null;
  compatibility: string | null;
  tools: AgentToolId[];
  ignoredTools: string[];
  ignoredFields: string[];
}

// Front matter is read leniently (DEC-110): Nexus reads the fields it uses and lists the rest as
// ignored, instead of refusing the skills that hubs actually publish (argument-hint,
// user-invocable, tags and the like). Nothing in a skill runs; its text is context for the model,
// and Nexus policy decides each tool call.
const BLOCK = new Set([">", ">-", ">+", "|", "|-", "|+"]);

function unindent(lines: string[]) {
  const filled = lines.filter(line => line.trim());
  const indent = Math.min(...filled.map(line => /^\s*/.exec(line)![0].length));
  return lines.map(line => line.slice(Number.isFinite(indent) ? indent : 0));
}

function scalar(raw: string, block: string[]): string {
  if (BLOCK.has(raw)) {
    const lines = unindent(block);
    if (raw.startsWith("|")) return lines.join("\n").trim();
    return lines.map(line => line.trim()).join("\n").replace(/([^\n])\n(?=[^\n])/g, "$1 ").replace(/\n+/g, "\n").trim();
  }
  const text = [raw, ...block.map(line => line.trim())].filter(Boolean).join(" ");
  if (text.startsWith('"')) {
    try { const value = JSON.parse(text); if (typeof value === "string") return value; } catch { /* reported below */ }
    throw invalid("Skill metadata contains a quoted value Nexus cannot read.");
  }
  if (text.startsWith("'")) {
    if (!text.endsWith("'") || text.length < 2) throw invalid("Skill metadata contains a quoted value Nexus cannot read.");
    return text.slice(1, -1).replace(/''/g, "'");
  }
  if (/^[{[&*!%@`]/.test(text)) throw invalid("The skill uses YAML features Nexus does not read in its name, description or licence.");
  return text.replace(/\s+#.*$/, "").trim();
}

function list(raw: string, block: string[]): string[] {
  const items = raw
    ? (raw.startsWith("[") && raw.endsWith("]") ? raw.slice(1, -1).split(",") : raw.includes(",") ? raw.split(",") : raw.split(/\s+(?![^(]*\))/))
    : block.map(line => /^\s*-\s+(.*)$/.exec(line)?.[1] ?? "");
  return items.map(item => item.trim().replace(/^["']|["']$/g, "")).filter(Boolean).map(item => item.slice(0, 60));
}

/** Reads a SKILL.md: its front matter and the checks that do not depend on where it came from.
 *  Browsing passes whole: false to describe a skill that is too long to install. */
export function parseSkill(content: string, { whole = true } = {}): ParsedSkill {
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(content)) throw invalid("The skill contains control characters.");
  if (whole && content.length > AGENT_CONTEXT_LIMIT) {
    throw invalid(`This skill is ${count.format(content.length)} characters long. A Nexus agent can hold skills of up to ${count.format(AGENT_CONTEXT_LIMIT)}.`);
  }
  const lines = content.replace(/^\uFEFF/, "").split(/\r?\n/);
  const end = lines.findIndex((line, index) => index > 0 && line.trimEnd() === "---");
  if (lines[0]?.trimEnd() !== "---" || end < 2 || end > 120 || lines.slice(0, end).join("\n").length > 8192 || !lines.slice(end + 1).join("\n").trim()) {
    throw invalid("Supply a SKILL.md with front matter between --- lines, followed by Markdown instructions.");
  }
  const fields = new Map<string, string>();
  const seen = new Set<string>();
  const ignoredFields: string[] = [];
  let tools: string[] = [];
  for (let i = 1; i < end;) {
    const line = lines[i]!;
    if (!line.trim() || /^\s*#/.test(line)) { i++; continue; }
    const match = /^([A-Za-z0-9_-]+):(?:\s+(.*?))?\s*$/.exec(line);
    if (!match) throw invalid("Skill metadata must use the key: value format.");
    const key = match[1]!, raw = match[2] ?? "";
    const block: string[] = [];
    for (i++; i < end && (/^\s+\S/.test(lines[i]!) || /^-\s/.test(lines[i]!) || !lines[i]!.trim()); i++) block.push(lines[i]!);
    while (block.length && !block.at(-1)!.trim()) block.pop();
    if (seen.has(key)) throw invalid("Skill metadata contains a duplicate field.");
    seen.add(key);
    if (["name", "description", "license", "compatibility", "author", "version"].includes(key)) fields.set(key, scalar(raw, block));
    else if (key === "allowed-tools") tools = list(raw, block);
    else if (key === "metadata" && !raw) {
      const nested = unindent(block);
      for (let j = 0; j < nested.length;) {
        const entry = /^([A-Za-z0-9_-]+):(?:\s+(.*?))?\s*$/.exec(nested[j]!);
        const deeper: string[] = [];
        for (j++; j < nested.length && (/^\s+\S/.test(nested[j]!) || !nested[j]!.trim()); j++) deeper.push(nested[j]!);
        if (!entry) continue;
        if ((entry[1] === "author" || entry[1] === "version") && !fields.has(entry[1])) fields.set(entry[1], scalar(entry[2] ?? "", deeper));
        else ignoredFields.push(`metadata.${entry[1]}`);
      }
    } else ignoredFields.push(key);
  }
  const name = fields.get("name") ?? "";
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) || name.length > 64) throw invalid("The skill needs a name of lower-case letters, digits and single hyphens.");
  const description = (fields.get("description") ?? "").trim();
  if (!description) throw invalid("The skill needs a description.");
  const known = [...new Set(tools)].filter(tool => AgentToolId.safeParse(tool).success) as AgentToolId[];
  const compatibility = fields.get("compatibility")?.trim() || null;
  return {
    name,
    description: description.length > 1024 ? description.slice(0, 1023) + "…" : description,
    declaredLicence: fields.get("license")?.trim().slice(0, 120) || null,
    author: fields.get("author")?.trim().slice(0, 120) || null,
    version: fields.get("version")?.trim().slice(0, 80) || null,
    compatibility: compatibility === "Nexus text skills" ? null : compatibility?.slice(0, 500) ?? null,
    tools: known.slice(0, 12),
    ignoredTools: [...new Set(tools)].filter(tool => !known.includes(tool as AgentToolId)).slice(0, 12),
    ignoredFields: [...new Set(ignoredFields)].slice(0, 24),
  };
}

/** The checks that tie a parsed skill to its source and licence, giving the stored metadata. */
export function validateSkill(content: string, source: GitSkillSource, licence: { id: string | null; notice?: string; file?: string } = { id: null }) {
  const skill = parseSkill(content);
  if (skill.name !== source.path.split("/").at(-2)) throw invalid("The skill name must match its source directory.");
  const result = SkillMetadata.safeParse({
    name: skill.name, description: skill.description, licence: licence.id, author: skill.author ?? curatedAuthor(source), version: skill.version,
    tools: skill.tools,
    ...(licence.notice ? { licenceNotice: licence.notice } : {}),
    ...(licence.file ? { licenceFile: licence.file } : {}),
    ...(skill.compatibility ? { compatibility: skill.compatibility } : {}),
    ...(skill.ignoredTools.length ? { ignoredTools: skill.ignoredTools } : {}),
    ...(skill.ignoredFields.length ? { ignoredFields: skill.ignoredFields } : {}),
  });
  if (!result.success) throw invalid("This skill has metadata Nexus cannot store.");
  return result.data;
}

const folderOf = (path: string) => path.split("/").slice(0, -1).join("/");

/** Finds the SKILL.md entry, its neighbours and the nearest licence file, from one listing or by walking. */
async function locate(source: GitSkillSource, rootTree: string, signal: AbortSignal) {
  const segments = source.path.split("/");
  const folder = folderOf(source.path);
  const whole = await wholeTree(source.owner, source.repository, rootTree, signal);
  let entry: TreeEntry | undefined;
  let optionalAssets = false;
  const licences: Array<{ depth: number; path: string; sha: string }> = [];
  const licenceIn = (dir: string, items: Array<Pick<TreeEntry, "path" | "mode" | "type" | "sha">>, depth: number) => {
    const found = items.find(item => item.type === "blob" && item.mode === "100644" && LICENCE_FILE.test(item.path.split("/").at(-1)!));
    if (found) licences.push({ depth, path: dir ? `${dir}/${found.path.split("/").at(-1)}` : found.path.split("/").at(-1)!, sha: found.sha });
  };
  if (whole) {
    for (let depth = 0; depth < segments.length; depth++) {
      const dir = segments.slice(0, depth).join("/");
      const ancestor = depth === 0 ? null : whole.filter(item => item.path === dir);
      if (ancestor && (ancestor.length !== 1 || ancestor[0]!.type !== "tree" || ancestor[0]!.mode !== "040000")) {
        if (ancestor.length === 0) throw new NexusError("NOT_FOUND", "The requested skill file was not found.");
        throw invalid("A skill must be an ordinary text file. Links, submodules and executable entries are unsupported.");
      }
      licenceIn(dir, whole.filter(item => folderOf(item.path) === dir), depth);
    }
    const matches = whole.filter(item => item.path === source.path);
    entry = matches[0];
    if (!entry || matches.length !== 1) throw new NexusError("NOT_FOUND", "The requested skill file was not found.");
    optionalAssets = whole.some(item => item.path !== source.path && item.path.startsWith(folder + "/"));
  } else {
    // GitHub truncated the listing: walk one level at a time, as the first importer did.
    let sha = rootTree;
    for (const [index, segment] of segments.entries()) {
      const items = await treeLevel(source.owner, source.repository, sha, signal);
      licenceIn(segments.slice(0, index).join("/"), items, index);
      const named = items.filter(item => item.path === segment);
      const leaf = index === segments.length - 1;
      if (named.length !== 1) throw new NexusError("NOT_FOUND", "The requested skill file was not found.");
      if (!leaf && (named[0]!.type !== "tree" || named[0]!.mode !== "040000")) {
        throw invalid("A skill must be an ordinary text file. Links, submodules and executable entries are unsupported.");
      }
      if (leaf) { entry = { ...named[0]!, path: source.path }; optionalAssets = items.some(item => item.path !== segment); }
      sha = named[0]!.sha;
    }
  }
  if (!entry || entry.type !== "blob" || entry.mode !== "100644") {
    throw invalid("A skill must be an ordinary text file. Links, submodules and executable entries are unsupported.");
  }
  if ((entry.size ?? 0) > MAX_BYTES) throw invalid("The skill is larger than 64 KiB.");
  return { entry, optionalAssets, licence: licences.sort((a, b) => b.depth - a.depth)[0] ?? null };
}

export async function previewSkill(source: GitSkillSource): Promise<Omit<SkillPreview, "id" | "previous">> {
  const signal = AbortSignal.timeout(15_000);
  const { commit, tree } = await resolveCommit(source.owner, source.repository, source.ref, signal);
  const found = await locate(source, tree, signal);
  const bytes = await rawFile(source.owner, source.repository, commit, source.path, signal, MAX_BYTES, found.entry.sha);
  const content = utf8(bytes);
  const parsed = parseSkill(content);
  // The licence: an open identifier in the skill, else the nearest licence file above it.
  let licence: { id: string | null; notice?: string; file?: string } = { id: parsed.declaredLicence ? openLicence(parsed.declaredLicence) : null };
  if (!licence.id && found.licence) {
    const text = utf8(await rawFile(source.owner, source.repository, commit, found.licence.path, signal, MAX_BYTES, found.licence.sha));
    const id = detectLicence(text);
    if (id) {
      const link = `https://github.com/${source.owner}/${source.repository}/blob/${commit}/${found.licence.path}`;
      licence = { id, file: found.licence.path, notice: text.trim().length <= 4000 ? text.trim() : `${id}. Full text: ${link}` };
    } else {
      throw invalid(`Nexus could not confirm an open licence for this skill (${found.licence.path}). It keeps copies only of openly licensed skills.`);
    }
  }
  if (!licence.id && parsed.declaredLicence) {
    throw invalid(`This skill declares an unsupported licence (“${parsed.declaredLicence}”) and has no licence file Nexus recognises.`);
  }
  const metadata = validateSkill(content, source, licence);
  return { source, commit, digest: sha256(bytes), content, metadata, optionalAssets: found.optionalAssets };
}
