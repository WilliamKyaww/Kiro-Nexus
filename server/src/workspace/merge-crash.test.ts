import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { apiSession, startService } from "../../../tests/e2e/support";

it("reopens an abruptly terminated writer and retries the same merge confirmation exactly once", async () => {
  const base = await mkdtemp(join(tmpdir(), "nexus-merge-crash-"));
  const ws = join(base, "ws"), profile = join(base, "profile");
  await mkdir(ws);
  await writeFile(join(ws, "Field.md"), "# Field\r\n\r\nMarker.");
  await writeFile(join(ws, "Guide.md"), "# Guide");
  await writeFile(join(ws, "Index.md"), "See [[Field]].");
  let service = await startService(profile, ws, [], { NEXUS_FAULT: "merge:after-file" });
  try {
    let api = await apiSession(service);
    const workspaceId = (await api("GET", "/workspace")).body.workspace.workspaceId;
    const preview = await api("POST", "/notes/merge/preview", { workspaceId, from: "Field.md", to: "Guide.md" });
    expect(preview.status).toBe(200);
    const body = { workspaceId, id: preview.body.id };
    await expect(api("POST", "/notes/merge/confirm", body)).rejects.toThrow();
    await expect.poll(() => service.child.exitCode).toBe(86);
    service = await startService(profile, ws);
    api = await apiSession(service);
    expect((await api("POST", "/notes/merge/confirm", body)).body).toEqual({ path: "Guide.md" });
    expect(await readFile(join(ws, "Guide.md"), "utf8")).toBe("# Guide\n\n# Field\r\n\r\nMarker.");
    expect(await readFile(join(ws, "Index.md"), "utf8")).toBe("See [[Guide]].");
    expect((await api("GET", "/trash")).body.entries.map((e: { path: string }) => e.path)).toEqual(["Field.md"]);
  } finally {
    if (service.child.exitCode === null) await service.stop();
    await rm(base, { recursive: true, force: true });
  }
});
