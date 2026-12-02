// Chat's tools, with permission (DEC-055), over HTTP against the real service and the provider
// double (a labelled fixture, not AI): a drafted note is never written by the model, reading the
// workspace waits for the user's Allow, and ordinary chat sends no tools (so it still streams).
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ulid } from "ulid";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startProviderDouble, type ProviderDouble } from "../../../tools/provider-double/server.mjs";
import { client, openSession, startService, type RunningService } from "../../test/harness";
import { copySampleWorkspace } from "../workspace/service";
import { chatWantsTools, safeNotePath } from "./chatRun";

const KEY = "nexus-fake-chat-tools-key-7c1d";
let double: ProviderDouble;
let base: string;
let ws: string;
const running: RunningService[] = [];
beforeAll(async () => { double = await startProviderDouble(); });
afterAll(async () => { await double.close(); });
beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), "nexus-chat-tools-"));
  ws = await copySampleWorkspace(join(process.cwd(), "samples", "meeting-workspace"), join(base, "ws"));
});
afterEach(async () => {
  for (const s of running.splice(0)) if (s.child.exitCode === null) await s.stop();
  await rm(base, { recursive: true, force: true });
});

async function setup() {
  const svc = await startService({ profile: join(base, "profile"), workspace: ws });
  running.push(svc);
  const api = client(svc, await openSession(svc));
  const p = (await api.post("/providers", { name: "Test double", baseUrl: double.baseUrl, model: "nexus-test-double" })).body;
  await api.put(`/providers/${p.id}/session-key`, { key: KEY });
  await api.post(`/providers/${p.id}/test`);
  return api;
}
async function answers(api: ReturnType<typeof client>, id: string, count: number) {
  for (let i = 0; i < 150; i++) {
    const c = (await api.get(`/conversations/${id}`)).body;
    const done = c.messages.filter((m: { role: string; status: string }) => m.role === "assistant" && m.status !== "running");
    if (done.length >= count) return c;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("no answer");
}

describe("Chat's tools", () => {
  it("keeps proposed paths inside the workspace and offers tools only when they can matter", () => {
    expect(safeNotePath("ideas/Poster")).toBe("ideas/Poster.md");
    expect(safeNotePath("\Nexus.md")).toBe("Nexus.md");
    expect(safeNotePath("notes/summary.txt")).toBe("notes/summary.md");
    for (const bad of ["../escape.md", ".nexus/issues.md", "a/./b.md", "a/.hidden.md", "con:x.md", ""]) expect(safeNotePath(bad), bad).toBeNull();
    expect(chatWantsTools("hi", false)).toBe(false);
    expect(chatWantsTools("What is a Gantt chart?", false)).toBe(false);
    expect(chatWantsTools("can u create a one paragraph markdown file on what nexus is", false)).toBe(true);
    expect(chatWantsTools("what do my notes say about the kickoff?", false)).toBe(true);
    expect(chatWantsTools("hi", true)).toBe(true);
  });

  it("drafts a note without writing it, asks before reading the workspace, and reads it only once allowed", async () => {
    const api = await setup();
    const { workspaceId } = (await api.get("/workspace")).body.workspace;

    // Ordinary chat: no tools in the request.
    const before = double.requests.length;
    const hi = (await api.post("/conversations/start", { question: "hi", workspaceId, submitId: ulid(), mode: "chat" })).body;
    const plain = await answers(api, hi.conversationId, 1);
    expect(plain.messages[1]).toMatchObject({ status: "complete", text: "Fixture reply." });
    expect(double.requests.slice(before).some((r: { body?: { tools?: unknown[] } }) => r.body?.tools?.length)).toBe(false);

    // A note is drafted for the user; nothing is written.
    const make = (await api.post("/conversations/start", { question: "Please create a note about the hackathon", workspaceId, submitId: ulid(), mode: "chat" })).body;
    const drafted = (await answers(api, make.conversationId, 1)).messages[1];
    expect(drafted.chatTools.proposedNotes).toEqual([{ path: "Fixture note.md", content: "# Fixture note\n\nDrafted by the test double.", summary: "A fixture note." }]);
    expect(drafted.text).toBe("Here is a draft note for you to create.");
    expect(existsSync(join(ws, "Fixture note.md"))).toBe(false);

    // Reading the workspace needs the user's Allow.
    const ask = (await api.post("/conversations/start", { question: "What do my notes say about the kickoff?", workspaceId, submitId: ulid(), mode: "chat" })).body;
    const asked = (await answers(api, ask.conversationId, 1)).messages[1];
    expect(asked.chatTools.accessRequest).toEqual({ reason: "To read your notes about this." });
    expect(asked.chatTools.read).toEqual([]);
    expect((await api.post(`/conversations/${ask.conversationId}/access`, { workspace: true })).body.workspace).toBe(true);
    await api.post(`/conversations/${ask.conversationId}/ask`, { question: "What do my notes say about the kickoff?", mode: "chat" });
    const allowed = await answers(api, ask.conversationId, 2);
    expect(allowed.access.workspace).toBe(true);
    const reply = allowed.messages[3];
    expect(reply.chatTools.read.length).toBeGreaterThan(0);
    expect(reply.text).toMatch(/^Fixture reply from your notes: .+\.md\.$/);
    expect(reply.meta.scopeNote).toContain("read access");
  });
});
