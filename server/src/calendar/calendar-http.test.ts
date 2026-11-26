// Calendar events and the Scheduled list over HTTP, against the real service process with the
// test clock (wireframe features, Requirements 4 and 7). Disposable copies of the fictional sample.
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
  base = await mkdtemp(join(tmpdir(), "nexus-cal-http-"));
  ws = await copySampleWorkspace(join(process.cwd(), "samples", "meeting-workspace"), join(base, "ws"));
});
afterEach(async () => {
  for (const s of running.splice(0)) if (s.child.exitCode === null) await s.stop();
  await rm(base, { recursive: true, force: true });
});
const start = async (env: Record<string, string> = {}) => {
  const svc = await startService({ profile: join(base, "profile"), workspace: ws, env });
  running.push(svc);
  return { svc, api: client(svc, await openSession(svc)) };
};
const setClock = async (s: RunningService, now: string) => (await (await fetch(`http://127.0.0.1:${s.port}/api/v1/control/clock`, {
  method: "POST", headers: { authorization: `Bearer ${s.controlSecret}`, "content-type": "application/json" }, body: JSON.stringify({ now }),
})).json()).delivered as Array<{ kind: string; targetId: string; scheduledAt: string }>;
const london = (iso: string) => ({ dateTime: iso, timeZone: "Europe/London" });

