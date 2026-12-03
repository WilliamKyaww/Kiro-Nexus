// The personal weekly timetable (nexus-refresh, DEC-049): `.nexus/timetable.json`, written as
// one step under the workspace's write lock. A file Nexus cannot read in full is shown as a
// problem and never rewritten. Each entry carries a revision; a stale edit is refused.
import type { FastifyInstance } from "fastify";
import {
  CreateTimetableEntry, CreateTimetableModule, TimetableEntryId, TimetableFile, TimetableModuleId, UpdateTimetableEntry, UpdateTimetableModule,
  clockMinutes, type TimetableEntry, type TimetableModule, type TimetableView,
} from "@nexus/schema";
import { z } from "zod";
import type { RouteContext } from "../app";
import { NexusError } from "../errors";
import type { AppState } from "../state";
import { newId, type WorkspaceService } from "../workspace/service";
import { sampleTimetable } from "./sample";

const empty = (): TimetableFile => ({ schemaVersion: 1, modules: [], entries: [] });

export function readTimetableText(raw: string | null): { file: TimetableFile | null; problem: string | null } {
  if (raw === null || !raw.trim()) return { file: empty(), problem: null };
  let json: unknown;
  try { json = JSON.parse(raw); } catch { return { file: null, problem: "The timetable file is not valid JSON, so Nexus shows nothing from it and will not change it." }; }
  const parsed = TimetableFile.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { file: null, problem: `The timetable file is not in the format Nexus expects (${issue?.path.join(".") || "file"}: ${issue?.message ?? "invalid"}), so Nexus will not change it.` };
  }
  return { file: parsed.data, problem: null };
}

export async function timetableView(service: WorkspaceService): Promise<TimetableView> {
  const { file, problem } = readTimetableText(await service.readDataFile("timetable.json"));
  return { modules: file?.modules ?? [], entries: file?.entries ?? [], problem };
}

const write = (f: TimetableFile) => JSON.stringify(f, null, 2) + "\n";

async function change<T>(service: WorkspaceService, fn: (f: TimetableFile) => T): Promise<T> {
  let out!: T;
  await service.updateDataFile("timetable.json", (current) => {
    const { file, problem } = readTimetableText(current);
    if (!file) throw new NexusError("INVALID_DATA", problem ?? "The timetable file cannot be read.", { file: ".nexus/timetable.json" });
    out = fn(file);
    return write(TimetableFile.parse(file));
  });
  return out;
}

const findEntry = (f: TimetableFile, id: string) => {
  const e = f.entries.find((x) => x.id === id);
  if (!e) throw new NexusError("NOT_FOUND", "This timetable entry no longer exists.");
  return e;
};
const checkModule = (f: TimetableFile, moduleId: string | null) => {
  if (moduleId && !f.modules.some((m) => m.id === moduleId)) throw new NexusError("VALIDATION", "That module does not exist.");
};

export async function createEntry(service: WorkspaceService, body: z.infer<typeof CreateTimetableEntry>): Promise<TimetableEntry> {
  return change(service, (f) => {
    checkModule(f, body.moduleId);
    const at = new Date().toISOString();
    const entry: TimetableEntry = { id: newId("tte"), ...body, revision: 0, createdAt: at, updatedAt: at };
    f.entries.push(entry);
    return entry;
  });
}

const ENTRY_FIELDS = ["title", "kind", "moduleId", "owner", "weekday", "start", "end", "location", "notes", "from", "until", "hue"] as const;

/** Whether an entry holds exactly what a draft would create. */
export function entryMatchesDraft(entry: TimetableEntry, body: z.infer<typeof CreateTimetableEntry>): boolean {
  return ENTRY_FIELDS.every((field) => entry[field] === body[field]);
}

/**
 * An approved agent draft (DEC-113) reserves its entry's ID when it is drafted, so a confirmation
 * that is repeated, or recovered after a crash, finds that exact entry instead of adding another.
 * `guard` runs under the write lock, just before the write.
 */
export async function createEntryOnce(service: WorkspaceService, id: string, body: z.infer<typeof CreateTimetableEntry>, guard: () => Promise<void>): Promise<TimetableEntry> {
  let result: TimetableEntry | undefined;
  await service.updateDataFile("timetable.json", async (current) => {
    await guard();
    const { file, problem } = readTimetableText(current);
    if (!file) throw new NexusError("INVALID_DATA", problem ?? "The timetable file cannot be read.", { file: ".nexus/timetable.json" });
    const existing = file.entries.find((entry) => entry.id === id);
    if (existing) {
      if (!entryMatchesDraft(existing, body)) throw new NexusError("CONFLICT", "The timetable slot reserved for this draft has changed.");
      result = existing;
      return null;
    }
    checkModule(file, body.moduleId);
    const at = new Date().toISOString();
    result = { id, ...body, revision: 0, createdAt: at, updatedAt: at };
    file.entries.push(result);
    return write(TimetableFile.parse(file));
  });
  return result!;
}

