// R7-9 (Astra 6.2's R7 review) against the real service process, as the reviewer ran it: with the
// test clock, tick to 11:00, set the clock back to 08:00, create "Bring cables" with a 09:30
// reminder, and check that Scheduled lists only what is then delivered.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { client, openSession, startService, type RunningService } from "../../test/harness";
import { copySampleWorkspace } from "../workspace/service";

let base: string;
let ws: string;
const running: RunningService[] = [];
beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), "nexus-sched-r7-http-"));
  ws = await copySampleWorkspace(join(process.cwd(), "samples", "meeting-workspace"), join(base, "ws"));
});
afterEach(async () => {
  for (const s of running.splice(0)) if (s.child.exitCode === null) await s.stop();
  await rm(base, { recursive: true, force: true });
});
const setClock = async (s: RunningService, now: string) => (await fetch(`http://127.0.0.1:${s.port}/api/v1/control/clock`, {
  method: "POST", headers: { authorization: `Bearer ${s.controlSecret}`, "content-type": "application/json" }, body: JSON.stringify({ now }),
})).json() as Promise<{ delivered: Array<{ targetKey: string; scheduledAt: string }> }>;

describe("R7-9 in the real service", () => {
  it("delivers the listed 09:30 reminder once after the clock is set back from 11:00 to 08:00", async () => {
    const svc = await startService({ profile: join(base, "profile"), workspace: ws, env: { NEXUS_TEST_CLOCK: "2026-12-05T08:00:00.000Z" } });
    running.push(svc);
    const api = client(svc, await openSession(svc));
    expect((await setClock(svc, "2026-12-05T11:00:00.000Z")).delivered.map((d) => d.targetKey)).toEqual(["NEX-1"]);
    expect((await setClock(svc, "2026-12-05T08:00:00.000Z")).delivered).toEqual([]);
    const project = (await api.get("/projects")).body.projects[0];
    const cables = (await api.post("/issues", { projectId: project.id, title: "Bring cables", due: { dateTime: "2026-12-05T10:30:00.000Z", timeZone: "Europe/London" } })).body;
    const scheduled = (await api.get("/reminders/upcoming?days=7")).body.upcoming as Array<{ targetKey: string; at: string }>;
    expect(scheduled.map((u) => [u.targetKey, u.at])).toEqual([[cables.key, "2026-12-05T09:30:00.000Z"]]);
    expect((await setClock(svc, "2026-12-05T09:31:00.000Z")).delivered).toEqual([expect.objectContaining({ targetKey: cables.key, scheduledAt: "2026-12-05T09:30:00.000Z" })]);
    expect((await setClock(svc, "2026-12-05T11:01:00.000Z")).delivered).toEqual([]);
    const view = (await api.get("/notifications")).body;
    expect(view.deliveries.map((d: { targetKey: string; status: string }) => [d.targetKey, d.status]).sort()).toEqual([["NEX-1", "delivered"], [cables.key, "delivered"]]);
    expect((await api.get("/reminders/upcoming?days=7")).body.upcoming).toEqual([]);
  });
});
