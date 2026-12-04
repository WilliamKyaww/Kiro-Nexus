import { useCallback, useEffect, useRef, useState, type FocusEvent as ReactFocusEvent, type MouseEvent as ReactMouseEvent } from "react";
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from "@tanstack/react-query";
import { BrowserRouter, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from "react-router";
import type { Preferences, WorkspaceView } from "@nexus/schema";
import { api, onSessionChange, subscribeEvents, type SessionState } from "./api";
import { HomePage } from "./pages/HomePage";
import { NotesPage } from "./pages/NotesPage";
import { ProjectsPage } from "./pages/ProjectsPage";
import { BoardPage } from "./pages/BoardPage";
import { CalendarPage } from "./pages/CalendarPage";
import { GraphPage } from "./pages/GraphPage";
import { IssuePage } from "./pages/IssuePage";
import { WorkspaceRedirect } from "./pages/WorkspacePage";
import { PlaceholderPage } from "./pages/PlaceholderPage";
import { SettingsPage } from "./pages/SettingsPage";
import { ConversationPage } from "./pages/ConversationPage";
import { KeysPage } from "./keys/KeysPage";
import { ChatPage } from "./chat/ChatPage";
import { TimetablePage } from "./timetable/TimetablePage";
import { SHORTCUTS_EVENT, ShortcutsSheet } from "./shell/Shortcuts";
import { Tooltips } from "./shell/Tooltips";
import { AgentsPage } from "./agents/AgentsPage";
import { AgentActivity } from "./agents/AgentActivity";
import { CapabilitiesPage } from "./capabilities/CapabilitiesPage";
import { ScheduledJobsPage } from "./jobs/ScheduledJobsPage";
import { ArtifactsPage } from "./artifacts/ArtifactsPage";
import { MessagingPage } from "./messaging/MessagingPage";
import { NotificationsPage, OpenNotificationPage } from "./pages/NotificationsPage";
import { useNotifications } from "./notifications/notifications";
import { useAgentNotifications } from "./notifications/AgentNotifications";
import { setProgress, setStream } from "./ask/ask";
import { ChatPanel } from "./ask/ChatPanel";
import { ChatSlotContext } from "./ask/chatSlot";
import { DesktopWebPane } from "./notes/DesktopWebPane";
import { extraShell } from "./slices";
import { ThemeSwitch } from "./theme/ThemeSwitch";
import { loadAppearance, receiveAppearance } from "./theme/appearance";
import { loadPreferences, receivePreferences } from "./prefs/preferences";
// Wireframe features, stream C: search, the New menu, the workspace switcher and the lists.
import { CommandPalette, SearchButton } from "./shell/CommandPalette";
import { NewMenu } from "./shell/NewMenu";
import { RailLists } from "./shell/RailLists";
import { MANAGE_WORKSPACES, WorkspaceMenu } from "./shell/WorkspaceMenu";
import { ActionToasts } from "./shell/ActionToasts";
import { historyKey, redoLatest, undoLatest } from "./shell/actionCards";
import { isPaletteShortcut } from "./shell/palette";
import { NEEDS_WORKSPACE, focusFirstField, opensWithoutWorkspace, sections, type PageEntry } from "./shell/pages";
import { Icon } from "./components/Icon";
// Last of all the stylesheets, after every page's own: no borders anywhere (DEC-057).
import "./borderless.css";

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: (count, error) => count < 1 && !(error as { status?: number }).status, refetchOnWindowFocus: false } },
});

