// service.json belongs to the first Nexus on a profile while it answers (2 December): a second one
// (the desktop app beside a browser one) neither takes it over nor removes it, so the launcher and
// Stop Nexus.bat can always find and stop the first.
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { startService, type RunningService } from "../test/harness";

let base = "";
const running: RunningService[] = [];
afterEach(async () => {
  for (const s of running.splice(0)) if (s.child.exitCode === null) await s.stop();
  if (base) await rm(base, { recursive: true, force: true });
});

it("keeps the first service's record while it answers, and the second never removes it", async () => {
  base = await mkdtemp(join(tmpdir(), "nexus-record-"));
  const profile = join(base, "profile");
  const record = async () => JSON.parse(await readFile(join(profile, "service.json"), "utf8")) as { pid: number };
  const first = await startService({ profile });
  running.push(first);
  expect((await record()).pid).toBe(first.pid);

  const second = await startService({ profile });
  running.push(second);
  expect((await record()).pid).toBe(first.pid);
  await second.stop();
  expect((await record()).pid).toBe(first.pid);

  await first.stop();
  expect(existsSync(join(profile, "service.json"))).toBe(false);

  // With no other Nexus answering, a new one takes the record.
  const third = await startService({ profile });
  running.push(third);
  expect((await record()).pid).toBe(third.pid);
});
