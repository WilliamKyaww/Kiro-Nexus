// The shell's Recent notes list (wireframe features, Requirement 13.3). The Projects list left the
// side bar on 2 December at Will's request: the side bar holds pages, and boards are a click
// away on Projects and in each board's switcher. Recent notes is its own navigation landmark,
// outside "Sections", so the section links stay the only links there. They fill the side bar's free middle and scroll there; on a narrow screen they are
// in the drawer with the sections (UI port, phase 1).
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "react-router";
import type { RecentNotesView } from "@nexus/schema";
import { api, notePathParam } from "../api";
import { Icon } from "../components/Icon";
import { exactTime, relativeTime, useNow } from "./time";

export const RECENT_LIMIT = 5;

export function RailLists() {
  const location = useLocation();
  const now = useNow(60_000);
  const recent = useQuery({ queryKey: ["recent-notes"], queryFn: () => api.get<RecentNotesView>(`/notes/recent?limit=${RECENT_LIMIT}`) });
  const openNote = location.pathname === "/notes" ? new URLSearchParams(location.search).get("path") : null;
  const noteList = recent.data?.notes ?? [];

  return (
    <div className="sidebar-lists" id="rail-lists">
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
