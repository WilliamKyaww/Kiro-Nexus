// Project board (PRD-030, PRD-031): To do · In progress · Done, with the backlog kept as a
// second view. Cards are ordered by rank within each column (wireframe features, Requirement 8):
// a drag drops between the cards under the pointer, Alt+Up and Alt+Down move a card within its
// column, and Alt+Left and Alt+Right move it to the end of the next column. The status control
// stays a field edit. Placeholder styling: the final design comes with the UI port.
import { useEffect, useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import type { ChangeView, Issue, IssueStatus, IssueView, Project } from "@nexus/schema";
import { api } from "../api";
import { ErrorNote } from "../components/ErrorNote";
import { formatDue, priorityLabel, statusLabel } from "../format";
import { AddInColumn } from "../issues/AddInColumn";
import { AssigneeBadge } from "../issues/Assignee";
import { STATUSES, boardOrder, columnOf, dropMove, isCurrentPlace, keyboardMove, moveSentence, slotAt, type MoveTarget } from "../issues/board";
import { DueDateEditor } from "../issues/DueDateEditor";
import { dueView, hasPendingChange } from "../issues/proposed";
import { fieldErrorMessage, useIssueField } from "../issues/useIssueField";
import { moveErrorMessage, useMoveIssue } from "../issues/useMoveIssue";
import { useOpenChanges } from "../review/review";
import "../issues/issues.css";

const DRAG_TYPE = "text/x-nexus-issue";
const ARROWS = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"] as const;

export function BoardPage() {
  const { key = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const view = params.get("view") === "backlog" ? "backlog" : "board";
  const client = useQueryClient();
  const navigate = useNavigate();
  const projects = useQuery({ queryKey: ["projects"], queryFn: () => api.get<{ projects: Project[] }>("/projects") });
  const project = projects.data?.projects.find((p) => p.key === key);
  const issues = useQuery({
    queryKey: ["issues", project?.id],
    enabled: !!project,
    queryFn: () => api.get<{ issues: Issue[] }>(`/issues?projectId=${encodeURIComponent(project!.id)}`),
  });
  const changes = useOpenChanges();
  const [title, setTitle] = useState("");
  const newIssue = useRef<HTMLInputElement>(null);
  const create = useMutation({
    mutationFn: () => api.post<IssueView>("/issues", { projectId: project!.id, title: title.trim() }),
    onSuccess: (issue) => { void client.invalidateQueries({ queryKey: ["issues"] }); navigate(`/issues/${issue.key}`); },
  });
  // `/projects/<key>?new=issue` (the shell's New menu) focuses the create form, once.
  const wantsNew = params.get("new") === "issue";
  useEffect(() => {
    if (!wantsNew || !project) return;
    newIssue.current?.focus();
    setParams((p) => { const next = new URLSearchParams(p); next.delete("new"); return next; }, { replace: true });
  }, [wantsNew, project, setParams]);
  if (projects.isSuccess && !project) return <section className="page"><h1>Project not found</h1><Link to="/projects">All projects</Link></section>;
  const list = [...(issues.data?.issues ?? [])].sort(boardOrder);
  return (
    <section className="page board-page" aria-labelledby="project-h">
      <p className="path"><Link to="/projects">Projects</Link> / {key}</p>
      <h1 id="project-h">{project ? `${project.key} ${project.name}` : key}</h1>
      <div className="segmented" role="group" aria-label="View">
        <button type="button" aria-pressed={view === "board"} onClick={() => setParams({})}>Board</button>
        <button type="button" aria-pressed={view === "backlog"} onClick={() => setParams({ view: "backlog" })}>Backlog</button>
      </div>
      <form className="inline-form" onSubmit={(e) => { e.preventDefault(); create.mutate(); }} aria-label="Create an issue">
        <label>New issue<input ref={newIssue} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Write the judge instructions" required /></label>
        <button type="submit" disabled={create.isPending || !project}>Create issue</button>
        {create.error ? <ErrorNote error={create.error} /> : null}
      </form>
      {issues.isSuccess && list.length === 0 ? <p className="muted">No issues yet.</p> : null}
      {view === "board" ? <Board issues={list} changes={changes} projectId={project?.id} /> : <Backlog projectKey={key} issues={list} changes={changes} />}
    </section>
  );
}

function Board({ issues, changes, projectId }: { issues: Issue[]; changes: ChangeView[]; projectId: string | undefined }) {
  const field = useIssueField();
  const move = useMoveIssue();
  const [announce, setAnnounce] = useState("");
  // The card a keyboard move is waiting to focus, once it shows in its new place.
  const [focusTarget, setFocusTarget] = useState<{ key: string; status: IssueStatus; rank: string | null } | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ status: IssueStatus; slot: number } | null>(null);
  const cardRefs = useRef(new Map<string, HTMLElement>());
  // Keep focus on a card that the keyboard moved, once it has re-rendered in its new place
  // (moving the element, or a new one in another column, would otherwise drop focus).
  useEffect(() => {
    if (!focusTarget) return;
    const el = cardRefs.current.get(focusTarget.key);
    if (el && el.dataset.status === focusTarget.status && (focusTarget.rank === null || el.dataset.rank === focusTarget.rank)) {
      if (document.activeElement !== el) el.focus();
      setFocusTarget(null);
    }
  }, [issues, focusTarget]);

  /** The status control: a field edit (DEC-015), so an older board still merges; the card keeps its rank. */
  const changeStatus = (issue: Issue, status: IssueStatus) => {
    if (status === issue.status) return;
    field.mutate({ issue, patch: { status } }, {
      onSuccess: () => setAnnounce(`${issue.key} moved to ${statusLabel[status]}.`),
      onError: (e) => setAnnounce(fieldErrorMessage(e, issue.key)),
    });
  };
  const moveTo = (issue: Issue, target: MoveTarget, by: "keyboard" | "drag") => {
    if (isCurrentPlace(issues, issue, target)) return;
    if (move.isPending) { setAnnounce("Still saving the last move. Try again in a moment."); return; }
    move.mutate({ issue, target }, {
      onSuccess: (moved) => {
        if (by === "keyboard") setFocusTarget({ key: moved.key, status: moved.status, rank: moved.rank });
        setAnnounce(moveSentence(issue.key, issue.status, moved.status, moved.landed));
      },
      onError: (e) => setAnnounce(moveErrorMessage(e, issue.key)),
    });
  };
  const onKey = (issue: Issue) => (e: KeyboardEvent<HTMLElement>) => {
    const arrow = ARROWS.find((a) => a === e.key);
    if (!e.altKey || !arrow || e.target !== e.currentTarget) return;
    e.preventDefault();
    const result = keyboardMove(issues, issue, arrow);
    if ("edge" in result) setAnnounce(result.edge);
    else moveTo(issue, result.target, "keyboard");
  };
  /** The slot under the pointer, among the column's cards other than the dragged one. */
  const slotFor = (status: IssueStatus, draggedKey: string | null, y: number) => {
    const middles = columnOf(issues, status).filter((i) => i.key !== draggedKey).map((i) => {
      const box = cardRefs.current.get(i.key)?.getBoundingClientRect();
      return box ? box.top + box.height / 2 : Number.POSITIVE_INFINITY;
    });
    return slotAt(middles, y);
  };
  const onDragOver = (status: IssueStatus) => (e: DragEvent<HTMLElement>) => {
    if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
    e.preventDefault();
    const slot = slotFor(status, dragging, e.clientY);
    setDrop((d) => (d?.status === status && d.slot === slot ? d : { status, slot }));
  };
  const onDrop = (status: IssueStatus) => (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    const issue = issues.find((i) => i.key === e.dataTransfer.getData(DRAG_TYPE));
    setDrop(null);
    setDragging(null);
    if (issue) moveTo(issue, dropMove(issues, issue, status, slotFor(status, issue.key, e.clientY)), "drag");
  };

  return (
    <>
      <p className="muted board-help">Drag a card to where it should go, or focus a card and press Alt with an arrow key: Up or Down moves it within its column, Left or Right to the end of the next column.</p>
      <p className="board-announce" role="status" aria-live="polite">{announce}</p>
      <div className="board">
        {STATUSES.map((status) => {
          const column = columnOf(issues, status);
          const others = column.filter((i) => i.key !== dragging);
          const here = drop?.status === status;
          const before = here ? others[drop.slot]?.key ?? null : null;
          const afterLast = here && drop.slot >= others.length ? others.at(-1)?.key ?? null : null;
          return (
            <section key={status} className={`board-column${here ? " drop" : ""}`} aria-labelledby={`col-${status}`}
              data-testid={`column-${status}`}
              onDragOver={onDragOver(status)}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrop((d) => (d?.status === status ? null : d)); }}
              onDrop={onDrop(status)}>
              <h2 id={`col-${status}`}>{statusLabel[status]} <span className="count">{column.length}</span></h2>
              <ul className="cards">
                {column.map((issue) => (
                  <li key={issue.id} className={[before === issue.key ? "drop-before" : "", afterLast === issue.key ? "drop-after" : ""].join(" ").trim() || undefined}>
                    <Card issue={issue} changes={changes} dragging={dragging === issue.key}
                      refCallback={(el) => { if (el) cardRefs.current.set(issue.key, el); else cardRefs.current.delete(issue.key); }}
                      onKeyDown={onKey(issue)} onMove={(s) => changeStatus(issue, s)} busy={field.isPending}
                      onDragStart={() => setDragging(issue.key)} onDragEnd={() => { setDragging(null); setDrop(null); }} />
                  </li>
                ))}
              </ul>
              <AddInColumn projectId={projectId} status={status} onAdded={(made) => setAnnounce(`${made.key} added to the end of ${statusLabel[status]}.`)} />
            </section>
          );
        })}
      </div>
    </>
  );
}

