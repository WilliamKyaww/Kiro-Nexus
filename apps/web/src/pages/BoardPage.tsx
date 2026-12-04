// Project board (PRD-030, PRD-031): To do · In progress · Done, with the backlog kept as a
// second view. Cards are ordered by rank within each column (wireframe features, Requirement 8):
// a drag drops between the cards under the pointer, Alt+Up and Alt+Down move a card within its
// column, and Alt+Left and Alt+Right move it to the end of the next column. The status control
// stays a field edit. The layout is the wireframe's board view (UI port, phase 2): the title row,
// Board and Backlog as tabs, three columns on the Well, and the wireframe's cards and table.
import { useEffect, useRef, useState, type DragEvent, type KeyboardEvent, type RefObject } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import type { ChangeView, Issue, IssueStatus, IssueView, Project } from "@nexus/schema";
import { api } from "../api";
import { ErrorNote } from "../components/ErrorNote";
import { Icon, PriorityIcon, StatusIcon } from "../components/Icon";
import { priorityLabel, statusLabel } from "../format";
import { useAddInColumn } from "../issues/AddInColumn";
import { AssigneeBadge } from "../issues/Assignee";
import { initialOf } from "../issues/avatar";
import { STATUSES, columnOf, dragPayload, dropMove, heldIssue, isCurrentPlace, keyboardMove, moveSentence, slotAt, type MoveTarget } from "../issues/board";
import { BoardFilters } from "../issues/BoardFilters";
import { DueDateEditor } from "../issues/DueDateEditor";
import { DueTag, isOverdue, useWorkspaceDay } from "../issues/DueTag";
import { RenameProject } from "../issues/RenameProject";
import { dueView, hasPendingChange } from "../issues/proposed";
import { fieldErrorMessage, useIssueField } from "../issues/useIssueField";
import { useBoardFilters } from "../issues/useBoardFilters";
import { moveErrorMessage, useMoveIssue } from "../issues/useMoveIssue";
import { Modal } from "../components/Modal";
import { MenuButton } from "../shell/Menu";
import { ArchiveBoardDialog, DeleteBoardDialog, useBoardLifecycle } from "../issues/BoardLifecycle";
import { IssuePage } from "./IssuePage";
import { NewIssueDialog } from "../issues/NewIssueDialog";
import { ChatBesidePage } from "../ask/chatSlot";
import { linkLabel } from "../review/IssuePending";
import { useOpenChanges } from "../review/review";
import "../issues/issues.css";

