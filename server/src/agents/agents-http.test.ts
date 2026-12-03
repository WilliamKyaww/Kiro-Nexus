import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { client, openSession, startService, type RunningService } from "../../test/harness";

const agent = {
  name: "Deadline scout",
  persona: "Check fictional deadlines.",
  model: null,
  scope: { notes: false, issues: true, calendar: false },
};

let base: string;
let workspace: string;
let running: RunningService;

beforeEach(async () => {
  const temp = resolve(".tmp");
  await mkdir(temp, { recursive: true });
  base = await mkdtemp(join(temp, "mausbot-roster-http-"));
  workspace = join(base, "workspace");
  await mkdir(workspace);
  running = await startService({ profile: join(base, "profile"), workspace });
});

afterEach(async () => {
  if (running?.child.exitCode === null) await running.stop();
  if (base) await rm(base, { force: true, recursive: true });
});

async function connect() {
  const api = client(running, await openSession(running));
  const workspaceId = (await api.get("/workspace")).body.workspace.workspaceId;
  const suffix = "?workspaceId=" + encodeURIComponent(workspaceId);
  return { api, suffix, roster: "/agents" + suffix };
}

describe("workspace agent roster", () => {
  it("starts empty and persists independent profiles and revisions across restart", async () => {
    const { api, roster, suffix } = await connect();
    expect((await api.get(roster)).body).toEqual({ agents: [] });
    expect((await api.post(roster, { ...agent, model: { providerId: "missing", modelId: "missing" } })).status).toBe(400);
    expect((await api.post(roster, { ...agent, scope: { ...agent.scope, shell: true } })).status).toBe(400);
    const first = await api.post(roster, agent);
    expect(first.status).toBe(201);
    const other = await api.post(roster, {
      ...agent, name: "Minutes reader", persona: "Read fictional minutes.",
      scope: { notes: true, issues: false, calendar: false },
    });
    expect(other.status).toBe(201);
    expect(first.body.id).not.toBe(other.body.id);

    const path = "/agents/" + first.body.id + suffix;
    const updated = await api.patch(path, { ...agent, name: "Due date scout", baseRevision: first.body.revision });
    expect(updated.status).toBe(200);
    expect(updated.body.revision).not.toBe(first.body.revision);
    expect((await api.patch(path, { ...agent, baseRevision: first.body.revision })).body.error.code).toBe("REVISION_MISMATCH");
    expect((await api.del(path + "&baseRevision=" + first.body.revision)).body.error.code).toBe("REVISION_MISMATCH");

    await running.stop();
    running = await startService({ profile: join(base, "profile"), workspace });
    const reopened = await connect();
    expect((await reopened.api.get(reopened.roster)).body.agents).toEqual([updated.body, other.body]);
    expect((await reopened.api.del(path + "&baseRevision=" + updated.body.revision)).status).toBe(200);
    expect((await reopened.api.get(reopened.roster)).body.agents).toEqual([other.body]);
  });

  it("refuses a workspace mismatch and admits only one revision-checked edit", async () => {
    const { api, roster, suffix } = await connect();
    const wrongWorkspace = await api.post("/agents?workspaceId=another-workspace", agent);
    expect(wrongWorkspace.body.error.code).toBe("CONFLICT");
    expect((await api.get(roster)).body.agents).toEqual([]);

    const created = await api.post(roster, agent);
    const path = "/agents/" + created.body.id + suffix;
    const writes = await Promise.all([
      api.patch(path, { ...agent, name: "First fictional editor", baseRevision: created.body.revision }),
      api.patch(path, { ...agent, name: "Second fictional editor", baseRevision: created.body.revision }),
    ]);
    expect(writes.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect((await api.get(roster)).body.agents).toEqual([writes.find(({ status }) => status === 200)?.body]);
  });

  it("keeps a chosen avatar, changes it on edit, refuses an unknown one and reads agents saved before avatars (DEC-069)", async () => {
    const { api, roster, suffix } = await connect();
    expect((await api.post(roster, { ...agent, avatar: "gold" })).body.error.code).toBe("VALIDATION");
    const chosen = await api.post(roster, { ...agent, avatar: "teal" });
    expect(chosen.status).toBe(201);
    expect(chosen.body.avatar).toBe("teal");
    const path = "/agents/" + chosen.body.id + suffix;
    const changed = await api.patch(path, { ...agent, avatar: "rose-pink", baseRevision: chosen.body.revision });
    expect(changed.body.avatar).toBe("rose-pink");
    // An agent written before avatars has no field, and stays readable and editable.
    const file = join(workspace, ".nexus", "agents.json");
    const stored = JSON.parse(await readFile(file, "utf8"));
    expect(stored.agents[0].avatar).toBe("rose-pink");
    delete stored.agents[0].avatar;
    await writeFile(file, JSON.stringify(stored, null, 2));
    const older = (await api.get(roster)).body.agents[0];
    expect(older).not.toHaveProperty("avatar");
    expect((await api.patch(path, { ...agent, baseRevision: older.revision })).status).toBe(200);
  });

  it.each(["", "{broken", '{"schemaVersion":9,"agents":[]}'])("preserves an invalid roster (%j)", async (contents) => {
    const { api, roster } = await connect();
    const path = join(workspace, ".nexus", "agents.json");
    await writeFile(path, contents);
    expect((await api.get(roster)).body.error.code).toBe("INVALID_DATA");
    expect((await api.post(roster, agent)).body.error.code).toBe("INVALID_DATA");
    expect(await readFile(path, "utf8")).toBe(contents);
  });
});
