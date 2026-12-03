// An agent's approved timetable slot (DEC-113): written once under the ID reserved when it was
// drafted, on a disposable copy of the fictional sample. Every check reads the file on disk.
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CreateTimetableEntry } from "@nexus/schema";
import { NexusError } from "../errors";
import { WorkspaceService, copySampleWorkspace } from "../workspace/service";
import { createEntryOnce, createModule, entryMatchesDraft, timetableView } from ".";

let base: string;
let ws: string;
let service: WorkspaceService;
let n = 0;
const FILE = () => join(ws, ".nexus", "timetable.json");
const onDisk = async () => JSON.parse(await readFile(FILE(), "utf8"));
const reserved = async () => (await onDisk()).entries.filter((entry: { id: string }) => entry.id === ID);
const ID = "tte_01KBD2Z7Q3M8R4K7Y2C9X5V6E1";
const draft = CreateTimetableEntry.parse({ title: "Lantern workshop", kind: "workshop", weekday: 4, start: "14:00", end: "16:00", location: "Fictional hall" });
const pass = async () => {};

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), "nexus-tt-"));
  ws = await copySampleWorkspace(join(process.cwd(), "samples", "meeting-workspace"), join(base, "ws"));
  service = await WorkspaceService.open(ws, { lock: { pid: process.pid, instanceId: `tt-${++n}`, port: null, startedAt: new Date().toISOString() } });
});
afterEach(async () => { await service.close(); await rm(base, { recursive: true, force: true }); });

describe("an approved timetable slot", () => {
  it("is written under its reserved ID, as mine, and a repeat finds the same slot", async () => {
    const created = await createEntryOnce(service, ID, draft, pass);
    expect(created).toMatchObject({ id: ID, title: "Lantern workshop", owner: "me", weekday: 4, moduleId: null, revision: 0 });
    expect(entryMatchesDraft(created, draft)).toBe(true);
    const again = await createEntryOnce(service, ID, draft, pass);
    expect(again).toEqual(created);
    expect(await reserved()).toHaveLength(1);
  });

  it("refuses when the reserved slot was changed since, and leaves it as it is", async () => {
    await createEntryOnce(service, ID, draft, pass);
    const file = await onDisk();
    file.entries.find((entry: { id: string }) => entry.id === ID).start = "15:00";
    await writeFile(FILE(), JSON.stringify(file, null, 2) + "\n");
    await expect(createEntryOnce(service, ID, draft, pass)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(await reserved()).toMatchObject([{ start: "15:00" }]);
  });

  it("checks its module under the lock, and writes nothing when the guard refuses", async () => {
    await expect(createEntryOnce(service, ID, { ...draft, moduleId: "mod_01KBD2Z7Q3M8R4K7Y2C9X5V6E1" }, pass)).rejects.toMatchObject({ code: "VALIDATION" });
    const module = await createModule(service, { code: "LAN101", name: "Fictional lanterns", hue: "gold" });
    await expect(createEntryOnce(service, ID, draft, async () => { throw new NexusError("CONFLICT", "Changed."); })).rejects.toMatchObject({ code: "CONFLICT" });
    expect((await timetableView(service)).entries.some(entry => entry.id === ID)).toBe(false);
    const linked = await createEntryOnce(service, ID, { ...draft, moduleId: module.id }, pass);
    expect(linked.moduleId).toBe(module.id);
  });

  it("never rewrites a timetable file it cannot read", async () => {
    await writeFile(FILE(), "{ not json");
    await expect(createEntryOnce(service, ID, draft, pass)).rejects.toMatchObject({ code: "INVALID_DATA" });
    expect(await readFile(FILE(), "utf8")).toBe("{ not json");
  });
});