const DRAG_TYPE = "text/x-nexus-issue";
const ARROWS = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"] as const;
type Drop = { status: IssueStatus; slot: number };
type Day = ReturnType<typeof useWorkspaceDay>;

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
  // What the last move on the board did, or why nothing moved, for the live region.
  const [announce, setAnnounce] = useState("");
  const field = useIssueField();
  const changeStatus = (issue: Issue, status: IssueStatus) => {
    if (status === issue.status) return;
    field.mutate({ issue, patch: { status } }, {
      onSuccess: () => setAnnounce(`${issue.key} moved to ${statusLabel[status]}.`),
      onError: (e) => setAnnounce(fieldErrorMessage(e, issue.key)),
    });
  };
  const selectView = (view: "board" | "backlog") => {
    setAnnounce("");
    const next = new URLSearchParams(params);
    if (view === "board") next.delete("view");
    else next.set("view", view);
    setParams(next);
  };
  // Add issue opens a popup over the board, as Temporal's New task; the board stays put and
  // says what was made (Will, 2 December). `/projects/<key>?new=issue` (the shell's Add menu)
  // opens it once.
  const [creating, setCreating] = useState(false);
  const wantsNew = params.get("new") === "issue";
  useEffect(() => {
    if (!wantsNew || !project) return;
    setCreating(true);
    setParams((p) => { const next = new URLSearchParams(p); next.delete("new"); return next; }, { replace: true });
  }, [wantsNew, project, setParams]);
  const list = issues.data?.issues ?? [];
  const filters = useBoardFilters(list, changes);
  const canReorder = !filters.filtered && filters.sort === "rank";
  // Archive, restore and delete (DEC-052).
  const [boardDialog, setBoardDialog] = useState<"archive" | "delete" | null>(null);
  const { archive } = useBoardLifecycle();
  if (projects.isSuccess && !project) return <section className="page"><h1>Project not found</h1><Link to="/projects">All projects</Link></section>;
  return (
    <section className="page board-page" aria-labelledby="project-h">
      {/* The crumbs, title, tabs and filters stay in place while the board scrolls (2 December). */}
      <div className="board-top">
      <p className="crumbs"><Link to="/projects">Projects</Link><Icon name="chevron-right" /><strong>{project?.name ?? key}</strong></p>
      <div className="view-head">
        <div className="title-row">
          <span className="proj-tile" aria-hidden="true">{initialOf(project?.name ?? key)}</span>
          {/* The key comes first, so the heading's name stays "NEX Nexus hackathon"; the chip shows after the name. */}
          <h1 id="project-h">{project ? <><span className="key-chip">{project.key}</span> {project.name}</> : key}</h1>
          {project ? <RenameProject key={project.id} project={project} /> : null}
          {/* Temporal's board switcher and board menu (Will, 2 December): every board here is a project. */}
          {project ? (
            <>
              <MenuButton className="icon-btn board-switch" ariaLabel="Switch board" label={<Icon name="chevron-down" />}
                items={[
                  ...(projects.data?.projects ?? []).filter((p) => !p.archivedAt || p.id === project.id).map((p) => ({
                    key: p.id, label: <span className="board-switch-item">{p.id === project.id ? <Icon name="check" /> : <span className="board-switch-gap" />}{p.name}</span>,
                    detail: p.key, onSelect: () => navigate(`/projects/${encodeURIComponent(p.key)}`),
                  })),
                  { key: "sep", separator: true },
                  { key: "new", label: <span className="board-switch-item"><Icon name="plus" />Add project…</span>, onSelect: () => navigate("/projects?new=project") },
                  ...((projects.data?.projects ?? []).some((p) => p.archivedAt)
                    ? [{ key: "archived", label: <span className="board-switch-item"><span className="board-switch-gap" />Archived boards…</span>, onSelect: () => navigate("/projects#archived") }] : []),
                ]} />
              <MenuButton className="icon-btn board-more" ariaLabel="Board actions" label={<Icon name="more" />}
                items={[
                  { key: "rename", label: "Rename project…", onSelect: () => document.querySelector<HTMLButtonElement>('.board-page [aria-label="Rename project"]')?.click() },
                  { key: "view", label: view === "board" ? "Show as a list (Backlog)" : "Show as a board", onSelect: () => selectView(view === "board" ? "backlog" : "board") },
                  { key: "calendar", label: "Show on the calendar", onSelect: () => navigate(`/calendar?project=${encodeURIComponent(project.id)}`) },
                  { key: "new", label: "Add project…", onSelect: () => navigate("/projects?new=project") },
                  { key: "sep", separator: true },
                  project.archivedAt
                    ? { key: "restore", label: "Restore board", onSelect: () => archive.mutate({ project, archived: false }) }
                    : { key: "archive", label: "Archive board…", onSelect: () => setBoardDialog("archive") },
                  { key: "delete", label: <span className="menu-danger">Delete board…</span>, onSelect: () => setBoardDialog("delete") },
                ]} />
            </>
          ) : null}
        </div>
        <div className="board-new">
          <ChatBesidePage />
          <button type="button" className="btn btn-primary" disabled={!project} onClick={() => setCreating(true)} data-tip="Add an issue to this board"><Icon name="plus" />Add issue</button>
        </div>
        {/* The live region sits at the right of the tabs, so a move's sentence never shifts the board. */}
        <div className="board-tabs-row">
          <div className="board-tabs" role="group" aria-label="View">
            <button type="button" aria-pressed={view === "board"} onClick={() => selectView("board")}>Board</button>
            <button type="button" aria-pressed={view === "backlog"} onClick={() => selectView("backlog")}>Backlog</button>
          </div>
          <p className="board-announce" role="status" aria-live="polite">{announce}</p>
        </div>
      </div>
      <BoardFilters filters={filters} />
      </div>
      {project?.archivedAt ? (
        <p className="notice board-archived" role="note">This board is archived: it is not in the side bar or the switcher, and Home leaves its issues out.{" "}
          <button type="button" className="link-button" disabled={archive.isPending} onClick={() => archive.mutate({ project, archived: false })}>Restore board</button></p>
      ) : null}
      {projects.error ? <ErrorNote error={projects.error} /> : null}
      {issues.error ? <ErrorNote error={issues.error} /> : null}
      {issues.isSuccess ? <p className="muted board-empty" aria-live="polite">
        {filters.filtered ? `${filters.matching.length} of ${list.length} issues shown. ` : ""}
        {list.length ? <>{filters.open} open · <span className={filters.overdue ? "board-late" : undefined}>{filters.overdue} overdue</span></> : "No issues yet."}
        {filters.filtered && !filters.matching.length ? " Clear or change the filters to see more issues." : ""}
      </p> : null}
      {view === "board"
        ? <Board key={key} issues={filters.matching} changes={changes} projectId={project?.id} setAnnounce={setAnnounce}
            canReorder={canReorder} status={filters.status} onMove={changeStatus} busy={field.isPending} />
        : <Backlog projectKey={key} issues={filters.matching} changes={changes} onMove={changeStatus} busy={field.isPending} />}
      <IssuePeek />
      <NewIssueDialog open={creating} onClose={() => setCreating(false)} projectId={project?.id}
        onCreated={(made) => setAnnounce(made.projectKey === project?.key ? `${made.key} created in ${statusLabel[made.status]}.` : `${made.key} created on ${made.projectKey}.`)} />
      <DeleteIssue />
      {project ? <>
        <ArchiveBoardDialog project={project} issues={list.length} open={boardDialog === "archive"} onClose={() => setBoardDialog(null)} onArchived={() => navigate("/projects")} />
        <DeleteBoardDialog project={project} issues={list.length} open={boardDialog === "delete"} onClose={() => setBoardDialog(null)} onDeleted={() => navigate("/projects")} />
      </> : null}
    </section>
  );
}

