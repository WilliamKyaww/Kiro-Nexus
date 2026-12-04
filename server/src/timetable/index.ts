// The personal weekly timetable (nexus-refresh, DEC-049): `.nexus/timetable.json`, written as
// one step under the workspace's write lock. A file Nexus cannot read in full is shown as a
// problem and never rewritten. Each entry carries a revision; a stale edit is refused.
import type { FastifyInstance } from "fastify";
import {
  CreateTimetableEntry, CreateTimetableModule, CreateTimetableTerm, CreateTimetableType, KIND_LABELS, TIMETABLE_KINDS, TimetableEntryId, TimetableFile, TimetableModuleId,
  TimetableTerm, TimetableTermId, TimetableTypeId, UpdateKindStyle, UpdateTimetableEntry, UpdateTimetableModule, UpdateTimetableTerm, UpdateTimetableType,
  clockMinutes, kindForCategory, type TimetableEntry, type TimetableKind, type TimetableModule, type TimetableType, type TimetableView,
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
  return { modules: file?.modules ?? [], entries: file?.entries ?? [], types: file?.types ?? [], kinds: file?.kinds ?? {}, terms: file?.terms ?? [], problem };
}

/**
 * The file's text. What DEC-144 added is left out while empty, so a timetable that uses no term
 * dates, types or weeks is written exactly as before, and an older Nexus still reads it.
 */
export const writeTimetable = (f: TimetableFile) => {
  const out: TimetableFile = { schemaVersion: 1, modules: f.modules, entries: f.entries.map(tidyEntry) };
  if (f.types?.length) out.types = f.types;
  const kinds = Object.fromEntries(Object.entries(f.kinds ?? {}).filter(([, s]) => s && (s.label !== undefined || s.hue !== undefined)));
  if (Object.keys(kinds).length) out.kinds = kinds;
  if (f.terms?.length) out.terms = f.terms;
  return JSON.stringify(TimetableFile.parse(out), null, 2) + "\n";
};
function tidyEntry(e: TimetableEntry): TimetableEntry {
  const { typeId, weeks, ...rest } = e;
  return { ...rest, ...(typeId ? { typeId } : {}), ...(weeks?.length ? { weeks } : {}) };
}
const write = writeTimetable;

async function change<T>(service: WorkspaceService, fn: (f: TimetableFile) => T): Promise<T> {
  let out!: T;
  await service.updateDataFile("timetable.json", (current) => {
    const { file, problem } = readTimetableText(current);
    if (!file) throw new NexusError("INVALID_DATA", problem ?? "The timetable file cannot be read.", { file: ".nexus/timetable.json" });
    out = fn(file);
    return write(file);
  });
  return out;
}

/** Checks an entry's own type, and stores the kind its category counts as (DEC-144). */
const withType = <T extends { kind?: TimetableKind; typeId?: string | null }>(f: TimetableFile, fields: T): T => {
  if (!fields.typeId) return fields;
  const type = f.types?.find((t) => t.id === fields.typeId);
  if (!type) throw new NexusError("VALIDATION", "That block type does not exist.");
  return { ...fields, kind: kindForCategory(type.category) };
};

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
    const entry: TimetableEntry = tidyEntry({ id: newId("tte"), ...withType(f, body), revision: 0, createdAt: at, updatedAt: at });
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
    // Choosing a built-in kind clears the entry's own type; an own type sets the kind it counts as.
    const patch = body.patch.kind !== undefined && body.patch.typeId === undefined ? { ...body.patch, typeId: null } : body.patch;
    const next = withType(f, { ...e, ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) } as TimetableEntry);
    if (clockMinutes(next.end) <= clockMinutes(next.start)) throw new NexusError("VALIDATION", "The end must be after the start.");
    const updated = tidyEntry({ ...next, revision: e.revision + 1, updatedAt: new Date().toISOString() });
    f.entries = f.entries.map((x) => (x.id === id ? updated : x));
    return updated;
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

// ---------- Block types, built-in kinds' names and colours, and term dates (DEC-144) ----------

const findType = (f: TimetableFile, id: string): TimetableType => {
  const t = f.types?.find((x) => x.id === id);
  if (!t) throw new NexusError("NOT_FOUND", "This block type no longer exists.");
  return t;
};
const sameLabel = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const checkLabel = (f: TimetableFile, label: string, except?: string) => {
  const builtIn = TIMETABLE_KINDS.find((k) => sameLabel(f.kinds?.[k]?.label ?? KIND_LABELS[k], label));
  const own = f.types?.find((t) => t.id !== except && sameLabel(t.label, label));
  if (own || (builtIn && except !== builtIn)) throw new NexusError("CONFLICT", `A block type called ${label.trim()} already exists.`);
};

export async function createType(service: WorkspaceService, body: z.infer<typeof CreateTimetableType>): Promise<TimetableType> {
  return change(service, (f) => {
    checkLabel(f, body.label);
    if ((f.types?.length ?? 0) >= 60) throw new NexusError("VALIDATION", "A workspace has at most 60 block types of its own.");
    const type: TimetableType = { id: newId("typ"), label: body.label.trim(), hue: body.hue, category: body.category };
    f.types = [...(f.types ?? []), type];
    return type;
  });
}

