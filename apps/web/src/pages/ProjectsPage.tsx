import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useSearchParams } from "react-router";
import type { Issue, Project } from "@nexus/schema";
import { api } from "../api";
import { ErrorNote } from "../components/ErrorNote";
import { ArchiveBoardDialog, DeleteBoardDialog, useBoardLifecycle } from "../issues/BoardLifecycle";
import { MenuButton } from "../shell/Menu";
import { Icon } from "../components/Icon";
import { ChatBesidePage } from "../ask/chatSlot";
import { notify } from "../shell/actionCards";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The project list as boxed rows, each opening its board (BoardPage), and the form for a new one. */
export function ProjectsPage() {
  const client = useQueryClient();
  const navigate = useNavigate();
  const projects = useQuery({ queryKey: ["projects"], queryFn: () => api.get<{ projects: Project[] }>("/projects") });
  const issues = useQuery({ queryKey: ["issues", "all"], queryFn: () => api.get<{ issues: Issue[] }>("/issues") });
  // "Add issue" from the command palette: the first project's board opens with its new-issue field.
  const [params] = useSearchParams();
  useEffect(() => {
    const first = projects.data?.projects.find((p) => !p.archivedAt);
    if (params.get("new") === "issue" && first) navigate(`/projects/${encodeURIComponent(first.key)}?new=issue`, { replace: true });
  }, [params, projects.data, navigate]);
  const [key, setKey] = useState("");
  const [name, setName] = useState("");
  // "Add project" from a board's menus: the form's first field, ready to type.
  const keyField = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (params.get("new") !== "project" || !projects.isSuccess) return;
    keyField.current?.scrollIntoView({ block: "center" });
    keyField.current?.focus();
  }, [params, projects.isSuccess]);
  const create = useMutation({
    mutationFn: () => api.post<Project>("/projects", { key: key.trim().toUpperCase(), name: name.trim() }),
    onSuccess: (p) => { void client.invalidateQueries({ queryKey: ["projects"] }); notify(`Added the board “${p.name}” (${p.key})`); navigate(`/projects/${p.key}`); },
  });
  const submit = (e: FormEvent) => { e.preventDefault(); create.mutate(); };
  // Archived boards are listed apart, with Restore (DEC-052).
  const all = projects.data?.projects ?? [];
  const list = all.filter((p) => !p.archivedAt);
  const archivedList = all.filter((p) => p.archivedAt);
  const { archive } = useBoardLifecycle();
  // Each board's ⋯ menu, as Temporal's project list (Will, 2 December).
  const [dialog, setDialog] = useState<{ kind: "archive" | "delete"; project: Project } | null>(null);
  const issueCount = (projectId: string) => issues.data?.issues.filter((i) => i.projectId === projectId).length ?? 0;
  const counts = (projectId: string) => {
    if (!issues.data) return null;
    const mine = issues.data.issues.filter((i) => i.projectId === projectId);
    if (!mine.length) return "No issues yet";
    return `${plural(mine.length, "issue", "issues")}, ${mine.filter((i) => i.status !== "done").length} open`;
  };
  return (
    <section className="page set-view projects-view" aria-labelledby="projects-h">
      <header className="view-head">
        <div>
          <h1 id="projects-h">Projects</h1>
          {projects.isSuccess && list.length ? <p className="sub">{plural(list.length, "project", "projects")} in this workspace</p> : null}
        </div>
        <ChatBesidePage />
      </header>
      {projects.error ? <ErrorNote error={projects.error} /> : null}
      {list.length ? (
        <ul className="rows-boxed project-rows" aria-label="Boards">
          {list.map((p) => (
            <li key={p.id} className="project-row">
              <Link className="row" to={`/projects/${p.key}`}>
                <span className="proj-tile" aria-hidden="true">{p.key.charAt(0)}</span>
                <span className="row-main">
                  <strong><span className="key-chip">{p.key}</span> {p.name}</strong>
                  {counts(p.id) ? <small>{counts(p.id)}</small> : null}
                </span>
                {/* Done against all, as Linear's project list (2 December); the count above says it in words. */}
                {(() => {
                  const mine = issues.data?.issues.filter((i) => i.projectId === p.id) ?? [];
                  if (!mine.length) return null;
                  const pct = Math.round((mine.filter((i) => i.status === "done").length / mine.length) * 100);
                  return <span className="proj-progress" aria-hidden="true"><span className="proj-bar"><span style={{ width: `${pct}%` }} /></span><span className="proj-pct">{pct}%</span></span>;
                })()}
                <Icon name="chevron-right" className="row-go" />
              </Link>
              <MenuButton className="icon-btn project-more" ariaLabel={`${p.key} actions`} label={<Icon name="more" />}
                items={[
                  { key: "open", label: "Open board", icon: "board", onSelect: () => navigate(`/projects/${encodeURIComponent(p.key)}`) },
                  { key: "list", label: "Open as a list (Backlog)", icon: "list", onSelect: () => navigate(`/projects/${encodeURIComponent(p.key)}?view=backlog`) },
                  { key: "calendar", label: "Show on the calendar", icon: "calendar", onSelect: () => navigate(`/calendar?project=${encodeURIComponent(p.id)}`) },
                  { key: "sep", separator: true },
                  { key: "archive", label: "Archive board", icon: "archive", onSelect: () => setDialog({ kind: "archive", project: p }) },
                  { key: "delete", label: "Delete board", icon: "trash", danger: true, onSelect: () => setDialog({ kind: "delete", project: p }) },
                ]} />
            </li>
          ))}
        </ul>
      ) : null}
      {dialog ? (dialog.kind === "archive"
        ? <ArchiveBoardDialog project={dialog.project} issues={issueCount(dialog.project.id)} open onClose={() => setDialog(null)} onArchived={() => undefined} />
        : <DeleteBoardDialog project={dialog.project} issues={issueCount(dialog.project.id)} open onClose={() => setDialog(null)} onDeleted={() => undefined} />) : null}
      {projects.isSuccess && list.length === 0 ? <div className="empty-state"><p>{archivedList.length ? "Every project is archived." : "No projects yet."}</p></div> : null}
      {archivedList.length ? (
        <section className="set-group projects-archived" id="archived" aria-labelledby="projects-archived-h">
          <h2 id="projects-archived-h">Archived</h2>
          <ul className="rows-boxed project-rows">
            {archivedList.map((p) => (
              <li key={p.id} className="project-archived">
                <Link className="row" to={`/projects/${p.key}`}>
                  <span className="proj-tile" aria-hidden="true">{p.key.charAt(0)}</span>
                  <span className="row-main">
                    <strong><span className="key-chip">{p.key}</span> {p.name}</strong>
                    {counts(p.id) ? <small>{counts(p.id)}</small> : null}
                  </span>
                </Link>
                <button type="button" className="btn btn-sm" disabled={archive.isPending} aria-label={`Restore ${p.key}`}
                  onClick={() => archive.mutate({ project: p, archived: false })}>Restore</button>
              </li>
            ))}
          </ul>
          {archive.error ? <ErrorNote error={archive.error} /> : null}
        </section>
      ) : null}
      <section className="set-group projects-new" aria-labelledby="projects-new-h">
        <form className="set-form" onSubmit={submit} aria-label="Add a project">
          <h2 id="projects-new-h">Add project</h2>
          <label>Key<input ref={keyField} value={key} onChange={(e) => setKey(e.target.value.toUpperCase())} placeholder="NEX" required pattern="[A-Z][A-Z0-9]{1,9}" title="2 to 10 capital letters or digits, starting with a letter" /></label>
          <label>Name<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nexus hackathon" required /></label>
          <div className="set-submit"><button type="submit" className="btn btn-primary" disabled={create.isPending}><Icon name="plus" />Add project</button></div>
          {create.error ? <ErrorNote error={create.error} /> : null}
        </form>
      </section>
    </section>
  );
}
