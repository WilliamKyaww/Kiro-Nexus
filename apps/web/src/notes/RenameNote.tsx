import { useRef, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { api, notePathParam } from "../api";
import { drafts } from "./drafts";
import { ErrorNote } from "../components/ErrorNote";

export function RenameNote({ workspaceId, path, revision, dirty }: { workspaceId: string; path: string; revision: string; dirty: boolean }) {
  const [name, setName] = useState<string | null>(null);
  const [base, setBase] = useState(revision);
  const trigger = useRef<HTMLButtonElement>(null);
  const client = useQueryClient();
  const navigate = useNavigate();
  const rename = useMutation({
    mutationFn: (filename: string) => {
      const parts = path.split("/");
      parts[parts.length - 1] = /\.md$/i.test(filename) ? filename : filename + ".md";
      if (drafts.get(workspaceId, path) || drafts.get(workspaceId, parts.join("/"))) throw new Error("Save or discard the draft before renaming.");
      return api.post<{ path: string }>("/notes/rename", { workspaceId, path, name: filename, revision: base });
    },
    onSuccess: result => {
      setName(null);
      void client.invalidateQueries({ queryKey: ["notes"] });
      navigate(notePathParam(result.path), { replace: true });
    },
  });
  const cancel = () => {
    if (rename.isPending) return;
    setName(null);
    requestAnimationFrame(() => trigger.current?.focus());
  };
  function submit(event: FormEvent) {
    event.preventDefault();
    if (name?.trim() && !rename.isPending) rename.mutate(name);
  }
  return name === null ? (
    <button ref={trigger} type="button" className="link-button" disabled={dirty} title={dirty ? "Save or discard the draft before renaming" : "Rename this note"}
      onClick={() => { rename.reset(); setBase(revision); setName(path.split("/").pop()!.replace(/\.md$/i, "")); }}>Rename</button>
  ) : (
    <form className="note-rename" aria-label="Rename note" onSubmit={submit} onKeyDown={event => { if (event.key === "Escape") cancel(); }}>
      <input autoFocus aria-label="New note name" value={name} onFocus={e => e.target.select()} onChange={e => setName(e.target.value)} maxLength={255} required />
      <button type="submit" className="btn" disabled={dirty || rename.isPending}>Rename</button>
      <button type="button" className="btn" disabled={rename.isPending} onClick={cancel}>Cancel</button>
      {rename.error && <ErrorNote error={rename.error} />}
    </form>
  );
}
