import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { keepVersion, noteHistory } from "./history";
import { WorkspaceService } from "./service";

it("bounds manual history and retains the newest copy of distinct revisions", async () => {
  const root = await mkdtemp(join(tmpdir(), "nexus-history-"));
  const service = await WorkspaceService.open(root, { lock: { pid: process.pid, instanceId: "history", port: null, startedAt: new Date().toISOString() } });
  try {
    for (let i = 0; i < 32; i++) await keepVersion(service, "Cove.md", Buffer.from("Version " + i), "save");
    const result = await noteHistory(service, "Cove.md");
    expect(result.versions).toHaveLength(30);
    await keepVersion(service, "Cove.md", Buffer.from("Version 31"), "save");
    expect((await noteHistory(service, "Cove.md")).versions).toHaveLength(30);
    await expect(keepVersion(service, "Cove.md", Buffer.alloc(16 * 1024 * 1024 + 1), "save")).rejects.toThrow("16 MiB");
  } finally { await service.close(); await rm(root, { recursive: true, force: true }); }
});