function Board({ issues, changes, projectId, setAnnounce, canReorder, status, onMove, busy }: {
  issues: Issue[]; changes: ChangeView[]; projectId: string | undefined; setAnnounce: (text: string) => void;
  canReorder: boolean; status: IssueStatus | ""; onMove: (issue: Issue, status: IssueStatus) => void; busy: boolean;
}) {
  const move = useMoveIssue();
  const day = useWorkspaceDay();
  // The card a keyboard move is waiting to focus, once it shows in its new place.
  const [focusTarget, setFocusTarget] = useState<{ key: string; status: IssueStatus; rank: string | null } | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [drop, setDrop] = useState<Drop | null>(null);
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

  // The last move, which Undo or Ctrl+Z takes back for ten seconds (nexus-refresh D6). Undoing
  // is another move to the place the card left, so the activity log records both.
  const [undo, setUndo] = useState<{ key: string; back: MoveTarget; sentence: string } | null>(null);
  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(null), 10_000);
    return () => clearTimeout(timer);
  }, [undo]);
  const placeOf = (issue: Issue): MoveTarget => {
    const column = columnOf(issues, issue.status);
    const i = column.findIndex((c) => c.id === issue.id);
    return { status: issue.status, above: column[i - 1]?.key ?? null, below: column[i + 1]?.key ?? null };
  };
  const moveTo = (issue: Issue, target: MoveTarget, by: "keyboard" | "drag", undoing = false) => {
    if (isCurrentPlace(issues, issue, target)) return;
    if (move.isPending) { setAnnounce("Still saving the last move. Try again in a moment."); return; }
    const back = placeOf(issue);
    move.mutate({ issue, target }, {
      onSuccess: (moved) => {
        if (by === "keyboard") setFocusTarget({ key: moved.key, status: moved.status, rank: moved.rank });
        const sentence = moveSentence(issue.key, issue.status, moved.status, moved.landed, target);
        setAnnounce(sentence);
        setUndo(undoing ? null : { key: issue.key, back, sentence });
      },
      onError: (e) => setAnnounce(moveErrorMessage(e, issue.key)),
    });
  };
  const undoLast = () => {
    if (!undo) return;
    setUndo(null);
    const now = issues.find((i) => i.key === undo.key);
    if (now) moveTo(now, undo.back, "keyboard", true);
    else setAnnounce(`${undo.key} is no longer on this board, so nothing was undone.`);
  };
  useEffect(() => {
    if (!undo) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "z" && !typing) { e.preventDefault(); undoLast(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const onKey = (issue: Issue) => (e: KeyboardEvent<HTMLElement>) => {
    const arrow = ARROWS.find((a) => a === e.key);
    if (!canReorder || !e.altKey || !arrow || e.target !== e.currentTarget) return;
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
    if (!canReorder || !e.dataTransfer.types.includes(DRAG_TYPE)) return;
    e.preventDefault();
    const slot = slotFor(status, dragging, e.clientY);
    setDrop((d) => (d?.status === status && d.slot === slot ? d : { status, slot }));
  };
  const onDrop = (status: IssueStatus) => (e: DragEvent<HTMLElement>) => {
    if (!canReorder || !e.dataTransfer.types.includes(DRAG_TYPE)) return;
    e.preventDefault();
    // The card as it was when the drag started: the move sends that revision, so an edit made
    // elsewhere while it was held is refused, not moved over (R7-11). The landing place still
    // follows the other cards as they are now.
    const issue = heldIssue(issues, e.dataTransfer.getData(DRAG_TYPE));
    setDrop(null);
    setDragging(null);
    if (issue) moveTo(issue, dropMove(issues, issue, status, slotFor(status, issue.key, e.clientY)), "drag");
  };

  return (
    <>
      <p className="board-hint">{canReorder
        ? "Drag a card to where it should go, or focus a card and press Alt with an arrow key: Up or Down moves it within its column, Left or Right to the end of the next column."
        : "Reset filters to drag and reorder. You can still change status on each card."}</p>
      <div className={`columns${status ? " single-column" : ""}`}>
        {(status ? [status] : STATUSES).map((status) => (
          <Column key={status} status={status} issues={issues} changes={changes} projectId={projectId} day={day}
            dragging={dragging} drop={drop} cardRefs={cardRefs} busy={busy} canReorder={canReorder}
            onDragOver={onDragOver(status)} onDrop={onDrop(status)}
            onDragLeave={() => setDrop((d) => (d?.status === status ? null : d))}
            onKey={onKey} onMove={onMove} onDragStart={setDragging} onDragEnd={() => { setDragging(null); setDrop(null); }}
            onAdded={(made) => setAnnounce(`${made.key} added to the end of ${statusLabel[status]}.`)} />
        ))}
      </div>
      {/* Not a live region: the board's status line has already said what moved. */}
      {undo ? (
        <div className="undo-toast" role="group" aria-label="Undo the last move">
          <span>{undo.sentence}</span>
          <button type="button" className="btn btn-sm" aria-keyshortcuts="Control+Z" title="Undo (Ctrl+Z)" onClick={undoLast}>Undo</button>
          <button type="button" className="icon-btn" aria-label="Dismiss" onClick={() => setUndo(null)}><Icon name="x" /></button>
        </div>
      ) : null}
    </>
  );
}

function Column({ status, issues, changes, projectId, day, dragging, drop, cardRefs, busy, canReorder, onDragOver, onDrop, onDragLeave, onKey, onMove, onDragStart, onDragEnd, onAdded }: {
  status: IssueStatus; issues: Issue[]; changes: ChangeView[]; projectId: string | undefined; day: Day;
  dragging: string | null; drop: Drop | null; cardRefs: RefObject<Map<string, HTMLElement>>; busy: boolean; canReorder: boolean;
  onDragOver: (e: DragEvent<HTMLElement>) => void; onDrop: (e: DragEvent<HTMLElement>) => void; onDragLeave: () => void;
  onKey: (issue: Issue) => (e: KeyboardEvent<HTMLElement>) => void; onMove: (issue: Issue, status: IssueStatus) => void;
  onDragStart: (key: string) => void; onDragEnd: () => void; onAdded: (issue: IssueView) => void;
}) {
  const add = useAddInColumn({ projectId, status, onAdded });
  const column = issues.filter((issue) => issue.status === status);
  const others = column.filter((i) => i.key !== dragging);
  const here = drop?.status === status;
  const before = here ? others[drop.slot]?.key ?? null : null;
  const afterLast = here && drop.slot >= others.length ? others.at(-1)?.key ?? null : null;
  return (
    <section className={`col${here ? " drop" : ""}`} aria-labelledby={`col-${status}`} data-testid={`column-${status}`}
      onDragOver={onDragOver}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) onDragLeave(); }}
      onDrop={onDrop}>
      <div className="col-head">
        <StatusIcon status={status} decorative />
        <h2 id={`col-${status}`}>{statusLabel[status]} <span className="col-count">{column.length}</span></h2>
        {add.button}
      </div>
      <ul className="cards">
        {column.map((issue) => (
          <li key={issue.id} className={[before === issue.key ? "drop-before" : "", afterLast === issue.key ? "drop-after" : ""].join(" ").trim() || undefined}>
            <Card issue={issue} changes={changes} overdue={isOverdue(dueView(issue, changes).accepted, issue.status, day)} dragging={dragging === issue.key} canReorder={canReorder}
              refCallback={(el) => { if (el) cardRefs.current.set(issue.key, el); else cardRefs.current.delete(issue.key); }}
              onKeyDown={onKey(issue)} onMove={(s) => onMove(issue, s)} busy={busy}
              onDragStart={() => onDragStart(issue.key)} onDragEnd={onDragEnd} />
          </li>
        ))}
      </ul>
      {column.length === 0 && !add.open ? <p className="col-empty">{canReorder ? "Drop issues here" : "No matching issues"}</p> : null}
      {add.form}
    </section>
  );
}

