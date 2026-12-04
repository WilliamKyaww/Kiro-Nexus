import { createHash } from "node:crypto";
import { once } from "node:events";
import { mkdir, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import { join, resolve } from "node:path";
import { _electron as electron, expect, test } from "@playwright/test";
import { ulid } from "ulid";
import { startProviderDouble } from "../../tools/provider-double/server.mjs";
import { apiSession, launchUrl, startService, tempDir, type Service } from "./support";

const source = { owner: "fictional", repository: "lantern-skills", ref: "main", path: "lantern-round/SKILL.md" };
const path = "Agent context/Skills/lantern-round.md";
const front = "---\nname: lantern-round\ndescription: Check the lantern stock.\nlicense: MIT\nmetadata:\n  author: Fictional workshop\n";
const revisionOne = front + '  version: "1"\n---\n# Lantern round\n\nCount the paper lanterns.\n';
const revisionTwo = front + '  version: "2"\n---\n# Lantern round\n\nCount the blue lanterns.\n';
const mitText = "MIT License\n\nCopyright (c) 2026 Fictional Workshop\n\nPermission is hereby granted, free of charge, to any person obtaining a copy\nof this software.\n";
const blobSha = (bytes: Buffer) => createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");

// A loopback stand-in for GitHub (DEC-110): one-file commit pages, whole and one-level trees, raw
// files at a commit, a repository and a search. `licence` adds a LICENSE file at the root.
async function repository() {
  const versions = [
    revisionOne, revisionTwo,
    revisionOne.replace("license: MIT", "compatibility: Requires shell\nargument-hint: \"[round]\"\nallowed-tools: Read nexus.notes.search"),
    revisionOne.replace("license: MIT", "license: LICENSE.md"),
  ];
  const objects = versions.map((text, i) => {
    const bytes = Buffer.from(text);
    return { sha: blobSha(bytes), bytes, size: bytes.length,
      commit: (i + 1).toString(16).repeat(40), root: (i + 5).toString(16).repeat(40), folder: (i + 10).toString(16).repeat(40) };
  });
  const settings = { revision: 0, catalogue: true, linked: false, rateLimited: false, unavailable: false, licence: null as string | null };
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://fixture");
    const at = url.pathname;
    const send = (status: number, body: object) => { response.writeHead(status, { "content-type": "application/json" }); response.end(JSON.stringify(body)); };
    const text = (bytes: Buffer) => { response.writeHead(200, { "content-type": "text/plain" }); response.end(bytes); };
    if (at === "/catalogue") return send(settings.catalogue ? 200 : 404, {});
    if (settings.unavailable) { request.socket.destroy(); return; }
    if (settings.rateLimited) return send(429, {});
    const current = objects[settings.revision]!;
    const licence = settings.licence === null ? null : Buffer.from(settings.licence);
    // A tree's hash names its contents, as on GitHub: a link or a licence file makes a new root.
    const rootOf = (object: (typeof objects)[number]) => settings.linked || licence ? blobSha(Buffer.from(`${object.root}:${settings.linked}:${settings.licence}`)) : object.root;
    if (at === "/search/repositories") return send(200, { items: [{ name: "lantern-skills", owner: { login: "fictional" }, description: "Fictional workshop procedures.",
      stargazers_count: 1234, pushed_at: "2026-12-01T09:00:00Z", license: { spdx_id: "MIT" } }] });
    if (at === "/repos/fictional/lantern-skills") return send(200, { description: "Fictional workshop procedures.", stargazers_count: 1234, default_branch: "main", license: { spdx_id: "MIT" } });
    if (at.endsWith("/commits/main") || at.endsWith(`/commits/${current.commit}`)) return send(200, { sha: current.commit, commit: { tree: { sha: rootOf(current) } } });
    for (const object of objects) {
      const skill = { mode: settings.linked ? "120000" : "100644", type: "blob", sha: object.sha, size: object.size };
      const extra = licence ? [{ path: "LICENSE", mode: "100644", type: "blob", sha: blobSha(licence), size: licence.length }] : [];
      const folder = { path: "lantern-round", mode: "040000", type: "tree", sha: object.folder };
      if (at.endsWith(`/git/trees/${rootOf(object)}`)) {
        return send(200, { truncated: false, tree: url.searchParams.get("recursive") === "1"
          ? [folder, ...extra, { ...skill, path: "lantern-round/SKILL.md" }, { path: "lantern-round/assets", mode: "040000", type: "tree", sha: "f".repeat(40) }]
          : [folder, ...extra] });
      }
      if (at.endsWith(`/git/trees/${object.folder}`)) return send(200, { truncated: false, tree: [{ ...skill, path: "SKILL.md" }, { path: "assets", mode: "040000", type: "tree", sha: "f".repeat(40) }] });
      if (at === `/raw/fictional/lantern-skills/${object.commit}/lantern-round/SKILL.md`) return text(object.bytes);
      if (licence && at === `/raw/fictional/lantern-skills/${object.commit}/LICENSE`) return text(licence);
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
  await page.getByRole("button", { name: "Browse skills" }).click();
  await page.getByRole("searchbox", { name: "Search skills or paste a link" }).fill("lantern");
  await page.getByRole("button", { name: "Preview Lantern round" }).click();
  const preview = page.getByRole("dialog", { name: "lantern-round" });
  await expect(preview).toContainText("Count the paper lanterns");
  await expect(preview).toContainText("Its folder has other files");
  fixture.settings.revision = 1;
  await preview.getByRole("button", { name: "Install skill" }).click();
  await expect(page.getByRole("status").filter({ hasText: "lantern-round is installed and switched off" })).toBeVisible();
  const selection = page.getByRole("switch", { name: "Enable lantern-round" });
  await expect(selection).toBeVisible();
  await expect(selection).not.toBeChecked();
  const file = join(workspace, ...path.split("/"));
  expect(await readFile(file, "utf8")).toBe(revisionOne);
  expect(await run()).not.toContain("Count the paper lanterns");
  await selection.click();
  await expect(selection).toBeChecked();
  await expect(page.getByRole("switch", { name: "Use lantern-round for Lantern reader" })).toBeChecked();
  expect(await run()).toContain("Count the paper lanterns");
  await page.getByRole("button", { name: "Check for an update" }).click();
  const update = page.getByRole("dialog", { name: "Update lantern-round" });
  await expect(update).toContainText("Count the blue lanterns");
  await expect(update).toContainText("Installed text");
  await page.screenshot({ path: testInfo.outputPath("skill-update.png") });
  await update.getByRole("button", { name: "Apply update" }).click();
  await expect(update).toBeHidden();
  expect(await readFile(file, "utf8")).toBe(revisionTwo);
  expect(await run()).toContain("Count the blue lanterns");
  fixture.settings.catalogue = false;
  await page.getByRole("button", { name: "Browse skills" }).click();
  await expect(page.getByRole("button", { name: "Retry recommendations" })).toBeVisible();
  await page.getByRole("button", { name: "Retry recommendations" }).click();
  await page.getByRole("button", { name: "Installed skills", exact: true }).click();
  await page.getByRole("searchbox", { name: "Search skills" }).fill("lantern");
  await page.getByRole("button", { name: /lantern-round/ }).click();
  await expect(selection).toBeChecked();
  // The row's switch and the detail's switch are one selection.
  await page.getByRole("switch", { name: "Use lantern-round for Lantern reader" }).click();
  await expect(selection).not.toBeChecked();
  expect(await run()).not.toContain("Count the blue lanterns");
  await selection.click();
  await expect(selection).toBeChecked();
  await page.getByRole("button", { name: "Uninstall skill" }).click();
  await page.getByRole("dialog", { name: /^Uninstall / }).getByRole("button", { name: "Uninstall skill" }).click();
  await expect(page.getByText("Uninstalled and disabled for all agents.")).toBeVisible();
  await expect(readFile(file)).rejects.toMatchObject({ code: "ENOENT" });
  expect((await api("GET", context)).body.skills).toEqual([]);
});

test("a pasted hub link opens its skill, and starred collections browse a repository (DEC-110)", async ({ page }) => {
  await setup();
  const address = new URL(await launchUrl(service!));
  address.pathname = "/capabilities";
  await page.goto(address.toString());
  await page.getByRole("button", { name: "Browse skills" }).click();
  // A skills.sh page names the repository and the skill: its preview opens at once.
  const field = page.getByRole("searchbox", { name: "Search skills or paste a link" });
  await field.fill("https://skills.sh/fictional/lantern-skills/lantern-round");
  await page.getByRole("button", { name: "Open link" }).click();
  const preview = page.getByRole("dialog", { name: "lantern-round" });
  await expect(preview).toContainText("Count the paper lanterns");
  await expect(preview.getByRole("list", { name: "About this skill" })).toContainText("Pinned to 1111111");
  await preview.getByRole("button", { name: "Cancel" }).click();
  const listing = page.getByRole("region", { name: "Skills in fictional/lantern-skills" });
  await expect(listing).toContainText("1.2k");
  await expect(listing.getByRole("button", { name: "Preview lantern-round" })).toBeVisible();
  await listing.getByRole("button", { name: "Close this repository" }).click();
  // Popular collections come from GitHub's search, most starred first. Browse opens the repository
  // under its own row, in view, and Hide closes it (Will, 3 December: Browse seemed to do nothing).
  await page.getByRole("button", { name: "Browse fictional/lantern-skills" }).click();
  const row = page.getByRole("listitem").filter({ has: page.getByRole("button", { name: "Hide fictional/lantern-skills" }) });
  await expect(row.getByRole("region", { name: "Skills in fictional/lantern-skills" })).toBeInViewport();
  await expect(row.getByRole("button", { name: "Preview lantern-round" })).toBeVisible();
  await row.getByRole("button", { name: "Hide fictional/lantern-skills" }).click();
  await expect(page.getByRole("region", { name: "Skills in fictional/lantern-skills" })).toHaveCount(0);
  // Plain words filter the recommendations and search GitHub.
  await field.fill("no such skill");
  await expect(page.getByText("No recommended skills match.")).toBeVisible();
  await page.getByRole("button", { name: "Search GitHub" }).click();
  await expect(page.getByText("match “no such skill”")).toBeVisible();
});

test("reads hub front matter, takes the licence from a LICENSE file, refuses unclear licences, linked paths, rate limits and unavailable sources", async () => {
  const { api, preview } = await setup();
  fixture.settings.linked = true;
  expect((await api("POST", preview, source)).body.error.message).toContain("ordinary text file");
  fixture.settings.linked = false;
  // Fields Nexus does not use, unknown tools and a compatibility note no longer stop an install.
  fixture.settings.revision = 2;
  const lenient = (await api("POST", preview, source)).body;
  expect(lenient.metadata).toMatchObject({ compatibility: "Requires shell", tools: ["nexus.notes.search"], ignoredTools: ["Read"], ignoredFields: ["argument-hint"], licence: null });
  // A declared licence that is not an open identifier needs a licence file Nexus recognises.
  fixture.settings.revision = 3;
  expect((await api("POST", preview, source)).body.error.message).toContain("unsupported licence");
  fixture.settings.licence = "© 2026 Fictional Ltd. All rights reserved.";
  expect((await api("POST", preview, source)).body.error.message).toContain("could not confirm an open licence");
  fixture.settings.licence = mitText;
  const licensed = (await api("POST", preview, source)).body;
  expect(licensed.metadata).toMatchObject({ licence: "MIT", licenceFile: "LICENSE", licenceNotice: mitText.trim() });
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

test("in the desktop app, a hub page in the web pane offers its skills (DEC-110)", async () => {
  base = await tempDir("nexus-skills-desktop-");
  profile = join(base, "profile");
  workspace = join(base, "workspace");
  await mkdir(workspace);
  fixture = await repository();
  provider = await startProviderDouble();
  const env = { ...process.env, NEXUS_PROFILE_DIR: profile, NEXUS_WORKSPACE: workspace, NEXUS_VAULT_PROTECTION: "file",
    NEXUS_SKILL_FIXTURE_ORIGIN: fixture.origin } as Record<string, string>;
  delete env.ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({ executablePath: createRequire(import.meta.url)("electron") as string,
    args: [resolve("apps/desktop/dist/main.cjs")], env, timeout: 60_000 });
  try {
    // The hub is fictional: the web pane's own session answers every HTTPS request.
    await app.evaluate(({ app }) => {
      app.on("session-created", session => {
        if (session.getStoragePath()) return;
        session.protocol.handle("https", async request => new Response("<title>Fictional hub</title><h1>" + new URL(request.url).pathname + "</h1>",
          { headers: { "content-type": "text/html" } }));
      });
    });
    const win = await app.firstWindow();
    const sections = win.getByRole("navigation", { name: "Sections" });
    await sections.waitFor();
    const info = JSON.parse(await readFile(join(profile, "service.json"), "utf8"));
    const api = await apiSession({ port: info.port, profile } as Service);
    const { workspaceId } = (await api("GET", "/workspace")).body.workspace;
    expect((await api("POST", `/agents?workspaceId=${workspaceId}`, {
      name: "Lantern reader", persona: "", model: null, scope: { notes: false, issues: false, calendar: false },
    })).status).toBe(201);
    await sections.getByRole("link", { name: "Capabilities" }).click();
    await win.getByRole("button", { name: "Browse skills" }).click();
    // A hub link opens beside Nexus. The hub's front page names no repository, so nothing is offered.
    await win.getByRole("link", { name: "Open skills.sh" }).click();
    const pane = win.getByRole("complementary", { name: "Web pane" });
    await expect(pane.locator(".web-address")).toHaveText("https://skills.sh/");
    const offer = win.getByRole("button", { name: "Show its skills" });
    await expect(offer).toHaveCount(0);
    // Its page for one skill is offered, and the offer opens the pinned preview.
    await expect.poll(() => app.evaluate(({ webContents }) => webContents.getAllWebContents()
      .some(contents => contents.getURL() === "https://skills.sh/"))).toBe(true);
    await app.evaluate(async ({ webContents }) => {
      const guest = webContents.getAllWebContents().find(contents => contents.getURL().startsWith("https://skills.sh/"))!;
      await guest.executeJavaScript("location.assign('https://skills.sh/fictional/lantern-skills/lantern-round'); void 0", true);
    });
    await expect(pane.locator(".web-address")).toHaveText("https://skills.sh/fictional/lantern-skills/lantern-round");
    await offer.click();
    const preview = win.getByRole("dialog", { name: "lantern-round" });
    await expect(preview).toContainText("Count the paper lanterns");
    await expect(preview.getByRole("list", { name: "About this skill" })).toContainText("Pinned to 1111111");
    await preview.getByRole("button", { name: "Install skill" }).click();
    await expect(win.getByRole("switch", { name: "Enable lantern-round" })).toBeVisible();
  } finally {
    await app.close();
  }
});
