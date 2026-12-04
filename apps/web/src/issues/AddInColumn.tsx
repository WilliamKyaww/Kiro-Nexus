// "Add an issue to <column>" (wireframe features, Requirement 9): the plus button in a board
// column's head opens an inline title field at the foot of the column. Enter creates the issue
// with that status at the end of the column and keeps the field open for the next one; Escape
// closes it and focus returns to the button. It opens nothing else. The button and the form are
// returned separately, so the column can place them where the wireframe has them (UI port).
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { IssueStatus, IssueView } from "@nexus/schema";
import { api } from "../api";
import { ErrorNote } from "../components/ErrorNote";
import { Icon } from "../components/Icon";
import { statusLabel } from "../format";
import "./issues.css";
import { notifyIssueAdded } from "./issueActions";

export function useAddInColumn({ projectId, status, onAdded }: { projectId: string | undefined; status: IssueStatus; onAdded: (issue: IssueView) => void }): {
  open: boolean; button: ReactNode; form: ReactNode;
} {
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
      notifyIssueAdded(client, issue);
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

  const name = `Add an issue to ${where}`;
  // While the field is open, the button takes focus back to it.
  const button = (
    <button ref={opener} type="button" className="icon-btn is-add column-add-open" disabled={!projectId} aria-label={name} title={name}
      onClick={() => (open ? input.current?.focus() : setOpen(true))}>
      <Icon name="plus" />
    </button>
  );
  const form = open ? (
    <form className="column-add-form" aria-label={name}
      onSubmit={(e) => { e.preventDefault(); const t = title.trim(); if (t && !create.isPending) create.mutate(t); }}>
      <label>Issue title
        <input ref={input} value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={onKeyDown} maxLength={200} required
          aria-describedby={`add-hint-${status}`} />
      </label>
      <p className="hint" id={`add-hint-${status}`}>Enter adds it to the end of {where}. Escape closes.</p>
      <div className="row">
        <button type="submit" className="primary" disabled={create.isPending || !title.trim()}><Icon name="plus" />{create.isPending ? "Adding" : "Add issue"}</button>
        <button type="button" onClick={close}>Cancel</button>
      </div>
      {create.error ? <ErrorNote error={create.error} /> : null}
    </form>
  ) : null;
  return { open, button, form };
}
