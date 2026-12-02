// The shell's New menu (wireframe features, Requirement 13.1). Each item opens the existing form
// through a URL the receiving page understands (design, "URL contracts"): /notes?new=note,
// /projects/<key>?new=issue (stream B) and /calendar?new=event (stream A).
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import type { Project } from "@nexus/schema";
import { api } from "../api";
import { MenuButton } from "./Menu";
import { Icon } from "../components/Icon";

/** Where New issue goes: the first project's board, or Projects to create one first. */
export const newIssuePath = (all: Pick<Project, "key" | "archivedAt">[] | undefined) => {
  // The first board that is not archived (DEC-052).
  const projects = all?.filter((p) => !p.archivedAt);
  return projects?.length ? `/projects/${encodeURIComponent(projects[0]!.key)}?new=issue` : "/projects";
};

export function NewMenu() {
  const navigate = useNavigate();
  const projects = useQuery({ queryKey: ["projects"], queryFn: () => api.get<{ projects: Project[] }>("/projects") });
  return (
    <MenuButton
      className="btn btn-primary new-btn"
      label={<><Icon name="plus" /><span className="new-label">New</span></>}
      items={[
        { key: "note", label: "New note", onSelect: () => navigate("/notes?new=note") },
        { key: "issue", label: "New issue", onSelect: () => navigate(newIssuePath(projects.data?.projects)) },
        { key: "event", label: "New event", onSelect: () => navigate("/calendar?new=event") },
      ]}
    />
  );
}