/** A new category moves the type's entries with it, so filters and agents see them right. */
export async function updateType(service: WorkspaceService, id: string, body: z.infer<typeof UpdateTimetableType>): Promise<TimetableType> {
  return change(service, (f) => {
    const t = findType(f, id);
    if (body.label !== undefined) checkLabel(f, body.label, id);
    const next: TimetableType = { ...t, ...(body.label !== undefined ? { label: body.label.trim() } : {}), ...(body.hue ? { hue: body.hue } : {}), ...(body.category ? { category: body.category } : {}) };
    f.types = f.types!.map((x) => (x.id === id ? next : x));
    if (next.category !== t.category) {
      const kind = kindForCategory(next.category);
      const at = new Date().toISOString();
      f.entries = f.entries.map((e) => (e.typeId === id ? { ...e, kind, revision: e.revision + 1, updatedAt: at } : e));
    }
    return next;
  });
}

/** Its blocks stay on the timetable as the built-in kind they were stored as. */
export async function deleteType(service: WorkspaceService, id: string): Promise<void> {
  await change(service, (f) => {
    findType(f, id);
    f.types = f.types!.filter((t) => t.id !== id);
    const at = new Date().toISOString();
    f.entries = f.entries.map((e) => (e.typeId === id ? { ...e, typeId: null, revision: e.revision + 1, updatedAt: at } : e));
  });
}

export async function updateKindStyle(service: WorkspaceService, kind: TimetableKind, body: z.infer<typeof UpdateKindStyle>) {
  return change(service, (f) => {
    if (body.label) checkLabel(f, body.label, kind);
    const current = { ...(f.kinds?.[kind] ?? {}) };
    if (body.label !== undefined) { if (body.label === null) delete current.label; else current.label = body.label.trim(); }
    if (body.hue !== undefined) { if (body.hue === null) delete current.hue; else current.hue = body.hue; }
    f.kinds = { ...(f.kinds ?? {}), [kind]: current };
    return current;
  });
}

const findTerm = (f: TimetableFile, id: string) => {
  const t = f.terms?.find((x) => x.id === id);
  if (!t) throw new NexusError("NOT_FOUND", "This term no longer exists.");
  return t;
};
const checkTerm = (value: unknown) => {
  const parsed = TimetableTerm.safeParse(value);
  if (!parsed.success) throw new NexusError("VALIDATION", parsed.error.issues[0]?.message ?? "The term is not valid.");
  return parsed.data;
};

export async function createTerm(service: WorkspaceService, body: z.infer<typeof CreateTimetableTerm>): Promise<TimetableTerm> {
  return change(service, (f) => {
    if ((f.terms?.length ?? 0) >= 20) throw new NexusError("VALIDATION", "A workspace has at most 20 terms.");
    const term = checkTerm({ id: newId("trm"), ...body });
    f.terms = [...(f.terms ?? []), term].sort((a, b) => a.start.localeCompare(b.start));
    return term;
  });
}

export async function updateTerm(service: WorkspaceService, id: string, body: z.infer<typeof UpdateTimetableTerm>): Promise<TimetableTerm> {
  return change(service, (f) => {
    const t = findTerm(f, id);
    const next = checkTerm({ ...t, ...Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined)) });
    f.terms = f.terms!.map((x) => (x.id === id ? next : x)).sort((a, b) => a.start.localeCompare(b.start));
    return next;
  });
}

export async function deleteTerm(service: WorkspaceService, id: string): Promise<void> {
  await change(service, (f) => {
    findTerm(f, id);
    f.terms = f.terms!.filter((t) => t.id !== id);
  });
}

const DeleteQuery = z.object({ baseRevision: z.coerce.number().int().min(0) });
const idOf = (params: unknown, schema: z.ZodType<string>, what: string) => {
  const id = (params as { id?: string }).id ?? "";
  if (!schema.safeParse(id).success) throw new NexusError("NOT_FOUND", `This ${what} no longer exists.`);
  return id;
};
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
    // Settings' Timetable (DEC-144): block types, the built-in kinds' names and colours, and terms.
    app.post("/api/v1/timetable/types", async (request, reply) => reply.code(201).send(await createType(state.requireService(), parse(CreateTimetableType, request.body))));
    app.patch("/api/v1/timetable/types/:id", async (request) => updateType(state.requireService(), idOf(request.params, TimetableTypeId, "block type"), parse(UpdateTimetableType, request.body)));
    app.delete("/api/v1/timetable/types/:id", async (request) => {
      await deleteType(state.requireService(), idOf(request.params, TimetableTypeId, "block type"));
      return { ok: true };
    });
    app.patch("/api/v1/timetable/kinds/:kind", async (request) => {
      const kind = (request.params as { kind?: string }).kind ?? "";
      if (!(TIMETABLE_KINDS as readonly string[]).includes(kind)) throw new NexusError("NOT_FOUND", "There is no such kind of block.");
      return updateKindStyle(state.requireService(), kind as TimetableKind, parse(UpdateKindStyle, request.body));
    });
    app.post("/api/v1/timetable/terms", async (request, reply) => reply.code(201).send(await createTerm(state.requireService(), parse(CreateTimetableTerm, request.body))));
    app.patch("/api/v1/timetable/terms/:id", async (request) => updateTerm(state.requireService(), idOf(request.params, TimetableTermId, "term"), parse(UpdateTimetableTerm, request.body)));
    app.delete("/api/v1/timetable/terms/:id", async (request) => {
      await deleteTerm(state.requireService(), idOf(request.params, TimetableTermId, "term"));
      return { ok: true };
    });
  };
}