export function App({ initialSession }: { initialSession: SessionState }) {
  const [session, setSession] = useState(initialSession);
  // The planning preferences (DEC-143) are read before the first page, so a calendar or timetable
  // never draws one week and then another.
  const [prefsReady, setPrefsReady] = useState(false);
  useEffect(() => onSessionChange(setSession), []);
  useEffect(() => {
    if (session.status !== "ready") return;
    void loadAppearance();
    void loadPreferences().finally(() => setPrefsReady(true));
  }, [session.status]);
  if (session.status !== "ready") return <LaunchScreen reason={session.reason} />;
  if (!prefsReady) return null;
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
      <p className="brand"><img className="brand-logo" src="/logo.png" alt="" aria-hidden="true" />Nexus</p>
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
    if (event.type === "folders.changed") {
      void client.invalidateQueries({ queryKey: ["notes"] }); void client.invalidateQueries({ queryKey: ["tree-times"] }); return;
    }
    if (event.type === "appearance.changed") { receiveAppearance(event.appearance); return; }
    if (event.type === "preferences.changed") { receivePreferences(event.preferences as Preferences); return; }
    if (event.type === "file.changed" && typeof event.path === "string") {
      if (event.path.startsWith(".nexus/")) {
        void client.invalidateQueries({ queryKey: ["issues"] });
        void client.invalidateQueries({ queryKey: ["issue"] });
        void client.invalidateQueries({ queryKey: ["projects"] });
        void client.invalidateQueries({ queryKey: ["note"] });
        // Wireframe features (design, "Shared seams"): events, reminders, activity and the graph.
        for (const key of ["events", "upcoming", "activity", "people", "graph", "search-all", "timetable", "sample-data"]) void client.invalidateQueries({ queryKey: [key] });
        if (event.path === ".nexus/agents.json") {
          void client.invalidateQueries({ queryKey: ["agent-roster"] });
          void client.invalidateQueries({ queryKey: ["capabilities"] });
        }
        if (event.path === ".nexus/agent-schedules.json") void client.invalidateQueries({ queryKey: ["agent-jobs"] });
        if (event.path === ".nexus/conversation-artifacts.json") {
          void client.invalidateQueries({ queryKey: ["artefacts"] });
          void client.invalidateQueries({ queryKey: ["agent-run"] });
        }
      } else {
        void client.invalidateQueries({ queryKey: ["notes"] });
        void client.invalidateQueries({ queryKey: ["trash"] });
        void client.invalidateQueries({ queryKey: ["tree-times"] });
        void client.invalidateQueries({ queryKey: ["note", event.path] });
        void client.invalidateQueries({ queryKey: ["search"] });
        void client.invalidateQueries({ queryKey: ["backlinks"] }); // any note's links may point at the open one
        for (const key of ["recent-notes", "graph", "search-all", "sample-data"]) void client.invalidateQueries({ queryKey: [key] });
      }
      void client.invalidateQueries({ queryKey: ["review"] }); // pending markers follow the new content
    }
    if (event.type === "keys.changed") {
      for (const key of ["keys", "providers", "usage"]) void client.invalidateQueries({ queryKey: [key] });
      void client.invalidateQueries({ queryKey: ["capabilities"] });
      void client.invalidateQueries({ queryKey: ["ask", "status"] });
    }
    if (event.type === "conversations.changed") void client.invalidateQueries({ queryKey: ["conversations"] });
    if (event.type === "ask.progress" && typeof event.runId === "string") setProgress(event.runId, String(event.activity ?? ""));
    if (event.type === "ask.delta" && typeof event.runId === "string" && typeof event.text === "string") setStream(event.runId, event.text);
    if (event.type === "ask.done" && typeof event.runId === "string") {
      setProgress(event.runId, null);
      setTimeout(() => setStream(event.runId as string, null), 1500); // until the saved reply has loaded
      void client.invalidateQueries({ queryKey: ["conversation", event.conversationId] });
      void client.invalidateQueries({ queryKey: ["conversations"] });
    }
    if (event.type === "agent.run.updated" && typeof event.runId === "string") {
      void client.invalidateQueries({ queryKey: ["agent-run", event.runId] });
      void client.invalidateQueries({ queryKey: ["conversation", event.conversationId] });
      void client.invalidateQueries({ queryKey: ["conversations"] });
    }
    if (event.type === "agent.approval.updated" && typeof event.runId === "string") void client.invalidateQueries({ queryKey: ["agent-run", event.runId] });
    if (event.type === "agent.job.updated") {
      void client.invalidateQueries({ queryKey: ["agent-jobs"] });
      void client.invalidateQueries({ queryKey: ["job-history", event.jobId] });
      void client.invalidateQueries({ queryKey: ["agent-notifications"] });
    }
    if (event.type === "agent.notifications.updated" || event.type === "agent.run.updated") void client.invalidateQueries({ queryKey: ["agent-notifications"] });
    if (/^(telegram|discord)\.(connection|delivery)\.updated$/.test(event.type)) void client.invalidateQueries({ queryKey: ["messaging-connection"] });
    if (event.type.startsWith("review.")) void client.invalidateQueries({ queryKey: ["agent-run"] });
    for (const fn of extraShell.eventHandlers) fn(event, client);
  }, setConnected), [client]);
  return connected;
}

