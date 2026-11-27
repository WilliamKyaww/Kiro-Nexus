// R7 repairs, stream C: `PATCH /api/v1/events/:id` with field bases, against the real service
// process (R7-7). Disposable copies of the fictional sample; the file is edited as a text
// editor would, leaving the revision as it was.
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { client, openSession, startService, type RunningService } from "../../test/harness";
import { copySampleWorkspace } from "../workspace/service";

let base: string;
let ws: string;
const running: RunningService[] = [];
beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), "nexus-cal-r7-http-"));
  ws = await copySampleWorkspace(join(process.cwd(), "samples", "meeting-workspace"), join(base, "ws"));
});
afterEach(async () => {
  for (const s of running.splice(0)) if (s.child.exitCode === null) await s.stop();
  await rm(base, { recursive: true, force: true });
});
const CABLES = "evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E7";
const FILE = () => join(ws, ".nexus", "calendar.json");
const handWrite = (events: unknown[]) => writeFile(FILE(), JSON.stringify({ schemaVersion: 1, events }, null, 2) + "\n");
const until = async (check: () => Promise<boolean>) => { for (let i = 0; i < 50 && !(await check()); i++) await new Promise((r) => setTimeout(r, 100)); };

describe("R7-7 over HTTP", () => {
  it("applies only the named fields, and refuses one whose stored value is no longer its base, at the same revision", async () => {
    await handWrite([{ id: CABLES, title: "Bring cables", start: { date: "2026-12-07" }, revision: 1 }]);
    const svc = await startService({ profile: join(base, "profile"), workspace: ws });
    running.push(svc);
    const api = client(svc, await openSession(svc));

    // The reviewer's case: the reminder is turned off outside Nexus; the title is then saved.
    await handWrite([{ id: CABLES, title: "Bring cables", start: { date: "2026-12-07" }, reminder: false, revision: 1 }]);
    await until(async () => (await api.get(`/events/${CABLES}`)).body.reminder === false);
    const saved = await api.patch(`/events/${CABLES}`, { baseRevision: 1, patch: { title: "Bring the cables" }, baseValues: { title: "Bring cables" } });
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({ title: "Bring the cables", reminder: false, revision: 2 });

    // The title is changed outside Nexus at revision 2; a form that opened before is refused.
    const row = JSON.parse(await readFile(FILE(), "utf8")).events[0];
    await handWrite([{ ...row, title: "Bring the long cables" }]);
    await until(async () => (await api.get(`/events/${CABLES}`)).body.title === "Bring the long cables");
    const before = await readFile(FILE(), "utf8");
    const stale = await api.patch(`/events/${CABLES}`, { baseRevision: 2, patch: { title: "Pack the cables" }, baseValues: { title: "Bring the cables" } });
    expect(stale.status).toBe(409);
    expect(stale.body.error).toMatchObject({ code: "REVISION_MISMATCH", details: { current: { id: CABLES, title: "Bring the long cables", revision: 2 }, conflictingFields: ["title"] } });
    expect(await readFile(FILE(), "utf8")).toBe(before);

    // Bases are checked like the patch: an unknown field is refused.
    expect((await api.patch(`/events/${CABLES}`, { baseRevision: 2, patch: { title: "x" }, baseValues: { colour: "red" } })).status).toBe(400);
  });
});
