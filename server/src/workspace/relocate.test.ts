import { link, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { ConversationStore } from "../ask/conversations";
import { ReviewEngine } from "../review/engine";
import { WorkspaceService } from "./service";
import { relocateNote } from "./relocate";

it("refuses historical citations and recovers an interrupted two-name move on open", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexus-relocate-"));
  const options = { lock: { pid: process.pid, instanceId: "test", port: null, startedAt: new Date().toISOString() } };
  let service = await WorkspaceService.open(root, options);
  try {
    const engine = await ReviewEngine.load(service, () => {}, () => {});
    const note = await service.createNote("Brief.md", "# Project");
    const store = new ConversationStore(service);
    const c = await store.create("Planning");
    c.messages.push({
      id: "answer", role: "assistant", at: c.createdAt, status: "complete", runId: null, text: null, meta: null, error: null,
      answer: { facts: [], discrepancies: [], suggestions: [], unconfirmed: [], tracking: [], insufficientEvidence: false,
        insufficientReason: null, removedCitations: 0, demoted: 0, citations: { S1: { handle: "S1", label: "Project",
          target: { kind: "note", path: note.path, headingSlug: null, headingText: null } } } },
    });
    await store.save(c);
    await expect(relocateNote(service, engine, service.manifest.workspaceId, note.path, "Changed.md", note.revision)).rejects.toThrow("Planning");
    const file = join(root, ".nexus", "state", "relocating-note.json");
    await service.close();
    await mkdir(join(root, ".nexus", "state"), { recursive: true });
    await writeFile(file, JSON.stringify({ from: note.path, to: "Changed.md", revision: note.revision }));
    await link(join(root, note.path), join(root, "Changed.md"));
    service = await WorkspaceService.open(root, options);
    expect(await service.listNotes()).toEqual([note.path]);
    expect(await readFile(join(root, note.path), "utf8")).toBe("# Project");
  } finally {
    await service.close();
    await rm(root, { recursive: true, force: true });
  }
});
