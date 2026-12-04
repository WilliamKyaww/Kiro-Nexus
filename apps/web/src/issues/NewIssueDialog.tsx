// Add issue, in a popup over the board (Will, 2 December), laid out as Temporal's new-task dialog:
// the title, description and checklist on the left, the issue's properties in a panel on the
// right, and Ctrl+Enter to create. The issue is made with one request; the board stays put and
// says what it made. Nexus's own design, built from the user's view of that layout.
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { zonedTimeToUtc, type IssueCheck, type IssuePriority, type IssueStatus, type IssueView, type Project } from "@nexus/schema";
import { api } from "../api";
import { ErrorNote } from "../components/ErrorNote";
import { Icon } from "../components/Icon";
import { Modal } from "../components/Modal";
import { priorityLabel, statusLabel } from "../format";
import { STATUSES } from "./board";
import { useWorkspaceDay } from "./DueTag";
import { notifyIssueAdded } from "./issueActions";
import { getPreferences } from "../prefs/preferences";

const PRIORITIES: IssuePriority[] = ["low", "medium", "high", "urgent"];

export function NewIssueDialog({ open, onClose, projectId, status = "todo", due = "", onCreated }: {
  open: boolean; onClose: () => void; projectId: string | undefined; status?: IssueStatus;
  /** A due date to start from, such as today for Home's Add task (DEC-139). */
  due?: string;
  onCreated: (issue: IssueView) => void;
}) {
  const client = useQueryClient();
  const { zone } = useWorkspaceDay();
  const projects = useQuery({ queryKey: ["projects"], queryFn: () => api.get<{ projects: Project[] }>("/projects") });
  const boards = (projects.data?.projects ?? []).filter((p) => !p.archivedAt || p.id === projectId);
  const [form, setForm] = useState(() => blank(projectId, status, due));
  const [check, setCheck] = useState("");
  const title = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!open) return;
    setForm(blank(projectId, status, due)); setCheck("");
    requestAnimationFrame(() => title.current?.focus());
  }, [open, projectId, status, due]);
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  const create = useMutation({
    mutationFn: () => {
      const labels = [...new Map(form.labels.split(",").map((l) => l.trim()).filter(Boolean).map((l) => [l.toLowerCase(), l])).values()];
      const due = !form.date ? null : form.time
        ? { dateTime: zonedTimeToUtc(form.date, form.time, zone).toISOString(), timeZone: zone }
        : { date: form.date };
      return api.post<IssueView>("/issues", {
        projectId: form.projectId, title: form.title.trim(), status: form.status, priority: form.priority,
        ...(form.description.trim() ? { description: form.description } : {}),
        ...(form.assignee.trim() ? { assignee: form.assignee.trim() } : {}),
        ...(due ? { due } : {}), ...(labels.length ? { labels } : {}), ...(form.checklist.length ? { checklist: form.checklist } : {}),
      });
    },
    onSuccess: (issue) => {
      void client.invalidateQueries({ queryKey: ["issues"] });
      void client.invalidateQueries({ queryKey: ["projects"] });
      onCreated(issue);
      notifyIssueAdded(client, issue);
      onClose();
    },
  });
  const { reset } = create;
  useEffect(() => { if (open) reset(); }, [open, reset]);
  const canCreate = !!form.title.trim() && !!form.projectId && !create.isPending;
  const submit = (e?: FormEvent) => { e?.preventDefault(); if (canCreate) create.mutate(); };
  const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); submit(); } };
  const addCheck = () => {
    const text = check.trim();
    if (!text || form.checklist.length >= 50) return;
    set({ checklist: [...form.checklist, { id: crypto.randomUUID(), text: text.slice(0, 200), done: false }] });
    setCheck("");
  };

  return (
    <Modal open={open} onClose={onClose} title="Add issue" wide className="new-issue-dialog"
      footer={<>
        <span className="ni-hint"><kbd>Ctrl</kbd> + <kbd>Enter</kbd> to create</span>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button type="submit" form="new-issue-form" className="btn btn-primary" disabled={!canCreate}><Icon name="plus" />{create.isPending ? "Adding" : "Add issue"}</button>
      </>}>
      <form id="new-issue-form" className="new-issue" onSubmit={submit} onKeyDown={onKey} aria-label="Add an issue">
        <div className="ni-main">
          <label className="ni-title"><span className="visually-hidden">Issue title</span>
            <input ref={title} value={form.title} onChange={(e) => set({ title: e.target.value })} placeholder="What needs doing?" maxLength={200} required />
          </label>
          <label className="ni-field">Description
            <textarea rows={4} value={form.description} onChange={(e) => set({ description: e.target.value })} placeholder="Add more detail…" />
          </label>
          <fieldset className="ni-field ni-checklist">
            <legend>Checklist</legend>
            {form.checklist.length ? (
              <ul>
                {form.checklist.map((c) => (
                  <li key={c.id}><span className="ni-check-box" aria-hidden="true" />{c.text}
                    <button type="button" className="icon-btn is-delete" aria-label={`Remove ${c.text}`} title="Remove item" onClick={() => set({ checklist: form.checklist.filter((x) => x.id !== c.id) })}><Icon name="trash" /></button>
                  </li>
                ))}
              </ul>
            ) : null}
            <label className="ni-add-check"><Icon name="plus" /><span className="visually-hidden">New checklist item</span>
              <input value={check} onChange={(e) => setCheck(e.target.value)} placeholder="Add a checklist item and press Enter"
                onKeyDown={(e) => { if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) { e.preventDefault(); addCheck(); } }} />
            </label>
          </fieldset>
        </div>
        <div className="ni-props">
          <label>Board
            <select value={form.projectId} onChange={(e) => set({ projectId: e.target.value })}>
              {boards.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.key})</option>)}
            </select>
          </label>
          <label>Status
            <select value={form.status} onChange={(e) => set({ status: e.target.value as IssueStatus })}>
              {STATUSES.map((s) => <option key={s} value={s}>{statusLabel[s]}</option>)}
            </select>
          </label>
          <label>Priority
            <select value={form.priority} onChange={(e) => set({ priority: e.target.value as IssuePriority })}>
              {PRIORITIES.map((p) => <option key={p} value={p}>{priorityLabel[p]}</option>)}
            </select>
          </label>
          <div className="ni-due">
            <label>Due date<input type="date" value={form.date} onChange={(e) => set({ date: e.target.value, ...(e.target.value ? {} : { time: "" }) })} /></label>
            <label><span className="visually-hidden">Due time</span><input type="time" value={form.time} disabled={!form.date} onChange={(e) => set({ time: e.target.value })} aria-label="Due time" /></label>
          </div>
          <p className="ni-note">{form.date ? "Shows on the calendar" : "Add a date to show it on the calendar"}{form.time ? ` (${zone})` : ""}.</p>
          <label>Assignee<input value={form.assignee} onChange={(e) => set({ assignee: e.target.value })} placeholder="Unassigned" maxLength={80} /></label>
          <label>Labels<input value={form.labels} onChange={(e) => set({ labels: e.target.value })} placeholder="design, docs" /></label>
        </div>
        {create.error ? <div className="ni-error"><ErrorNote error={create.error} /></div> : null}
      </form>
    </Modal>
  );
}

/** A new issue starts with Settings' default priority (DEC-143), medium unless changed. */
function blank(projectId: string | undefined, status: IssueStatus, date: string) {
  return { title: "", description: "", projectId: projectId ?? "", status, priority: getPreferences().projects.defaultPriority as IssuePriority, date, time: "", assignee: "", labels: "", checklist: [] as IssueCheck[] };
}
