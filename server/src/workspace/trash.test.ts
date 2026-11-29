import { link, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { expect, it } from "vitest";
import { WorkspaceService } from "./service";
import { ReviewEngine } from "../review/engine";
import { readTrashUnlocked, trashNote } from "./trash";

it("finishes an interrupted restore only when both names identify the same file", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexus-trash-"));
  const service = await WorkspaceService.open(root, { lock: { pid: process.pid, instanceId: "trash", port: null, startedAt: new Date().toISOString() } });
  try {
    const engine = await ReviewEngine.load(service, () => {}, () => {});
    const note = await service.createNote("Birch.md", "Fictional");
    const entry = await trashNote(service, engine, service.manifest.workspaceId, note.path, note.revision);
    const dir = join(root, ".nexus", "trash");
    const meta = join(dir, entry.id + ".json");
    await writeFile(meta, JSON.stringify({ ...entry, restoring: true }));
    await writeFile(join(root, note.path), "Independent");
    expect(await readTrashUnlocked(root)).toHaveLength(1);
    expect(await readFile(join(root, note.path), "utf8")).toBe("Independent");
    await rm(join(root, note.path));
    await writeFile(meta, JSON.stringify({ ...entry, restoring: true }));
    await link(join(dir, entry.id + ".md"), join(root, note.path));
    expect(await readTrashUnlocked(root)).toEqual([]);
    expect(await readFile(join(root, note.path), "utf8")).toBe("Fictional");
  } finally { await service.close(); await rm(root, { recursive: true, force: true }); }
});
