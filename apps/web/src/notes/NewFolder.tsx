import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import { ErrorNote } from "../components/ErrorNote";
import { Icon } from "../components/Icon";
import { notify } from "../shell/actionCards";

export function NewFolder({ workspaceId, folders, current, request }: {
  workspaceId: string; folders: string[]; current: string | null; request?: { parent: string };
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const [parent, setParent] = useState("");
  const [name, setName] = useState("");
  const client = useQueryClient();
  const create = useMutation({
    mutationFn: () => api.post("/folders", { workspaceId, parent, name }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["notes"] });
      dialog.current?.close();
      notify(`Added the folder “${name.trim()}”${parent ? ` in “${parent}”` : ""}`);
    },
  });
  function open(inside: string) {
    create.reset();
    setName("");
    setParent(inside);
    dialog.current?.showModal();
    nameField.current?.focus();
  }
  useEffect(() => { if (request) open(request.parent); }, [request]);
  return <>
    <button className="note-icon is-add folder-action" type="button" title="Add folder" aria-label="Add folder"
      onClick={() => open(current?.split("/").slice(0, -1).join("/") ?? "")} disabled={workspaceId === "none"}>
      <Icon name="folder-plus" />
    </button>
    <dialog ref={dialog} aria-labelledby="folder-title" className="folder-dialog"
      onCancel={event => { if (create.isPending) event.preventDefault(); }}>
      <form onSubmit={event => { event.preventDefault(); if (!create.isPending) create.mutate(); }}>
        <h2 id="folder-title">Add folder</h2>
        <label>Folder name<input ref={nameField} value={name} required maxLength={255} onChange={event => setName(event.target.value)} /></label>
        <label>Inside<select value={parent} onChange={event => setParent(event.target.value)}>
          <option value="">Workspace root</option>
          {folders.map(path => <option key={path} value={path}>{path}</option>)}
        </select></label>
        {create.error && <ErrorNote error={create.error} />}
        <div className="folder-actions">
          <button className="btn" type="button" disabled={create.isPending} onClick={() => dialog.current?.close()}>Cancel</button>
          <button className="btn btn-primary" disabled={!name.trim() || create.isPending}><Icon name="plus" />Add folder</button>
        </div>
      </form>
    </dialog>
  </>;
}
