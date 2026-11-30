// Sandboxed preload: exposes only the native operations the UI needs (R-S3).
// Keys go to Electron main, which encrypts them; there is no way to read a key back.
import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("nexusWeb", {
  command: (action: string, workspace: string, arg?: unknown) => ipcRenderer.invoke("nexus:web-command", action, workspace, arg),
  subscribe: (callback: (state: unknown) => void) => {
    const handler = (_event: unknown, state: unknown) => callback(state);
    ipcRenderer.on("nexus:web-state", handler);
    return () => { ipcRenderer.removeListener("nexus:web-state", handler); };
  },
});

contextBridge.exposeInMainWorld("nexusNative", {
  appInfo: (): { version: string; platform: string } => ipcRenderer.sendSync("nexus:app-info"),
  pickWorkspaceFolder: (): Promise<string | null> => ipcRenderer.invoke("nexus:pick-workspace-folder"),
  keyStorage: (): Promise<"os-protected" | "session"> => ipcRenderer.invoke("nexus:key-storage"),
  setProviderKey: (profileId: string, key: string): Promise<"os-protected" | "session"> => ipcRenderer.invoke("nexus:set-provider-key", profileId, key),
  deleteProviderKey: (profileId: string): Promise<boolean> => ipcRenderer.invoke("nexus:delete-provider-key", profileId),
  /** B4: a click on a native reminder notification; the path is a /notifications/open link. */
  onNavigate: (listener: (path: string) => void): (() => void) => {
    const handler = (_event: unknown, path: unknown) => { if (typeof path === "string" && path.startsWith("/notifications/open?")) listener(path); };
    ipcRenderer.on("nexus:navigate", handler);
    return () => { ipcRenderer.removeListener("nexus:navigate", handler); };
  },
});
