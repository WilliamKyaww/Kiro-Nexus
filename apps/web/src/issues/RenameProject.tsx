import { useId, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Project } from "@nexus/schema";
import { api } from "../api";
import { ErrorNote } from "../components/ErrorNote";
import { Icon } from "../components/Icon";
import { notify } from "../shell/actionCards";

export function RenameProject({ project }: { project: Project }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const [name, setName] = useState(project.name);
  const [baseName, setBaseName] = useState(project.name);
  const client = useQueryClient();
  const close = () => { dialog.current?.close(); trigger.current?.focus(); };
  const rename = useMutation({
    mutationFn: () => api.patch<Project>(`/projects/${project.id}`, { name: name.trim(), baseName }),
    onSuccess: (saved) => {
      client.setQueryData<{ projects: Project[] }>(["projects"], (previous) =>
        previous ? { projects: previous.projects.map((item) => item.id === saved.id ? saved : item) } : previous);
      void client.invalidateQueries({ queryKey: ["projects"] });
      close();
      // Undo renames it back, unless someone renamed it again meanwhile (DEC-131).
      const back = (from: string, to: string) => async () => {
        await api.patch<Project>(`/projects/${project.id}`, { name: to, baseName: from });
        await client.invalidateQueries({ queryKey: ["projects"] });
      };
      notify(`Renamed the board “${baseName}” to “${saved.name}”`, { undo: back(saved.name, baseName), redo: back(baseName, saved.name) });
    },
  });
  return (
    <>
      <button ref={trigger} type="button" className="icon-btn" aria-label="Rename project" title="Rename project" onClick={() => {
        rename.reset();
        setBaseName(project.name);
        setName(project.name);
        dialog.current?.showModal();
        input.current?.focus();
        input.current?.select();
      }}><Icon name="edit" /></button>
      <dialog ref={dialog} className="rename-project" aria-labelledby={`${id}-title`}
        onCancel={(event) => { event.preventDefault(); if (!rename.isPending) close(); }}>
        <form onSubmit={(event) => { event.preventDefault(); if (name.trim() && !rename.isPending) rename.mutate(); }}>
          <h2 id={`${id}-title`}>Rename project</h2>
          <label htmlFor={`${id}-name`}>Project name</label>
          <input ref={input} id={`${id}-name`} value={name} maxLength={120} required disabled={rename.isPending} onChange={(event) => setName(event.target.value)} />
          {rename.error ? <ErrorNote error={rename.error} /> : null}
          <div className="row">
            <button className="btn btn-primary" type="submit" disabled={!name.trim() || name.trim() === baseName || rename.isPending}>Save name</button>
            <button className="btn" type="button" disabled={rename.isPending} onClick={close}>Cancel</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
