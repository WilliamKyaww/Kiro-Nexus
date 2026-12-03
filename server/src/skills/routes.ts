import { GitSkillSource, InstalledSkill, SkillInstallFile, type GitSkillSource as Source, type SkillPreview } from "@nexus/schema";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { detachSkillUnlocked } from "../agents/context";
import type { RouteContext } from "../app";
import { NexusError } from "../errors";
import { faultDelay } from "../faults";
import { requireEngine } from "../review";
import type { AppState } from "../state";
import { newId, type WorkspaceService } from "../workspace/service";
import { trashNoteUnlocked } from "../workspace/trash";
import { browseSkills, skillCatalogue, skillCollections } from "./catalogue";
import { previewSkill } from "./import";

const FILE = "skill-installs.json";
const Workspace = z.strictObject({ workspaceId: z.string().min(1), workspaceRoot: z.string().min(1) });
const SkillId = z.strictObject({ id: InstalledSkill.shape.id });
const Confirm = z.strictObject({ previewId: z.string().min(1).max(50), digest: InstalledSkill.shape.digest });
const stale = () => new NexusError("CONFLICT", "The skill or workspace changed. Open a new preview.");
const absent = () => new NexusError("NOT_FOUND", "This external skill is no longer installed.");

async function load(service: WorkspaceService): Promise<SkillInstallFile> {
  const raw = await service.readDataFile(FILE, true);
  if (raw === null) return { schemaVersion: 1, installed: [], pending: [] };
  try {
    const file = SkillInstallFile.parse(JSON.parse(raw));
    if (new Set(file.installed.map(item => item.id)).size !== file.installed.length || new Set(file.installed.map(item => item.path.toLowerCase())).size !== file.installed.length) throw new Error();
    return file;
  } catch { throw new NexusError("INVALID_DATA", "Nexus could not read the installed skills manifest. Check the workspace file."); }
}

const save = (service: WorkspaceService, file: SkillInstallFile) => service.writeDataFileUnlocked(FILE, JSON.stringify(file, null, 2) + "\n");

async function reconcile(service: WorkspaceService, file: SkillInstallFile) {
  const [pending] = file.pending;
  if (!pending) return;
  if (pending.kind === "write") {
    const next = pending.next;
    const actual = await service.readNoteRaw(next.path);
    const predecessor = file.installed.find(item => item.id === next.id);
    if (actual?.revision === next.digest && (predecessor?.digest ?? null) === pending.oldDigest) {
      file.installed = [...file.installed.filter(item => item.id !== next.id), next];
    }
    // Leave any independently changed file alone. A failed update keeps the previous manifest.
  } else {
    const item = file.installed.find(entry => entry.id === pending.id);
    if (item && (pending.preserveFile || !(await service.readNoteRaw(item.path)))) {
      await detachSkillUnlocked(service, item.path);
      file.installed = file.installed.filter(entry => entry.id !== pending.id);
    }
  }
  file.pending = [];
  await save(service, file);
}

export function recoverSkillInstalls(state: AppState) {
  state.onOpen.push(async service => {
    try { await service.exclusive(async () => reconcile(service, await load(service))); }
    catch { state.log("skills: the installed skills manifest needs attention"); }
  });
}

