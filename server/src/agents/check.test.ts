import { mkdir, mkdtemp, readFile, rm, unlink, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startProviderDouble, type ProviderDouble } from "../../../tools/provider-double/server.mjs";
import { client, openSession, startService, type RunningService } from "../../test/harness";
import { copySampleWorkspace } from "../workspace/service";
import { validateFindings } from "./check";

// Polls wait up to 15 s: under load (two agents' suites at once) the provider double can take
// longer than Vitest's one-second default to answer.
const POLL = { timeout: 15_000, interval: 50 };

const issueSource = { id: "s1", citation: { kind: "issue", label: "AAA-1 · Fictional task", key: "AAA-1" } as const, excerpt: "Open." };
const scope = { notes: false, issues: true, calendar: false };
const profile = { name: "Commitment scout", persona: "Find blockers in fictional tasks.", model: null, scope };
const identity = (text: string) => text;
let fixture: ProviderDouble;

beforeAll(async () => { fixture = await startProviderDouble(); });
afterAll(async () => { await fixture.close(); });

function scopedBody() {
  const request = fixture.requests.at(-1);
  const messages = request?.body.messages as Array<{ content: string }>;
  return JSON.parse(messages.at(-1)!.content);
}

async function workspaceTest(run: (setup: {
  base: string; workspace: string; api: ReturnType<typeof client>; suffix: string;
}) => Promise<void>) {
  const tmp = resolve(".tmp");
  await mkdir(tmp, { recursive: true });
  const base = await mkdtemp(join(tmp, "mausbot-check-http-"));
  let server: RunningService | undefined;
  try {
    const workspace = await copySampleWorkspace(resolve("samples/meeting-workspace"), join(base, "workspace"));
    server = await startService({ profile: join(base, "profile"), workspace, port: 0 });
    const api = client(server, await openSession(server));
    const workspaceId = (await api.get("/workspace")).body.workspace.workspaceId;
    await run({ base, workspace, api, suffix: "?workspaceId=" + workspaceId });
  } finally {
    await server?.stop();
    await rm(base, { recursive: true, force: true });
  }
}

async function configuredAgent(api: ReturnType<typeof client>, suffix: string, model: string) {
  const key = await api.post("/keys", {
    custom: { name: "Local fixture", baseUrl: fixture.baseUrl, model },
    key: "nexus-fake-ask-key-3b9e",
  });
  expect(key.status).toBe(201);
  const fields = { ...profile, model: { providerId: key.body.providerId, modelId: model } };
  const created = await api.post("/agents" + suffix, fields);
  expect(created.status).toBe(201);
  return {
    id: created.body.id as string,
    revision: created.body.revision as string,
    path: "/agents/" + created.body.id + "/check" + suffix,
    fields,
  };
}

describe("agent check citations", () => {
  it("uses only server-supplied references and removes duplicate references", () => {
    expect(validateFindings('{"findings":[{"text":"Open task.","sources":["s1","s1"]}]}', [issueSource], identity))
      .toEqual([{ text: "Open task.", citations: [issueSource.citation] }]);
    expect(() => validateFindings('{"findings":[{"text":"Fabricated.","sources":["s2"]}]}', [issueSource], identity))
      .toThrow("invalid findings or citations");
    expect(() => validateFindings('{"findings":[{"text":"Uncited.","sources":[]}]}', [issueSource], identity))
      .toThrow("invalid findings or citations");
  });
});

