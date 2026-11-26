// The shell's sections and pages (wireframe features, Requirements 1 and 3.4). The section
// links' names are part of the test contract: tests look them up in the "Sections" navigation.

export interface PageEntry {
  to: string;
  label: string;
  /** For NavLink: match the path exactly. */
  end?: boolean;
  /** Unavailable until a workspace is open (Requirement 1.1). */
  needsWorkspace: boolean;
}

export const sections: PageEntry[] = [
  { to: "/", label: "Home", end: true, needsWorkspace: true },
  { to: "/notes", label: "Notes", needsWorkspace: true },
  { to: "/graph", label: "Graph", needsWorkspace: true },
  { to: "/projects", label: "Projects", needsWorkspace: true },
  { to: "/calendar", label: "Calendar", needsWorkspace: true },
  { to: "/notifications", label: "Notifications", needsWorkspace: true },
  { to: "/settings", label: "Settings", needsWorkspace: false },
];

/** Every page the search dialog offers before any typing: the sections, then the Workspace page. */
export const pages: PageEntry[] = [...sections, { to: "/workspace", label: "Workspace", needsWorkspace: false }];

/** Paths that render without a workspace; every other path goes to the Workspace page. */
export const opensWithoutWorkspace = (pathname: string) => pathname === "/workspace" || pathname === "/settings";

/**
 * Navigation state for the Workspace page: it moves focus to its first field when it sees this,
 * as an unavailable section link and "Open another folder…" ask (Requirements 1.2 and 13.2).
 * Use as `navigate("/workspace", { state: focusFirstField })`.
 */
export const focusFirstField = { focusFirstField: true } as const;
export const wantsFirstField = (state: unknown) => !!(state && typeof state === "object" && (state as { focusFirstField?: unknown }).focusFirstField === true);

export const NEEDS_WORKSPACE = "Open a workspace first";