function Card({ issue, changes, overdue, refCallback, onKeyDown, onMove, busy, dragging, canReorder, onDragStart, onDragEnd }: {
  issue: Issue; changes: ChangeView[]; overdue: boolean; refCallback: (el: HTMLElement | null) => void;
  onKeyDown: (e: KeyboardEvent<HTMLElement>) => void; onMove: (s: IssueStatus) => void; busy: boolean;
  dragging: boolean; canReorder: boolean; onDragStart: () => void; onDragEnd: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const due = dueView(issue, changes);
  const pending = hasPendingChange(issue, changes);
  const priority = `${priorityLabel[issue.priority]} priority`;
  const linked = issue.noteLinks.length === 1 ? `Linked to ${linkLabel(issue.noteLinks[0]!)}` : `Linked to ${issue.noteLinks.length} notes`;
  const completed = issue.checklist?.filter(({ done }) => done).length ?? 0;
  return (
    <article ref={refCallback} className={`card${dragging ? " dragging" : ""}${overdue ? " is-overdue" : ""}`} tabIndex={0} draggable={canReorder} data-status={issue.status} data-rank={issue.rank} data-testid={`card-${issue.key}`}
      data-state={pending ? "pending" : undefined}
      aria-label={`${issue.key} ${issue.title}, ${statusLabel[issue.status]}${issue.assignee ? `, assigned to ${issue.assignee}` : ""}`}
      onKeyDown={onKeyDown}
      onDragStart={(e) => { e.dataTransfer.setData(DRAG_TYPE, dragPayload(issue)); e.dataTransfer.effectAllowed = "move"; onDragStart(); }}
      onDragEnd={onDragEnd}>
      <div className="card-top">
        {/* The key is read with the title, in the link. */}
        <span className="card-heading">
          <button type="button" className="icon-btn card-complete" disabled={busy}
            aria-label={issue.status === "done" ? `Reopen ${issue.key}` : `Complete ${issue.key}`}
            onClick={() => onMove(issue.status === "done" ? "todo" : "done")}>
            <StatusIcon status={issue.status} decorative />
          </button>
          <span className="key" aria-hidden="true">{issue.key}</span>
        </span>
        <span className="card-top-end">
          <AssigneeBadge name={issue.assignee} />
        </span>
      </div>
      <Link className="card-title" to={`/issues/${issue.key}`} draggable={false}><span className="visually-hidden">{issue.key} </span>{issue.title}</Link>
      <div className="card-meta">
        <span className="card-prio" title={priority}><PriorityIcon priority={issue.priority} decorative /><span className="visually-hidden">{priority}</span></span>
        <DueTag due={due} overdue={overdue} prefix />
        {pending ? <span className="pending-tag">Pending<span className="visually-hidden"> review</span></span> : null}
        {issue.noteLinks.length ? <span className="card-note" title={linked}><Icon name="link" /><span className="visually-hidden">{linked}</span></span> : null}
      </div>
      {issue.labels?.length ? <ul className="issue-labels" aria-label="Labels">{issue.labels.map((label) => <li key={label}>{label}</li>)}</ul> : null}
      {issue.checklist?.length ? <div className="card-progress">
        <progress aria-label="Checklist completed" max={issue.checklist.length} value={completed} />
        <span>{completed}/{issue.checklist.length}</span>
      </div> : null}
      <div className="card-actions">
        <span className="card-status">
          <select value={issue.status} disabled={busy} onChange={(e) => onMove(e.target.value as IssueStatus)} aria-label={`Status of ${issue.key}`}>
            {STATUSES.map((s) => <option key={s} value={s}>{statusLabel[s]}</option>)}
          </select>
        </span>
        <button type="button" className="card-due" aria-expanded={editing} onClick={() => setEditing((v) => !v)}>Change due date</button>
        {/* Edit and Delete, as Temporal's cards (Will, 2 December): quiet until the card is hovered. */}
        <span className="card-tools">
          <button type="button" className="icon-btn" aria-label={`Edit ${issue.key}`}
            onClick={() => window.dispatchEvent(new CustomEvent("nexus:peek-issue", { detail: issue.key }))}><Icon name="edit" /></button>
          <button type="button" className="icon-btn card-delete" aria-label={`Delete ${issue.key}`}
            onClick={() => window.dispatchEvent(new CustomEvent("nexus:delete-issue", { detail: issue }))}><Icon name="trash" /></button>
        </span>
      </div>
      {editing ? <DueDateEditor issue={issue} pendingReview={due.proposed !== null} onDone={() => setEditing(false)} /> : null}
    </article>
  );
}

function Backlog({ projectKey, issues, changes, onMove, busy }: {
  projectKey: string; issues: Issue[]; changes: ChangeView[]; onMove: (issue: Issue, status: IssueStatus) => void; busy: boolean;
}) {
  const day = useWorkspaceDay();
  return (
    <div className="backlog">
      <table className="table">
        <caption className="visually-hidden">Issues in {projectKey}</caption>
        <thead><tr><th scope="col">Issue</th><th scope="col">Status</th><th scope="col">Priority</th><th scope="col">Due</th><th scope="col">Assignee</th></tr></thead>
        <tbody>
          {issues.map((i) => {
            const due = dueView(i, changes);
            return (
              <tr key={i.id}>
                <td><Link className="cell-title" to={`/issues/${i.key}`}><span className="key">{i.key}</span> {i.title}</Link></td>
                <td><span className="cell-st card-status" title={statusLabel[i.status]}><StatusIcon status={i.status} decorative />
                  <select value={i.status} aria-label={`Status of ${i.key}`} disabled={busy} onChange={(e) => onMove(i, e.target.value as IssueStatus)}>
                    {STATUSES.map((status) => <option key={status} value={status}>{statusLabel[status]}</option>)}
                  </select>
                </span></td>
                <td><span className="cell-st"><PriorityIcon priority={i.priority} decorative /><span className="cell-label">{priorityLabel[i.priority]}</span></span></td>
                <td><DueTag due={due} overdue={isOverdue(due.accepted, i.status, day)} empty={<span className="muted">None</span>} /></td>
                <td><AssigneeBadge name={i.assignee} showName /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/**
 * An issue in a panel over the board (nexus-refresh, after Temporal's task details): the same
 * issue page, so its saving, review and conflict rules are unchanged; "Open full page" leaves.
 */
function IssuePeek() {
  const [key, setKey] = useState<string | null>(null);
  const navigate = useNavigate();
  useEffect(() => {
    const onPeek = (e: Event) => { const k = (e as CustomEvent<string>).detail; if (typeof k === "string") setKey(k); };
    window.addEventListener("nexus:peek-issue", onPeek);
    return () => window.removeEventListener("nexus:peek-issue", onPeek);
  }, []);
  return (
    <Modal open={!!key} onClose={() => setKey(null)} title={key ? `Issue ${key}` : "Issue"} wide className="issue-peek"
      footer={key ? <button type="button" className="btn" onClick={() => { const k = key; setKey(null); navigate(`/issues/${encodeURIComponent(k)}`); }}>Open full page</button> : null}>
      {key ? <IssuePage issueKey={key} /> : null}
    </Modal>
  );
}

/** Delete an issue, after asking (Will, 2 December). Refused while a change to it awaits review. */
function DeleteIssue() {
  const [issue, setIssue] = useState<Issue | null>(null);
  const client = useQueryClient();
  useEffect(() => {
    const onDelete = (e: Event) => { const i = (e as CustomEvent<Issue>).detail; if (i?.key) setIssue(i); };
    window.addEventListener("nexus:delete-issue", onDelete);
    return () => window.removeEventListener("nexus:delete-issue", onDelete);
  }, []);
  const remove = useMutation({
    mutationFn: (i: Issue) => api.post<{ key: string }>(`/issues/${encodeURIComponent(i.key)}/delete`, { baseRevision: i.revision }),
    onSuccess: () => { setIssue(null); void client.invalidateQueries({ queryKey: ["issues"] }); void client.invalidateQueries({ queryKey: ["projects"] }); },
  });
  const close = () => { setIssue(null); remove.reset(); };
  return (
    <Modal open={!!issue} onClose={close} title={issue ? `Delete ${issue.key}?` : "Delete issue"} className="danger-dialog"
      footer={<>
        <button type="button" className="btn btn-ghost" onClick={close}>Cancel</button>
        <button type="button" className="btn btn-danger" disabled={remove.isPending} onClick={() => issue && remove.mutate(issue)}>Delete issue</button>
      </>}>
      {issue ? <p><strong>{issue.key} {issue.title}</strong> is deleted from this board. This cannot be undone; its key is not used again.</p> : null}
      {remove.error ? <ErrorNote error={remove.error} /> : null}
    </Modal>
  );
}
