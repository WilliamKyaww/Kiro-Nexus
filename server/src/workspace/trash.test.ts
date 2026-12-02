import { link, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { expect, it } from "vitest";
import { WorkspaceService } from "./service";
import { ReviewEngine } from "../review/engine";
import { purgeNote, readTrashUnlocked, restoreNote, trashNote } from "./trash";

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

it("archives a note until it is restored, forgets a deleted one after 30 days, and deletes one for good on request", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexus-bins-"));
  const service = await WorkspaceService.open(root, { lock: { pid: process.pid, instanceId: "bins", port: null, startedAt: new Date().toISOString() } });
  try {
    const engine = await ReviewEngine.load(service, () => {}, () => {});
    const ws = service.manifest.workspaceId;
    // Archive: out of the tree, kept, restored to where it was.
    const elm = await service.createNote("Elm.md", "Fictional elm");
    const archived = await trashNote(service, engine, ws, elm.path, elm.revision, "archive");
    expect(archived.id).toMatch(/^arch_/);
    expect((await service.listNoteTree(true)).notes).not.toContain("Elm.md");
    expect(await readTrashUnlocked(root)).toEqual([]);
    expect((await readTrashUnlocked(root, "archive", Date.now() + 400 * 86_400_000)).map((e) => e.path)).toEqual(["Elm.md"]);
    expect(await restoreNote(service, ws, archived.id, "archive")).toEqual({ path: "Elm.md" });
    expect(await readFile(join(root, "Elm.md"), "utf8")).toBe("Fictional elm");

    // Recently deleted: still there on day 29, gone after day 30.
    const oak = await service.createNote("Oak.md", "Fictional oak");
    await trashNote(service, engine, ws, oak.path, oak.revision);
    expect(await readTrashUnlocked(root, "trash", Date.now() + 29 * 86_400_000)).toHaveLength(1);
    expect(await readTrashUnlocked(root, "trash", Date.now() + 31 * 86_400_000)).toEqual([]);

    // Delete for good.
    const ash = await service.createNote("Ash.md", "Fictional ash");
    const gone = await trashNote(service, engine, ws, ash.path, ash.revision);
    expect(await purgeNote(service, ws, gone.id)).toEqual({ path: "Ash.md" });
    expect(await readTrashUnlocked(root)).toEqual([]);
  } finally { await service.close(); await rm(root, { recursive: true, force: true }); }
});
