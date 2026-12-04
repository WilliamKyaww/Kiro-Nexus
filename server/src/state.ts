// Process-wide state: the open workspace and the event bus.
import { EventEmitter } from "node:events";
import { resolve } from "node:path";
import { NexusError } from "./errors";
import { addRecent, readRecent, removeRecent, restoreRecent, type RecentEntry } from "./profile";
import { WorkspaceService, type ChangeEvent } from "./workspace/service";

export type Logger = (line: string) => void;

export interface ServerEvent { type: string; [key: string]: unknown }

export class AppState {
  service: WorkspaceService | null = null;
  openError: { code: string; message: string } | null = null;
  readonly bus = new EventEmitter();
  /** Hooks run after a workspace opens (B5 review recovery, B2 watcher). */
  readonly onOpen: Array<(service: WorkspaceService) => Promise<void>> = [];
  readonly onClose: Array<(service: WorkspaceService) => Promise<void>> = [];

  private readonly redactors: Array<(line: string) => string> = [];
  /** Every log line passes through the redactors (provider keys, PRD-076) before it is written. */
  readonly log: Logger;

  constructor(
    readonly profileDir: string,
    readonly instanceId: string,
    public port: number | null,
    rawLog: Logger,
  ) {
    this.bus.setMaxListeners(100);
    this.log = (line) => rawLog(this.redactors.reduce((text, redact) => redact(text), line));
  }

  addLogRedactor(redact: (line: string) => string): void {
    this.redactors.push(redact);
  }

  publish(event: ServerEvent): void {
    this.bus.emit("event", event);
  }

  requireService(): WorkspaceService {
    if (!this.service) throw new NexusError("NO_WORKSPACE", "No workspace is open.");
    return this.service;
  }

  async open(path: string): Promise<WorkspaceService> {
    const root = resolve(path);
    if (this.service?.root === root) return this.service;
    await this.closeWorkspace();
    try {
      const service = await WorkspaceService.open(root, {
        lock: { pid: process.pid, instanceId: this.instanceId, port: this.port, startedAt: new Date().toISOString() },
        onLockTakeover: (prev) => this.log(`lock: took over stale lock from pid ${prev.pid}`),
      });
      service.events.on("change", (e: ChangeEvent) => this.publish({ ...e }));
      service.events.on("folders.changed", () => this.publish({ type: "folders.changed" }));
      try {
        for (const hook of this.onOpen) await hook(service);
      } catch (e) {
        // A failed start-up step (for example review recovery) must not leave the lock held.
        for (const hook of this.onClose) await hook(service).catch(() => undefined);
        await service.close();
        throw e;
      }
      this.service = service;
      this.openError = null;
      await addRecent(this.profileDir, root);
      this.log(`workspace: opened`);
      this.publish({ type: "workspace.changed" });
      return service;
    } catch (e) {
      this.openError = e instanceof NexusError ? { code: e.code, message: e.message } : { code: "INTERNAL", message: "Could not open the workspace." };
      throw e;
    }
  }

  async closeWorkspace(): Promise<void> {
    const service = this.service;
    if (!service) return;
    this.service = null;
    for (const hook of this.onClose) await hook(service).catch(() => undefined);
    await service.close();
  }

  async recent() {
    return readRecent(this.profileDir);
  }

  /** Takes a workspace off the recent list, never the open one; its folder stays (DEC-122). */
  async forget(path: string) {
    if (this.service && this.service.root === resolve(path)) throw new NexusError("CONFLICT", "This workspace is open. Open another one before you remove it from the list.");
    return removeRecent(this.profileDir, path);
  }

  /** Undo for forget (DEC-131): the entry goes back as it was. */
  async remember(entry: RecentEntry) {
    return restoreRecent(this.profileDir, entry);
  }
}