describe("scoped agent check over HTTP", () => {
  it("uses the selected persona, model and accepted issues and leaves workspace files untouched", async () => {
    await workspaceTest(async ({ api, workspace, suffix }) => {
      await api.post("/notes", { path: "Excluded.md", content: "# Excluded\n\nFictional note marker OUTSIDE_AGENT_SCOPE." });
      expect((await api.post("/review/demo")).status).toBe(200);
      const issueFile = join(workspace, ".nexus", "issues.json");
      const noteFile = join(workspace, "Excluded.md");
      const filesBefore = await Promise.all([readFile(issueFile), readFile(noteFile)]);
      const agent = await configuredAgent(api, suffix, "nexus-test-double-structured");
      const result = await api.post(agent.path, { baseRevision: agent.revision });
      expect(result.status).toBe(200);
      expect(result.body).toMatchObject({
        status: "complete", model: { id: "nexus-test-double-structured", fixture: true },
        findings: [{ citations: [{ kind: "issue" }] }],
      });
      const body = scopedBody();
      expect(body.agent).toEqual({ name: profile.name, persona: profile.persona });
      expect(body.evidence.every((source: { kind: string }) => source.kind === "issue")).toBe(true);
      expect(JSON.stringify(fixture.requests.at(-1)?.body)).not.toContain("OUTSIDE_AGENT_SCOPE");
      expect(JSON.stringify(body.evidence)).not.toContain("2026-12-03");
      expect(fixture.requests.at(-1)?.body.tools).toBeUndefined();
      expect(await Promise.all([readFile(issueFile), readFile(noteFile)])).toEqual(filesBefore);
    });
  });

  it("distinguishes empty scope, no model, provider refusal and invented citations", async () => {
    await workspaceTest(async ({ api, suffix }) => {
      const count = fixture.requests.length;
      const empty = await api.post("/agents" + suffix, { ...profile, scope: { notes: false, issues: false, calendar: false } });
      const emptyResult = await api.post("/agents/" + empty.body.id + "/check" + suffix, { baseRevision: empty.body.revision });
      expect(emptyResult.body).toEqual({ status: "empty", reason: "no-sources" });
      const calendar = await api.post("/agents" + suffix, { ...profile, scope: { notes: false, issues: false, calendar: true } });
      const noEvents = await api.post("/agents/" + calendar.body.id + "/check" + suffix, { baseRevision: calendar.body.revision });
      expect(noEvents.body).toEqual({ status: "empty", reason: "no-evidence" });
      const noModel = await api.post("/agents" + suffix, profile);
      const unavailable = await api.post("/agents/" + noModel.body.id + "/check" + suffix, { baseRevision: noModel.body.revision });
      expect(unavailable.body.error.details.reason).toBe("no-route");
      expect(fixture.requests).toHaveLength(count);

      const refused = await configuredAgent(api, suffix, "nexus-test-double-none");
      const refusal = await api.post(refused.path, { baseRevision: refused.revision });
      expect(refusal.body.error.details.reason).toBe("PROVIDER_ERROR");

      const invented = await configuredAgent(api, suffix, "nexus-test-double-agent-invalid");
      const invalid = await api.post(invented.path, { baseRevision: invented.revision });
      expect(invalid.body.error.details.reason).toBe("invalid-findings");
    });
  });

  it("uses only selected Markdown context, bounds excerpts and retains a conflicted memory file", async () => {
    await workspaceTest(async ({ api, workspace, suffix }) => {
      const agent = await configuredAgent(api, suffix, "nexus-test-double-structured");
      const other = await api.post("/agents" + suffix, { ...profile, name: "Other scout" });
      expect(other.status).toBe(201);
      const entry = "/agents/" + agent.id;
      const context = entry + "/context";
      const patched = await api.patch(entry + suffix, {
        ...agent.fields, baseRevision: agent.revision, scope: { ...scope, notes: true },
      });
      expect(patched.status).toBe(200);
      const revision = patched.body.revision;
      expect((await api.get(context + suffix)).body).toEqual({ memory: null, selectionRevision: null, skills: [] });
      const memory = await api.put(context + "/memory" + suffix, { baseRevision: null, content: "# My memory\n\nMEMORY_FOR_THIS_AGENT" });
      expect(memory.status).toBe(200);
      expect((await api.put("/agents/" + other.body.id + "/context/memory" + suffix, {
        baseRevision: null, content: "# Other memory\n\nMEMORY_FOR_OTHER_AGENT",
      })).status).toBe(200);

      const chosen = await api.post(context + "/skills" + suffix, {
        // Selected skills share 9,000 characters per run (DEC-110): the marker lies past that budget.
        name: "Weekly brief", content: "CHOSEN_SKILL\n" + "a".repeat(9100) + "PAST_EXCERPT_LIMIT",
      });
      expect(chosen.status).toBe(201);
      expect((await api.post(context + "/skills" + suffix, {
        name: "Other procedure", content: "# Other procedure\n\nUNSELECTED_SKILL",
      })).status).toBe(201);
      const selected = await api.put(context + "/skills" + suffix, { paths: [chosen.body.path], baseRevision: null });
      expect(selected.status).toBe(200);
      expect((await api.put(context + "/skills" + suffix, { paths: [], baseRevision: null })).status).toBe(409);

      const result = await api.post(agent.path, { baseRevision: revision });
      expect(result.body.status).toBe("complete");
      const body = JSON.stringify(scopedBody());
      expect(body).toContain("MEMORY_FOR_THIS_AGENT");
      expect(body).toContain("CHOSEN_SKILL");
      expect(body).not.toContain("MEMORY_FOR_OTHER_AGENT");
      expect(body).not.toContain("UNSELECTED_SKILL");
      expect(body).not.toContain("PAST_EXCERPT_LIMIT");
      expect(scopedBody().evidence.every((source: { label: string }) => !source.label.startsWith("Agent context/"))).toBe(true);

      const memoryFile = join(workspace, memory.body.path);
      await writeFile(memoryFile, "# Updated elsewhere");
      const stale = await api.put(context + "/memory" + suffix, { baseRevision: memory.body.revision, content: "Old draft" });
      expect(stale.body.error.code).toBe("REVISION_MISMATCH");
      expect(await readFile(memoryFile, "utf8")).toBe("# Updated elsewhere");

      await unlink(join(workspace, chosen.body.path));
      const afterRemoval = await api.get(context + suffix);
      expect(afterRemoval.body.skills).toContainEqual({ path: chosen.body.path, available: false, selected: true });
      expect((await api.post(agent.path, { baseRevision: revision })).status).toBe(200);
      expect(scopedBody().context.skills).toEqual([]);
    });
  });

  it("drafts a skill from the user's excerpt and leaves workspace files alone on success or failure", async () => {
    await workspaceTest(async ({ api, suffix }) => {
      const source = "Fictional work: compare the launch note with the issue.";
      const valid = await configuredAgent(api, suffix, "nexus-test-double-structured");
      const context = "/agents/" + valid.id + "/context";
      expect((await api.post(context + "/teach" + suffix, { source: " " })).status).toBe(400);
      const drafted = await api.post(context + "/teach" + suffix, { source });
      expect(drafted.body).toMatchObject({
        markdown: expect.stringContaining(source),
        model: { id: "nexus-test-double-structured", fixture: true },
      });
      expect(scopedBody()).toEqual({ source });
      expect(fixture.requests.at(-1)?.body.tools).toBeUndefined();
      expect((await api.get(context + suffix)).body.skills).toEqual([]);

      const invalid = await configuredAgent(api, suffix, "nexus-test-double-plain");
      const failed = await api.post("/agents/" + invalid.id + "/context/teach" + suffix, { source });
      expect(failed.body.error.details.reason).toBe("invalid-draft");
      expect((await api.get(context + suffix)).body.skills).toEqual([]);
    });
  });

  it("discards an in-flight result after switching workspaces", async () => {
    await workspaceTest(async ({ api, base, suffix }) => {
      const agent = await configuredAgent(api, suffix, "nexus-test-double-slow");
      const count = fixture.requests.length;
      const check = api.post(agent.path, { baseRevision: agent.revision });
      await expect.poll(() => fixture.requests.length, POLL).toBeGreaterThan(count);
      const second = join(base, "second workspace");
      await mkdir(second);
      const opened = await api.post("/workspace/open", { path: second });
      expect(opened.status).toBe(200);
      const result = await check;
      expect(result.status).toBe(409);
      expect(result.body.error.message).toContain("workspace changed");
      const newId = (await api.get("/workspace")).body.workspace.workspaceId;
      expect((await api.get("/agents?workspaceId=" + newId)).body).toEqual({ agents: [] });
    });
  });
});
