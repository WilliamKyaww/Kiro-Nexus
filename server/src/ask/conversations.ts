// Conversations: .nexus/conversations/<id>.json (schema v1), written through WorkspaceService.
// They hold questions, validated answers and run metadata; never keys.
import { lstat } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { AgentAnswerSource, MessagingPlatform } from "@nexus/schema";
import { isNodeError, NexusError } from "../errors";
import { faultPoint } from "../faults";
import { atomicWrite } from "../workspace/atomic";
import { newId, type WorkspaceService } from "../workspace/service";

const Item = z.object({ text: z.string(), sources: z.array(z.string()), unsupported: z.boolean().optional(), qualifier: z.string().optional() });
const Citation = z.object({
  handle: z.string(),
  label: z.string(),
  target: z.union([
    // excerpt: added in run 6 (R5-10); older conversation files have none.
    z.object({ kind: z.literal("note"), path: z.string(), headingSlug: z.string().nullable(), headingText: z.string().nullable(), excerpt: z.string().nullable().optional() }),
    z.object({ kind: z.literal("issue"), key: z.string() }),
  ]),
});
export const StoredAnswer = z.object({
  facts: z.array(Item), discrepancies: z.array(Item), suggestions: z.array(Item),
  // Added in the corrective pass; older conversation files have no such list.
  unconfirmed: z.array(Item).default([]),
  // Added in run 4: structured tracking claims and whether the evidence confirmed them.
  tracking: z.array(z.object({
    action: z.string(), source: z.string(), status: z.enum(["tracked", "untracked"]), issues: z.array(z.string()),
    reason: z.string(), confirmed: z.boolean(), problem: z.string().nullable(),
  })).default([]),
  insufficientEvidence: z.boolean(), insufficientReason: z.string().nullable(),
  citations: z.record(z.string(), Citation), removedCitations: z.number(), demoted: z.number(),
});
export const Message = z.object({
  id: z.string(),
  role: z.enum(["user", "assistant"]),
  at: z.string(),
  runId: z.string().nullable(),
  text: z.string().nullable(),
  status: z.enum(["complete", "running", "failed", "cancelled"]),
  answer: StoredAnswer.nullable(),
  meta: z.object({
    profileName: z.string(), model: z.string(), receivingHost: z.string(), mode: z.string(), fixture: z.boolean(),
    scopeNote: z.string(), steps: z.number(), rejectedToolCalls: z.array(z.string()), plainReplyIgnored: z.boolean(),
    // Added in the corrective pass: earlier turns given to the model as context.
    contextTurns: z.number().optional(),
    // Added with the fallback router (DEC-046): the route that answered, its time and tokens.
    route: z.object({
      provider: z.string(), model: z.string(), latencyMs: z.number(), tokensIn: z.number().nullable(), tokensOut: z.number().nullable(), fallbacks: z.array(z.string()),
    }).nullable().optional(),
  }).nullable(),
  error: z.object({ code: z.string(), message: z.string() }).nullable(),
  // Added in run 4 (Edit mode). Older files have neither field: those turns were Ask turns.
  authority: z.enum(["ask", "edit", "chat", "agent"]).optional(),
  agent: z.object({ id: z.string(), revision: z.string(), name: z.string() }).optional(),
  agentSources: z.array(AgentAnswerSource).optional(),
  agentHasDrafts: z.boolean().optional(),
  origin: MessagingPlatform.optional(),
  edit: z.object({
    reviewRunId: z.string().nullable(),
    phase: z.string().nullable(),
    changes: z.array(z.object({ changeId: z.string(), kind: z.string(), summary: z.string(), recordKey: z.string().nullable(), file: z.string(), state: z.string(), dependsOn: z.array(z.string()) })),
    failedFiles: z.array(z.object({ path: z.string(), error: z.string().nullable() })),
  }).nullable().optional(),
  // Added in the R6 repairs: the rejected change a correction turn corrects (R6-5).
  correctionOf: z.string().max(60).optional(),
  // Added on 2 December (DEC-055): what a chat turn's tools did. A request to read the workspace,
  // notes it drafted for the user to create, and what it read once allowed.
  chatTools: z.object({
    accessRequest: z.object({ reason: z.string() }).nullable(),
    proposedNotes: z.array(z.object({ path: z.string(), content: z.string(), summary: z.string().nullable() })),
    read: z.array(z.string()),
  }).nullable().optional(),
});
export const Conversation = z.object({
  schemaVersion: z.literal(1),
  id: z.string(),
  title: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  messages: z.array(Message),
  // Added on 2 December (DEC-055): whether the user let Chat read this workspace in this conversation.
  access: z.object({ workspace: z.boolean(), at: z.string() }).optional(),
});
export type Conversation = z.infer<typeof Conversation>;
export type Message = z.infer<typeof Message>;