/** How many delivered reminders the Notifications list has not shown yet (B4). */
function UnseenBadge() {
  const view = useNotifications();
  const agent = useAgentNotifications();
  const n = (view.data?.unseen ?? 0) + (agent.data?.unseen ?? 0);
  // The words around the number are for assistive technology: "Notifications, 2 new".
  return n > 0 ? <span className="badge"><span className="visually-hidden">, </span>{n}<span className="visually-hidden"> new</span></span> : null;
}

/** One section link, or, with no workspace open, a link that says why it leads to the Workspace page. */
function SectionLink({ section, unavailable, onUnavailable }: { section: PageEntry; unavailable: boolean; onUnavailable: (e: ReactMouseEvent) => void }) {
  const { pathname } = useLocation();
  const icon = <Icon name={section.icon} />;
  if (unavailable) {
    return (
      <a href={section.to} aria-disabled="true" aria-describedby="needs-workspace" onClick={onUnavailable}>
        {icon}<span className="nav-text">{section.label}</span><Icon name="lock" className="nav-lock" />
      </a>
    );
  }
  // An issue belongs to Projects and a conversation to Home: the section is raised as in the
  // wireframe, while aria-current="page" stays for the link to the page itself.
  const within = (section.to === "/projects" && /^\/issues\//.test(pathname)) || (section.to === "/chat" && /^\/c\//.test(pathname));
  return (
    <NavLink to={section.to} end={section.end} className={({ isActive }) => (isActive ? "active" : within ? "active is-within" : undefined)}>
      {icon}<span className="nav-text">{section.label}</span>{section.to === "/notifications" ? <UnseenBadge /> : null}
    </NavLink>
  );
}

// At 900 px and below the side bar is a drawer (UI port, phase 1).
const NARROW = "(max-width: 900px)";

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
  // What the search starts with: the editor's "Search for …" passes its selection (DEC-125).
  const [paletteText, setPaletteText] = useState("");
  // Ctrl+K and Cmd+K open search from anywhere, text fields included (Requirement 3.3).
  useEffect(() => {
    // Ctrl+O, Manuscript's "Go to a note", opens the same search (nexus-refresh); so does the
    // Notes page's empty state, through an event.
    const goTo = (e: KeyboardEvent) => (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "o";
    const onKey = (e: KeyboardEvent) => { if (isPaletteShortcut(e) || goTo(e)) { e.preventDefault(); setPaletteOpen(true); } };
    const onAsk = (e: Event) => { const detail = (e as CustomEvent<unknown>).detail; setPaletteText(typeof detail === "string" ? detail : ""); setPaletteOpen(true); };
    // As Temporal's: outside a text field, "/" searches and 1 to 9 open the side bar's sections
    // in order (Settings is the last section, so 9 reaches the ninth of the rest).
    const onPlainKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.closest("dialog[open], [role='menu']"))) return;
      if (e.key === "/") { e.preventDefault(); setPaletteOpen(true); return; }
      const n = /^[1-9]$/.test(e.key) ? Number(e.key) : 0;
      const target = n ? sections.filter((s) => s.to !== "/settings")[n - 1] : undefined;
      if (target) { e.preventDefault(); navigate(target.to); }
    };
    window.addEventListener("keydown", onPlainKey);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("nexus:palette", onAsk);
    return () => { window.removeEventListener("keydown", onKey, true); window.removeEventListener("keydown", onPlainKey); window.removeEventListener("nexus:palette", onAsk); };
  }, [navigate]);
  const toWorkspace = (e: ReactMouseEvent) => { e.preventDefault(); navigate(MANAGE_WORKSPACES, { state: focusFirstField }); };
  // Ctrl+Z and Ctrl+Shift+Z (or Ctrl+Y) outside a text field take back or redo the latest action
  // that offered Undo (DEC-131): a deleted note, a board move, a removed workspace and the rest.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const kind = historyKey(e);
      if (kind && (kind === "undo" ? undoLatest() : redoLatest())) e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // The drawer: the menu button opens it and focus moves in; Escape, the scrim and choosing a
  // link close it, and focus returns to the menu button.
  const [navOpen, setNavOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const sidebar = useRef<HTMLDivElement>(null);
  const closeNav = useCallback((returnFocus: boolean) => {
    setNavOpen(false);
    if (returnFocus) menuButton.current?.focus();
  }, []);
  useEffect(() => {
    if (!navOpen) return;
    const el = sidebar.current;
    (el?.querySelector<HTMLElement>('.nav a[aria-current="page"]') ?? el?.querySelector<HTMLElement>("button, a[href]"))?.focus();
    const onKey = (e: KeyboardEvent) => {
      // A menu or the search dialog handles its own Escape first.
      if (e.key !== "Escape" || e.defaultPrevented || document.querySelector("dialog[open]")) return;
      e.preventDefault();
      closeNav(true);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [navOpen, closeNav]);
  // Wider than the drawer's breakpoint, the side bar is always shown and holds search, New, the
  // chat and the theme switch; narrower, a top bar holds them and the side bar is a drawer.
  const [narrow, setNarrow] = useState(() => window.matchMedia(NARROW).matches);
  useEffect(() => {
    const mq = window.matchMedia(NARROW);
    const onChange = () => { setNarrow(mq.matches); if (!mq.matches) setNavOpen(false); };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  // The side bar collapses to an icon rail (Ctrl+\), as in Manuscript; the choice is remembered.
  const [rail, setRail] = useState(() => { try { return localStorage.getItem("nexus.shell.rail") === "1"; } catch { return false; } });
  const toggleRail = useCallback(() => setRail((r) => { try { localStorage.setItem("nexus.shell.rail", r ? "0" : "1"); } catch { /* blocked */ } return !r; }), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key === "\\") { e.preventDefault(); toggleRail(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggleRail]);
  // A menu item that moves to another page closes the drawer too. Focus goes back to the menu
  // button only if it is still in the closed drawer: a page that placed it keeps it.
  useEffect(() => {
    setNavOpen(false);
    if (sidebar.current?.contains(document.activeElement) && window.matchMedia(NARROW).matches) menuButton.current?.focus();
  }, [location.pathname, location.search]);
  const onSidebarClick = (e: ReactMouseEvent) => {
    if (navOpen && (e.target as HTMLElement).closest("a[href]")) closeNav(true);
  };
  // Focus leaving the drawer (Tab past its end) closes it, so nothing behind the scrim has focus.
  const onSidebarBlur = (e: ReactFocusEvent) => {
    const next = e.relatedTarget as Node | null;
    if (!navOpen || !next || sidebar.current?.contains(next) || next === menuButton.current) return;
    if (next instanceof Element && next.closest("dialog")) return;
    setNavOpen(false);
  };

  const main = sections.filter((s) => s.to !== "/settings");
  const foot = sections.filter((s) => s.to === "/settings");

  // The chat beside the page: one ChatPanel for the shell, so its conversation and draft survive
  // moving between pages. Its button sits in the page's own header (ChatBesidePage), never in the
  // side bar, and only on note and project pages: Notes, Graph, Projects, a board and an issue.
  // Home and Chat have their own composer; Settings and the rest need none (Will, 2 December).
  const chatHere = !!ws && /^\/(notes|graph|projects|issues)(\/|$)/.test(location.pathname);
  const [chatSlot, setChatSlot] = useState<HTMLElement | null>(null);
  // The sections in Manuscript-style groups; group labels are not links, so the Sections links
  // keep their order and names.
  const groups = main.reduce<Array<{ group: string | undefined; items: PageEntry[] }>>((out, s) => {
    const last = out[out.length - 1];
    if (last && last.group === s.group) last.items.push(s); else out.push({ group: s.group, items: [s] });
    return out;
  }, []);

  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <div className={`app${navOpen ? " nav-open" : ""}${rail && !narrow ? " rail" : ""}`}>
        {narrow ? (
          <header className="topbar">
            <button
              type="button" ref={menuButton} className="icon-btn menu-btn" aria-label="Open navigation" aria-controls="sidebar" aria-expanded={navOpen}
              onClick={() => setNavOpen((o) => !o)}
            ><Icon name="menu" /></button>
            <span className="brand"><img className="brand-logo" src="/logo.png" alt="" aria-hidden="true" />Nexus</span>
            <SearchButton hasWorkspace={!!ws} onOpen={() => setPaletteOpen(true)} />
            <div className="top-actions">
              <ThemeSwitch />
              {ws ? <NewMenu /> : null}
            </div>
          </header>
        ) : null}
        <div className="sidebar" id="sidebar" ref={sidebar} onClick={onSidebarClick} onBlur={onSidebarBlur}>
          {/* The brand and the workspace switcher stay in view while the rest scrolls (Will,
              3 December: "Nexus and the workspace section should be sticky"). */}
          <div className="sidebar-head">
            {!narrow ? (
              <div className="sidebar-brand">
                <span className="brand"><img className="brand-logo" src="/logo.png" alt="" aria-hidden="true" /><span className="brand-name">Nexus</span></span>
                {/* The shortcuts list sits here, in the head that never scrolls, rather than on
                    Home (Will, 4 December, DEC-130). Collapsed, it stacks under Expand. */}
                <span className="sidebar-brand-tools">
                  <button type="button" className="icon-btn shortcuts-btn" aria-label="Keyboard shortcuts" aria-keyshortcuts="?" title="Keyboard shortcuts (?)"
                    onClick={() => window.dispatchEvent(new Event(SHORTCUTS_EVENT))}><Icon name="keyboard" /></button>
                  <button type="button" className="icon-btn rail-btn" onClick={toggleRail} aria-label={rail ? "Expand the side bar" : "Collapse the side bar"} title={`${rail ? "Expand" : "Collapse"} the side bar (Ctrl+\\)`}><Icon name="panel-left" /></button>
                </span>
              </div>
            ) : null}
            <WorkspaceMenu view={workspace.data} />
          </div>
          {/* Only the section links are links here: tests and users find them by name. Settings
              is pinned to the bottom of the side bar, still inside Sections. */}
          <nav aria-label="Sections" className="sidebar-sections">
            <div className="sidebar-top">
              {!narrow ? (
                <div className="sidebar-quick">
                  <SearchButton hasWorkspace={!!ws} onOpen={() => setPaletteOpen(true)} />
                  {ws ? <NewMenu /> : null}
                </div>
              ) : null}
              {noWorkspace ? <p className="needs-workspace" id="needs-workspace"><Icon name="lock" />{NEEDS_WORKSPACE}</p> : null}
              {groups.map((g, i) => (
                <div key={i} className="nav-block">
                  {g.group ? <p className="nav-group nav-group-label" aria-hidden="true">{g.group}</p> : null}
                  <ul className="nav">
                    {g.items.map((s) => <li key={s.to}><SectionLink section={s} unavailable={noWorkspace && s.needsWorkspace} onUnavailable={toWorkspace} /></li>)}
                  </ul>
                </div>
              ))}
            </div>
            <ul className="nav nav-foot">
              {foot.map((s) => <li key={s.to}><SectionLink section={s} unavailable={noWorkspace && s.needsWorkspace} onUnavailable={toWorkspace} /></li>)}
            </ul>
          </nav>
          {ws ? <RailLists /> : null}
          <div className="sidebar-foot">
            {!narrow ? <ThemeSwitch /> : null}
            <p className={connected ? "sidebar-status ok" : "sidebar-status"} role="status" title={connected ? "Live updates on" : "Connecting…"}><span className="status-text">{connected ? "Live updates on" : "Connecting…"}</span></p>
          </div>
        </div>
        {navOpen ? <div className="scrim" aria-hidden="true" onClick={() => closeNav(true)} /> : null}
        {/* Its own key prefix: the desktop web pane below is a sibling keyed by the same workspace
            ID, and two siblings with one key made React mount a new chat on every render, each
            adding a trigger to the side bar (Electron only, where the web pane exists). */}
        {ws ? <ChatPanel key={`chat:${ws.workspaceId}`} workspaceId={ws.workspaceId} slot={chatSlot} enabled={chatHere} /> : null}
        <ChatSlotContext.Provider value={setChatSlot}>
        <main id="main" className="panel" tabIndex={-1}>
          {needsWorkspace ? <Navigate to={MANAGE_WORKSPACES} replace /> : (
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/workspace" element={<WorkspaceRedirect />} />
              <Route path="/chat" element={<ChatPage />} />
              <Route path="/agents" element={ws && <AgentsPage key={ws.workspaceId} workspaceId={ws.workspaceId} />} />
              <Route path="/capabilities" element={ws && <CapabilitiesPage key={ws.root} workspaceId={ws.workspaceId} workspaceRoot={ws.root} />} />
              <Route path="/scheduled-jobs" element={ws && <ScheduledJobsPage key={ws.root} workspaceId={ws.workspaceId} workspaceRoot={ws.root} timeZone={ws.timeZone} />} />
              <Route path="/artefacts" element={ws && <ArtifactsPage key={ws.root} workspaceId={ws.workspaceId} workspaceRoot={ws.root} />} />
              <Route path="/messaging" element={ws && <MessagingPage key={ws.root} workspaceId={ws.workspaceId} workspaceRoot={ws.root} />} />
              <Route path="/c/:id" element={<ChatPage />} />
              <Route path="/notes" element={<NotesPage />} />
              <Route path="/graph" element={<GraphPage />} />
              <Route path="/projects" element={<ProjectsPage />} />
              <Route path="/projects/:key" element={<BoardPage />} />
              <Route path="/issues/:key" element={<IssuePage />} />
              <Route path="/calendar" element={<CalendarPage />} />
              <Route path="/timetable" element={<TimetablePage />} />
              <Route path="/notifications" element={<NotificationsPage />} />
              <Route path="/notifications/open" element={<OpenNotificationPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/keys" element={<KeysPage />} />
              <Route path="*" element={<PlaceholderPage title="Not found" body="This page does not exist." action={{ to: "/", label: "Go to Home" }} />} />
            </Routes>
          )}
        </main>
        </ChatSlotContext.Provider>
        {ws && window.nexusWeb && <DesktopWebPane key={`web:${ws.workspaceId}`} workspaceId={ws.workspaceId} />}
      </div>
      {extraShell.overlays.map((Overlay, i) => <Overlay key={i} />)}
      <CommandPalette open={paletteOpen} initial={paletteText} hasWorkspace={!!ws} onClose={() => { setPaletteOpen(false); setPaletteText(""); }} />
      <ShortcutsSheet />
      {/* Agent checks and what was just done share the bottom right corner (DEC-131). */}
      <div className="corner-cards">
        {ws ? <AgentActivity workspaceId={ws.workspaceId} /> : null}
        <ActionToasts />
      </div>
      <Tooltips />
    </>
  );
}
