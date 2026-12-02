import { z } from "zod";
import { AgentSkillPath } from "./agents";
import { AgentToolId } from "./capabilities";

export const GitSkillSource = z.strictObject({
  owner: z.string().regex(/^[a-z0-9][a-z0-9-]{0,38}$/i),
  repository: z.string().regex(/^[a-z0-9_-][a-z0-9_.-]{0,99}$/i),
  ref: z.string().regex(/^[a-z0-9][a-z0-9_./-]{0,119}$/i).refine(ref => !ref.includes("..") && !ref.endsWith("/") && !ref.includes("//")),
  path: z.string().max(240).regex(/^(?:[a-z0-9][a-z0-9_.-]{0,63}\/){1,6}SKILL\.md$/i),
});
export type GitSkillSource = z.infer<typeof GitSkillSource>;
export const SkillMetadata = z.strictObject({
  name: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(64), description: z.string().trim().min(1).max(1024),
  author: z.string().max(120).nullable(), version: z.string().max(80).nullable(), licence: z.string().max(120).nullable(),
  licenceNotice: z.string().max(4000).optional(),
  tools: z.array(AgentToolId).max(12),
});
export type SkillMetadata = z.infer<typeof SkillMetadata>;
const Sha = z.string().regex(/^[0-9a-f]{40}$/);
const Digest = z.string().regex(/^sha256:[0-9a-f]{64}$/);
export const InstalledSkill = z.strictObject({ id: z.string().regex(/^ski_[0-7][0-9A-HJKMNP-TV-Z]{25}$/),
  path: AgentSkillPath, source: GitSkillSource, commit: Sha, digest: Digest, metadata: SkillMetadata,
  optionalAssets: z.boolean(), installedAt: z.iso.datetime() });
export type InstalledSkill = z.infer<typeof InstalledSkill>;
export const SkillInstallFile = z.strictObject({ schemaVersion: z.literal(1), installed: z.array(InstalledSkill).max(100),
  pending: z.array(z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("write"), next: InstalledSkill, oldDigest: Digest.nullable() }),
    z.strictObject({ kind: z.literal("remove"), id: InstalledSkill.shape.id, preserveFile: z.boolean() }),
  ])).max(1) });
export type SkillInstallFile = z.infer<typeof SkillInstallFile>;
export interface SkillCatalogueEntry { id: string; title: string; description: string; source: GitSkillSource; licence: string }
export interface SkillPreview {
  id: string; source: GitSkillSource; commit: string; digest: string; content: string;
  metadata: SkillMetadata; optionalAssets: boolean; previous?: { id: string; digest: string; content: string; modified: boolean };
}
