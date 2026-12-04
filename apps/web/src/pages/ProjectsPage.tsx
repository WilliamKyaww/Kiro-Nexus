import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useSearchParams } from "react-router";
import type { Issue, Project } from "@nexus/schema";
import { api } from "../api";
import { ErrorNote } from "../components/ErrorNote";
import { Modal } from "../components/Modal";
import { ArchiveBoardDialog, DeleteBoardDialog, useBoardLifecycle } from "../issues/BoardLifecycle";
import { MenuButton } from "../shell/Menu";
import { Icon } from "../components/Icon";
import { ChatBesidePage } from "../ask/chatSlot";
import { notify } from "../shell/actionCards";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The project list as boxed rows, each opening its board (BoardPage), and Add project at the top
 *  right, which asks in a popup (Will, 4 December, DEC-139). */
export function ProjectsPage() {
  const navigate = useNavigate();
  const projects = useQuery({ queryKey: ["projects"], queryFn: () => api.get<{ projects: Project[] }>("/projects") });
  const issues = useQuery({ queryKey: ["issues", "all"], queryFn: () => api.get<{ issues: Issue[] }>("/issues") });
  // "Add issue" from the command palette: the first project's board opens with its new-issue field.
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    const first = projects.data?.projects.find((p) => !p.archivedAt);
    if (params.get("new") === "issue" && first) navigate(`/projects/${encodeURIComponent(first.key)}?new=issue`, { replace: true });
  }, [params, projects.data, navigate]);
  // "Add project" from a board's menus opens the popup once, its first field ready to type.
  const [adding, setAdding] = useState(false);
  const wantsNew = params.get("new") === "project";
  useEffect(() => {
    if (!wantsNew || !projects.isSuccess) return;
    setAdding(true);
    setParams((p) => { const next = new URLSearchParams(p); next.delete("new"); return next; }, { replace: true });
  }, [wantsNew, projects.isSuccess, setParams]);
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
        <div className="page-actions">
          <ChatBesidePage />
          <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}><Icon name="plus" />Add project</button>
        </div>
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
      <AddProjectDialog open={adding} onClose={() => setAdding(false)} />
    </section>
  );
}

/** Add project, in a popup like every Add (DEC-139): a key and a name, then the new board opens. */
function AddProjectDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const [key, setKey] = useState("");
  const [name, setName] = useState("");
  const keyField = useRef<HTMLInputElement>(null);
  const create = useMutation({
    mutationFn: () => api.post<Project>("/projects", { key: key.trim().toUpperCase(), name: name.trim() }),
    onSuccess: (p) => {
      void client.invalidateQueries({ queryKey: ["projects"] });
      notify(`Added the board “${p.name}” (${p.key})`);
      onClose();
      navigate(`/projects/${p.key}`);
    },
  });
  const { reset } = create;
  useEffect(() => {
    if (!open) return;
    setKey(""); setName(""); reset();
    requestAnimationFrame(() => keyField.current?.focus());
  }, [open, reset]);
  const submit = (e: FormEvent) => { e.preventDefault(); if (!create.isPending) create.mutate(); };
  return (
    <Modal open={open} onClose={onClose} title="Add project" className="add-dialog" footer={<>
      <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
      <button type="submit" form="add-project-form" className="btn btn-primary" disabled={create.isPending}><Icon name="plus" />{create.isPending ? "Adding" : "Add project"}</button>
    </>}>
      <form id="add-project-form" className="form-stack" onSubmit={submit} aria-label="Add a project">
        <label>Key<input ref={keyField} value={key} onChange={(e) => setKey(e.target.value.toUpperCase())} placeholder="NEX" required pattern="[A-Z][A-Z0-9]{1,9}" title="2 to 10 capital letters or digits, starting with a letter" /></label>
        <label>Name<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nexus hackathon" required /></label>
        <p className="hint">The key starts every issue's number on the board, such as NEX-1.</p>
        {create.error ? <ErrorNote error={create.error} /> : null}
      </form>
    </Modal>
  );
}