describe("calendar routes", () => {
  it("create, read, edit and delete with revisions; a new or moved event reminds without a restart", async () => {
    const { svc, api } = await start({ NEXUS_TEST_CLOCK: "2026-12-02T12:00:00.000Z" });
    expect((await fetch(`http://127.0.0.1:${svc.port}/api/v1/calendar/events`)).status).toBe(401);
    expect((await api.get("/calendar/events")).body).toEqual({ events: [], problems: [], writable: true });

    const created = await api.post("/events", { title: "Demo rehearsal", start: london("2026-12-02T15:00:00.000Z"), end: london("2026-12-02T16:00:00.000Z"), notePath: "meetings/2026-11-24 kickoff.md" });
    expect(created.status).toBe(201);
    const id = created.body.id as string;
    expect(created.body).toMatchObject({ title: "Demo rehearsal", revision: 1, reminder: true, notePath: "meetings/2026-11-24 kickoff.md" });
    expect(JSON.parse(await readFile(join(ws, ".nexus", "calendar.json"), "utf8")).events).toEqual([expect.objectContaining({ id, revision: 1 })]);
    expect((await api.get(`/events/${id}`)).body).toEqual(created.body);
    expect((await api.get("/calendar/events?from=2026-12-01&to=2026-12-31")).body.events.map((e: { id: string }) => e.id)).toEqual([id]);
    expect((await api.get("/calendar/events?from=2027-01-01&to=2027-01-31")).body.events).toEqual([]);

    // Scheduled: the event 60 minutes before, then NEX-1 at 09:00 on 5 December.
    const up = (await api.get("/reminders/upcoming?days=7")).body.upcoming;
    expect(up.map((u: { kind: string; at: string }) => [u.kind, u.at])).toEqual([["event", "2026-12-02T14:00:00.000Z"], ["issue", "2026-12-05T09:00:00.000Z"]]);
    expect(up[0]).toMatchObject({ targetId: id, targetKey: "2026-12", title: "Demo rehearsal", pendingChange: false, due: london("2026-12-02T15:00:00.000Z") });

    // Delivered from the API-created event, without a restart.
    expect(await setClock(svc, "2026-12-02T14:00:30.000Z")).toEqual([expect.objectContaining({ kind: "event", targetId: id, scheduledAt: "2026-12-02T14:00:00.000Z" })]);
    expect((await api.get("/reminders/upcoming")).body.upcoming.map((u: { kind: string }) => u.kind)).toEqual(["issue"]);

    // Moved to 17:00: a new occurrence, delivered once at its own time.
    const moved = await api.patch(`/events/${id}`, { baseRevision: 1, patch: { start: london("2026-12-02T17:00:00.000Z"), end: london("2026-12-02T18:00:00.000Z") } });
    expect(moved.body).toMatchObject({ revision: 2 });
    const stale = await api.patch(`/events/${id}`, { baseRevision: 1, patch: { title: "From an old tab" } });
    expect(stale.status).toBe(409);
    expect(stale.body.error).toMatchObject({ code: "REVISION_MISMATCH", details: { current: { id, revision: 2, title: "Demo rehearsal" } } });
    expect(await setClock(svc, "2026-12-02T15:59:00.000Z")).toEqual([]);
    expect(await setClock(svc, "2026-12-02T16:00:30.000Z")).toEqual([expect.objectContaining({ kind: "event", scheduledAt: "2026-12-02T16:00:00.000Z" })]);
    expect(await setClock(svc, "2026-12-02T16:10:00.000Z")).toEqual([]);

    // Requests are checked.
    expect((await api.post("/events", { title: " ", start: { date: "2026-12-02" } })).status).toBe(400);
    expect((await api.post("/events", { title: "x", start: { date: "2026-12-05" }, end: { date: "2026-12-04" } })).status).toBe(400);
    expect((await api.post("/events", { title: "x", start: { date: "2026-02-30" } })).status).toBe(400);
    expect((await api.post("/events", { title: "x", start: { dateTime: "2026-12-05T10:00:00.000Z", timeZone: "Mars/Olympus" } })).status).toBe(400);
    expect((await api.post("/events", { title: "x", start: { date: "2026-12-05" }, colour: "red" })).status).toBe(400);
    expect((await api.post("/events", { title: "x", start: { date: "2026-12-05" }, notePath: "missing.md" })).body.error).toMatchObject({ code: "VALIDATION" });
    expect((await api.get("/reminders/upcoming?days=0")).status).toBe(400);
    expect((await api.get("/reminders/upcoming?days=32")).status).toBe(400);
    expect((await api.get("/events/evt_nope")).status).toBe(404);

    // Delete: stale refused, current accepted.
    expect((await api.del(`/events/${id}?baseRevision=1`)).status).toBe(409);
    expect((await api.del(`/events/${id}?baseRevision=2`)).body).toEqual({ ok: true });
    expect((await api.get(`/events/${id}`)).status).toBe(404);
    expect((await api.del(`/events/${id}?baseRevision=2`)).status).toBe(404);
  });

  it("shows the rows it can read and refuses every write while a row is invalid, leaving the file as it is", async () => {
    const text = JSON.stringify({ schemaVersion: 1, events: [
      { id: "evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E1", title: "Hack day", start: { date: "2026-12-03" } },
      { id: "evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E2", title: "Nowhere", start: { dateTime: "2026-12-03T10:00:00.000Z", timeZone: "Mars/Olympus" } },
    ] }, null, 2);
    await writeFile(join(ws, ".nexus", "calendar.json"), text);
    const { api } = await start();
    const view = (await api.get("/calendar/events")).body;
    expect(view).toMatchObject({ writable: false, events: [{ title: "Hack day", revision: 0 }], problems: [{ record: "evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E2" }] });
    const refused = await api.post("/events", { title: "New", start: { date: "2026-12-05" } });
    expect(refused.status).toBe(500);
    expect(refused.body.error).toMatchObject({ code: "INVALID_DATA", details: { file: ".nexus/calendar.json", problems: view.problems } });
    expect((await api.patch("/events/evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E1", { baseRevision: 0, patch: { title: "x" } })).body.error.code).toBe("INVALID_DATA");
    expect((await api.del("/events/evt_01KAR5Y3S2M8Q4K7Y2C9X5V6E1?baseRevision=0")).body.error.code).toBe("INVALID_DATA");
    expect(await readFile(join(ws, ".nexus", "calendar.json"), "utf8")).toBe(text);
  });
});
