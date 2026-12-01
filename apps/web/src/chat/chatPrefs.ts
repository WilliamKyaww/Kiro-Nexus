// The chat's choices (nexus-refresh): mode, model and which side panels are open. Preferences
// only, kept in this browser's local storage; never a key.
import { useSyncExternalStore } from "react";
import type { AskMode, RouteChoice } from "../ask/ask";

export interface ChatPrefs { mode: AskMode; route: RouteChoice | null; left: boolean; right: boolean }
const KEY = "nexus.chat.prefs";
const defaults: ChatPrefs = { mode: "ask", route: null, left: true, right: true };

function load(): ChatPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<ChatPrefs> | null;
    if (!raw || typeof raw !== "object") return defaults;
    const mode = raw.mode === "chat" || raw.mode === "ask" ? raw.mode : "ask"; // Edit is chosen per message
    const route = raw.route && typeof raw.route.providerId === "string" && typeof raw.route.modelId === "string" ? raw.route : null;
    return { mode, route, left: raw.left !== false, right: raw.right !== false };
  } catch { return defaults; }
}

let prefs: ChatPrefs = typeof localStorage === "undefined" ? defaults : load();
const listeners = new Set<() => void>();

export function setChatPrefs(patch: Partial<ChatPrefs>): void {
  prefs = { ...prefs, ...patch };
  try { localStorage.setItem(KEY, JSON.stringify({ ...prefs, mode: prefs.mode === "edit" ? "ask" : prefs.mode })); } catch { /* storage full or blocked */ }
  for (const l of listeners) l();
}

export const useChatPrefs = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => prefs);
