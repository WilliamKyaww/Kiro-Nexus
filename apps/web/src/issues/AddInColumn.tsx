// "Add an issue to <column>" (wireframe features, Requirement 9): an inline title field at the
// foot of a board column. Enter creates the issue with that status at the end of the column and
// keeps the field open for the next one; Escape closes it. It opens nothing else.
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { IssueStatus, IssueView } from "@nexus/schema";
import { api } from "../api";
import { ErrorNote } from "../components/ErrorNote";
import { statusLabel } from "../format";
import "./issues.css";

export function AddInColumn({ projectId, status, onAdded }: { projectId: string | undefined; status: IssueStatus; onAdded: (issue: IssueView) => void }) {
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const where = statusLabel[status];
  const create = useMutation({
    // The service ranks a new issue after the column's last card.
    mutationFn: (t: string) => api.post<IssueView>("/issues", { projectId, title: t, status }),
    onSuccess: async (issue, submitted) => {
      setTitle((now) => (now.trim() === submitted ? "" : now)); // keep anything typed meanwhile
      onAdded(issue);
      await client.invalidateQueries({ queryKey: ["issues"] });
    },
  });
  // Focus moves into the field when it opens, and back to its button when it is closed, in the
  // same commit, so a following key press never lands in between.
  const wasOpen = useRef(false);
  useLayoutEffect(() => {
    if (open) input.current?.focus();
    else if (wasOpen.current) opener.current?.focus();
    wasOpen.current = open;
  }, [open]);
  const close = () => { setOpen(false); setTitle(""); create.reset(); };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") { e.preventDefault(); close(); }
  };

  if (!open) {
    return (
      <div className="column-add">
        <button ref={opener} type="button" className="column-add-open" disabled={!projectId} onClick={() => setOpen(true)}>
          Add an issue<span className="visually-hidden"> to {where}</span>
        </button>
      </div>
    );
  }
  return (
    <form className="column-add column-add-form" aria-label={`Add an issue to ${where}`}
      onSubmit={(e) => { e.preventDefault(); const t = title.trim(); if (t && !create.isPending) create.mutate(t); }}>
      <label>Issue title
        <input ref={input} value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={onKeyDown} maxLength={200} required
          aria-describedby={`add-hint-${status}`} />
      </label>
      <p className="hint" id={`add-hint-${status}`}>Enter adds it to the end of {where}. Escape closes.</p>
      <div className="row">
        <button type="submit" className="primary" disabled={create.isPending || !title.trim()}>{create.isPending ? "Adding…" : "Add issue"}</button>
        <button type="button" onClick={close}>Cancel</button>
      </div>
      {create.error ? <ErrorNote error={create.error} /> : null}
    </form>
  );
}