export function skillRoutes(state: AppState) {
  return (app: FastifyInstance, { parse }: RouteContext) => {
    const previews = new WeakMap<WorkspaceService, Map<string, { preview: SkillPreview; expiresAt: number }>>();
    function target(query: unknown) {
      const workspace = parse(Workspace, query);
      const service = state.requireService();
      const verify = () => {
        if (state.service !== service || workspace.workspaceId !== service.manifest.workspaceId || workspace.workspaceRoot !== service.root) throw stale();
      };
      verify();
      return { service, verify };
    }

    async function makePreview(scope: ReturnType<typeof target>, source: Source, previous?: InstalledSkill) {
      const { service, verify } = scope;
      const data = await previewSkill(source);
      const actual = previous && await service.readNoteRaw(previous.path);
      verify();
      const preview: SkillPreview = { ...data, id: newId("skp"), ...(previous ? { previous: { id: previous.id, digest: previous.digest,
        content: actual?.content ?? "", modified: !actual || actual.revision !== previous.digest } } : {}) };
      const entries = previews.get(service) ?? new Map<string, { preview: SkillPreview; expiresAt: number }>();
      for (const [id, entry] of entries) if (Date.now() >= entry.expiresAt) entries.delete(id);
      if (entries.size >= 16) entries.delete(entries.keys().next().value!);
      entries.set(preview.id, { preview, expiresAt: Date.now() + 10 * 60_000 });
      previews.set(service, entries);
      return preview;
    }

    app.get("/api/v1/skills/catalogue", async request => ({ entries: await skillCatalogue(parse(z.object({ q: z.string().max(120).default("") }), request.query).q) }));
    // DEC-110: any hub link, listed as the skills it holds; and starred skill collections on GitHub.
    app.post("/api/v1/skills/browse", async request => browseSkills(parse(z.strictObject({ link: z.string().trim().min(1).max(600) }), request.body).link));
    app.get("/api/v1/skills/collections", async request => ({ collections: await skillCollections(parse(z.object({ q: z.string().max(120).default("") }), request.query).q) }));
    app.get("/api/v1/skill-installs", async request => {
      const { service, verify } = target(request.query);
      const file = await load(service);
      const installed = await Promise.all(file.installed.map(async item => ({ ...item, modified: (await service.readNoteRaw(item.path))?.revision !== item.digest })));
      verify();
      return { installed };
    });
    app.post("/api/v1/skill-installs/preview", async request => makePreview(target(request.query), parse(GitSkillSource, request.body)));
    app.post("/api/v1/skill-installs/:id/update-preview", async request => {
      const scope = target(request.query);
      const { id } = parse(SkillId, request.params);
      const previous = (await load(scope.service)).installed.find(entry => entry.id === id);
      if (!previous) throw absent();
      return makePreview(scope, previous.source, previous);
    });
    app.post("/api/v1/skill-installs", async (request, reply) => {
      const { service, verify } = target(request.query);
      const { previewId, digest } = parse(Confirm, request.body);
      const entry = previews.get(service)?.get(previewId);
      if (!entry || entry.expiresAt <= Date.now() || entry.preview.digest !== digest) throw stale();
      const preview = entry.preview;
      const result = await service.exclusive(async () => {
        verify();
        const file = await load(service);
        if (file.pending.length) await reconcile(service, file);
        const previous = preview.previous && file.installed.find(item => item.id === preview.previous?.id);
        const path = previous?.path ?? `Agent context/Skills/${preview.metadata.name}.md`;
        const actual = await service.readNoteRaw(path);
        const existing = file.installed.find(item => item.path.toLowerCase() === path.toLowerCase());
        verify();
        if (existing?.digest === digest && actual?.revision === digest && existing.commit === preview.commit) return existing;
        if (preview.previous) {
          if (!previous || previous.digest !== preview.previous.digest || actual?.revision !== previous.digest) throw stale();
        } else if (existing || actual || (await service.listNotes()).some(note => note.toLowerCase() === path.toLowerCase())) {
          throw new NexusError("EXISTS", "A local skill already uses that name. Its Markdown is preserved.");
        }
        if (!previous && file.installed.length >= 100) throw new NexusError("CONFLICT", "The installed skill library is full.");
        const next = InstalledSkill.parse({ id: previous?.id ?? newId("ski"), path, source: preview.source, commit: preview.commit,
          digest, metadata: preview.metadata, optionalAssets: preview.optionalAssets, installedAt: new Date().toISOString() });
        file.pending = [{ kind: "write", next, oldDigest: previous?.digest ?? null }];
        await save(service, file);
        await faultDelay("skill:before-payload");
        verify();
        if (previous) {
          if ((await service.readNoteRaw(path))?.revision !== previous.digest) throw stale();
          await service.writeNoteUnlocked(path, preview.content);
        } else await service.createNoteUnlocked(path, preview.content);
        await faultDelay("skill:after-payload");
        await reconcile(service, file);
        return next;
      });
      return reply.code(201).send(result);
    });
    app.delete("/api/v1/skill-installs/:id", async request => {
      const { service, verify } = target(request.query);
      const { id } = parse(SkillId, request.params);
      return service.exclusive(async () => {
        const file = await load(service);
        if (file.pending.length) await reconcile(service, file);
        const item = file.installed.find(entry => entry.id === id);
        if (!item) throw absent();
        const actual = await service.readNoteRaw(item.path);
        const preserveFile = !!actual && actual.revision !== item.digest;
        verify();
        file.pending = [{ kind: "remove", id, preserveFile }];
        await save(service, file);
        if (actual && !preserveFile) await trashNoteUnlocked(service, requireEngine(state), service.manifest.workspaceId, item.path, item.digest);
        await reconcile(service, file);
        return { preserved: preserveFile };
      });
    });
  };
}
