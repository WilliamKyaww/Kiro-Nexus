// Sandboxed preload: exposes only the native operations the UI needs (R-S3).
// Provider keys go to the service's key vault over HTTP (DEC-045), not through this bridge.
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
  /** The workspace popover's Show the workspace folder (DEC-130): opens a folder, never a file. */
  showFolder: (path: string): Promise<boolean> => ipcRenderer.invoke("nexus:show-folder", path),
  /** B4: a click on a native reminder notification; the path is a /notifications/open link. */
  onNavigate: (listener: (path: string) => void): (() => void) => {
    const handler = (_event: unknown, path: unknown) => { if (typeof path === "string" && path.startsWith("/notifications/open?")) listener(path); };
    ipcRenderer.on("nexus:navigate", handler);
    return () => { ipcRenderer.removeListener("nexus:navigate", handler); };
  },
});
