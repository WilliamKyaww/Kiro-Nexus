// .nexus/calendar.json edited outside Nexus is reported as a change (wireframe features,
// Requirement 4), so the calendar, the Scheduled list and the scheduler follow it. Nexus's own
// writes are reported once, by the service, not again by the watcher.
import { mkdtemp, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FSWatcher } from "chokidar";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { startWatcher } from "../notes/watcher";
import { WorkspaceService, copySampleWorkspace, type ChangeEvent } from "../workspace/service";
import { createEvent } from "./store";

let base: string;
let ws: string;
let service: WorkspaceService;
let watcher: FSWatcher | null = null;
let n = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function waitFor<T>(fn: () => T | undefined, ms = 3000): Promise<T> {
  const until = Date.now() + ms;
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() > until) throw new Error("timed out");
    await sleep(50);
  }
}

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), "nexus-cal-watch-"));
  ws = await copySampleWorkspace(join(process.cwd(), "samples", "meeting-workspace"), join(base, "ws"));
  service = await WorkspaceService.open(ws, { lock: { pid: process.pid, instanceId: `calw-${++n}`, port: null, startedAt: new Date().toISOString() } });
});
afterEach(async () => { await watcher?.close(); watcher = null; await service.close(); await rm(base, { recursive: true, force: true }); });

describe("the calendar file and the watcher", () => {
  it("reports an outside edit and a deletion, and does not report Nexus's own write again", async () => {
    const seen: ChangeEvent[] = [];
    service.events.on("change", (e: ChangeEvent) => { if (e.path === ".nexus/calendar.json") seen.push(e); });
    watcher = await startWatcher(service, () => undefined);
    await createEvent(service, { title: "Demo rehearsal", start: { date: "2026-12-02" } });
    await sleep(800);
    expect(seen.map((e) => e.source)).toEqual(["nexus"]);

    const file = join(ws, ".nexus", "calendar.json");
    await writeFile(file, JSON.stringify({ schemaVersion: 1, events: [] }, null, 2) + "\n");
    const outside = await waitFor(() => seen.find((e) => e.source === "external"));
    expect(outside).toMatchObject({ type: "file.changed", path: ".nexus/calendar.json", revision: expect.stringMatching(/^sha256:/) });

    await unlink(file);
    await waitFor(() => seen.find((e) => e.source === "external" && e.revision === null));
  });
});
