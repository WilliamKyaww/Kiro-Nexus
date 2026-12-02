import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ulid } from "ulid";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { startProviderDouble, type ProviderDouble } from "../../../tools/provider-double/server.mjs";
import { client, openSession, startService, type RunningService } from "../../test/harness";
import { copySampleWorkspace } from "../workspace/service";

let base: string;
let workspace: string;
let double: ProviderDouble;
let service: RunningService;
let api: ReturnType<typeof client>;

async function addProvider(name: string, model: string) {
  const added = await api.post("/keys", {
    custom: { name, baseUrl: double.baseUrl, model },
    key: `nexus-fake-replay-${name}`,
  });
  expect(added.status).toBe(201);
  const providerId = added.body.providerId;
  return { providerId, modelId: model };
}

const conversation = (id: string) => api.get(`/conversations/${id}`);
const send = (id: string, question: string, mode = "ask") => api.post(`/conversations/${id}/ask`, { question, mode });

async function settled(id: string, count: number) {
  await expect.poll(async () => {
    const { body } = await conversation(id);
    return body.messages.filter((m: { role: string; status: string }) => m.role === "assistant" && m.status !== "running").length;
  }, { timeout: 12000 }).toBe(count);
  return (await conversation(id)).body;
}

describe("replaying a historical question", () => {
  beforeEach(async () => {
    base = await mkdtemp(join(tmpdir(), "nexus-replay-"));
    double = await startProviderDouble();
    workspace = await copySampleWorkspace(join(process.cwd(), "samples", "meeting-workspace"), join(base, "ws"));
    service = await startService({ profile: join(base, "profile"), workspace });
    api = client(service, await openSession(service));
  });
  afterEach(async () => {
    await service?.stop();
    await double?.close();
    if (base) await rm(base, { recursive: true, force: true });
  });

  it("regenerates a legacy Ask from the prior context and safely recovers the same replay", async () => {
    const original = await addProvider("Original", "nexus-test-double");
    const replacement = await addProvider("Replacement", "nexus-test-double-structured");
    for (const route of [original, replacement]) {
      await api.post(`/key-providers/${route.providerId}/models/test`, { modelId: route.modelId });
    }
    const { id } = (await api.post("/conversations")).body;
    const a = "Which action from the kickoff still has no issue?";
    const b = "Which of those is already tracked? (B)";
    const c = "Which filing task is delayed? (C)";
    await send(id, a);
    await settled(id, 1);
    await send(id, b);
    await settled(id, 2);
    await send(id, c);
    const previous = await settled(id, 3);
    const path = join(workspace, ".nexus", "conversations", `${id}.json`);
    const stored = JSON.parse(await readFile(path, "utf8"));
    delete stored.messages[2].authority;
    delete stored.messages[3].authority;
    await writeFile(path, JSON.stringify(stored));
    const legacy = (await conversation(id)).body;

    // Add an issue after the first answer. The new generation has to consult it independently.
    const project = (await api.get("/projects")).body.projects[0];
    expect((await api.post("/issues", { projectId: project.id, title: "Write the judge instructions" })).status).toBe(201);
    const issuePath = join(workspace, ".nexus", "issues.json");
    const notePath = join(workspace, "meetings", "2026-11-24 kickoff.md");
    const before = await Promise.all([readFile(issuePath), readFile(notePath)]);
    const usage = (await api.get("/usage")).body.total.requests;
    const n = double.requests.length;
    const endpoint = `/conversations/${id}/replies`;
    const body = { action: "edit", question: "Which of those is now tracked?", sourceQuestionId: legacy.messages[2].id, baseRevision: legacy.revision, submitId: ulid(), route: replacement };

    expect((await api.post(endpoint, { ...body, baseRevision: previous.revision })).status).toBe(409);
    const accepted = await api.post(endpoint, body);
    expect(accepted.status).toBe(202);
    const latest = await settled(id, 4);
    expect(latest.messages.slice(0, 6)).toEqual(legacy.messages);
    expect(latest.messages[6]).toMatchObject({ text: body.question, authority: "ask" });
    expect(latest.messages[7]).toMatchObject({ status: "complete", meta: { contextTurns: 1, route: { provider: "Replacement", model: replacement.modelId } } });
    const input = JSON.stringify(double.requests.slice(n).map((request) => request.body.messages));
    expect(input).toContain(a);
    expect(input).toContain("NEX-2");
    expect(input).not.toContain(b);
    expect(input).not.toContain(c);
    expect((await api.get("/usage")).body.total.requests - usage).toBe(double.requests.length - n);
    expect(await Promise.all([readFile(issuePath), readFile(notePath)])).toEqual(before);

    const retry = await api.post(endpoint, body);
    expect(retry).toMatchObject({ status: 202, body: accepted.body });
    expect((await conversation(id)).body.messages).toHaveLength(8);
  });

  it("uses Auto fallback and can stop a new run without allowing busy, Edit or correction replays", async () => {
    const fast = await addProvider("Fast", "nexus-test-double");
    const slow = await addProvider("Slow", "nexus-test-double-slow");
    const { id } = (await api.post("/conversations")).body;
    const endpoint = `/conversations/${id}/replies`;
    await api.put("/routing", { mode: "auto", pinned: null, chain: [fast] });
    expect((await send(id, "Fictional original", "chat")).status).toBe(202);
    const path = join(workspace, ".nexus", "conversations", `${id}.json`);
    const original = await settled(id, 1);
    const replay = (revision: string, route = null as null | typeof fast) => ({
      action: "regenerate", sourceQuestionId: original.messages[0].id, baseRevision: revision, submitId: ulid(), route,
    });
    for (const blocked of [{ authority: "edit" }, { correctionOf: "fictional-change" }]) {
      await writeFile(path, JSON.stringify({ ...original, messages: [{ ...original.messages[0], ...blocked }, original.messages[1]] }));
      expect((await api.post(endpoint, replay((await conversation(id)).body.revision)))).toMatchObject({ status: 400, body: { error: { message: expect.stringContaining("own retry controls") } } });
    }
    await writeFile(path, JSON.stringify(original));
    // Import leaves the fixture key untested, so the first actual request can hit 429.
    expect((await api.post("/keys/import", { text: JSON.stringify([
      { provider: "Limited", baseUrl: double.baseUrl, key: "nexus-fake-replay-limited" },
    ]) })).status).toBe(200);
    const providerId = (await api.get("/keys")).body.providers.find((p: { name: string }) => p.name === "Limited").id;
    const limited = { providerId, modelId: "nexus-test-double-429" };
    await api.post(`/key-providers/${providerId}/models`, { modelId: limited.modelId });
    expect((await api.put("/routing", { mode: "auto", pinned: null, chain: [limited, fast] })).status).toBe(200);
    expect((await api.post(endpoint, replay((await conversation(id)).body.revision))).status).toBe(202);
    const answered = await settled(id, 2);
    expect(answered.messages[3].meta.route).toMatchObject({ provider: "Fast", fallbacks: [expect.stringContaining("Limited")] });

    const started = await api.post(endpoint, replay(answered.revision, slow));
    expect(started.status).toBe(202);
    expect((await api.post(endpoint, replay((await conversation(id)).body.revision, slow))).status).toBe(409);
    expect((await api.post(`/ask-runs/${started.body.runId}/cancel`)).body.wasRunning).toBe(true);
    expect((await settled(id, 3)).messages[5]).toMatchObject({ status: "cancelled" });
  });
});
