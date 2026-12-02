// The shell's Projects and Recent notes lists (wireframe features, Requirements 2.4 and 13.3).
// Each is its own navigation landmark, outside "Sections", so the section links stay the only
// links there. They fill the side bar's free middle and scroll there; on a narrow screen they are
// in the drawer with the sections (UI port, phase 1).
import { useQuery } from "@tanstack/react-query";
import { Link, NavLink, useLocation } from "react-router";
import type { Project, RecentNotesView } from "@nexus/schema";
import { api, notePathParam } from "../api";
import { Icon } from "../components/Icon";
import { exactTime, relativeTime, useNow } from "./time";

export const RECENT_LIMIT = 5;

export function RailLists() {
  const location = useLocation();
  const now = useNow(60_000);
  const recent = useQuery({ queryKey: ["recent-notes"], queryFn: () => api.get<RecentNotesView>(`/notes/recent?limit=${RECENT_LIMIT}`) });
  const projects = useQuery({ queryKey: ["projects"], queryFn: () => api.get<{ projects: Project[] }>("/projects") });
  const openNote = location.pathname === "/notes" ? new URLSearchParams(location.search).get("path") : null;
  // Archived boards leave the side bar (DEC-052); Projects lists them under Archived.
  const projectList = (projects.data?.projects ?? []).filter((p) => !p.archivedAt);
  const noteList = recent.data?.notes ?? [];

  return (
    <div className="sidebar-lists" id="rail-lists">
      <nav aria-labelledby="rail-projects-label">
        <p className="nav-group" id="rail-projects-label">Projects</p>
        {projects.isSuccess && projectList.length === 0 ? <p className="nav-empty">No projects yet.</p> : (
          <ul className="nav nav-sub">
            {projectList.map((p) => (
              <li key={p.id}>
                <NavLink to={`/projects/${encodeURIComponent(p.key)}`} end>
                  <span className="proj-dot" aria-hidden="true" /><span className="nav-text">{p.name}</span> <span className="nav-key">{p.key}</span>
                </NavLink>
              </li>
            ))}
          </ul>
        )}
      </nav>
      <nav aria-labelledby="rail-recent-label">
        <p className="nav-group" id="rail-recent-label">Recent notes</p>
        {recent.isSuccess && noteList.length === 0 ? <p className="nav-empty">No notes yet.</p> : (
          <ul className="nav nav-sub">
            {noteList.map((n) => (
              <li key={n.path}>
                <Link
                  to={notePathParam(n.path)} className={n.path === openNote ? "active" : undefined}
                  aria-current={n.path === openNote ? "page" : undefined}
                  title={`${n.path}, edited ${relativeTime(n.modifiedAt, now)} (${exactTime(n.modifiedAt)})`}
                ><Icon name="note" /><span className="nav-text">{n.title}</span></Link>
              </li>
            ))}
          </ul>
        )}
      </nav>
    </div>
  );
}