export async function updateEntry(service: WorkspaceService, id: string, body: z.infer<typeof UpdateTimetableEntry>): Promise<TimetableEntry> {
  return change(service, (f) => {
    const e = findEntry(f, id);
    if (e.revision !== body.baseRevision) throw new NexusError("REVISION_MISMATCH", "This entry changed since you opened it. Reload to see the latest version.", { current: e.revision });
    if (body.patch.moduleId !== undefined) checkModule(f, body.patch.moduleId);
    const next = { ...e, ...Object.fromEntries(Object.entries(body.patch).filter(([, v]) => v !== undefined)) } as TimetableEntry;
    if (clockMinutes(next.end) <= clockMinutes(next.start)) throw new NexusError("VALIDATION", "The end must be after the start.");
    Object.assign(e, next, { revision: e.revision + 1, updatedAt: new Date().toISOString() });
    return e;
  });
}

export async function deleteEntry(service: WorkspaceService, id: string, baseRevision: number): Promise<void> {
  await change(service, (f) => {
    const e = findEntry(f, id);
    if (e.revision !== baseRevision) throw new NexusError("REVISION_MISMATCH", "This entry changed since you opened it. Reload to see the latest version.", { current: e.revision });
    f.entries = f.entries.filter((x) => x.id !== id);
  });
}

export async function createModule(service: WorkspaceService, body: z.infer<typeof CreateTimetableModule>): Promise<TimetableModule> {
  return change(service, (f) => {
    if (f.modules.some((m) => m.code.toLowerCase() === body.code.toLowerCase())) throw new NexusError("CONFLICT", `A module with the code ${body.code} already exists.`);
    const m: TimetableModule = { id: newId("mod"), ...body };
    f.modules.push(m);
    return m;
  });
}

export async function updateModule(service: WorkspaceService, id: string, body: z.infer<typeof UpdateTimetableModule>): Promise<TimetableModule> {
  return change(service, (f) => {
    const m = f.modules.find((x) => x.id === id);
    if (!m) throw new NexusError("NOT_FOUND", "This module no longer exists.");
    Object.assign(m, Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined)));
    return m;
  });
}

/** Deleting a module keeps its entries, which become plain blocks. */
export async function deleteModule(service: WorkspaceService, id: string): Promise<void> {
  await change(service, (f) => {
    f.modules = f.modules.filter((m) => m.id !== id);
    for (const e of f.entries) if (e.moduleId === id) { e.moduleId = null; e.revision += 1; }
  });
}

const DeleteQuery = z.object({ baseRevision: z.coerce.number().int().min(0) });
const entryId = (params: unknown) => {
  const id = (params as { id?: string }).id ?? "";
  if (!TimetableEntryId.safeParse(id).success) throw new NexusError("NOT_FOUND", "This timetable entry no longer exists.");
  return id;
};
const moduleId = (params: unknown) => {
  const id = (params as { id?: string }).id ?? "";
  if (!TimetableModuleId.safeParse(id).success) throw new NexusError("NOT_FOUND", "This module no longer exists.");
  return id;
};

export function timetableRoutes(state: AppState) {
  return (app: FastifyInstance, { parse }: RouteContext): void => {
    app.get("/api/v1/timetable", async () => timetableView(state.requireService()));
    // A fictional sample week, only into an empty timetable.
    app.post("/api/v1/timetable/sample", async () => {
      await change(state.requireService(), (f) => {
        if (f.entries.length || f.modules.length) throw new NexusError("CONFLICT", "The timetable already has entries, so Nexus added no sample.");
        const sample = sampleTimetable();
        f.modules = sample.modules;
        f.entries = sample.entries;
      });
      return timetableView(state.requireService());
    });
    app.post("/api/v1/timetable/entries", async (request, reply) => reply.code(201).send(await createEntry(state.requireService(), parse(CreateTimetableEntry, request.body))));
    app.patch("/api/v1/timetable/entries/:id", async (request) => updateEntry(state.requireService(), entryId(request.params), parse(UpdateTimetableEntry, request.body)));
    app.delete("/api/v1/timetable/entries/:id", async (request) => {
      await deleteEntry(state.requireService(), entryId(request.params), parse(DeleteQuery, request.query).baseRevision);
      return { ok: true };
    });
    app.post("/api/v1/timetable/modules", async (request, reply) => reply.code(201).send(await createModule(state.requireService(), parse(CreateTimetableModule, request.body))));
    app.patch("/api/v1/timetable/modules/:id", async (request) => updateModule(state.requireService(), moduleId(request.params), parse(UpdateTimetableModule, request.body)));
    app.delete("/api/v1/timetable/modules/:id", async (request) => {
      await deleteModule(state.requireService(), moduleId(request.params));
      return { ok: true };
    });
  };
}
