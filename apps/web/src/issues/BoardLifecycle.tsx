// Archive, restore and delete a board (DEC-052), as Temporal's board menu offers. A board is a
// project: archiving keeps its issues out of the way; deleting removes it and its issues.
import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Project } from "@nexus/schema";
import { api } from "../api";
import { ErrorNote } from "../components/ErrorNote";
import { Icon } from "../components/Icon";
import { Modal } from "../components/Modal";
import { notify } from "../shell/actionCards";

export function useBoardLifecycle() {
  const client = useQueryClient();
  const refresh = () => Promise.all([client.invalidateQueries({ queryKey: ["projects"] }), client.invalidateQueries({ queryKey: ["issues"] })]);
  // `after` runs here, before the refresh: once a deleted board is gone from the list its page
  // unmounts, and a callback given to mutate() would never run.
  const archive = useMutation({
    mutationFn: ({ project, archived }: { project: Project; archived: boolean; after?: () => void }) =>
      api.post<Project>(`/projects/${encodeURIComponent(project.id)}/archive`, { archived, baseRevision: project.revision }),
    // A corner card says so; Undo archives or restores it back (DEC-131).
    onSuccess: (_result, { project, archived, after }) => {
      after?.(); void refresh();
      const flip = (to: boolean) => async () => {
        const now = (await api.get<{ projects: Project[] }>("/projects")).projects.find((p) => p.id === project.id);
        if (!now) throw new Error(`${project.name} is no longer in this workspace.`);
        await api.post<Project>(`/projects/${encodeURIComponent(project.id)}/archive`, { archived: to, baseRevision: now.revision });
        await refresh();
      };
      notify(archived ? `Archived the board “${project.name}”` : `Restored the board “${project.name}”`, { undo: flip(!archived), redo: flip(archived) });
    },
  });
  const remove = useMutation({
    mutationFn: ({ project, confirmKey }: { project: Project; confirmKey: string; after?: () => void }) =>
      api.post<{ key: string; issues: number }>(`/projects/${encodeURIComponent(project.id)}/delete`, { baseRevision: project.revision, confirmKey }),
    onSuccess: (result, { project, after }) => {
      after?.(); void refresh();
      notify(`Deleted the board “${project.name}” and its ${result.issues === 1 ? "issue" : `${result.issues} issues`}`);
    },
  });
  return { archive, remove };
}

export function ArchiveBoardDialog({ project, issues, open, onClose, onArchived }: {
  project: Project; issues: number; open: boolean; onClose: () => void; onArchived: () => void;
}) {
  const { archive } = useBoardLifecycle();
  return (
    <Modal open={open} onClose={onClose} title={`Archive ${project.key}`}
      footer={<>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button type="button" className="btn btn-primary" disabled={archive.isPending}
          onClick={() => archive.mutate({ project, archived: true, after: () => { onClose(); onArchived(); } })}>Archive board</button>
      </>}>
      <p>{project.name} leaves the side bar and the board switcher. Its {issues === 1 ? "issue stays" : `${issues} issues stay`} in the workspace, and Home leaves {issues === 1 ? "it" : "them"} out. Restore it from Projects at any time.</p>
      {archive.error ? <ErrorNote error={archive.error} /> : null}
    </Modal>
  );
}

export function DeleteBoardDialog({ project, issues, open, onClose, onDeleted }: {
  project: Project; issues: number; open: boolean; onClose: () => void; onDeleted: () => void;
}) {
  const { remove } = useBoardLifecycle();
  const [typed, setTyped] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (typed !== project.key) return;
    remove.mutate({ project, confirmKey: typed, after: () => { setTyped(""); onClose(); onDeleted(); } });
  };
  return (
    <Modal open={open} onClose={() => { setTyped(""); remove.reset(); onClose(); }} title={`Delete ${project.key}`} className="danger-dialog">
      <form className="delete-board" onSubmit={submit} aria-label={`Delete ${project.key}`}>
        <p><strong>{project.name}</strong> and its {issues === 1 ? "issue are" : `${issues} issues are`} deleted from the workspace. This cannot be undone; archive the board instead to keep {issues === 1 ? "it" : "them"}.</p>
        <label>Type <code>{project.key}</code> to confirm
          <input value={typed} onChange={(e) => setTyped(e.target.value.toUpperCase())} autoComplete="off" spellCheck={false} />
        </label>
        {remove.error ? <ErrorNote error={remove.error} /> : null}
        <div className="row delete-board-actions">
          <button type="button" className="btn btn-ghost" onClick={() => { setTyped(""); remove.reset(); onClose(); }}>Cancel</button>
          <button type="submit" className="btn btn-danger" disabled={typed !== project.key || remove.isPending}><Icon name="trash" />Delete board</button>
        </div>
      </form>
    </Modal>
  );
}
