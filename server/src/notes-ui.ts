import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import type { FastifyInstance } from "fastify";
import type { RouteContext } from "./app";
import { withProfileLock } from "./appearance";
import { isNodeError, NexusError } from "./errors";
import { atomicWrite } from "./workspace/atomic";

const WorkspaceId = z.string().regex(/^wsp_[0-9A-HJKMNP-TV-Z]{26}$/);
const BookmarkPath = z.string().min(1).max(1024);
// `live` is kept for older builds; `livePreview` records an explicit choice (nexus-refresh: the
// default became on, and older files wrote `live: false` without anyone choosing it).
const Preference = z.object({ live: z.boolean(), livePreview: z.boolean().optional(), bookmarks: z.record(WorkspaceId, z.array(BookmarkPath)), autosave: z.boolean().optional() });
const Patch = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("editor"), live: z.boolean(), workspaceId: WorkspaceId }),
  z.object({ kind: z.literal("autosave"), autosave: z.boolean(), workspaceId: WorkspaceId }),
  z.object({ kind: z.literal("bookmark"), path: BookmarkPath, checked: z.boolean(), workspaceId: WorkspaceId }),
]);

/** Autosave is on unless the profile turned it off (DEC-048); the browser tests start with it off. */
const autosaveDefault = () => process.env.NEXUS_AUTOSAVE_DEFAULT !== "off";
/** Live preview is on unless the profile turned it off; the browser tests start with it off. */
const liveDefault = () => process.env.NEXUS_LIVE_DEFAULT !== "off";
/** A note opens in Edit (Will, 4 December 2026, DEC-132); the browser tests start in Preview. */
const opensIn = (): "edit" | "preview" => process.env.NEXUS_NOTE_OPENS_IN === "preview" ? "preview" : "edit";
/** A workspace's folders start folded on its first visit (DEC-132); the browser tests start them open. */
const foldersStart = (): "open" | "closed" => process.env.NEXUS_FOLDERS_START === "open" ? "open" : "closed";

export function notesUiRoutes(app: FastifyInstance, { state, parse }: RouteContext) {
  const file = join(state.profileDir, "notes-ui.json");
  const read = async () => {
    try { return Preference.parse(JSON.parse(await readFile(file, "utf8"))); }
    catch (error) {
      if (isNodeError(error) && error.code === "ENOENT") return Preference.parse({ live: false, bookmarks: {} });
      throw new NexusError("WRITE_FAILED", "The Notes preferences file could not be read.");
    }
  };
  app.get("/api/v1/notes/ui", async () => {
    const { workspaceId } = state.requireService().manifest;
    const prefs = await read();
    return { live: prefs.livePreview ?? liveDefault(), bookmarks: prefs.bookmarks[workspaceId] ?? [], autosave: prefs.autosave ?? autosaveDefault(), opensIn: opensIn(), foldersStart: foldersStart() };
  });
  app.patch("/api/v1/notes/ui", async request => {
    const patch = parse(Patch, request.body);
    return withProfileLock(state.profileDir, async () => {
      if (state.requireService().manifest.workspaceId !== patch.workspaceId) {
        throw new NexusError("CONFLICT", "The workspace changed. Try again in the current workspace.");
      }
      const prefs = await read();
      const bookmarks = new Set(prefs.bookmarks[patch.workspaceId]);
      if (patch.kind === "editor") { prefs.live = patch.live; prefs.livePreview = patch.live; }
      else if (patch.kind === "autosave") prefs.autosave = patch.autosave;
      else if (patch.checked) bookmarks.add(patch.path);
      else bookmarks.delete(patch.path);
      if (bookmarks.size) prefs.bookmarks[patch.workspaceId] = [...bookmarks];
      else delete prefs.bookmarks[patch.workspaceId];
      await atomicWrite(file, JSON.stringify(prefs));
      return { live: prefs.livePreview ?? liveDefault(), bookmarks: [...bookmarks], autosave: prefs.autosave ?? autosaveDefault(), opensIn: opensIn(), foldersStart: foldersStart() };
    }, { notesUi: true });
  });
}
