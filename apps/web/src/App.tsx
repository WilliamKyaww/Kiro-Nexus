import { useEffect, useState, type MouseEvent as ReactMouseEvent } from "react";
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from "@tanstack/react-query";
import { BrowserRouter, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from "react-router";
import type { WorkspaceView } from "@nexus/schema";
import { api, onSessionChange, subscribeEvents, type SessionState } from "./api";
import { HomePage } from "./pages/HomePage";
import { NotesPage } from "./pages/NotesPage";
import { ProjectsPage } from "./pages/ProjectsPage";
import { BoardPage } from "./pages/BoardPage";
import { CalendarPage } from "./pages/CalendarPage";
import { GraphPage } from "./pages/GraphPage";
import { IssuePage } from "./pages/IssuePage";
import { WorkspacePage } from "./pages/WorkspacePage";
import { PlaceholderPage } from "./pages/PlaceholderPage";
import { SettingsPage } from "./pages/SettingsPage";
import { ConversationPage } from "./pages/ConversationPage";
import { NotificationsPage, OpenNotificationPage } from "./pages/NotificationsPage";
import { useNotifications } from "./notifications/notifications";
import { setProgress } from "./ask/ask";
import { extraShell } from "./slices";
import { ThemeSwitch } from "./theme/ThemeSwitch";
import { loadAppearance, receiveAppearance } from "./theme/appearance";
// Wireframe features, stream C: search, the New menu, the workspace switcher and the lists.
import { CommandPalette, SearchButton } from "./shell/CommandPalette";
import { NewMenu } from "./shell/NewMenu";
import { RailLists } from "./shell/RailLists";
import { WorkspaceMenu } from "./shell/WorkspaceMenu";
import { isPaletteShortcut } from "./shell/palette";
import { NEEDS_WORKSPACE, focusFirstField, opensWithoutWorkspace, sections } from "./shell/pages";

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: (count, error) => count < 1 && !(error as { status?: number }).status, refetchOnWindowFocus: false } },
});

export function App({ initialSession }: { initialSession: SessionState }) {
  const [session, setSession] = useState(initialSession);
  useEffect(() => onSessionChange(setSession), []);
  useEffect(() => { if (session.status === "ready") void loadAppearance(); }, [session.status]);
  if (session.status !== "ready") return <LaunchScreen reason={session.reason} />;
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Shell />
      </BrowserRouter>
    </QueryClientProvider>
  );
}

function LaunchScreen({ reason }: { reason: "fresh" | "expired" | "ended" }) {
  const message = {
    fresh: "This tab has no Nexus session yet.",
    expired: "This launch link has expired or was already used.",
    ended: "The Nexus service was restarted or closed, so this session has ended.",
  }[reason];
  return (
    <main className="launch" id="main">
      <h1>Open Nexus from its launcher</h1>
      <p>{message}</p>
      <p>To start a new session, run <code>npm run open</code> in the Nexus folder, or restart the desktop app.</p>
      <p className="muted">Nexus only accepts sessions started on this computer, so other websites cannot read your workspace.</p>
    </main>
  );
}

function useLiveUpdates(): boolean {
  const client = useQueryClient();
  const [connected, setConnected] = useState(false);
  useEffect(() => subscribeEvents((event) => {
    if (event.type === "workspace.changed") { void client.invalidateQueries(); return; }
    if (event.type === "appearance.changed") { receiveAppearance(event.appearance); return; }
    if (event.type === "file.changed" && typeof event.path === "string") {
      if (event.path.startsWith(".nexus/")) {
        void client.invalidateQueries({ queryKey: ["issues"] });
        void client.invalidateQueries({ queryKey: ["issue"] });
        void client.invalidateQueries({ queryKey: ["projects"] });
        void client.invalidateQueries({ queryKey: ["note"] });
        // Wireframe features (design, "Shared seams"): events, reminders, activity and the graph.
        for (const key of ["events", "upcoming", "activity", "people", "graph", "search-all"]) void client.invalidateQueries({ queryKey: [key] });
      } else {
        void client.invalidateQueries({ queryKey: ["notes"] });
        void client.invalidateQueries({ queryKey: ["note", event.path] });
        void client.invalidateQueries({ queryKey: ["search"] });
        void client.invalidateQueries({ queryKey: ["backlinks"] }); // any note's links may point at the open one
        for (const key of ["recent-notes", "graph", "search-all"]) void client.invalidateQueries({ queryKey: [key] });
      }
      void client.invalidateQueries({ queryKey: ["review"] }); // pending markers follow the new content
    }
    if (event.type === "ask.progress" && typeof event.runId === "string") setProgress(event.runId, String(event.activity ?? ""));
    if (event.type === "ask.done" && typeof event.runId === "string") {
      setProgress(event.runId, null);
      void client.invalidateQueries({ queryKey: ["conversation", event.conversationId] });
      void client.invalidateQueries({ queryKey: ["conversations"] });
    }
    for (const fn of extraShell.eventHandlers) fn(event, client);
  }, setConnected), [client]);
  return connected;
}

