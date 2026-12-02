import { createHash } from "node:crypto";
import { once } from "node:events";
import { readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { ulid } from "ulid";
import { startProviderDouble } from "../../tools/provider-double/server.mjs";
import { apiSession, launchUrl, startService, tempDir, type Service } from "./support";

const source = { owner: "fictional", repository: "lantern-skills", ref: "main", path: "lantern-round/SKILL.md" };
const path = "Agent context/Skills/lantern-round.md";
const front = "---\nname: lantern-round\ndescription: Check the lantern stock.\nlicense: MIT\nmetadata:\n  author: Fictional workshop\n";
const revisionOne = front + '  version: "1"\n---\n# Lantern round\n\nCount the paper lanterns.\n';
const revisionTwo = front + '  version: "2"\n---\n# Lantern round\n\nCount the blue lanterns.\n';

async function repository() {
  const versions = [revisionOne, revisionTwo, revisionOne.replace("license: MIT", "compatibility: Requires shell"), revisionOne.replace("license: MIT", "license: LICENSE.md")];
  const objects = versions.map((text, i) => {
    const bytes = Buffer.from(text);
    const sha = createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");
    return { sha, content: bytes.toString("base64"), encoding: "base64", size: bytes.length,
      commit: (i + 1).toString(16).repeat(40), root: (i + 5).toString(16).repeat(40), folder: (i + 10).toString(16).repeat(40) };
  });
  const settings = { revision: 0, catalogue: true, linked: false, rateLimited: false, unavailable: false };
  const server = createServer((request, response) => {
    const url = request.url ?? "";
    const send = (status: number, body: object) => { response.writeHead(status, { "content-type": "application/json" }); response.end(JSON.stringify(body)); };
    if (url === "/catalogue") return send(settings.catalogue ? 200 : 404, {});
    if (settings.unavailable) { request.socket.destroy(); return; }
    if (settings.rateLimited) return send(429, {});
    const current = objects[settings.revision]!;
    if (url.endsWith("/commits/main")) return send(200, { sha: current.commit, commit: { tree: { sha: current.root } } });
    for (const object of objects) {
      if (url.endsWith(`/git/trees/${object.root}`)) return send(200, { truncated: false, tree: [{ path: "lantern-round", mode: "040000", type: "tree", sha: object.folder }] });
      if (url.endsWith(`/git/trees/${object.folder}`)) return send(200, { truncated: false, tree: [
        { path: "SKILL.md", mode: settings.linked ? "120000" : "100644", type: "blob", sha: object.sha, size: object.size },
        { path: "assets", mode: "040000", type: "tree", sha: "f".repeat(40) },
      ] });
      if (url.endsWith(`/git/blobs/${object.sha}`)) return send(200, object);
    }
    return send(404, {});
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return { origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, settings,
    close: () => new Promise<void>(done => { server.closeAllConnections(); server.close(() => done()); }) };
}

let base: string;
let profile: string;
let workspace: string;
let service: Service | null;
let fixture: Awaited<ReturnType<typeof repository>>;
let provider: Awaited<ReturnType<typeof startProviderDouble>>;

async function setup(faults: Record<string, string> = {}) {
  base = await tempDir("nexus-skills-fixture-");
  profile = join(base, "profile");
  workspace = join(base, "workspace");
  fixture = await repository();
  provider = await startProviderDouble();
  const env = { NEXUS_VAULT_PROTECTION: "file", NEXUS_SKILL_FIXTURE_ORIGIN: fixture.origin };
  service = await startService(profile, workspace, ["--init-sample"], { ...env, ...faults });
  const api = await apiSession(service);
  const { workspaceId, root } = (await api("GET", "/workspace")).body.workspace;
  const query = new URLSearchParams({ workspaceId, workspaceRoot: root });
  const library = `/skill-installs?${query}`;
  const preview = `/skill-installs/preview?${query}`;
  const modelId = "nexus-test-double-plain";
  const key = await api("POST", "/keys", { custom: { name: "Fictional skill provider", baseUrl: provider.baseUrl, model: modelId }, key: "nexus-fake-skills-test" });
  const { body: agent } = await api("POST", `/agents?workspaceId=${workspaceId}`, {
    name: "Lantern reader", persona: "", model: { providerId: key.body.providerId, modelId }, scope: { notes: false, issues: false, calendar: false },
  });
  const run = async () => {
    const response = await api("POST", "/agent-runs", { workspaceId, workspaceRoot: root, agentId: agent.id, agentRevision: agent.revision, requestId: ulid(), question: "Check this procedure" });
    expect(response.status).toBe(202);
    await expect.poll(async () => (await api("GET", `/agent-runs/${response.body.runId}`)).body.status).toBe("succeeded");
    return JSON.stringify(provider.requests.at(-1)?.body.messages);
  };
  return { api, env, query, library, preview, run, context: `/agents/${agent.id}/context?workspaceId=${workspaceId}` };
}

test.afterEach(async () => {
  if (service?.child.exitCode === null && service.child.signalCode === null) await service.stop();
  service = null;
  await fixture?.close();
  await provider?.close();
  if (base) await rm(base, { recursive: true, force: true });
});

test("discovers, installs a pinned skill disabled, uses it when enabled, updates and uninstalls", async ({ page }, testInfo) => {
  const { api, run, context } = await setup();
  const address = new URL(await launchUrl(service!));
  address.pathname = "/capabilities";
  await page.goto(address.toString());
  await page.getByRole("button", { name: "Discover skills" }).click();
  await page.getByRole("searchbox", { name: "Search catalogue" }).fill("lantern");
  await page.getByRole("button", { name: "Preview Lantern round" }).click();
  const preview = page.getByRole("region", { name: "Skill preview" });
  await expect(preview).toContainText("Count the paper lanterns");
  await expect(preview).toContainText("Other files are present");
  fixture.settings.revision = 1;
  await preview.getByRole("button", { name: "Install disabled" }).click();
  const selection = page.getByRole("switch", { name: "Enable lantern-round" });
  await expect(selection).toBeVisible();
  await expect(selection).not.toBeChecked();
  const file = join(workspace, ...path.split("/"));
  expect(await readFile(file, "utf8")).toBe(revisionOne);
  expect(await run()).not.toContain("Count the paper lanterns");
  await selection.click();
  await expect(selection).toBeChecked();
  expect(await run()).toContain("Count the paper lanterns");
  await page.getByRole("button", { name: "Preview update" }).click();
  await expect(preview).toContainText("Count the blue lanterns");
  await expect(preview).toContainText("Installed text");
  await page.screenshot({ path: testInfo.outputPath("skill-update.png") });
  await preview.getByRole("button", { name: "Apply update" }).click();
  await expect(preview).toBeHidden();
  expect(await readFile(file, "utf8")).toBe(revisionTwo);
  expect(await run()).toContain("Count the blue lanterns");
  fixture.settings.catalogue = false;
  await page.getByRole("button", { name: "Discover skills" }).click();
  await expect(page.getByRole("button", { name: "Retry discovery" })).toBeVisible();
  await page.getByRole("button", { name: "Retry discovery" }).click();
  await page.getByRole("button", { name: "Installed skills", exact: true }).click();
  await page.getByRole("searchbox", { name: "Search skills" }).fill("lantern");
  await page.getByRole("button", { name: /lantern-round/ }).click();
  await expect(selection).toBeChecked();
  await selection.click();
  await expect(selection).not.toBeChecked();
  expect(await run()).not.toContain("Count the blue lanterns");
  await selection.click();
  await expect(selection).toBeChecked();
  await page.getByRole("button", { name: "Uninstall skill" }).click();
  await expect(page.getByText("Uninstalled and disabled for all agents.")).toBeVisible();
  await expect(readFile(file)).rejects.toMatchObject({ code: "ENOENT" });
  expect((await api("GET", context)).body.skills).toEqual([]);
});

test("refuses linked paths, requirements, licence metadata, rate limits and unavailable sources", async () => {
  const { api, preview } = await setup();
  fixture.settings.linked = true;
  expect((await api("POST", preview, source)).body.error.message).toContain("ordinary text file");
  fixture.settings.linked = false;
  fixture.settings.revision = 2;
  expect((await api("POST", preview, source)).body.error.message).toContain("requirements outside");
  fixture.settings.revision = 3;
  expect((await api("POST", preview, source)).body.error.message).toContain("unsupported licence");
  fixture.settings.rateLimited = true;
  expect((await api("POST", preview, source)).body.error.details.reason).toBe("rate-limit");
  fixture.settings.rateLimited = false;
  fixture.settings.unavailable = true;
  expect((await api("POST", preview, source)).body.error.message).toContain("unreachable");
});

test("an update refuses an edited file and uninstall preserves those bytes", async () => {
  const { api, preview, library, query } = await setup();
  const { body: first } = await api("POST", preview, source);
  const installed = await api("POST", library, { previewId: first.id, digest: first.digest });
  expect(installed.status).toBe(201);
  const note = `/notes/content?${new URLSearchParams({ path })}`;
  const current = (await api("GET", note)).body;
  const edited = revisionOne + "\nLocal margin note.\n";
  expect((await api("PUT", note, { path, content: edited, baseRevision: current.revision })).status).toBe(200);
  fixture.settings.revision = 1;
  const changed = (await api("POST", `/skill-installs/${installed.body.id}/update-preview?${query}`, {})).body;
  expect(changed.previous.modified).toBe(true);
  expect((await api("POST", library, { previewId: changed.id, digest: changed.digest })).status).toBe(409);
  expect((await api("DELETE", `/skill-installs/${installed.body.id}?${query}`)).body.preserved).toBe(true);
  expect(await readFile(join(workspace, ...path.split("/")), "utf8")).toBe(edited);
});

test("recovers a written skill after a crash before the final manifest", async () => {
  const { api, env, preview, library } = await setup({ NEXUS_FAULT_DELAY: "skill:after-payload:20000" });
  const data = (await api("POST", preview, source)).body;
  const writing = api("POST", library, { previewId: data.id, digest: data.digest }).catch(() => undefined);
  const file = join(workspace, ...path.split("/"));
  await expect.poll(() => readFile(file, "utf8").catch(() => "")).toBe(revisionOne);
  const manifest = join(workspace, ".nexus", "skill-installs.json");
  expect(JSON.parse(await readFile(manifest, "utf8")).pending).toHaveLength(1);
  const exited = once(service!.child, "exit");
  service!.child.kill("SIGKILL");
  await exited;
  await writing;
  service = await startService(profile, workspace, [], env);
  const reopened = await apiSession(service);
  expect((await reopened("GET", library)).body.installed).toMatchObject([{ path, digest: data.digest, modified: false }]);
  expect(JSON.parse(await readFile(manifest, "utf8")).pending).toEqual([]);
});
