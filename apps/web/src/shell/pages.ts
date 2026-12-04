// The shell's sections and pages (wireframe features, Requirements 1 and 3.4). The section
// links' names are part of the test contract: tests look them up in the "Sections" navigation.
import type { IconName } from "../components/Icon";

export interface PageEntry {
  to: string;
  label: string;
  /** For NavLink: match the path exactly. */
  end?: boolean;
  /** Unavailable until a workspace is open (Requirement 1.1). */
  needsWorkspace: boolean;
  /** Its icon in the side bar and the search dialog (UI port). */
  icon: IconName;
  aliases?: string[];
  /** The side bar group it sits under (nexus-refresh); none for the first items. */
  group?: string;
}

export const sections: PageEntry[] = [
  // Home opens with no workspace too: it welcomes a new user and offers the sample data (DEC-145).
  { to: "/", label: "Home", end: true, needsWorkspace: false, icon: "home" },
  { to: "/chat", label: "Chat", needsWorkspace: true, icon: "chat" },
  { to: "/agents", label: "Agents", needsWorkspace: true, icon: "sparkle", group: "Agent tools" },
  { to: "/capabilities", label: "Capabilities", needsWorkspace: true, icon: "shield", group: "Agent tools" },
  { to: "/scheduled-jobs", label: "Scheduled jobs", needsWorkspace: true, icon: "calendar", group: "Agent tools" },
  { to: "/artefacts", label: "Artefacts", aliases: ["artifacts"], needsWorkspace: true, icon: "note", group: "Agent tools" },
  { to: "/messaging", label: "Messaging", needsWorkspace: true, icon: "chat", group: "Agent tools" },
  { to: "/notes", label: "Notes", needsWorkspace: true, icon: "note", group: "Knowledge" },
  { to: "/graph", label: "Graph", needsWorkspace: true, icon: "graph", group: "Knowledge" },
  { to: "/projects", label: "Projects", needsWorkspace: true, icon: "board", group: "Plan" },
  { to: "/calendar", label: "Calendar", needsWorkspace: true, icon: "calendar", group: "Plan" },
  { to: "/timetable", label: "Timetable", needsWorkspace: true, icon: "timetable", group: "Plan" },
  { to: "/notifications", label: "Notifications", needsWorkspace: true, icon: "bell", group: "System" },
  { to: "/keys", label: "Keys", needsWorkspace: false, icon: "key", group: "System" },
  { to: "/settings", label: "Settings", needsWorkspace: false, icon: "settings" },
];

/** Every page the search dialog offers before any typing: the sections, then Workspace, whose
 *  old address opens Settings' Workspace (DEC-130). */
export const pages: PageEntry[] = [...sections, { to: "/workspace", label: "Workspace", needsWorkspace: false, icon: "folder" }];

/** Paths that render without a workspace; every other path goes to Settings' Workspace. */
export const opensWithoutWorkspace = (pathname: string) => pathname === "/" || pathname === "/workspace" || pathname === "/settings" || pathname === "/keys";

/**
 * Navigation state for Settings' Workspace: it moves focus to its first field when it sees this,
 * as an unavailable section link asks (Requirements 1.2 and 13.2).
 * Use as `navigate(MANAGE_WORKSPACES, { state: focusFirstField })`.
 */
export const focusFirstField = { focusFirstField: true } as const;
export const wantsFirstField = (state: unknown) => !!(state && typeof state === "object" && (state as { focusFirstField?: unknown }).focusFirstField === true);

export const NEEDS_WORKSPACE = "Open a workspace first";
