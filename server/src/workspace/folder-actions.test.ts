// A folder's Rename, Move folder to and Delete from the notes tree (Will, 4 December 2026,
// DEC-140): a folder moves with every note in it when nothing points at them, links that still
// lead to the same note do not stop it, and Delete sends each note to Recently deleted, from
// where a restore brings the folder back. Every note is fictional.
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FSWatcher } from "chokidar";
import { ConversationStore } from "../ask/conversations";
import { startWatcher } from "../notes/watcher";
import { ReviewEngine } from "../review/engine";
import { WorkspaceService, type ChangeEvent } from "./service";
import { relocateFolder, relocateNote } from "./relocate";
import { readTrashUnlocked, restoreNote, trashFolder } from "./trash";

let root: string;
let service: WorkspaceService;
let engine: ReviewEngine;
let watcher: FSWatcher | null = null;
const options = { lock: { pid: process.pid, instanceId: "test", port: null, startedAt: new Date().toISOString() } };
const id = () => service.manifest.workspaceId;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "nexus-folder-actions-"));
  service = await WorkspaceService.open(root, options);
  engine = await ReviewEngine.load(service, () => {}, () => {});
  await service.createFolder(id(), "", "Plans");
  await service.createFolder(id(), "Plans", "Drafts");
  await service.createNote("Plans/Lantern brief.md", "# Lantern brief\n\nSee [[Lantern budget]].");
  await service.createNote("Plans/Drafts/Lantern budget.md", "# Lantern budget");
  await service.createNote("Harbour.md", "# Harbour\n\nThe plan is [[Lantern brief]].");
});
afterEach(async () => {
  await watcher?.close();
  watcher = null;
  await service.close();
  await rm(root, { recursive: true, force: true });
});

describe("Rename and Move folder to", () => {
  it("renames a folder with every note in it, as links by name still lead to the same notes", async () => {
    expect(await relocateFolder(service, engine, id(), "Plans", "Lantern plans")).toEqual({ path: "Lantern plans" });
    const tree = await service.listNoteTree();
    expect(tree.notes).toEqual(["Harbour.md", "Lantern plans/Drafts/Lantern budget.md", "Lantern plans/Lantern brief.md"]);
    expect(tree.folders).toEqual(["Lantern plans", "Lantern plans/Drafts"]);
  });

  it("moves a folder into another, but never into itself or onto a name in use", async () => {
    await service.createFolder(id(), "", "Archive");
    await expect(relocateFolder(service, engine, id(), "Plans", "Plans/Drafts/Plans")).rejects.toThrow("cannot move into itself");
    await expect(relocateFolder(service, engine, id(), "Plans", "Archive")).rejects.toThrow("already has that name");
    expect(await relocateFolder(service, engine, id(), "Plans", "Archive/Plans")).toEqual({ path: "Archive/Plans" });
    expect((await service.listNoteTree()).notes).toContain("Archive/Plans/Drafts/Lantern budget.md");
    // And back again.
    await relocateFolder(service, engine, id(), "Archive/Plans", "Plans");
    expect((await service.listNoteTree()).notes).toContain("Plans/Lantern brief.md");
  });

  it("moves nothing when a link would lead elsewhere or a conversation cites a note in it", async () => {
    await writeFile(join(root, "Harbour.md"), "# Harbour\n\nThe plan is [[Plans/Lantern brief]].");
    await expect(relocateFolder(service, engine, id(), "Plans", "Ideas")).rejects.toThrow("would change");
    await writeFile(join(root, "Harbour.md"), "# Harbour");
    const store = new ConversationStore(service);
    const chat = await store.create("Fictional planning");
    chat.messages.push({
      id: "answer", role: "assistant", at: chat.createdAt, status: "complete", runId: null, text: null, meta: null, error: null,
      answer: { facts: [], discrepancies: [], suggestions: [], unconfirmed: [], tracking: [], insufficientEvidence: false,
        insufficientReason: null, removedCitations: 0, demoted: 0, citations: { S1: { handle: "S1", label: "Budget",
          target: { kind: "note", path: "Plans/Drafts/Lantern budget.md", headingSlug: null, headingText: null } } } },
    });
    await store.save(chat);
    await expect(relocateFolder(service, engine, id(), "Plans", "Ideas")).rejects.toThrow("Fictional planning");
    expect((await service.listNoteTree()).folders).toEqual(["Plans", "Plans/Drafts"]);
  });

  it("lets a linked note move, now that the check follows the note (it refused before)", async () => {
    const note = await service.readNoteRaw("Plans/Lantern brief.md");
    expect(await relocateNote(service, engine, id(), "Plans/Lantern brief.md", "Lantern brief.md", note!.revision)).toEqual({ path: "Lantern brief.md" });
  });
});

