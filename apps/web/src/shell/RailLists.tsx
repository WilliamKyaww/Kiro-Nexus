// The shell's Projects and Recent notes lists (wireframe features, Requirements 2.4 and 13.3).
// Each is its own navigation landmark, outside "Sections", so the section links stay the only
// links there. On a narrow screen both fold behind one button, so the top strip stays short.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, NavLink, useLocation } from "react-router";
import type { Project, RecentNotesView } from "@nexus/schema";
import { api, notePathParam } from "../api";
import { exactTime, relativeTime, useNow } from "./time";
import "./shell.css";

export const RECENT_LIMIT = 5;

export function RailLists() {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const now = useNow(60_000);
  const recent = useQuery({ queryKey: ["recent-notes"], queryFn: () => api.get<RecentNotesView>(`/notes/recent?limit=${RECENT_LIMIT}`) });
  const projects = useQuery({ queryKey: ["projects"], queryFn: () => api.get<{ projects: Project[] }>("/projects") });
  const openNote = location.pathname === "/notes" ? new URLSearchParams(location.search).get("path") : null;
  const projectList = projects.data?.projects ?? [];
  const noteList = recent.data?.notes ?? [];

  return (
    <>
      <button type="button" className="rail-more" aria-expanded={open} aria-controls="rail-lists" onClick={() => setOpen((o) => !o)}>
        Recent notes and projects
        <svg className="shell-icon shell-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5" /></svg>
      </button>
      <div className="rail-lists" id="rail-lists" data-open={open}>
        <nav aria-labelledby="rail-projects-label">
          <p className="rail-group" id="rail-projects-label">Projects</p>
          {projects.isSuccess && projectList.length === 0 ? <p className="rail-empty">No projects yet.</p> : (
            <ul>
              {projectList.map((p) => (
                <li key={p.id}>
                  <NavLink to={`/projects/${encodeURIComponent(p.key)}`} end>
                    <span className="rail-item-text">{p.name}</span> <span className="rail-key">{p.key}</span>
                  </NavLink>
                </li>
              ))}
            </ul>
          )}
        </nav>
        <nav aria-labelledby="rail-recent-label">
          <p className="rail-group" id="rail-recent-label">Recent notes</p>
          {recent.isSuccess && noteList.length === 0 ? <p className="rail-empty">No notes yet.</p> : (
            <ul>
              {noteList.map((n) => (
                <li key={n.path}>
                  <Link
                    to={notePathParam(n.path)} className={n.path === openNote ? "active" : undefined}
                    aria-current={n.path === openNote ? "page" : undefined}
                    title={`${n.path}, edited ${relativeTime(n.modifiedAt, now)} (${exactTime(n.modifiedAt)})`}
                  ><span className="rail-item-text">{n.title}</span></Link>
                </li>
              ))}
            </ul>
          )}
        </nav>
      </div>
    </>
  );
}