function Card({ issue, changes, refCallback, onKeyDown, onMove, busy, dragging, onDragStart, onDragEnd }: {
  issue: Issue; changes: ChangeView[]; refCallback: (el: HTMLElement | null) => void;
  onKeyDown: (e: KeyboardEvent<HTMLElement>) => void; onMove: (s: IssueStatus) => void; busy: boolean;
  dragging: boolean; onDragStart: () => void; onDragEnd: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const due = dueView(issue, changes);
  const pending = hasPendingChange(issue, changes);
  return (
    <article ref={refCallback} className={`card${dragging ? " dragging" : ""}`} tabIndex={0} draggable data-status={issue.status} data-rank={issue.rank} data-testid={`card-${issue.key}`}
      aria-label={`${issue.key} ${issue.title}, ${statusLabel[issue.status]}${issue.assignee ? `, assigned to ${issue.assignee}` : ""}`}
      onKeyDown={onKeyDown}
      onDragStart={(e) => { e.dataTransfer.setData(DRAG_TYPE, issue.key); e.dataTransfer.effectAllowed = "move"; onDragStart(); }}
      onDragEnd={onDragEnd}>
      <p className="card-title"><Link to={`/issues/${issue.key}`}><span className="issue-key">{issue.key}</span> {issue.title}</Link></p>
      <p className="card-meta">
        <AssigneeBadge name={issue.assignee} />
        <span className={`chip priority-${issue.priority}`}>{priorityLabel[issue.priority]}</span>
        <span>Due {formatDue(due.accepted)}{due.proposed !== null ? <span className="proposed-tag"> · proposed {formatDue(due.proposed)}</span> : null}</span>
        {pending ? <span className="pending-badge">Pending review</span> : null}
      </p>
      <div className="card-actions">
        <label className="compact">Status
          <select value={issue.status} disabled={busy} onChange={(e) => onMove(e.target.value as IssueStatus)} aria-label={`Status of ${issue.key}`}>
            {STATUSES.map((s) => <option key={s} value={s}>{statusLabel[s]}</option>)}
          </select>
        </label>
        <button type="button" className="link-button" aria-expanded={editing} onClick={() => setEditing((v) => !v)}>Change due date</button>
      </div>
      {editing ? <DueDateEditor issue={issue} pendingReview={due.proposed !== null} onDone={() => setEditing(false)} /> : null}
    </article>
  );
}

function Backlog({ projectKey, issues, changes }: { projectKey: string; issues: Issue[]; changes: ChangeView[] }) {
  return (
    <table className="issues">
      <caption className="visually-hidden">Issues in {projectKey}</caption>
      <thead><tr><th scope="col">Key</th><th scope="col">Title</th><th scope="col">Status</th><th scope="col">Priority</th><th scope="col">Assignee</th><th scope="col">Due</th></tr></thead>
      <tbody>
        {issues.map((i) => {
          const due = dueView(i, changes);
          return (
            <tr key={i.id}>
              <td><Link to={`/issues/${i.key}`}>{i.key}</Link></td>
              <td>{i.title}</td>
              <td>{statusLabel[i.status]}</td>
              <td>{priorityLabel[i.priority]}</td>
              <td><AssigneeBadge name={i.assignee} showName /></td>
              <td>{formatDue(due.accepted)}{due.proposed !== null ? <span className="proposed-tag"> · proposed {formatDue(due.proposed)}</span> : null}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