describe("Delete", () => {
  it("sends each note to Recently deleted and removes the folders; restoring brings them back", async () => {
    const { entries } = await trashFolder(service, engine, id(), "Plans");
    expect(entries.map(entry => entry.path).sort()).toEqual(["Plans/Drafts/Lantern budget.md", "Plans/Lantern brief.md"]);
    const tree = await service.listNoteTree();
    expect(tree.notes).toEqual(["Harbour.md"]);
    expect(tree.folders).toEqual([]);
    expect((await readTrashUnlocked(root)).map(entry => entry.id).sort()).toEqual(entries.map(entry => entry.id).sort());
    for (const entry of entries) await restoreNote(service, id(), entry.id);
    expect((await service.listNoteTree()).notes).toEqual(["Harbour.md", "Plans/Drafts/Lantern budget.md", "Plans/Lantern brief.md"]);
  });

  it("refuses a folder holding something that is not a note, and moves nothing", async () => {
    await writeFile(join(root, "Plans", "Drafts", "Lantern photo.png"), "fictional bytes");
    await expect(trashFolder(service, engine, id(), "Plans")).rejects.toThrow("Lantern photo.png");
    expect((await service.listNoteTree()).notes).toContain("Plans/Lantern brief.md");
    expect(await readTrashUnlocked(root)).toEqual([]);
  });

  it("refuses when a note outside would have its link lead to another note", async () => {
    await service.createFolder(id(), "", "Other");
    await service.createNote("Other/Lantern budget.md", "# Another lantern budget");
    // [[Lantern budget]] in Plans/Lantern brief.md leads to the nearer Plans/Drafts one; with
    // Drafts gone it would lead to Other's.
    await expect(trashFolder(service, engine, id(), "Plans/Drafts")).rejects.toThrow("would point elsewhere");
    expect(await readTrashUnlocked(root)).toEqual([]);
  });
});

describe("With the workspace watched", () => {
  // Windows refuses to rename a folder while a watch handle is open inside it, which chokidar
  // holds on every folder: the folder's watch is let go for the move and taken up again.
  it("moves, deletes and restores a watched folder, and keeps watching it in each place", async () => {
    watcher = await startWatcher(service, () => undefined);
    const outside: string[] = [];
    service.events.on("change", (event: ChangeEvent) => { if (event.source === "external" && event.revision) outside.push(event.path); });
    const editedOutside = async (path: string) => {
      await writeFile(join(root, ...path.split("/")), "# Edited in another program\n\nFictional.\n");
      for (const until = Date.now() + 3000; !outside.includes(path); await new Promise(r => setTimeout(r, 25))) {
        if (Date.now() > until) throw new Error(`${path} was not reported`);
      }
    };
    expect(await relocateFolder(service, engine, id(), "Plans", "Ideas")).toEqual({ path: "Ideas" });
    await editedOutside("Ideas/Drafts/Lantern budget.md");
    expect(await relocateFolder(service, engine, id(), "Ideas", "Plans")).toEqual({ path: "Plans" });
    await editedOutside("Plans/Drafts/Lantern budget.md");
    const { entries } = await trashFolder(service, engine, id(), "Plans");
    expect((await service.listNoteTree()).folders).toEqual([]);
    for (const entry of entries) await restoreNote(service, id(), entry.id);
    await editedOutside("Plans/Lantern brief.md");
  });
});
