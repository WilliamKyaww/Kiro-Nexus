import { mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { WorkspaceService } from "./service";

vi.mock("node:fs/promises", { spy: true });

it("reports a read-only filesystem and refuses stale workspaces and hidden destinations", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexus-folders-"));
  const service = await WorkspaceService.open(root, {
    lock: { pid: process.pid, instanceId: "folders", port: null, startedAt: new Date().toISOString() },
  });
  try {
    const id = service.manifest.workspaceId;
    await expect(service.createFolder("former-workspace", "", "Archive")).rejects.toMatchObject({ code: "CONFLICT" });
    for (const name of ["../outside", "node_modules", ".nexus", "CON"]) {
      await expect(service.createFolder(id, "", name)).rejects.toMatchObject({ code: "BAD_PATH" });
    }
    vi.mocked(mkdir).mockRejectedValueOnce(Object.assign(new Error("Read-only filesystem"), { code: "EROFS" }));
    await expect(service.createFolder(id, "", "Archive")).rejects.toMatchObject({ code: "WRITE_FAILED" });
    expect(await readdir(root)).toEqual([".nexus"]);
  } finally {
    await service.close();
    await rm(root, { recursive: true, force: true });
  }
});
