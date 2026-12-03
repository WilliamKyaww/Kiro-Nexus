import { z } from "zod";
import { AgentRunId } from "./agent-runtime";
import { AgentJobId } from "./agent-jobs";

export const ArtifactId = z.string().regex(/^art_[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
const digest = z.string().regex(/^sha256:[0-9a-f]{64}$/);
const HttpsReference = z.string().max(2048).refine(input => {
  try { const url = new URL(input); return url.protocol === "https:" && !!url.hostname && !url.username && !url.password; }
  catch { return false; }
});
export const ArtifactEntry = z.strictObject({ id: ArtifactId, workspaceId: z.string(), runId: AgentRunId.nullable(),
  conversationId: z.string().regex(/^cnv_[0-7][0-9A-HJKMNP-TV-Z]{25}$/).nullable(), jobId: AgentJobId.nullable(),
  title: z.string().trim().min(1).max(160), origin: z.enum(["generated", "workspace", "link"]), createdAt: z.iso.datetime(),
  mime: z.string(), bytes: z.number().int().min(0).nullable(), digest: digest.nullable(), revision: z.number().int().min(1),
  location: z.discriminatedUnion("type", [z.strictObject({ type: z.literal("managed") }),
    z.strictObject({ type: z.literal("file"), path: z.string().min(1).max(512), extension: z.string().max(30) }),
    z.strictObject({ type: z.literal("link"), url: HttpsReference })]),
});
export type ArtifactEntry = z.infer<typeof ArtifactEntry>;
export const ArtifactFile = z.strictObject({ schemaVersion: z.literal(1), entries: z.array(ArtifactEntry).max(500), pending: ArtifactEntry.nullable() });
export type ArtifactFile = z.infer<typeof ArtifactFile>;
export const AddArtifact = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("file"), title: ArtifactEntry.shape.title, path: z.string().min(1).max(512), runId: AgentRunId.optional() }),
  z.strictObject({ type: z.literal("link"), title: ArtifactEntry.shape.title, url: z.string().min(1).max(2048), runId: AgentRunId.optional() }),
]);
export type AddArtifact = z.infer<typeof AddArtifact>;