/** How many delivered reminders the Notifications list has not shown yet (B4). */
function UnseenBadge() {
  const view = useNotifications();
  const n = view.data?.unseen ?? 0;
  return n > 0 ? <span className="badge" aria-label={`${n} new`}>{n}</span> : null;
}

function Shell() {
  const workspace = useQuery({ queryKey: ["workspace"], queryFn: () => api.get<WorkspaceView>("/workspace") });
  const connected = useLiveUpdates();
  const location = useLocation();
  const navigate = useNavigate();
  // A click on a native desktop notification arrives here (B4). Main allows only reminder paths.
  useEffect(() => window.nexusNative?.onNavigate?.((path) => { if (path.startsWith("/notifications/open?")) navigate(path); }), [navigate]);
  const ws = workspace.data?.workspace;
  // Known to have no workspace (not merely still loading): the sections that need one are
  // unavailable, and their addresses go to the Workspace page (Requirement 1).
  const noWorkspace = workspace.isSuccess && !ws;
  const needsWorkspace = noWorkspace && !opensWithoutWorkspace(location.pathname);
  const [paletteOpen, setPaletteOpen] = useState(false);
  // Ctrl+K and Cmd+K open search from anywhere, text fields included (Requirement 3.3).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (isPaletteShortcut(e)) { e.preventDefault(); setPaletteOpen(true); } };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
  const toWorkspace = (e: ReactMouseEvent) => { e.preventDefault(); navigate("/workspace", { state: focusFirstField }); };

  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <div className="shell">
        <div className="rail">
          <div className="rail-top">
            <p className="brand">Nexus</p>
            {ws ? <NewMenu /> : null}
            <SearchButton onOpen={() => setPaletteOpen(true)} />
          </div>
          {/* Only the section links are links here: tests and users find them by name. */}
          <nav aria-label="Sections">
            <WorkspaceMenu view={workspace.data} />
            {noWorkspace ? <p className="rail-note" id="needs-workspace">{NEEDS_WORKSPACE}</p> : null}
            <ul>
              {sections.map((s) => (
                <li key={s.to}>
                  {noWorkspace && s.needsWorkspace ? (
                    <a href={s.to} aria-disabled="true" aria-describedby="needs-workspace" onClick={toWorkspace}>
                      {s.label}
                      <svg className="shell-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
                    </a>
                  ) : (
                    <NavLink to={s.to} end={s.end}>{s.label}{s.to === "/notifications" ? <UnseenBadge /> : null}</NavLink>
                  )}
                </li>
              ))}
            </ul>
          </nav>
          {ws ? <RailLists /> : null}
          <div className="rail-footer">
            <ThemeSwitch />
            <p className={connected ? "live ok" : "live"} role="status">{connected ? "Live updates on" : "Connecting…"}</p>
          </div>
        </div>
        <main id="main" tabIndex={-1}>
          {needsWorkspace ? <Navigate to="/workspace" replace /> : (
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/workspace" element={<WorkspacePage />} />
              <Route path="/c/:id" element={<ConversationPage />} />
              <Route path="/notes" element={<NotesPage />} />
              <Route path="/graph" element={<GraphPage />} />
              <Route path="/projects" element={<ProjectsPage />} />
              <Route path="/projects/:key" element={<BoardPage />} />
              <Route path="/issues/:key" element={<IssuePage />} />
              <Route path="/calendar" element={<CalendarPage />} />
              <Route path="/notifications" element={<NotificationsPage />} />
              <Route path="/notifications/open" element={<OpenNotificationPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="*" element={<PlaceholderPage title="Not found" body="This page does not exist." />} />
            </Routes>
          )}
        </main>
      </div>
      {extraShell.overlays.map((Overlay, i) => <Overlay key={i} />)}
      <CommandPalette open={paletteOpen} hasWorkspace={!!ws} onClose={() => setPaletteOpen(false)} />
    </>
  );
}
