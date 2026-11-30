// Exposed by apps/desktop/src/preload.ts in Electron only.
interface NexusNative {
  appInfo(): { version: string; platform: string };
  pickWorkspaceFolder(): Promise<string | null>;
  keyStorage(): Promise<"os-protected" | "session">;
  setProviderKey(profileId: string, key: string): Promise<"os-protected" | "session">;
  deleteProviderKey(profileId: string): Promise<boolean>;
  /** B4: called with a reminder path when a native notification is clicked. Returns an unsubscribe function. */
  onNavigate?(listener: (path: string) => void): () => void;
}

interface Window {
  nexusNative?: NexusNative;
  nexusWeb?: {
    command(action: string, workspace: string, arg?: unknown): Promise<void>;
    subscribe(callback: (state: { scope: string; active: string; tabs: WebPanePage[] }) => void): () => void;
  };
}
interface WebPanePage { id: string; url: string; title: string; loading: boolean; notice: string; back: boolean; forward: boolean }