/** Read-modify-write of one conversation file runs one at a time, per workspace. */
const queues = new WeakMap<WorkspaceService, Map<string, Promise<unknown>>>();

export class ConversationStore {
  constructor(private readonly service: WorkspaceService) {}

  async save(c: Conversation): Promise<void> {
    await this.service.writeConversation(c.id, JSON.stringify(Conversation.parse(c), null, 2) + "\n");
  }

  /**
   * Read the conversation, apply `mutate` and write it back, after any earlier update of the
   * same conversation has finished, so that concurrent updates never overwrite each other.
   */
  async update<T>(id: string, mutate: (c: Conversation) => T | Promise<T>): Promise<T> {
    let byId = queues.get(this.service);
    if (!byId) { byId = new Map(); queues.set(this.service, byId); }
    const previous = byId.get(id) ?? Promise.resolve();
    const run = previous.catch(() => undefined).then(async () => {
      const c = await this.get(id);
      const result = await mutate(c);
      await this.save(c);
      return result;
    });
    byId.set(id, run);
    try {
      return await run;
    } finally {
      if (byId.get(id) === run) byId.delete(id);
    }
  }

  async get(id: string): Promise<Conversation> {
    const raw = await this.service.readConversation(id);
    if (!raw) throw new NexusError("NOT_FOUND", "That conversation does not exist.");
    try {
      return Conversation.parse(JSON.parse(raw));
    } catch {
      throw new NexusError("INVALID_DATA", "The conversation file could not be read.");
    }
  }

  async create(title: string): Promise<Conversation> {
    const at = new Date().toISOString();
    const c: Conversation = { schemaVersion: 1, id: newId("cnv"), title: title.slice(0, 120) || "New conversation", createdAt: at, updatedAt: at, messages: [] };
    await this.save(c);
    return c;
  }

  async createFirst(id: string, append: (c: Conversation) => void, verifyWorkspace: () => void): Promise<void> {
    if (!/^cnv_[0-9A-HJKMNP-TV-Z]{26}$/.test(id)) throw new NexusError("VALIDATION", "Invalid conversation ID.");
    const at = new Date().toISOString();
    const c: Conversation = { schemaVersion: 1, id, title: "New conversation", createdAt: at, updatedAt: at, messages: [] };
    append(c);
    const bytes = JSON.stringify(Conversation.parse(c), null, 2) + "\n";
    const file = join(this.service.conversationsDir(), `${id}.json`);

    await this.service.exclusive(async () => {
      try {
        await lstat(file);
        throw new NexusError("CONFLICT", "That submission ID is already in use.");
      } catch (error) {
        if (!isNodeError(error) || error.code !== "ENOENT") throw error;
      }
      verifyWorkspace();
      try {
        faultPoint("ask:before-first-save");
        await atomicWrite(file, bytes);
      } catch {
        throw new NexusError("WRITE_FAILED", "Nexus could not save the conversation. Try sending again.");
      }
    });
  }

  async remove(id: string): Promise<void> {
    await this.get(id);
    await this.service.deleteConversation(id);
  }

  async list(): Promise<Array<{ id: string; title: string; updatedAt: string; messages: number }>> {
    const out = [];
    for (const id of await this.service.listConversationIds()) {
      try {
        const c = await this.get(id);
        out.push({ id: c.id, title: c.title, updatedAt: c.updatedAt, messages: c.messages.length });
      } catch { /* skip unreadable */ }
    }
    return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
}
